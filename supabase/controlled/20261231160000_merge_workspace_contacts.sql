-- Merges contacts of one Workspace in a single transaction: everything or
-- nothing. Adds the function merge_workspace_contacts() and one insert trigger
-- on six tables: a row written for an already merged contact goes to the
-- contact it was merged into. Until this is installed the app keeps using the
-- previous step-by-step merge.
-- Controlled SQL: never part of a Web deploy or generic db push. Apply only to
-- an explicitly bound, separately approved target.
--
-- Works with and without 20261230140000_contact_reference_workspace_binding.sql
-- (website-chat receipts are moved in both cases) and with or without the
-- column contacts.whatsapp_phone. Needs the website-chat ingestion migration.
-- Safe to run again. Changes no rows. Creating the triggers locks each table
-- briefly. Rollback: suffix _rollback.sql.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if current_user <> 'postgres' then
    raise exception 'contact_merge_function_wrong_role';
  end if;
  if exists (
    select 1
      from unnest(array[
        'contacts', 'conversations', 'conversation_messages', 'memories',
        'followups', 'contact_reply_targets', 'conversation_summaries',
        'contact_ai_profiles', 'fan_analysis_reports',
        'website_chat_message_receipts'
      ]) as required(name)
     where to_regclass('public.' || required.name) is null
  ) then
    raise exception 'contact_merge_function_table_missing';
  end if;
  -- An unknown function of this name is never overwritten.
  if exists (
    select 1 from pg_proc
     where pronamespace = 'public'::regnamespace
       and proname = 'merge_workspace_contacts'
       and md5(replace(prosrc, E'\r', '')) <> '79473568abf4bc6d8729c5e43d3a0175'
  ) or exists (
    select 1 from pg_proc
     where pronamespace = 'public'::regnamespace
       and proname = 'redirect_merged_contact_reference'
       and md5(replace(prosrc, E'\r', '')) <> '50a45405c04fbe03fbd16af2792ac928'
  ) then
    raise exception 'contact_merge_function_unexpected_function';
  end if;
end
$preflight$;

create or replace function public.merge_workspace_contacts(
  p_workspace_id uuid,
  p_target_contact_id uuid,
  p_source_contact_ids uuid[],
  p_block_creator boolean,
  p_require_whatsapp boolean
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  -- The first id is the contact the user picked. Further ids are other entries
  -- of the same fan and are taken along only while they are still active.
  v_primary uuid := p_source_contact_ids[1];
  v_target public.contacts%rowtype;
  v_source public.contacts%rowtype;
  v_id uuid;
  -- Prefixes that earlier merges put in front of copied lines.
  v_prefix constant text := '^(\s*(Aus zusammengeführtem Kontakt [0-9a-f-]{36}|Notizen aus Quelle): )+';
  -- Lines that only describe the source entry and are never copied.
  v_marker constant text := '^\[(Archiviert\] Zusammengeführt in|Kanaleintrag\] Aus dem Zusammenführen in) Kontakt [0-9a-f-]{36}\.$';
  v_repeat boolean;
  v_before bigint;
  v_after bigint;
  v_known text[];
  v_new text[];
  v_line text;
  v_top_fan boolean;
  v_archived_mark constant text := '[Archiviert] Zusammengeführt in Kontakt ';
  v_channel_mark constant text := '[Kanaleintrag] Aus dem Zusammenführen in Kontakt ';
  v_has_phone_column boolean;
  v_source_phone text;
  v_target_phone text;
  v_stored_phone text;
  v_phone_note text;
  v_platform text;
  v_target_platform text;
  v_channels jsonb := '[]'::jsonb;
  v_channel record;
  v_merged uuid[] := '{}';
  v_left text[];
  v_block text;
  v_summary text;
  v_notes text;
  v_tags text[];
begin
  if p_workspace_id is null or p_target_contact_id is null or v_primary is null
     or p_block_creator is null or p_require_whatsapp is null then
    raise exception 'contact_merge_invalid_request';
  end if;
  if p_target_contact_id = any (p_source_contact_ids) then
    raise exception 'contact_merge_same_contact';
  end if;

  -- One merge per Workspace at a time: opposite and chained merges queue here
  -- and then see the finished result of the one before.
  perform pg_advisory_xact_lock(
    hashtextextended('merge_workspace_contacts:' || p_workspace_id::text, 0));

  -- Conversations before contacts: the website-chat handoff locks in this order.
  perform 1 from public.conversations
    where workspace_id = p_workspace_id
      and (contact_id = p_target_contact_id or contact_id = any (p_source_contact_ids))
    order by id
    for no key update;
  -- "for update" also waits for transactions that are just adding a row for one
  -- of these contacts, so that their rows are seen and moved below.
  perform 1 from public.contacts
    where workspace_id = p_workspace_id
      and (id = p_target_contact_id or id = any (p_source_contact_ids))
    order by id
    for update;
  select * into v_target from public.contacts
    where workspace_id = p_workspace_id and id = p_target_contact_id;
  if not found then
    raise exception 'contact_merge_not_found';
  end if;
  select * into v_source from public.contacts
    where workspace_id = p_workspace_id and id = v_primary;
  if not found then
    raise exception 'contact_merge_not_found';
  end if;

  -- An archived target (merged away or archived by hand) would hide the history.
  if lower(coalesce(v_target.status, '')) = 'archived' then
    raise exception 'contact_merge_target_archived';
  end if;
  v_repeat := false;
  if lower(coalesce(v_source.status, '')) = 'archived'
     and position(v_archived_mark in coalesce(v_source.internal_notes, '')) > 0 then
    -- The last marker counts: a contact may have been merged more than once.
    if substring(v_source.internal_notes from
         '.*\[Archiviert\] Zusammengeführt in Kontakt ([0-9a-f-]{36})\.')
       is distinct from p_target_contact_id::text then
      raise exception 'contact_merge_source_merged_elsewhere';
    end if;
    -- A repeated request: only rows that are still at the source follow.
    v_repeat := true;
  end if;

  if p_block_creator and to_regclass('public.creators') is not null then
    if exists (select 1 from public.creators where workspace_id = p_workspace_id) then
      raise exception 'contact_merge_creator_blocked';
    end if;
  end if;

  v_has_phone_column := exists (
    select 1 from pg_attribute
     where attrelid = 'public.contacts'::regclass
       and attname = 'whatsapp_phone' and not attisdropped);
  if p_require_whatsapp and not v_has_phone_column then
    raise exception 'contact_merge_whatsapp_unavailable';
  end if;

  foreach v_id in array p_source_contact_ids loop
    continue when v_id = any (v_merged) or (v_repeat and v_id <> v_primary);
    select * into v_source from public.contacts
      where workspace_id = p_workspace_id and id = v_id;
    continue when not found;
    -- Further entries: skip archived ones and the channel entries that earlier
    -- merges have created for this target.
    continue when v_id <> v_primary and (
      lower(coalesce(v_source.status, '')) = 'archived'
      or position(v_channel_mark || p_target_contact_id::text || '.'
                  in coalesce(v_source.internal_notes, '')) > 0);

    select * into v_target from public.contacts
      where workspace_id = p_workspace_id and id = p_target_contact_id;

    -- The WhatsApp number goes to the contact that stays.
    v_phone_note := null;
    if v_has_phone_column then
      execute 'select whatsapp_phone from public.contacts where workspace_id = $1 and id = $2'
        into v_stored_phone using p_workspace_id, v_id;
      execute 'select whatsapp_phone from public.contacts where workspace_id = $1 and id = $2'
        into v_target_phone using p_workspace_id, p_target_contact_id;
      v_source_phone := coalesce(v_stored_phone, case when v_source.source_platform = 'whatsapp' and not v_repeat
        then '+' || substring(v_source.handle from '^[0-9A-Fa-f-]{36}:([1-9][0-9]{6,14})$') end);
      v_target_phone := coalesce(v_target_phone, case when v_target.source_platform = 'whatsapp'
        then '+' || substring(v_target.handle from '^[0-9A-Fa-f-]{36}:([1-9][0-9]{6,14})$') end);
      if v_source_phone is not null then
        if v_target_phone is not null and v_target_phone <> v_source_phone then
          v_phone_note := 'Weitere WhatsApp-Nummer aus der Quelle: ' || v_source_phone;
        else
          if v_stored_phone is not null then
            execute 'update public.contacts set whatsapp_phone = null where workspace_id = $1 and id = $2'
              using p_workspace_id, v_id;
          end if;
          execute 'update public.contacts set whatsapp_phone = $3 where workspace_id = $1 and id = $2'
            using p_workspace_id, p_target_contact_id, v_source_phone;
        end if;
      end if;
    end if;

    if v_repeat then
      select (select count(*) from public.conversations where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.conversation_messages where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.memories where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.followups where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.conversation_summaries where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.website_chat_message_receipts where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.contact_ai_profiles where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.fan_analysis_reports where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.contact_reply_targets where workspace_id = p_workspace_id and contact_id = v_id)
        into v_before;
    end if;

    update public.conversations set contact_id = p_target_contact_id
      where workspace_id = p_workspace_id and contact_id = v_id;
    update public.conversation_messages set contact_id = p_target_contact_id
      where workspace_id = p_workspace_id and contact_id = v_id;
    update public.memories set contact_id = p_target_contact_id
      where workspace_id = p_workspace_id and contact_id = v_id;
    update public.followups set contact_id = p_target_contact_id
      where workspace_id = p_workspace_id and contact_id = v_id;
    update public.conversation_summaries set contact_id = p_target_contact_id
      where workspace_id = p_workspace_id and contact_id = v_id;
    update public.website_chat_message_receipts set contact_id = p_target_contact_id
      where workspace_id = p_workspace_id and contact_id = v_id;
    if to_regclass('public.website_chat_handoffs') is not null then
      update public.website_chat_handoffs set contact_id = p_target_contact_id
        where workspace_id = p_workspace_id and contact_id = v_id;
    end if;
    if to_regclass('public.communication_analysis_reports') is not null then
      update public.communication_analysis_reports set contact_id = p_target_contact_id
        where workspace_id = p_workspace_id and contact_id = v_id;
    end if;

    -- One profile, one report and one reply target per type and contact: the
    -- target keeps its own, the other stays on the archived source. No deletes.
    v_left := '{}';
    update public.contact_ai_profiles set contact_id = p_target_contact_id
      where workspace_id = p_workspace_id and contact_id = v_id
        and not exists (select 1 from public.contact_ai_profiles kept
          where kept.workspace_id = p_workspace_id and kept.contact_id = p_target_contact_id);
    if exists (select 1 from public.contact_ai_profiles
                where workspace_id = p_workspace_id and contact_id = v_id) then
      v_left := v_left || 'KI-Profil'::text;
    end if;
    update public.fan_analysis_reports set contact_id = p_target_contact_id
      where workspace_id = p_workspace_id and contact_id = v_id
        and not exists (select 1 from public.fan_analysis_reports kept
          where kept.workspace_id = p_workspace_id and kept.contact_id = p_target_contact_id);
    if exists (select 1 from public.fan_analysis_reports
                where workspace_id = p_workspace_id and contact_id = v_id) then
      v_left := v_left || 'Analysebericht'::text;
    end if;
    update public.contact_reply_targets as moving set contact_id = p_target_contact_id
      where moving.workspace_id = p_workspace_id and moving.contact_id = v_id
        and not exists (select 1 from public.contact_reply_targets kept
          where kept.workspace_id = p_workspace_id and kept.contact_id = p_target_contact_id
            and kept.source_type = moving.source_type);
    if exists (select 1 from public.contact_reply_targets
                where workspace_id = p_workspace_id and contact_id = v_id) then
      v_left := v_left || 'Antwortziel'::text;
    end if;

    -- A repeat moves rows only; texts, tags and channel entries are done.
    if v_repeat then
      select (select count(*) from public.conversations where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.conversation_messages where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.memories where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.followups where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.conversation_summaries where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.website_chat_message_receipts where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.contact_ai_profiles where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.fan_analysis_reports where workspace_id = p_workspace_id and contact_id = v_id)
           + (select count(*) from public.contact_reply_targets where workspace_id = p_workspace_id and contact_id = v_id)
        into v_after;
      if v_after < v_before then
        v_merged := v_merged || v_id;
      end if;
      continue;
    end if;

    -- Texts are compared line by line, without the prefixes of earlier merges.
    -- A line that the target already holds is never added again, so merging back
    -- and forth cannot let a text grow.
    v_known := array(
      select btrim(regexp_replace(raw, v_prefix, ''), E' \t\r')
        from unnest(string_to_array(coalesce(v_target.summary, ''), E'\n')) as lines(raw));
    select string_agg(line, E'\n' order by position_no) into v_summary
      from (
        select position_no, rtrim(regexp_replace(raw, v_prefix, ''), E' \t\r') as line
          from unnest(string_to_array(coalesce(v_source.summary, ''), E'\n'))
               with ordinality as lines(raw, position_no)
      ) as own
     where btrim(line) <> '' and not btrim(line) = any (v_known);
    if v_summary is not null then
      v_summary := 'Aus zusammengeführtem Kontakt ' || v_id::text || ': ' || v_summary;
    end if;

    v_known := array(
      select btrim(regexp_replace(raw, v_prefix, ''), E' \t\r')
        from unnest(string_to_array(coalesce(v_target.internal_notes, ''), E'\n')) as lines(raw));
    v_top_fan := coalesce(v_source.is_top_fan, false) and not coalesce(v_target.is_top_fan, false);
    v_new := '{}';
    if not exists (select 1 from unnest(v_known) as known(line)
                    where starts_with(line, 'Kontakt ' || v_id::text || ' (')) then
      v_new := v_new || ('Kontakt ' || v_id::text || ' (' || v_source.display_name || ') wurde in diesen Kontakt zusammengeführt.');
    end if;
    foreach v_line in array array[
      v_phone_note,
      case when nullif(v_source.handle, '') is not null and v_source.handle is distinct from v_target.handle
        then 'Alias aus zusammengeführtem Kontakt: ' || v_source.handle end,
      case when nullif(v_source.source_platform, '') is not null
             and v_source.source_platform is distinct from v_target.source_platform
        then 'Zusätzlicher Quellkanal aus Merge: ' || v_source.source_platform end,
      case when v_top_fan then 'Top-Fan-Markierung aus zusammengeführtem Kontakt übernommen.' end
    ] loop
      if v_line is not null and not btrim(v_line) = any (v_known) then
        v_new := v_new || v_line;
      end if;
    end loop;
    v_known := v_known || v_new;
    select string_agg(line, E'\n' order by position_no) into v_notes
      from (
        select position_no, rtrim(regexp_replace(raw, v_prefix, ''), E' \t\r') as line
          from unnest(string_to_array(coalesce(v_source.internal_notes, ''), E'\n'))
               with ordinality as lines(raw, position_no)
      ) as own
     where btrim(line) <> ''
       and not btrim(line) = any (v_known)
       and btrim(line) !~ v_marker
       and not starts_with(btrim(line), 'Kontakt ' || p_target_contact_id::text || ' (');
    if v_notes is not null then
      v_new := v_new || ('Notizen aus Quelle: ' || v_notes);
    end if;
    if cardinality(v_left) > 0 then
      v_line := 'Am archivierten Kontakt verblieben, weil hier schon vorhanden: ' || array_to_string(v_left, ', ');
      if not v_line = any (v_known) then
        v_new := v_new || v_line;
      end if;
    end if;
    v_block := nullif(array_to_string(v_new, E'\n'), '');

    select coalesce(array_agg(tag order by first_position), '{}') into v_tags
      from (
        select (array_agg(btrim(value) order by position_no))[1] as tag,
               min(position_no) as first_position
          from unnest(coalesce(v_target.tags, '{}') || coalesce(v_source.tags, '{}'))
               with ordinality as listed(value, position_no)
         where btrim(value) <> ''
         group by lower(btrim(value))
      ) as unique_tags;

    update public.contacts
       set tags = v_tags,
           summary = nullif(concat_ws(E'\n\n',
             nullif(btrim(summary, E' \t\r\n'), ''), v_summary), ''),
           internal_notes = concat_ws(E'\n\n',
             nullif(btrim(internal_notes, E' \t\r\n'), ''), v_block),
           is_top_fan = coalesce(is_top_fan, false) or coalesce(v_source.is_top_fan, false),
           handle = coalesce(handle, v_source.handle),
           source_platform = coalesce(source_platform, v_source.source_platform, 'manual')
     where workspace_id = p_workspace_id and id = p_target_contact_id;
    if not found then
      raise exception 'contact_merge_target_update_failed';
    end if;

    -- A further channel keeps its own list entry, unless the picked contact
    -- already is such an entry of this target.
    v_platform := nullif(btrim(v_source.source_platform), '');
    v_target_platform := nullif(btrim(coalesce(v_target.source_platform, v_source.source_platform)), '');
    if v_platform is not null and v_platform is distinct from v_target_platform
       and position(v_channel_mark || p_target_contact_id::text || '.'
                    in coalesce(v_source.internal_notes, '')) = 0 then
      v_channels := v_channels || jsonb_build_object(
        'platform', v_platform, 'handle', v_source.handle,
        'name', v_source.display_name, 'language', v_source.language,
        'status', v_source.status);
    end if;

    -- History has moved away, so there is nothing open left to close here.
    update public.contacts
       set status = 'archived',
           internal_notes = concat_ws(E'\n\n',
             nullif(btrim(internal_notes, E' \t\r\n'), ''),
             v_archived_mark || p_target_contact_id::text || '.')
     where workspace_id = p_workspace_id and id = v_id;
    if not found then
      raise exception 'contact_merge_source_update_failed';
    end if;
    v_merged := v_merged || v_id;
  end loop;

  select * into v_target from public.contacts
    where workspace_id = p_workspace_id and id = p_target_contact_id;
  for v_channel in
    select * from jsonb_to_recordset(v_channels)
      as entry(platform text, handle text, name text, language text, status text)
  loop
    continue when exists (
      select 1 from public.contacts
       where workspace_id = p_workspace_id
         and id <> p_target_contact_id
         and lower(coalesce(status, '')) <> 'archived'
         and source_platform = v_channel.platform
         and display_name = coalesce(nullif(v_target.display_name, ''), v_channel.name)
         and handle is not distinct from coalesce(v_target.handle, v_channel.handle));
    insert into public.contacts (
      workspace_id, display_name, handle, source_platform, language, status,
      tags, internal_notes
    ) values (
      p_workspace_id,
      coalesce(nullif(v_target.display_name, ''), v_channel.name),
      coalesce(v_target.handle, v_channel.handle),
      v_channel.platform,
      coalesce(v_target.language, v_channel.language, 'de'),
      -- The entry must be visible, so it never takes over 'archived'.
      coalesce(nullif(v_target.status, ''), nullif(nullif(v_channel.status, 'archived'), ''), 'new'),
      v_target.tags,
      v_channel_mark || p_target_contact_id::text || '.'
    );
  end loop;

  return jsonb_build_object(
    'result', case when v_repeat and cardinality(v_merged) = 0 then 'already_merged' else 'merged' end,
    'merged', to_jsonb(v_merged));
end;
$function$;

-- A writer that started before or during a merge still carries the old contact
-- id. The lock waits for a running merge; the row then goes where the history
-- went. Definer: the writer may not be allowed to lock the contact itself. It
-- only ever follows the merge marker inside the new row's own Workspace.
create or replace function public.redirect_merged_contact_reference()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $redirect$
declare
  v_contact uuid := new.contact_id;
  v_next uuid;
  v_status text;
  v_notes text;
begin
  for step in 1 .. 10 loop
    select lower(coalesce(status, '')), coalesce(internal_notes, '')
      into v_status, v_notes
      from public.contacts
     where workspace_id = new.workspace_id and id = v_contact
       for key share;
    exit when not found or v_status <> 'archived';
    v_next := substring(v_notes from
      '.*\[Archiviert\] Zusammengeführt in Kontakt ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.')::uuid;
    exit when v_next is null or not exists (
      select 1 from public.contacts
       where workspace_id = new.workspace_id and id = v_next);
    v_contact := v_next;
  end loop;
  new.contact_id := v_contact;
  return new;
end;
$redirect$;

revoke all on function public.redirect_merged_contact_reference()
  from public, anon, authenticated, service_role;

create or replace trigger redirect_merged_contact_reference
  before insert on public.conversations
  for each row execute function public.redirect_merged_contact_reference();
create or replace trigger redirect_merged_contact_reference
  before insert on public.conversation_messages
  for each row execute function public.redirect_merged_contact_reference();
create or replace trigger redirect_merged_contact_reference
  before insert on public.memories
  for each row execute function public.redirect_merged_contact_reference();
create or replace trigger redirect_merged_contact_reference
  before insert on public.followups
  for each row execute function public.redirect_merged_contact_reference();
create or replace trigger redirect_merged_contact_reference
  before insert on public.conversation_summaries
  for each row execute function public.redirect_merged_contact_reference();
create or replace trigger redirect_merged_contact_reference
  before insert on public.website_chat_message_receipts
  for each row execute function public.redirect_merged_contact_reference();

revoke all on function public.merge_workspace_contacts(uuid, uuid, uuid[], boolean, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.merge_workspace_contacts(uuid, uuid, uuid[], boolean, boolean)
  to service_role;

do $postflight$
declare
  merge_function oid := to_regprocedure(
    'public.merge_workspace_contacts(uuid,uuid,uuid[],boolean,boolean)');
  redirect_function oid := to_regprocedure(
    'public.redirect_merged_contact_reference()');
begin
  if not exists (
       select 1 from pg_proc
        where oid = merge_function
          and md5(replace(prosrc, E'\r', '')) = '79473568abf4bc6d8729c5e43d3a0175'
          and not prosecdef
          and proconfig = array['search_path=public, pg_temp']::text[]
     )
     or has_function_privilege('anon', merge_function, 'EXECUTE')
     or has_function_privilege('authenticated', merge_function, 'EXECUTE')
     or not has_function_privilege('service_role', merge_function, 'EXECUTE') then
    raise exception 'contact_merge_function_postflight_failed';
  end if;
  if not exists (
       select 1 from pg_proc
        where oid = redirect_function
          and md5(replace(prosrc, E'\r', '')) = '50a45405c04fbe03fbd16af2792ac928'
          and prosecdef
          and proconfig = array['search_path=public, pg_temp']::text[]
     )
     or (select count(*) from pg_trigger
          where tgfoid = redirect_function and not tgisinternal
            and tgenabled = 'O' and tgtype = 7) <> 6 then
    raise exception 'contact_merge_trigger_postflight_failed';
  end if;
end
$postflight$;

-- PostgREST learns the new function.
notify pgrst, 'reload schema';

commit;

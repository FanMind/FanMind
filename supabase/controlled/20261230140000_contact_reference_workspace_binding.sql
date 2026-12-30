-- Binds contact and conversation references to the same Workspace (and contact).
-- Controlled SQL: never part of a Web deploy or generic db push. Apply only to
-- an explicitly bound, separately approved target.
--
-- The single-column foreign keys are replaced under their old names, so that
-- PostgREST keeps exactly one relationship per table pair (existing embeds such
-- as followups -> contacts stay unambiguous). ON DELETE CASCADE is unchanged.
-- ON UPDATE CASCADE on the conversation reference keeps the contact merge
-- working: moving a conversation moves its messages and website-chat receipts.
--
-- Aborts without any change if a row does not match. It never repairs data.
-- Safe to run again. Rollback: the file with the suffix _rollback.sql.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $migration$
declare
  required text;
  receipts boolean := to_regclass('public.website_chat_message_receipts') is not null;
  target record;
  existing record;
  mismatches bigint;
  report text := '';
begin
  foreach required in array array['contacts','conversations','conversation_messages','memories','followups'] loop
    if to_regclass('public.' || required) is null then
      raise exception 'contact_reference_binding_table_missing: %', required;
    end if;
  end loop;

  -- Same order as the application writes (parent first). The locks also keep
  -- the preflight below valid until commit.
  lock table public.contacts, public.conversations, public.conversation_messages,
    public.memories, public.followups in access exclusive mode;
  if receipts then
    lock table public.website_chat_message_receipts in access exclusive mode;
  end if;

  -- A nullable key column would silently skip a composite foreign key.
  if exists (
    select 1 from pg_attribute a
     where a.attrelid in ('public.conversations'::regclass, 'public.conversation_messages'::regclass,
                          'public.memories'::regclass, 'public.followups'::regclass)
       and a.attname in ('workspace_id', 'contact_id', 'conversation_id')
       and not a.attisdropped and not a.attnotnull
  ) then
    raise exception 'contact_reference_binding_nullable_key_column';
  end if;

  -- Preflight: counts only, no identifiers or content.
  for target in
    select * from (values ('conversations'), ('conversation_messages'), ('memories'), ('followups')) v(child)
  loop
    execute format(
      'select count(*) from public.%I r where not exists (select 1 from public.contacts c where c.id = r.contact_id and c.workspace_id = r.workspace_id)',
      target.child) into mismatches;
    if mismatches > 0 then
      report := report || format(' %s.contact=%s', target.child, mismatches);
    end if;
  end loop;
  select count(*) into mismatches from public.conversation_messages m
   where not exists (select 1 from public.conversations c
     where c.id = m.conversation_id and c.workspace_id = m.workspace_id and c.contact_id = m.contact_id);
  if mismatches > 0 then
    report := report || format(' conversation_messages.conversation=%s', mismatches);
  end if;
  if receipts then
    execute 'select count(*) from public.website_chat_message_receipts r where not exists (select 1 from public.conversations c where c.id = r.conversation_id and c.workspace_id = r.workspace_id and c.contact_id = r.contact_id)'
      into mismatches;
    if mismatches > 0 then
      report := report || format(' website_chat_message_receipts.conversation=%s', mismatches);
    end if;
  end if;
  if report <> '' then
    raise exception 'contact_reference_binding_preflight_mismatch:%', report;
  end if;

  -- Referenced keys. Reuse an existing unique key with exactly these columns
  -- (Meta content and Creator foundation create them); otherwise add one under
  -- a name of our own, so those later scripts do not collide.
  for target in
    select * from (values
      ('contacts', array['id','workspace_id'], 'contacts_contact_ref_binding_unique_idx', 'workspace_id, id'),
      ('conversations', array['contact_id','id','workspace_id'], 'conversations_contact_ref_binding_unique_idx', 'workspace_id, contact_id, id')
    ) v(parent, cols, index_name, column_list)
  loop
    if not exists (
      select 1 from pg_index i
       where i.indrelid = ('public.' || target.parent)::regclass
         and i.indisunique and i.indisvalid and i.indimmediate
         and i.indpred is null and i.indexprs is null
         and (select array_agg(a.attname::text order by a.attname)
                from unnest((i.indkey::int2[])[0:i.indnkeyatts - 1]) k
                join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k) = target.cols
    ) then
      execute format('create unique index %I on public.%I (%s)',
        target.index_name, target.parent, target.column_list);
    end if;
  end loop;

  for target in
    select * from (values
      ('conversations', 'conversations_contact_id_fkey', 'contact_id', 'contacts',
        array['workspace_id','contact_id'], array['workspace_id','id'], 'a'),
      ('conversation_messages', 'conversation_messages_contact_id_fkey', 'contact_id', 'contacts',
        array['workspace_id','contact_id'], array['workspace_id','id'], 'a'),
      ('conversation_messages', 'conversation_messages_conversation_id_fkey', 'conversation_id', 'conversations',
        array['workspace_id','contact_id','conversation_id'], array['workspace_id','contact_id','id'], 'c'),
      ('memories', 'memories_contact_id_fkey', 'contact_id', 'contacts',
        array['workspace_id','contact_id'], array['workspace_id','id'], 'a'),
      ('followups', 'followups_contact_id_fkey', 'contact_id', 'contacts',
        array['workspace_id','contact_id'], array['workspace_id','id'], 'a'),
      ('website_chat_message_receipts', 'website_chat_message_receipts_conversation_id_fkey', 'conversation_id', 'conversations',
        array['workspace_id','contact_id','conversation_id'], array['workspace_id','contact_id','id'], 'c')
    ) v(child, constraint_name, key_column, parent, child_columns, parent_columns, on_update)
  loop
    continue when target.child = 'website_chat_message_receipts' and not receipts;

    -- Already in the wanted shape: nothing to do.
    continue when exists (
      select 1 from pg_constraint k
       where k.conrelid = ('public.' || target.child)::regclass
         and k.conname = target.constraint_name and k.contype = 'f' and k.convalidated
         and k.confrelid = ('public.' || target.parent)::regclass
         and k.confdeltype = 'c' and k.confupdtype = target.on_update::"char" and k.confmatchtype = 's'
         and (select array_agg(a.attname::text order by u.ord) from unnest(k.conkey) with ordinality u(num, ord)
                join pg_attribute a on a.attrelid = k.conrelid and a.attnum = u.num) = target.child_columns
         and (select array_agg(a.attname::text order by u.ord) from unnest(k.confkey) with ordinality u(num, ord)
                join pg_attribute a on a.attrelid = k.confrelid and a.attnum = u.num) = target.parent_columns
    );

    -- Replace exactly the known single-column cascade key; anything else is drift.
    select k.conname, k.confdeltype, k.confupdtype into existing
      from pg_constraint k
     where k.conrelid = ('public.' || target.child)::regclass
       and k.contype = 'f'
       and k.confrelid = ('public.' || target.parent)::regclass
       and k.conkey = array[(select a.attnum from pg_attribute a
             where a.attrelid = k.conrelid and a.attname = target.key_column)];
    if not found or existing.conname <> target.constraint_name
       or existing.confdeltype <> 'c' or existing.confupdtype <> 'a' then
      raise exception 'contact_reference_binding_unexpected_foreign_key: %.%', target.child, target.key_column;
    end if;

    execute format(
      'alter table public.%I drop constraint %I, add constraint %I foreign key (%s) references public.%I (%s) on delete cascade%s',
      target.child, target.constraint_name, target.constraint_name,
      array_to_string(target.child_columns, ', '), target.parent,
      array_to_string(target.parent_columns, ', '),
      case target.on_update when 'c' then ' on update cascade' else '' end);
  end loop;
end
$migration$;

notify pgrst, 'reload schema';
commit;

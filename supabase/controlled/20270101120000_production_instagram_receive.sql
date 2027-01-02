-- CONTROLLED / UNAPPLIED. Never run from a Web deploy or `supabase db push`.
-- Production only (drqkpdvtbbrrdwmtrodz). Applying needs the Owner's approval.
--
-- One addition for the older Production schema before Instagram receives
-- messages automatically:
--   1. two cursor columns on social_connections. Without them the first import
--      and the fetch button fail.
--   2. one unique index per external message and comment id. Without them a
--      webhook and an import running together can store one message twice.
--   3. one unique index per connected external account. Without it two
--      Workspaces connecting at the same moment can both keep the account.
--   4. unique (id, workspace_id) on social_connections and conversations. The
--      receipt does not need them; 20261231130000_meta_reply_send_requests.sql
--      does, and can then be applied unchanged.
-- No table, function, policy, data change or deletion. The catch-up queue is
-- not part of it: FANMIND_META_CATCHUP_QUEUE_ENABLED must stay off.
--
-- Run as postgres, in one session:
--   set fanmind.target_project_ref = 'drqkpdvtbbrrdwmtrodz';
--   <this file>
-- The setting is the operator's statement of the target; the database cannot
-- know its own project. Any failed check aborts without a change. Safe to run
-- again. Rollback: 20270101120000_production_instagram_receive_rollback.sql
-- Read committed, so that the count sees every row written before the lock.
begin isolation level read committed;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, pg_temp;

-- No write between the duplicate count and the index build: a late duplicate
-- would fail the build with an id in the error text. Reading stays possible.
do $lock$
declare
  required text;
begin
  if current_setting('fanmind.target_project_ref', true) is distinct from 'drqkpdvtbbrrdwmtrodz' then
    raise exception 'instagram_receive_target_not_confirmed';
  end if;
  foreach required in array array['social_connections', 'conversations', 'conversation_messages'] loop
    if to_regclass('public.' || required) is null then
      raise exception 'instagram_receive_table_missing: %', required;
    end if;
  end loop;
  lock table public.social_connections, public.conversations, public.conversation_messages
    in share row exclusive mode;
end
$lock$;

do $precheck$
declare
  required text;
  client text;
  duplicates bigint;
begin
  foreach required in array array['social_connections', 'conversations', 'conversation_messages'] loop
    if not (select relrowsecurity from pg_class where oid = ('public.' || required)::regclass) then
      raise exception 'instagram_receive_rls_disabled: %', required;
    end if;
  end loop;
  -- Deleting a contact through this function fails without its queue table.
  if to_regprocedure('public.delete_contact_with_meta_catchup(uuid,uuid)') is not null
     and to_regclass('public.meta_conversation_catchup_jobs') is null then
    raise exception 'instagram_receive_contact_delete_function_without_queue';
  end if;

  -- A connection row holds the access token and decides which Workspace gets
  -- the messages. Signed-in or anonymous clients must neither write rows nor
  -- read the token. A grant counts only together with a policy that lets it act.
  foreach client in array array['anon', 'authenticated'] loop
    if exists (
      select 1 from (values ('INSERT', 'a'), ('UPDATE', 'w'), ('DELETE', 'd')) as w(privilege, command)
       where (has_table_privilege(client, 'public.social_connections', w.privilege)
              or (w.privilege <> 'DELETE'
                  and has_any_column_privilege(client, 'public.social_connections', w.privilege)))
         and exists (select 1 from pg_policy p
                      where p.polrelid = 'public.social_connections'::regclass and p.polpermissive
                        and p.polcmd::text in (w.command, '*'))
    ) then
      raise exception 'instagram_receive_client_can_write_connections: %', client;
    end if;
    if has_column_privilege(client, 'public.social_connections', 'page_access_token_encrypted', 'SELECT')
       and exists (select 1 from pg_policy p
                    where p.polrelid = 'public.social_connections'::regclass and p.polpermissive
                      and p.polcmd::text in ('r', '*')) then
      raise exception 'instagram_receive_client_can_read_token: %', client;
    end if;
  end loop;

  -- Counts only, no identifiers or content. Nothing is repaired here.
  select count(*) into duplicates from (
    select 1 from public.social_connections
     where status = 'connected' and external_account_id is not null
     group by platform, external_account_id having count(*) > 1) d;
  if duplicates > 0 then
    raise exception 'instagram_receive_duplicate_active_account: %', duplicates;
  end if;
  select count(*) into duplicates from (
    select 1 from public.conversation_messages
     where source_platform in ('facebook', 'instagram') and external_message_id is not null
     group by workspace_id, source_platform, external_message_id having count(*) > 1) d;
  if duplicates > 0 then
    raise exception 'instagram_receive_duplicate_message_id: %', duplicates;
  end if;
  select count(*) into duplicates from (
    select 1 from public.conversation_messages
     where source_platform in ('facebook', 'instagram') and external_comment_id is not null
     group by workspace_id, source_platform, external_comment_id having count(*) > 1) d;
  if duplicates > 0 then
    raise exception 'instagram_receive_duplicate_comment_id: %', duplicates;
  end if;
end
$precheck$;

-- Only what this file creates gets the marker; the rollback removes only that.
do $change$
declare
  marker constant text := 'fanmind:20270101120000_production_instagram_receive';
  item record;
begin
  for item in
    select * from (values
      ('messenger_sync_continuation_after', 'text'),
      ('messenger_sync_continuation_started_at', 'timestamptz')) v(name, type)
  loop
    if not exists (select 1 from pg_attribute
                    where attrelid = 'public.social_connections'::regclass
                      and attname = item.name and not attisdropped) then
      execute format('alter table public.social_connections add column %I %s', item.name, item.type);
      execute format('comment on column public.social_connections.%I is %L', item.name, marker);
    end if;
  end loop;

  -- A column that already existed must have the intended type.
  for item in
    select * from (values
      ('messenger_sync_continuation_after', 'text'),
      ('messenger_sync_continuation_started_at', 'timestamp with time zone')) v(name, type)
  loop
    if not exists (select 1 from pg_attribute
                    where attrelid = 'public.social_connections'::regclass
                      and attname = item.name and not attisdropped
                      and format_type(atttypid, atttypmod) = item.type and not attnotnull) then
      raise exception 'instagram_receive_column_contract: %', item.name;
    end if;
  end loop;

  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.social_connections'::regclass
                    and conname = 'social_connections_messenger_sync_continuation_check') then
    -- Same definition as migration 20260811220000.
    alter table public.social_connections
      add constraint social_connections_messenger_sync_continuation_check
      check (
        (messenger_sync_continuation_after is null and messenger_sync_continuation_started_at is null)
        or (messenger_sync_continuation_after is not null
            and messenger_sync_continuation_started_at is not null
            and length(messenger_sync_continuation_after) between 1 and 2048
            and messenger_sync_continuation_after ~ '^[A-Za-z0-9._~+/=-]+$')
      );
    execute format('comment on constraint social_connections_messenger_sync_continuation_check on public.social_connections is %L', marker);
  end if;

  -- Names and definitions of migrations 20260803120000 and 20260806160000, so
  -- those stay no-ops here if they are ever applied.
  for item in
    select * from (values
      ('social_connections_active_external_account_unique_idx', 'social_connections',
       'platform, external_account_id',
       $p$ where status = 'connected' and external_account_id is not null$p$),
      ('conversation_messages_meta_external_message_unique_idx', 'conversation_messages',
       'workspace_id, source_platform, external_message_id',
       $p$ where source_platform in ('facebook', 'instagram') and external_message_id is not null$p$),
      ('conversation_messages_meta_external_comment_unique_idx', 'conversation_messages',
       'workspace_id, source_platform, external_comment_id',
       $p$ where source_platform in ('facebook', 'instagram') and external_comment_id is not null$p$),
      ('social_connections_id_workspace_unique_idx', 'social_connections', 'id, workspace_id', ''),
      ('conversations_id_workspace_unique_idx', 'conversations', 'id, workspace_id', '')
    ) v(name, tbl, columns, predicate)
  loop
    if to_regclass('public.' || item.name) is null then
      execute format('create unique index %I on public.%I (%s)%s',
        item.name, item.tbl, item.columns, item.predicate);
      execute format('comment on index public.%I is %L', item.name, marker);
    end if;
  end loop;
end
$change$;

-- Server-only cursor, as in migration 20260811220000.
revoke select (messenger_sync_continuation_after, messenger_sync_continuation_started_at),
       insert (messenger_sync_continuation_after, messenger_sync_continuation_started_at),
       update (messenger_sync_continuation_after, messenger_sync_continuation_started_at),
       references (messenger_sync_continuation_after, messenger_sync_continuation_started_at)
  on table public.social_connections from public, anon, authenticated;

do $postcheck$
declare
  item record;
  privilege text;
  column_name text;
begin
  -- A constraint or index that already carried one of the names must be the
  -- intended one, with the complete definition.
  if not exists (
    select 1 from pg_constraint k
     where k.conrelid = 'public.social_connections'::regclass
       and k.conname = 'social_connections_messenger_sync_continuation_check'
       and k.contype = 'c' and k.convalidated
       and pg_get_constraintdef(k.oid) = $def$CHECK ((((messenger_sync_continuation_after IS NULL) AND (messenger_sync_continuation_started_at IS NULL)) OR ((messenger_sync_continuation_after IS NOT NULL) AND (messenger_sync_continuation_started_at IS NOT NULL) AND ((length(messenger_sync_continuation_after) >= 1) AND (length(messenger_sync_continuation_after) <= 2048)) AND (messenger_sync_continuation_after ~ '^[A-Za-z0-9._~+/=-]+$'::text))))$def$
  ) then
    raise exception 'instagram_receive_constraint_contract';
  end if;
  for item in
    select * from (values
      ('social_connections_active_external_account_unique_idx', 'social_connections',
       array['platform', 'external_account_id'],
       $p$((status = 'connected'::text) AND (external_account_id IS NOT NULL))$p$),
      ('conversation_messages_meta_external_message_unique_idx', 'conversation_messages',
       array['workspace_id', 'source_platform', 'external_message_id'],
       $p$((source_platform = ANY (ARRAY['facebook'::text, 'instagram'::text])) AND (external_message_id IS NOT NULL))$p$),
      ('conversation_messages_meta_external_comment_unique_idx', 'conversation_messages',
       array['workspace_id', 'source_platform', 'external_comment_id'],
       $p$((source_platform = ANY (ARRAY['facebook'::text, 'instagram'::text])) AND (external_comment_id IS NOT NULL))$p$),
      ('social_connections_id_workspace_unique_idx', 'social_connections', array['id', 'workspace_id'], null),
      ('conversations_id_workspace_unique_idx', 'conversations', array['id', 'workspace_id'], null)
    ) v(name, tbl, columns, predicate)
  loop
    if not exists (
      select 1 from pg_index i
       where i.indexrelid = to_regclass('public.' || item.name)
         and i.indrelid = ('public.' || item.tbl)::regclass
         and i.indisunique and i.indisvalid and i.indimmediate and i.indexprs is null
         and pg_get_expr(i.indpred, i.indrelid) is not distinct from item.predicate
         and (select array_agg(a.attname::text order by k.ord)
                from unnest(i.indkey::int2[]) with ordinality k(num, ord)
                join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.num) = item.columns
    ) then
      raise exception 'instagram_receive_index_contract: %', item.name;
    end if;
  end loop;

  foreach privilege in array array['SELECT', 'INSERT', 'UPDATE'] loop
    foreach column_name in array array['messenger_sync_continuation_after', 'messenger_sync_continuation_started_at'] loop
      if not has_column_privilege('service_role', 'public.social_connections', column_name, privilege) then
        raise exception 'instagram_receive_service_role_privilege: % %', column_name, privilege;
      end if;
    end loop;
    if not has_table_privilege('service_role', 'public.conversation_messages', privilege)
       or not has_table_privilege('service_role', 'public.conversations', privilege) then
      raise exception 'instagram_receive_service_role_privilege: %', privilege;
    end if;
  end loop;
end
$postcheck$;

notify pgrst, 'reload schema';
commit;

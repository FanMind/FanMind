-- CONTROLLED / UNAPPLIED. Way back for 20270101120000_production_instagram_receive.sql.
-- Applying needs the Owner's approval. Switch Instagram off first
-- (disable-instagram): without the columns the import and the fetch button fail,
-- without the indexes a message can be stored twice.
-- Removes only what that file created (marked objects). No message, contact or
-- connection is touched; only the paging position of a running fetch is lost.
-- After 20261231130000_meta_reply_send_requests.sql, roll that one back first.
--   set fanmind.target_project_ref = 'drqkpdvtbbrrdwmtrodz';
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local search_path = pg_catalog, pg_temp;

do $rollback$
declare
  marker constant text := 'fanmind:20270101120000_production_instagram_receive';
  name text;
  position smallint;
begin
  if current_setting('fanmind.target_project_ref', true) is distinct from 'drqkpdvtbbrrdwmtrodz' then
    raise exception 'instagram_receive_target_not_confirmed';
  end if;
  if to_regclass('public.meta_reply_send_requests') is not null then
    raise exception 'instagram_receive_rollback_reply_log_first';
  end if;

  foreach name in array array[
    'social_connections_active_external_account_unique_idx',
    'conversation_messages_meta_external_message_unique_idx',
    'conversation_messages_meta_external_comment_unique_idx',
    'social_connections_id_workspace_unique_idx',
    'conversations_id_workspace_unique_idx'
  ] loop
    if obj_description(to_regclass('public.' || name), 'pg_class') = marker then
      execute format('drop index public.%I', name);
    end if;
  end loop;

  -- A check constraint over two columns blocks dropping either, so it goes first.
  if exists (select 1 from pg_constraint k
              where k.conrelid = 'public.social_connections'::regclass
                and k.conname = 'social_connections_messenger_sync_continuation_check'
                and obj_description(k.oid, 'pg_constraint') = marker) then
    alter table public.social_connections
      drop constraint social_connections_messenger_sync_continuation_check;
  end if;

  foreach name in array array['messenger_sync_continuation_after', 'messenger_sync_continuation_started_at'] loop
    select attnum into position from pg_attribute
     where attrelid = 'public.social_connections'::regclass and attname = name and not attisdropped;
    if found and col_description('public.social_connections'::regclass, position) = marker then
      execute format('alter table public.social_connections drop column %I', name);
    end if;
  end loop;
end
$rollback$;

notify pgrst, 'reload schema';
commit;

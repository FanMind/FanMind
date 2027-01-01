-- Unique indexes that Facebook and Instagram need before customer accounts.
-- Same definitions as in 20260803120000, for a database without that migration.
-- Controlled migration: never applied by the normal application deploy path.
-- Adds indexes only. No row, column, policy or permission is changed.
-- Prerequisite of 20261231130000_meta_reply_send_requests.sql.
-- Rollback: 20270101230000_meta_customer_channel_indexes_rollback.sql

begin;

set local lock_timeout = '5s';

do $preflight$
begin
  if exists (
    select 1
    from public.social_connections
    where status = 'connected' and external_account_id is not null
    group by platform, external_account_id
    having count(*) > 1
  ) then
    raise exception 'meta_account_bound_twice';
  end if;
end;
$preflight$;

-- One external account belongs to one Workspace, also with two parallel logins.
create unique index if not exists social_connections_active_external_account_unique_idx
  on public.social_connections (platform, external_account_id)
  where status = 'connected' and external_account_id is not null;
create unique index if not exists social_connections_id_workspace_unique_idx
  on public.social_connections (id, workspace_id);
create unique index if not exists conversations_id_workspace_unique_idx
  on public.conversations (id, workspace_id);

commit;

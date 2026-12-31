-- Rollback for 20261228220000_account_workspace_provisioning.sql.
-- Drops the two functions only. No table, Workspace, membership, profile or
-- other customer row is changed or deleted. Safe to run again.
-- Consequences: /workspace/setup can no longer create a Workspace. Workspaces
-- created so far stay (test_access_flags = {"account_workspace":true}); the
-- Admin CRM grant cannot take one of them over until the migration is applied
-- again. The backup contract accepts the state without both functions.
-- No cascade: a later object that depends on a function stops this script.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

drop function if exists public.ensure_current_user_account_workspace(text);
drop function if exists public.prepare_account_workspace_for_admin_crm(uuid);

do $rollback$
begin
  if exists (select 1 from pg_catalog.pg_proc
              where pronamespace = 'public'::regnamespace
                and proname in ('ensure_current_user_account_workspace', 'prepare_account_workspace_for_admin_crm')) then
    raise exception 'account_workspace_rollback_unexpected_overload';
  end if;
end
$rollback$;

notify pgrst, 'reload schema';
commit;

-- Rollback of 20261230220000_admin_crm_access_staging.sql (Staging only).
-- Without the boundary a blocked or expired free account could read its
-- Workspace again, so the rollback refuses while any such grant exists.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $rollback$
declare
  target regclass;
begin
  -- Production carries the original migration, whose boundary also covers
  -- tables outside this variant.
  if (select count(*) from pg_catalog.pg_policy where polname = 'admin_crm_entitlement_boundary') <> 20
     or exists (select 1 from pg_catalog.pg_policy
                 where polname = 'admin_crm_entitlement_boundary'
                   and polrelid = to_regclass('public.account_deletion_requests')) then
    raise exception 'admin_crm_staging_rollback_state_invalid';
  end if;
  lock table public.workspaces in share row exclusive mode;
  if exists (select 1 from public.workspaces where test_access_flags ? 'admin_crm_access') then
    raise exception 'admin_crm_staging_rollback_grant_exists';
  end if;
  for target in select polrelid::regclass from pg_catalog.pg_policy
                 where polname = 'admin_crm_entitlement_boundary' loop
    execute format('drop policy admin_crm_entitlement_boundary on %s', target);
  end loop;
end
$rollback$;

drop function public.admin_set_registered_user_crm_access(uuid, uuid, text, text, timestamptz);
drop function public.current_admin_crm_access_state();
drop function public.admin_crm_read_allowed(uuid);

commit;

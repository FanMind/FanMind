-- Read-only postcheck for 20261228220000_account_workspace_provisioning.sql.
-- One SELECT, no change. Run as postgres after the migration.
-- Every row must read OK or INFO. Any STOPP: run the rollback or fix before the
-- next database backup; a drifted function stops the backup.
with expected(name, arguments, result_type, executors, body_sha256) as (
  values
    ('ensure_current_user_account_workspace', 'p_workspace_name text',
     'TABLE(workspace_id uuid, created boolean)', array['authenticated', 'postgres'],
     array['e58b97079cceb08e9c2006797aaaf4577548cfeb2f4678418530516a254950c8',
           '27355648fecdf76d0695252b4e432091070d7e2a95d9fb7067245e8cf0f7822b']),
    ('prepare_account_workspace_for_admin_crm', 'p_target_user_id uuid',
     'boolean', array['postgres', 'service_role'],
     array['c1fd8db7865ab2e080ed43f0df9af492cb7989fb4d7d09da6286c8812a3695c4',
           '082dd300d41e3cba126a59fe8e574be3e37ac003e9ee968ba24272acb548af36'])
),
actual as (
  select e.*, p.oid, p.prosecdef, p.proconfig,
    pg_catalog.pg_get_userbyid(p.proowner) as owner,
    pg_catalog.pg_get_function_result(p.oid) as actual_result_type,
    pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex') as actual_body_sha256,
    (select pg_catalog.array_agg(
       case when a.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end
       order by (case when a.grantee = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)::text end) collate "C")
       from pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f'::"char", p.proowner))) a
    ) as actual_executors,
    exists (
      select 1 from pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f'::"char", p.proowner))) a
      where a.privilege_type <> 'EXECUTE' or a.is_grantable or a.grantor <> p.proowner
    ) as foreign_grant
  from expected e
  left join pg_catalog.pg_proc p
    on p.pronamespace = 'public'::regnamespace and p.proname = e.name
   and pg_catalog.pg_get_function_identity_arguments(p.oid) = e.arguments
),
checks(check_name, detail, ok) as (
  select name || ':exists', arguments, oid is not null from actual
  union all select name || ':security_definer', coalesce(prosecdef::text, '-'), prosecdef from actual
  union all select name || ':owner', coalesce(owner, '-'), owner = 'postgres' from actual
  union all select name || ':empty_search_path', coalesce(proconfig::text, '-'),
    proconfig = array['search_path=""'] from actual
  union all select name || ':result_type', coalesce(actual_result_type, '-'), actual_result_type = result_type from actual
  union all select name || ':execute_rights', coalesce(actual_executors::text, '-'),
    actual_executors = executors and not foreign_grant from actual
  union all select name || ':reviewed_body', coalesce(actual_body_sha256, '-'),
    actual_body_sha256 = any (body_sha256) from actual
  union all
  select 'no_overload', count(*)::text, count(*) = 2
  from pg_catalog.pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('ensure_current_user_account_workspace', 'prepare_account_workspace_for_admin_crm')
)
select check_name, case when ok is true then 'OK' else 'STOPP' end as result, detail from checks
union all
select 'public_security_definer_functions_after', 'INFO', count(*)::text
from pg_catalog.pg_proc p
where p.pronamespace = 'public'::regnamespace and p.prosecdef
order by 1;

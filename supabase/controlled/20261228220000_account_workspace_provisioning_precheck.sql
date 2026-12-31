-- Read-only precheck for 20261228220000_account_workspace_provisioning.sql.
-- One SELECT, no change. Run as postgres before the migration.
-- Every row must read OK or INFO. Any STOPP: do not apply.
-- Not checkable here: the backup worker must already run the authorization
-- contract that knows both functions (compare its SHA-256 on the server),
-- otherwise the next database backup fails.
with required_columns(table_name, column_name) as (
  values
    ('public.workspaces', 'id'), ('public.workspaces', 'name'), ('public.workspaces', 'owner_user_id'),
    ('public.workspaces', 'plan_id'), ('public.workspaces', 'commercial_option'),
    ('public.workspaces', 'setup_fee_cents'), ('public.workspaces', 'monthly_fee_cents'),
    ('public.workspaces', 'commitment_months'), ('public.workspaces', 'billing_status'),
    ('public.workspaces', 'billing_provider'), ('public.workspaces', 'payment_collection_method'),
    ('public.workspaces', 'billing_manual_override'), ('public.workspaces', 'workspace_access_mode'),
    ('public.workspaces', 'test_access_flags'), ('public.workspaces', 'billing_updated_at'),
    ('public.workspaces', 'billing_updated_by_user_id'), ('public.workspaces', 'billing_suspended_at'),
    ('public.workspaces', 'billing_suspended_reason'), ('public.workspaces', 'stripe_customer_id'),
    ('public.workspaces', 'stripe_subscription_id'), ('public.workspaces', 'stripe_checkout_session_id'),
    ('public.workspaces', 'stripe_payment_intent_id'), ('public.workspaces', 'stripe_mandate_id'),
    ('public.workspaces', 'last_invoice_id'), ('public.workspaces', 'created_at'),
    ('public.workspace_members', 'workspace_id'), ('public.workspace_members', 'user_id'),
    ('public.workspace_members', 'role'),
    ('public.profiles', 'id'), ('public.profiles', 'email'),
    ('auth.users', 'id'), ('auth.users', 'email'), ('auth.users', 'email_confirmed_at'),
    ('auth.users', 'deleted_at'), ('auth.users', 'raw_user_meta_data')
),
written_values(column_name, value) as (
  values
    ('plan_id', 'pilot'), ('plan_id', 'starter'),
    ('commercial_option', 'pilot_only'), ('commercial_option', 'starter_paid_setup'),
    ('billing_status', 'pending_payment_setup'), ('billing_status', 'manual_suspended'),
    ('billing_provider', 'stripe'), ('billing_provider', 'manual'),
    ('payment_collection_method', 'none'), ('workspace_access_mode', 'active')
),
inserted_columns(table_name, column_name) as (
  select table_name, column_name from required_columns
   where (table_name = 'public.workspaces' and column_name in (
            'name', 'owner_user_id', 'plan_id', 'commercial_option', 'setup_fee_cents', 'monthly_fee_cents',
            'commitment_months', 'billing_status', 'billing_provider', 'payment_collection_method',
            'billing_manual_override', 'workspace_access_mode', 'test_access_flags',
            'billing_updated_at', 'billing_updated_by_user_id'))
      or (table_name = 'public.workspace_members' and column_name in ('workspace_id', 'user_id', 'role'))
      or (table_name = 'public.profiles' and column_name in ('id', 'email'))
),
checks(check_name, detail, ok) as (
  select 'role_is_postgres', current_user::text, current_user = 'postgres'
  union all
  select 'server_is_postgresql_17', current_setting('server_version'),
    current_setting('server_version_num')::integer between 170000 and 179999
  union all
  select 'required_columns_present',
    coalesce(string_agg(r.table_name || '.' || r.column_name, ', ' order by 1) filter (where a.attname is null), 'all'),
    count(*) filter (where a.attname is null) = 0
  from required_columns r
  left join pg_catalog.pg_attribute a
    on a.attrelid = to_regclass(r.table_name) and a.attname = r.column_name and not a.attisdropped
  union all
  select 'functions_not_present',
    coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none'), count(*) = 0
  from pg_catalog.pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('ensure_current_user_account_workspace', 'prepare_account_workspace_for_admin_crm')
  union all
  select 'auth_functions_present', 'auth.uid(), auth.role()',
    to_regprocedure('auth.uid()') is not null and to_regprocedure('auth.role()') is not null
  union all
  select 'application_roles_present', 'anon, authenticated, service_role',
    (select count(*) from pg_catalog.pg_roles where rolname in ('anon', 'authenticated', 'service_role')) = 3
  union all
  -- A member who may create Workspaces or change these columns could give the
  -- own account a paid or unblocked state.
  select 'authenticated_cannot_create_or_unlock_workspaces',
    coalesce(string_agg(w.privilege, ', ' order by w.privilege), 'none'), count(*) = 0
  from (
    select 'INSERT' as privilege
     where has_any_column_privilege('authenticated', 'public.workspaces', 'INSERT')
    union all
    select 'UPDATE(' || a.attname || ')'
      from pg_catalog.pg_attribute a
     where a.attrelid = to_regclass('public.workspaces') and not a.attisdropped
       and a.attname in ('billing_status', 'plan_id', 'test_access_flags', 'owner_user_id')
       and has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')
  ) w
  union all
  select 'check_constraints_allow_written_values',
    coalesce(string_agg(distinct w.column_name || '=' || w.value || ' not in ' || c.conname, ', '), 'all'),
    count(c.conname) = 0
  from written_values w
  join pg_catalog.pg_attribute a
    on a.attrelid = to_regclass('public.workspaces') and a.attname = w.column_name and not a.attisdropped
  left join pg_catalog.pg_constraint c
    on c.conrelid = a.attrelid and c.contype = 'c' and a.attnum = any (c.conkey)
   and position(quote_literal(w.value) in pg_catalog.pg_get_constraintdef(c.oid)) = 0
  union all
  select 'no_further_mandatory_columns',
    coalesce(string_agg(t.table_name || '.' || a.attname, ', ' order by 1), 'none'), count(*) = 0
  from (values ('public.workspaces'), ('public.workspace_members'), ('public.profiles')) t(table_name)
  join pg_catalog.pg_attribute a
    on a.attrelid = to_regclass(t.table_name) and a.attnum > 0 and not a.attisdropped
   and a.attnotnull and not a.atthasdef and a.attidentity = '' and a.attgenerated = ''
  where not exists (select 1 from inserted_columns i
                     where i.table_name = t.table_name and i.column_name = a.attname)
  union all
  select 'profiles_id_is_unique', 'needed by on conflict (id)',
    exists (
      select 1 from pg_catalog.pg_index i
      join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
      where i.indrelid = to_regclass('public.profiles') and i.indisunique and i.indimmediate
        and i.indpred is null and i.indnkeyatts = 1 and a.attname = 'id')
  union all
  select 'owner_not_blocked_by_row_level_security',
    coalesce(string_agg(c.relname || ':force_rls', ', '), 'none'), count(*) = 0
  from pg_catalog.pg_class c
  where c.oid in (to_regclass('public.workspaces'), to_regclass('public.workspace_members'), to_regclass('public.profiles'))
    and c.relforcerowsecurity
    and not (select rolbypassrls or rolsuper from pg_catalog.pg_roles where rolname = 'postgres')
)
select check_name, case when ok is true then 'OK' else 'STOPP' end as result, detail from checks
union all
select 'admin_crm_grant_function', 'INFO',
  case when to_regprocedure('public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz)') is null
       then 'missing: the Admin handover path is not usable' else 'present' end
union all
select 'public_security_definer_functions_before', 'INFO', count(*)::text
from pg_catalog.pg_proc p
where p.pronamespace = 'public'::regnamespace and p.prosecdef;

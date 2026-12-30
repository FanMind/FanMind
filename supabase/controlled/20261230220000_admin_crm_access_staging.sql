-- Staging-only variant of 20260915221500_admin_crm_access.sql.
--
-- The migration puts its restrictive policy on every public table with a
-- workspace_id and row level security. Staging has many later server-only,
-- Creator, Social, Stripe, WhatsApp and ChatAdmin tables whose own reviewed
-- postflights require an exact policy set. This variant installs the same three
-- functions unchanged and limits the policy to workspaces and the CRM tables a
-- browser session can read. Tables without browser write privileges receive a
-- SELECT policy, which the Meta content postflight permits.
--
-- Never apply to Production: it already has the original migration, and the
-- preflight below stops there. A normal deploy never applies this file.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
declare
  target text;
begin
  if to_regprocedure('public.admin_crm_read_allowed(uuid)') is not null
     or to_regprocedure('public.current_admin_crm_access_state()') is not null
     or exists (select 1 from pg_catalog.pg_proc
                 where pronamespace = 'public'::regnamespace and proname = 'admin_set_registered_user_crm_access')
     or exists (select 1 from pg_catalog.pg_policy where polname = 'admin_crm_entitlement_boundary') then
    raise exception 'admin_crm_staging_already_or_partially_installed';
  end if;
  if to_regprocedure('public.prepare_account_workspace_for_admin_crm(uuid)') is null then
    raise exception 'admin_crm_staging_account_workspace_missing';
  end if;
  if exists (select 1 from public.workspaces where test_access_flags ? 'admin_crm_access') then
    raise exception 'admin_crm_staging_unexpected_grant';
  end if;
  foreach target in array array[
    'workspaces',
    'ai_usage_events',
    'communication_analysis_reports',
    'contact_ai_profiles',
    'contact_reply_targets',
    'contacts',
    'content_metric_snapshots',
    'content_sources',
    'conversation_messages',
    'conversation_summaries',
    'conversations',
    'fan_analysis_reports',
    'followups',
    'memories',
    'meta_webhook_events',
    'social_connections',
    'workspace_ai_prompt_settings',
    'workspace_analysis_settings',
    'workspace_members',
    'workspace_voice_profiles'
  ] loop
    if not exists (select 1 from pg_catalog.pg_class
                    where oid = to_regclass('public.' || target) and relkind = 'r' and relrowsecurity) then
      raise exception 'admin_crm_staging_table_invalid';
    end if;
  end loop;
  -- A SELECT policy is only a complete boundary while browsers cannot write.
  foreach target in array array[
    'communication_analysis_reports',
    'contact_ai_profiles',
    'content_metric_snapshots',
    'content_sources',
    'fan_analysis_reports',
    'social_connections',
    'workspace_ai_prompt_settings',
    'workspace_analysis_settings',
    'workspace_voice_profiles'
  ] loop
    if has_table_privilege('authenticated', 'public.' || target, 'INSERT,UPDATE,DELETE')
       or has_any_column_privilege('authenticated', 'public.' || target, 'INSERT,UPDATE') then
      raise exception 'admin_crm_staging_read_only_table_writable';
    end if;
  end loop;
end
$preflight$;

create or replace function public.admin_crm_read_allowed(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
set row_security = off
as $function$
  select coalesce((
    select case
      when coalesce(workspace.test_access_flags ->> 'admin_crm_access', 'false') <> 'true'
        then true
      else
        workspace.workspace_access_mode = 'active'
        and workspace.billing_status not in ('manual_suspended', 'suspended')
        and (
          (
            workspace.billing_manual_override is true
            and coalesce(workspace.test_access_flags ->> 'no_expiry', 'false') = 'true'
          )
          or (
            coalesce(workspace.test_access_flags ->> 'temporary_processing_access', 'false') = 'true'
            and nullif(workspace.test_access_flags ->> 'temporary_processing_access_expires_at', '')::timestamptz > statement_timestamp()
          )
        )
    end
      from public.workspaces as workspace
     where workspace.id = p_workspace_id
  ), false)
$function$;

revoke all on function public.admin_crm_read_allowed(uuid)
  from public, anon;
grant execute on function public.admin_crm_read_allowed(uuid)
  to authenticated, service_role;

do $policies$
declare
  target text;
begin
  foreach target in array array[
    'ai_usage_events',
    'contact_reply_targets',
    'contacts',
    'conversation_messages',
    'conversation_summaries',
    'conversations',
    'followups',
    'memories',
    'meta_webhook_events',
    'workspace_members'
  ] loop
    execute format(
      'create policy admin_crm_entitlement_boundary on public.%I as restrictive for all to authenticated using (public.admin_crm_read_allowed(workspace_id)) with check (public.admin_crm_read_allowed(workspace_id))',
      target
    );
  end loop;
  foreach target in array array[
    'communication_analysis_reports',
    'contact_ai_profiles',
    'content_metric_snapshots',
    'content_sources',
    'fan_analysis_reports',
    'social_connections',
    'workspace_ai_prompt_settings',
    'workspace_analysis_settings',
    'workspace_voice_profiles'
  ] loop
    execute format(
      'create policy admin_crm_entitlement_boundary on public.%I as restrictive for select to authenticated using (public.admin_crm_read_allowed(workspace_id))',
      target
    );
  end loop;
end
$policies$;

create policy admin_crm_entitlement_boundary
  on public.workspaces
  as restrictive
  for all
  to authenticated
  using (public.admin_crm_read_allowed(id))
  with check (public.admin_crm_read_allowed(id));

create or replace function public.current_admin_crm_access_state()
returns table (
  access_state text,
  workspace_id uuid,
  workspace_name text,
  plan_id text,
  billing_status text,
  workspace_access_mode text,
  test_access_flags jsonb
)
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
set row_security = off
as $function$
  select
    'inactive'::text,
    workspace.id,
    workspace.name,
    workspace.plan_id::text,
    workspace.billing_status::text,
    workspace.workspace_access_mode::text,
    workspace.test_access_flags
  from public.workspaces as workspace
  where workspace.owner_user_id = auth.uid()
    and coalesce(workspace.test_access_flags ->> 'admin_crm_access', 'false') = 'true'
    and not public.admin_crm_read_allowed(workspace.id)
  limit 1
$function$;

revoke all on function public.current_admin_crm_access_state()
  from public, anon;
grant execute on function public.current_admin_crm_access_state()
  to authenticated, service_role;

-- Creator RPCs retain browser execution; their own canonical dynamic gate
-- delegates to admin_crm_read_allowed whenever both controlled contracts exist.
create or replace function public.admin_set_registered_user_crm_access(
  p_target_user_id uuid,
  p_admin_user_id uuid,
  p_admin_email text,
  p_mode text,
  p_expires_at timestamptz default null
)
returns table (
  workspace_id uuid,
  created boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  v_workspace public.workspaces%rowtype;
  v_workspace_id uuid;
  v_created boolean := false;
  v_target_email text;
  v_target_name text;
  v_confirmed_at timestamptz;
  v_previous_access text := 'Nicht freigeschaltet';
  v_next_access text;
  v_flags jsonb;
  v_now timestamptz := statement_timestamp();
begin
  if auth.role() is distinct from 'service_role' then
    raise exception using errcode = '42501', message = 'admin_crm_access_service_role_required';
  end if;
  if p_target_user_id is null or p_admin_user_id is null then
    raise exception using errcode = '22023', message = 'admin_crm_access_identity_invalid';
  end if;
  if p_mode is null or p_mode not in ('permanent', 'temporary', 'blocked') then
    raise exception using errcode = '22023', message = 'admin_crm_access_mode_invalid';
  end if;
  if p_mode = 'temporary' and (p_expires_at is null or p_expires_at <= v_now) then
    raise exception using errcode = '22023', message = 'admin_crm_access_expiry_invalid';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_target_user_id::text, 0));

  select
    nullif(btrim(auth_user.email), ''),
    coalesce(
      nullif(btrim(auth_user.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(auth_user.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(auth_user.raw_user_meta_data ->> 'organization'), '')
    ),
    auth_user.email_confirmed_at
    into v_target_email, v_target_name, v_confirmed_at
    from auth.users as auth_user
   where auth_user.id = p_target_user_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'admin_crm_access_user_missing';
  end if;
  if v_confirmed_at is null then
    raise exception using errcode = '23514', message = 'admin_crm_access_email_unconfirmed';
  end if;
  if v_target_email is null then
    raise exception using errcode = '23514', message = 'admin_crm_access_email_missing';
  end if;

  select workspace.*
    into v_workspace
    from public.workspaces as workspace
   where workspace.owner_user_id = p_target_user_id;

  if found then
    if coalesce(v_workspace.test_access_flags ->> 'admin_crm_access', 'false') <> 'true' then
      raise exception using errcode = '23514', message = 'admin_crm_access_commercial_workspace';
    end if;
    if v_workspace.plan_id is distinct from 'starter'
       or v_workspace.commercial_option is distinct from 'starter_paid_setup'
       or v_workspace.billing_provider is distinct from 'manual'
       or v_workspace.payment_collection_method is distinct from 'none'
       or v_workspace.stripe_customer_id is not null
       or v_workspace.stripe_subscription_id is not null
       or v_workspace.stripe_checkout_session_id is not null
       or v_workspace.stripe_payment_intent_id is not null
       or v_workspace.stripe_mandate_id is not null
       or v_workspace.last_invoice_id is not null then
      raise exception using errcode = '23514', message = 'admin_crm_access_billing_bound';
    end if;
    v_workspace_id := v_workspace.id;
    if v_workspace.billing_status in ('manual_suspended', 'suspended') then
      v_previous_access := 'Gesperrt';
    elsif coalesce(v_workspace.test_access_flags ->> 'temporary_processing_access', 'false') = 'true' then
      v_previous_access := case
        when nullif(v_workspace.test_access_flags ->> 'temporary_processing_access_expires_at', '')::timestamptz > v_now
          then 'Befristet kostenlos'
        else 'Befristet abgelaufen'
      end;
    elsif v_workspace.billing_manual_override is true
       and coalesce(v_workspace.test_access_flags ->> 'no_expiry', 'false') = 'true' then
      v_previous_access := 'Dauerhaft kostenlos';
    end if;
  elsif p_mode = 'blocked' then
    raise exception using errcode = '23514', message = 'admin_crm_access_workspace_missing';
  end if;

  -- The per-user advisory lock plus this in-transaction check prevents a
  -- concurrent provisioning path from adding a second Workspace membership.
  if exists (
    select 1
      from public.workspace_members as membership
     where membership.user_id = p_target_user_id
       and (v_workspace_id is null or membership.workspace_id <> v_workspace_id)
  ) then
    raise exception using errcode = '23514', message = 'admin_crm_access_existing_membership';
  end if;

  insert into public.profiles (id, email, display_name)
  values (p_target_user_id, v_target_email, v_target_name)
  on conflict (id) do nothing;

  v_flags := jsonb_build_object(
    'admin', true,
    'demo', true,
    'internal', true,
    'test', true,
    'billing_disabled', true,
    'mail_confirmed', true,
    'ai_maintenance', true,
    'admin_crm_access', true,
    'no_expiry', p_mode = 'permanent',
    'temporary_processing_access', p_mode = 'temporary'
  );
  if p_mode = 'temporary' then
    v_flags := v_flags || jsonb_build_object(
      'temporary_processing_access_expires_at', p_expires_at
    );
  end if;

  if v_workspace_id is null then
    insert into public.workspaces (
      name,
      owner_user_id,
      plan_id,
      commercial_option,
      setup_fee_cents,
      monthly_fee_cents,
      commitment_months,
      billing_status,
      billing_provider,
      payment_collection_method,
      billing_manual_override,
      billing_suspended_at,
      billing_suspended_reason,
      billing_retry_count,
      billing_admin_note,
      workspace_access_mode,
      test_access_flags,
      billing_updated_at,
      billing_updated_by_user_id
    ) values (
      left(coalesce(v_target_name, split_part(v_target_email, '@', 1), 'FanMind'), 140) || ' Workspace',
      p_target_user_id,
      'starter',
      'starter_paid_setup',
      0,
      0,
      0,
      case when p_mode = 'blocked' then 'manual_suspended' else 'demo_free' end,
      'manual',
      'none',
      p_mode = 'permanent',
      case when p_mode = 'blocked' then v_now else null end,
      case when p_mode = 'blocked' then 'admin_crm_access_blocked' else null end,
      0,
      'Interner Testzugang · Admin CRM · ' ||
        case p_mode when 'permanent' then 'Dauerhaft kostenlos' when 'temporary' then 'Befristet kostenlos' else 'Gesperrt' end,
      'active',
      v_flags,
      v_now,
      p_admin_user_id
    ) returning id into v_workspace_id;
    v_created := true;
  else
    update public.workspaces
       set plan_id = 'starter',
           commercial_option = 'starter_paid_setup',
           setup_fee_cents = 0,
           monthly_fee_cents = 0,
           commitment_months = 0,
           billing_status = case when p_mode = 'blocked' then 'manual_suspended' else 'demo_free' end,
           billing_provider = 'manual',
           payment_collection_method = 'none',
           billing_manual_override = p_mode = 'permanent',
           billing_suspended_at = case when p_mode = 'blocked' then v_now else null end,
           billing_suspended_reason = case when p_mode = 'blocked' then 'admin_crm_access_blocked' else null end,
           billing_last_payment_failed_at = null,
           billing_retry_count = 0,
           billing_next_retry_at = null,
           billing_grace_until = null,
           subscription_effective_end_at = null,
           workspace_access_mode = 'active',
           test_access_flags = v_flags,
           billing_admin_note = 'Interner Testzugang · Admin CRM · ' ||
             case p_mode when 'permanent' then 'Dauerhaft kostenlos' when 'temporary' then 'Befristet kostenlos' else 'Gesperrt' end,
           billing_updated_at = v_now,
           billing_updated_by_user_id = p_admin_user_id
     where id = v_workspace_id;
  end if;

  insert into public.workspace_members as workspace_member (workspace_id, user_id, role)
  values (v_workspace_id, p_target_user_id, 'owner')
  on conflict on constraint workspace_members_workspace_id_user_id_key
  do update set role = excluded.role
  where workspace_member.role is distinct from excluded.role;

  v_next_access := case p_mode
    when 'permanent' then 'Dauerhaft kostenlos'
    when 'temporary' then 'Befristet kostenlos'
    else 'Gesperrt'
  end;

  insert into public.operations_audit_log (
    actor_user_id,
    actor_email,
    action,
    target_table,
    target_id,
    severity,
    outcome,
    metadata
  ) values (
    p_admin_user_id,
    case
      when coalesce(p_admin_email, '') ~* '(secret|token|apikey|api_key|password|bearer)' then null
      else nullif(btrim(p_admin_email), '')
    end,
    'admin_crm_access_change',
    'workspaces',
    v_workspace_id,
    case when p_mode = 'blocked' then 'warning' else 'info' end,
    'success',
    jsonb_build_object(
      'target_user_id', p_target_user_id,
      'previous_access', v_previous_access,
      'next_access', v_next_access,
      'expires_at', p_expires_at
    )
  );

  return query select v_workspace_id, v_created;
end
$function$;

revoke all on function public.admin_set_registered_user_crm_access(uuid, uuid, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.admin_set_registered_user_crm_access(uuid, uuid, text, text, timestamptz)
  to service_role;

commit;

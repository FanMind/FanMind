-- PROPOSAL / CONTROLLED / UNAPPLIED. Never run from a Web deploy or `supabase db push`.
-- Single-use voucher codes for free FanMind access, created by a platform admin.
-- Redeeming a code runs the existing Admin CRM grant in the same transaction:
-- no price, no Stripe reference, no payment data. Needs
-- 20260915221500_admin_crm_access and 20261228220000_account_workspace_provisioning.
-- Rollback: 20270102090000_free_access_codes_rollback.sql
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Both earlier functions must exist; otherwise nothing is installed.
do $guard$
begin
  if to_regprocedure('public.prepare_account_workspace_for_admin_crm(uuid)') is null
     or to_regprocedure('public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz)') is null then
    raise exception using errcode = '55000', message = 'free_access_codes_predecessor_missing';
  end if;
end
$guard$;

create table public.free_access_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^FM(-[A-HJ-NP-Z2-9]{4}){4}$'),
  -- null means permanent; otherwise the days count from the redemption.
  access_days integer check (access_days between 1 and 730),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  redeemed_by uuid references auth.users (id) on delete set null,
  redeemed_at timestamptz,
  check (revoked_at is null or redeemed_at is null),
  check (redeemed_by is null or redeemed_at is not null)
);
create index free_access_codes_created_by_idx on public.free_access_codes (created_by);
create index free_access_codes_redeemed_by_idx on public.free_access_codes (redeemed_by);

alter table public.free_access_codes enable row level security;
revoke all on public.free_access_codes from public, anon, authenticated, service_role;
-- Only the function below sets the redemption. It runs with the rights of the
-- service role, so the backup authorization contract needs no new entry.
grant select, insert (code, access_days, created_by), update (revoked_at, redeemed_by, redeemed_at)
  on public.free_access_codes to service_role;

create function public.redeem_free_access_code(p_user_id uuid, p_code text)
returns uuid
language plpgsql security invoker set search_path = '' as $function$
declare
  v_code public.free_access_codes%rowtype;
  v_workspace_id uuid;
begin
  if auth.role() is distinct from 'service_role' or p_user_id is null then
    raise exception using errcode = '42501', message = 'free_access_code_service_role_required';
  end if;
  -- Same per-user lock as every other Workspace provisioning path.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  -- Two accounts with the same code wait here; the second one finds it used.
  select c.* into v_code from public.free_access_codes c
   where c.code = p_code and c.redeemed_at is null and c.revoked_at is null
     and c.created_by is not null
     for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'free_access_code_invalid';
  end if;

  -- Only a new or untouched unpaid account. A paid Workspace stays as it is, and
  -- a code can neither lift a block nor shorten an existing free access.
  if exists (select 1 from public.workspaces w where w.owner_user_id = p_user_id)
     and not public.prepare_account_workspace_for_admin_crm(p_user_id) then
    raise exception using errcode = '23514', message = 'free_access_code_account_not_eligible';
  end if;

  select g.workspace_id into strict v_workspace_id
    from public.admin_set_registered_user_crm_access(
      p_user_id, v_code.created_by, null,
      case when v_code.access_days is null then 'permanent' else 'temporary' end,
      statement_timestamp() + make_interval(days => v_code.access_days)) g;
  update public.free_access_codes c
     set redeemed_by = p_user_id, redeemed_at = statement_timestamp()
   where c.id = v_code.id;
  return v_workspace_id;
end
$function$;

revoke all on function public.redeem_free_access_code(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.redeem_free_access_code(uuid, text) to service_role;

-- A customer whose temporary free access has ended may choose a package. This is
-- the reverse of prepare_account_workspace_for_admin_crm: the Workspace becomes
-- an ordinary unpaid account Workspace again, with all its CRM data. Running,
-- permanent and blocked free access is never touched.
create function public.release_expired_free_workspace(p_user_id uuid)
returns boolean
language plpgsql security invoker set search_path = '' as $function$
declare
  v_workspace_id uuid;
begin
  if auth.role() is distinct from 'service_role' or p_user_id is null then
    raise exception using errcode = '42501', message = 'free_access_service_role_required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  update public.workspaces w
     set plan_id = 'pilot', commercial_option = 'pilot_only', billing_status = 'pending_payment_setup',
         billing_provider = 'stripe', payment_collection_method = 'none', billing_manual_override = false,
         test_access_flags = '{"account_workspace":true}', billing_admin_note = null,
         billing_updated_at = statement_timestamp(), billing_updated_by_user_id = p_user_id
   where w.owner_user_id = p_user_id
     and w.test_access_flags ->> 'admin_crm_access' = 'true'
     and w.test_access_flags ->> 'temporary_processing_access' = 'true'
     and (w.test_access_flags ->> 'temporary_processing_access_expires_at')::timestamptz <= statement_timestamp()
     and w.billing_status = 'demo_free' and w.billing_suspended_at is null
     and w.workspace_access_mode = 'active'
     and w.stripe_customer_id is null and w.stripe_subscription_id is null
     and w.stripe_checkout_session_id is null and w.stripe_payment_intent_id is null
     and w.stripe_mandate_id is null and w.last_invoice_id is null
  returning w.id into v_workspace_id;
  if v_workspace_id is null then
    return false;
  end if;
  insert into public.operations_audit_log
    (actor_user_id, action, target_table, target_id, severity, outcome, metadata)
  values (p_user_id, 'free_access_ended_for_package', 'workspaces', v_workspace_id, 'info', 'success', '{}');
  return true;
end
$function$;

-- One customer's own monthly AI limit in whole US dollars. Changing the access
-- itself (permanent, temporary, blocked) resets it to the default.
create function public.set_free_access_ai_limit(p_actor_user_id uuid, p_workspace_id uuid, p_usd integer)
returns boolean
language plpgsql security invoker set search_path = '' as $function$
declare
  v_owner_user_id uuid;
begin
  if auth.role() is distinct from 'service_role' or p_actor_user_id is null then
    raise exception using errcode = '42501', message = 'free_access_service_role_required';
  end if;
  if p_usd is null or p_usd not between 0 and 100 then
    raise exception using errcode = '22023', message = 'free_access_ai_limit_invalid';
  end if;
  select w.owner_user_id into v_owner_user_id from public.workspaces w where w.id = p_workspace_id;
  if v_owner_user_id is null then
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner_user_id::text, 0));
  update public.workspaces w
     set test_access_flags = w.test_access_flags || jsonb_build_object('free_ai_monthly_usd', p_usd),
         billing_updated_at = statement_timestamp(), billing_updated_by_user_id = p_actor_user_id
   where w.id = p_workspace_id
     -- The second flag marks an internal test access, which FanMind also pays for.
     and (w.test_access_flags ->> 'admin_crm_access' = 'true' or w.test_access_flags ->> 'billing_disabled' = 'true');
  if not found then
    return false;
  end if;
  insert into public.operations_audit_log
    (actor_user_id, action, target_table, target_id, severity, outcome, metadata)
  values (p_actor_user_id, 'free_access_ai_limit_changed', 'workspaces', p_workspace_id, 'info', 'success',
    jsonb_build_object('usd', p_usd));
  return true;
end
$function$;

revoke all on function public.set_free_access_ai_limit(uuid, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.set_free_access_ai_limit(uuid, uuid, integer) to service_role;

revoke all on function public.release_expired_free_workspace(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.release_expired_free_workspace(uuid) to service_role;

commit;

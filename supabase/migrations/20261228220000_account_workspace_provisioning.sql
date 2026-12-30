-- A confirmed account receives its own unpaid Workspace, independent of any
-- package purchase. The Workspace stays closed for processing until a payment
-- or an explicit Admin grant activates it. No price, consent, entitlement or
-- Stripe reference is written here. Requires no billing or Capacity schema.

begin;

create function public.ensure_current_user_account_workspace(p_workspace_name text)
returns table (workspace_id uuid, created boolean)
language plpgsql security definer set search_path = '' as $function$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_workspace_id uuid;
  v_name text := left(coalesce(nullif(btrim(p_workspace_name), ''), 'FanMind Workspace'), 160);
begin
  if v_user_id is null or auth.role() is distinct from 'authenticated' then
    raise exception using errcode = '42501', message = 'account_workspace_auth_required';
  end if;
  -- Same per-user lock as every other Workspace provisioning path.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  select nullif(btrim(u.email), '') into v_email from auth.users u
   where u.id = v_user_id and u.email_confirmed_at is not null and u.deleted_at is null
     and coalesce(u.raw_user_meta_data ->> 'fanmind_demo', 'false') <> 'true';
  if v_email is null or lower(v_email) = 'sandra.m@fanmind.ch' then
    raise exception using errcode = '42501', message = 'account_workspace_not_eligible';
  end if;

  select w.id into v_workspace_id from public.workspaces w
   where w.owner_user_id = v_user_id order by w.created_at, w.id limit 1;
  if v_workspace_id is not null then
    -- An existing Workspace is returned unchanged, whatever its contract is.
    return query select v_workspace_id, false;
    return;
  end if;
  if exists (select 1 from public.workspace_members m where m.user_id = v_user_id) then
    raise exception using errcode = '23514', message = 'account_workspace_existing_membership';
  end if;

  insert into public.profiles (id, email) values (v_user_id, v_email) on conflict (id) do nothing;
  insert into public.workspaces (
    name, owner_user_id, plan_id, commercial_option, setup_fee_cents, monthly_fee_cents,
    commitment_months, billing_status, billing_provider, payment_collection_method,
    billing_manual_override, workspace_access_mode, test_access_flags,
    billing_updated_at, billing_updated_by_user_id
  ) values (
    v_name, v_user_id, 'pilot', 'pilot_only', 0, 0, 0, 'pending_payment_setup', 'stripe', 'none',
    false, 'active', '{"account_workspace":true}', statement_timestamp(), v_user_id
  ) returning id into v_workspace_id;
  insert into public.workspace_members (workspace_id, user_id, role)
    values (v_workspace_id, v_user_id, 'owner');
  return query select v_workspace_id, true;
end
$function$;

revoke all on function public.ensure_current_user_account_workspace(text)
  from public, anon, authenticated, service_role;
grant execute on function public.ensure_current_user_account_workspace(text) to authenticated;

-- The existing Admin CRM grant accepts either no Workspace or its own closed
-- shape. Hand an untouched account Workspace over in that closed shape; the
-- grant itself, its audit entry and its checks stay unchanged.
create function public.prepare_account_workspace_for_admin_crm(p_target_user_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $function$
begin
  if auth.role() is distinct from 'service_role' or p_target_user_id is null then
    raise exception using errcode = '42501', message = 'account_workspace_service_role_required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_target_user_id::text, 0));
  update public.workspaces w
     set plan_id = 'starter', commercial_option = 'starter_paid_setup',
         billing_provider = 'manual', payment_collection_method = 'none',
         billing_status = 'manual_suspended', billing_suspended_at = statement_timestamp(),
         billing_suspended_reason = 'admin_crm_access_blocked',
         test_access_flags = '{"admin_crm_access":true}', billing_updated_at = statement_timestamp()
   where w.owner_user_id = p_target_user_id
     and w.test_access_flags = '{"account_workspace":true}'::jsonb
     and w.plan_id = 'pilot' and w.commercial_option = 'pilot_only'
     and w.billing_status = 'pending_payment_setup' and w.billing_manual_override is not true
     and w.stripe_customer_id is null and w.stripe_subscription_id is null
     and w.stripe_checkout_session_id is null and w.stripe_payment_intent_id is null
     and w.stripe_mandate_id is null and w.last_invoice_id is null;
  return found;
end
$function$;

revoke all on function public.prepare_account_workspace_for_admin_crm(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.prepare_account_workspace_for_admin_crm(uuid) to service_role;

commit;

-- PROPOSAL / CONTROLLED / UNAPPLIED. Never run from a Web deploy or `supabase db push`.
-- Lets a customer buy again in the same Workspace after an admin stopped, canceled
-- and refunded a purchase that never activated a package. The application proves
-- cancellation and refund at Stripe first. Needs ai_capacity_sandbox_customer_chain.
-- The signed events stay in the ledger; they only lose their tie to the Workspace.
-- Stripe may still send events of the released purchase, and they name the same
-- Workspace. A trigger settles each of them on its own during intake, so they can
-- neither block nor suspend the new purchase.
-- The backup authorization contract must know these functions and the trigger
-- before this is applied.
-- Rollback: 20270102120000_capacity_repurchase_rollback.sql
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $guard$
begin
  if to_regprocedure('public.prepare_capacity_sandbox_workspace(uuid,text,text,text,text,text)') is null
     or to_regprocedure('public.finish_capacity_sandbox_billing(text,text)') is null then
    raise exception using errcode = '55000', message = 'capacity_repurchase_predecessor_missing';
  end if;
end
$guard$;

create function public.release_refunded_capacity_purchase(p_workspace uuid, p_customer text, p_subscription text)
returns boolean language plpgsql security definer set search_path = '' as $function$
declare
  v_owner uuid;
  w public.workspaces%rowtype;
begin
  if auth.role() is distinct from 'service_role' or p_workspace is null
     or coalesce(p_customer !~ '^cus_[A-Za-z0-9_]+$', true) or coalesce(p_subscription !~ '^sub_[A-Za-z0-9_]+$', true) then
    raise exception 'capacity_repurchase_denied';
  end if;
  select owner_user_id into v_owner from public.workspaces where id = p_workspace;
  if v_owner is null then raise exception 'capacity_repurchase_denied'; end if;
  -- Same locks as workspace preparation, the Capacity writer and event intake.
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_workspace::text, 41001));
  perform pg_advisory_xact_lock(hashtextextended('fanmind-stripe-billing:customer:' || p_customer, 7281942));
  perform pg_advisory_xact_lock(hashtextextended('fanmind-stripe-billing:subscription:' || p_subscription, 7281942));
  perform pg_advisory_xact_lock(hashtextextended('fanmind-stripe-billing:workspace:' || p_workspace::text, 7281942));
  select * into strict w from public.workspaces where id = p_workspace and owner_user_id = v_owner for update;

  -- Only a purchase that never became a package, and only this customer's events.
  if coalesce(w.test_access_flags ->> 'capacity_checkout', '') not in ('synthetic', 'public')
     or w.billing_manual_override is distinct from false
     or w.stripe_customer_id is not null or w.stripe_subscription_id is not null
     or not ((w.billing_status = 'pending_payment_setup' and w.workspace_access_mode = 'active' and w.billing_suspended_at is null)
       or (w.billing_status = 'suspended' and w.billing_suspended_reason = 'stripe_reconciliation_required'))
     or not exists (select 1 from public.workspace_capacity_checkout_contracts c
       where c.workspace_id = w.id and c.owner_user_id = v_owner)
     or exists (select 1 from public.ai_capacity_workspace_entitlements where workspace_id = w.id)
     or exists (select 1 from public.workspace_stripe_billing_reconciliations where workspace_id = w.id)
     or exists (select 1 from public.workspace_stripe_billing_object_bindings where workspace_id = w.id)
     or exists (select 1 from public.workspace_stripe_billing_streams s where s.workspace_id = w.id
       and (s.event_stream <> 'lifecycle' or s.stripe_customer_id <> p_customer
         or s.stripe_subscription_id is distinct from p_subscription))
     or exists (select 1 from public.workspace_stripe_billing_events e
       where (e.workspace_id = w.id or e.workspace_id_candidate = w.id)
         and (e.stripe_customer_id is distinct from p_customer
           or (e.stripe_subscription_id is not null and e.stripe_subscription_id <> p_subscription)
           or e.processing_state not in ('unresolved', 'reconciliation_needed')
           or e.processing_reason not in ('reconciliation_pending', 'tenant_binding_missing', 'object_binding_missing')))
     -- The stored subscription is what later identifies late events of this purchase.
     or not exists (select 1 from public.workspace_stripe_billing_events e
       where (e.workspace_id = w.id or e.workspace_id_candidate = w.id)
         and e.stripe_subscription_id = p_subscription) then
    raise exception 'capacity_repurchase_conflict';
  end if;
  -- A subscription that may still charge the customer is never released.
  if not exists (select 1 from public.workspace_stripe_billing_events e
       where (e.workspace_id = w.id or e.workspace_id_candidate = w.id)
         and e.stripe_subscription_id = p_subscription and e.event_type = 'customer.subscription.deleted') then
    raise exception 'capacity_repurchase_subscription_not_ended';
  end if;

  update public.workspace_stripe_billing_events
     set workspace_id = null, workspace_id_candidate = null,
         processing_state = 'ignored', processing_reason = 'stale_event', processed_at = statement_timestamp()
   where workspace_id = w.id or workspace_id_candidate = w.id;
  delete from public.workspace_stripe_billing_streams where workspace_id = w.id;
  -- The paid Checkout belongs to the ended purchase. An expired admission makes
  -- the customer choose a package again, which starts a new Checkout.
  delete from public.workspace_capacity_checkout_sessions where workspace_id = w.id;
  update public.workspace_capacity_checkout_contracts
     set admitted_at = statement_timestamp() - interval '1 second', admitted_until = statement_timestamp()
   where workspace_id = w.id;
  update public.workspaces
     set billing_status = 'pending_payment_setup', workspace_access_mode = 'active',
         billing_suspended_at = null, billing_suspended_reason = null, billing_note = null,
         billing_updated_at = statement_timestamp()
   where id = w.id;
  return true;
end
$function$;
revoke all on function public.release_refunded_capacity_purchase(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.release_refunded_capacity_purchase(uuid, text, text) to service_role;

-- Only a released purchase has ignored stale events without any Workspace. The
-- subscription decides; the customer only for events that name no subscription.
-- Every Checkout creates its own customer, so a new purchase never matches.
create function public.is_released_capacity_purchase(p_customer text, p_subscription text)
returns boolean language sql stable security definer set search_path = '' as $function$
  select exists (select 1 from public.workspace_stripe_billing_events e
    where e.workspace_id is null and e.workspace_id_candidate is null
      and e.processing_state = 'ignored' and e.processing_reason = 'stale_event'
      and case when p_subscription is null then e.stripe_customer_id = p_customer
        else e.stripe_subscription_id = p_subscription end);
$function$;
revoke all on function public.is_released_capacity_purchase(text, text) from public, anon, authenticated, service_role;
grant execute on function public.is_released_capacity_purchase(text, text) to service_role;

-- Event intake locks customer, subscription and Workspace like the release does,
-- so an event is stored either before the release or after it. Afterwards it is
-- stored here as settled; the intake then finds it as an already known event and
-- touches no Workspace, Checkout or admission.
create function public.settle_released_capacity_event()
returns trigger language plpgsql set search_path = '' as $function$
begin
  if new.processing_state = 'received'
     and public.is_released_capacity_purchase(new.stripe_customer_id, new.stripe_subscription_id) then
    new.workspace_id := null;
    new.workspace_id_candidate := null;
    new.processing_state := 'ignored';
    new.processing_reason := 'stale_event';
    new.processed_at := statement_timestamp();
    insert into public.workspace_stripe_billing_events select new.* on conflict (event_id) do nothing;
    return null;
  end if;
  return new;
end
$function$;
revoke all on function public.settle_released_capacity_event() from public, anon, authenticated, service_role;
create trigger settle_released_capacity_event before insert on public.workspace_stripe_billing_events
  for each row execute function public.settle_released_capacity_event();
commit;

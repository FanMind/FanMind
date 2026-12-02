begin;

-- Separate protected Staging change. Reuse existing Workspace, admission,
-- Stripe event/reconciliation and Capacity tables. No data or flags are seeded.
create function public.prepare_capacity_sandbox_workspace(
  p_user uuid, p_name text, p_package text, p_price text, p_terms text
) returns uuid language plpgsql security definer set search_path = '' as $fn$
declare
  owner_email text;
  w public.workspaces%rowtype;
  admission public.workspace_capacity_checkout_contracts%rowtype;
begin
  if auth.role() is distinct from 'service_role' or p_terms is distinct from '2026-06-v1'
     or p_package is null or p_package not in ('capacity_99', 'capacity_199', 'capacity_312')
     or p_name is null or length(btrim(p_name)) not between 1 and 160 then
    raise exception 'capacity_sandbox_admission_denied';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select email into owner_email from auth.users
   where id = p_user and email_confirmed_at is not null and deleted_at is null
     and raw_app_meta_data -> 'capacity_checkout_synthetic' = 'true'::jsonb for share;
  if not found or owner_email is null or lower(owner_email) = 'sandra.m@fanmind.ch' then
    raise exception 'capacity_sandbox_admission_denied';
  end if;
  perform 1 from fanmind_capacity_private.package_prices
   where price_id = p_price and package_id = p_package and active for share;
  if not found then raise exception 'capacity_sandbox_price_unavailable'; end if;
  perform 1 from public.ai_capacity_admin_policy where singleton_id=1 and global_capacity_enabled
    and not emergency_spend_freeze and case p_package when 'capacity_99' then package_99_sales_enabled
      when 'capacity_199' then package_199_sales_enabled when 'capacity_312' then package_312_sales_enabled end for share;
  if not found then raise exception 'capacity_sandbox_price_unavailable'; end if;
  if (select count(*) from public.workspaces where owner_user_id=p_user)>1 then
    raise exception 'capacity_sandbox_admission_conflict';
  end if;
  select * into w from public.workspaces where owner_user_id = p_user for update;
  if found then
    select * into admission from public.workspace_capacity_checkout_contracts where workspace_id = w.id for share;
    if not found or admission.owner_user_id <> p_user or admission.package_id <> p_package
       or admission.price_id <> p_price or admission.admitted_until <= statement_timestamp()
       or w.test_access_flags -> 'capacity_checkout_synthetic' is distinct from 'true'::jsonb
       or w.payment_terms_version is distinct from p_terms
       or w.payment_terms_accepted_by_user_id is distinct from p_user
       or not exists(select 1 from public.workspace_members where workspace_id=w.id and user_id=p_user and role='owner') then
      raise exception 'capacity_sandbox_admission_conflict';
    end if;
    return w.id;
  end if;
  if exists(select 1 from public.workspace_members where user_id=p_user) then
    raise exception 'capacity_sandbox_admission_conflict';
  end if;

  insert into public.profiles(id, email) values (p_user, owner_email) on conflict (id) do nothing;
  insert into public.workspaces (
    name, owner_user_id, plan_id, commercial_option, setup_fee_cents, monthly_fee_cents,
    commitment_months, billing_status, billing_provider, payment_collection_method,
    billing_manual_override, payment_terms_version, payment_terms_accepted_at,
    payment_terms_accepted_by_user_id, test_access_flags, workspace_access_mode,
    billing_updated_at, billing_updated_by_user_id
  ) values (
    btrim(p_name), p_user, 'pilot', 'pilot_only', 0, 0, 0, 'pending_payment_setup', 'stripe', 'card',
    false, p_terms, statement_timestamp(), p_user, '{"capacity_checkout_synthetic":true}', 'active',
    statement_timestamp(), p_user
  ) returning * into w;
  insert into public.workspace_members (workspace_id, user_id, role) values (w.id, p_user, 'owner');
  insert into public.workspace_capacity_checkout_contracts
    (workspace_id, owner_user_id, billing_contract_version, package_id, price_id, admitted_until)
    values (w.id, p_user, 'capacity_v2', p_package, p_price, statement_timestamp() + interval '12 hours');
  return w.id;
end $fn$;
revoke all on function public.prepare_capacity_sandbox_workspace(uuid,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.prepare_capacity_sandbox_workspace(uuid,text,text,text,text) to service_role;

-- Keep a disabled or misdirected application from activating an admitted
-- Sandbox Workspace through the generic Billing projection.
create function public.guard_capacity_sandbox_billing()
returns trigger language plpgsql set search_path = '' as $fn$
begin
  if old.test_access_flags->'capacity_checkout_synthetic' = 'true'::jsonb
    and new.test_access_flags->'capacity_checkout_synthetic' is distinct from 'true'::jsonb then
    raise exception 'capacity_sandbox_marker_is_immutable';
  end if;
  if (old.test_access_flags->'capacity_checkout_synthetic' = 'true'::jsonb
      or new.test_access_flags->'capacity_checkout_synthetic' = 'true'::jsonb)
     and (
       new.stripe_customer_id is distinct from old.stripe_customer_id
       or new.stripe_subscription_id is distinct from old.stripe_subscription_id
       or (new.billing_status='active'
         and (new.billing_status, new.workspace_access_mode, new.billing_current_period_end_at,
              new.last_invoice_id, new.last_invoice_status, new.billing_last_payment_at)
          is distinct from
             (old.billing_status, old.workspace_access_mode, old.billing_current_period_end_at,
              old.last_invoice_id, old.last_invoice_status, old.billing_last_payment_at))
     )
     and current_setting('fanmind.capacity_sandbox_finish',true) is distinct from new.id::text then
    raise exception 'capacity_sandbox_requires_atomic_finish';
  end if;
  return new;
end $fn$;
revoke all on function public.guard_capacity_sandbox_billing() from public, anon, authenticated, service_role;
create trigger guard_capacity_sandbox_billing
before update of billing_status, workspace_access_mode, billing_current_period_end_at,
  stripe_customer_id, stripe_subscription_id, last_invoice_id, last_invoice_status, billing_last_payment_at,
  test_access_flags
on public.workspaces for each row execute function public.guard_capacity_sandbox_billing();

-- Return only the existing authority and ledger evidence for an admitted test Workspace.
-- A signed Checkout may propose an unbound Workspace; other events require a known
-- Workspace, or remain in the canonical event ledger until Checkout supplies a binding.
create function public.read_capacity_sandbox_billing_context(
  p_workspace uuid, p_customer text, p_subscription text, p_references jsonb
) returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare ids uuid[]; w public.workspaces%rowtype; a public.workspace_capacity_checkout_contracts%rowtype;
  s public.workspace_stripe_billing_streams%rowtype; pending jsonb; bindings jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'capacity_sandbox_context_denied'; end if;
  select array_agg(distinct ws.id) into ids from public.workspaces ws
   join public.workspace_capacity_checkout_contracts c on c.workspace_id=ws.id
   where ws.test_access_flags->'capacity_checkout_synthetic'='true'::jsonb
      and (ws.id=p_workspace or ws.stripe_customer_id=p_customer or ws.stripe_subscription_id=p_subscription
        or exists (select 1 from public.workspace_stripe_billing_streams st where st.workspace_id=ws.id
          and st.event_stream='lifecycle' and (st.stripe_customer_id=p_customer or st.stripe_subscription_id=p_subscription))
        or exists (select 1 from public.workspace_stripe_billing_object_bindings b
          join (values ('checkout_session','checkoutSessionId'), ('invoice','invoiceId'),
            ('payment_intent','paymentIntentId'), ('charge','chargeId'),
            ('refund','refundId'), ('dispute','disputeId')) r(object_type, reference_key)
            on b.stripe_object_type=r.object_type and b.stripe_object_id=p_references->>r.reference_key
          where b.workspace_id=ws.id));
  if ids is null then return null; end if;
  if cardinality(ids)<>1 or (p_workspace is not null and p_workspace<>ids[1]) then
    raise exception 'capacity_sandbox_context_conflict';
  end if;
  select * into strict w from public.workspaces where id=ids[1];
  select * into strict a from public.workspace_capacity_checkout_contracts where workspace_id=w.id;
  if a.owner_user_id<>w.owner_user_id or w.billing_manual_override is distinct from false
     or not exists(select 1 from auth.users u where u.id=w.owner_user_id and u.deleted_at is null
       and u.raw_app_meta_data->'capacity_checkout_synthetic'='true'::jsonb) then
    raise exception 'capacity_sandbox_context_conflict';
  end if;
  select * into s from public.workspace_stripe_billing_streams where workspace_id=w.id and event_stream='lifecycle';
  if (p_customer is not null and coalesce(w.stripe_customer_id,s.stripe_customer_id,p_customer)<>p_customer)
     or (p_subscription is not null and coalesce(w.stripe_subscription_id,s.stripe_subscription_id,p_subscription)<>p_subscription) then
    raise exception 'capacity_sandbox_context_conflict';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',e.event_id,'type',e.event_type,'createdAt',e.event_created_at,
      'reason',e.processing_reason,'paymentIntentId',e.stripe_payment_intent_id)), '[]')
    into pending from (
      select * from public.workspace_stripe_billing_events
      where event_stream='lifecycle' and processing_state in ('unresolved','reconciliation_needed')
        and (workspace_id=w.id or (workspace_id is null and (workspace_id_candidate=w.id
          or stripe_customer_id=coalesce(w.stripe_customer_id,s.stripe_customer_id,p_customer))))
      limit 1001
    ) e;
  select coalesce(jsonb_agg(distinct b.binding),'[]') into bindings from (
    select jsonb_build_object('type',stripe_object_type,'id',stripe_object_id) as binding
    from public.workspace_stripe_billing_object_bindings where workspace_id=w.id
      and stripe_object_type in ('customer','subscription','checkout_session','invoice','payment_intent')
    union all
    select jsonb_build_object('type','checkout_session','id',stripe_checkout_session_id)
    from public.workspace_stripe_billing_events where workspace_id=w.id and binding_mode='checkout'
      and workspace_id_candidate=w.id and not workspace_candidate_conflict
      and stripe_checkout_session_id is not null and processing_state='reconciliation_needed'
  ) b;
  return jsonb_build_object('workspaceId',w.id,'customerId',coalesce(w.stripe_customer_id,s.stripe_customer_id),
    'subscriptionId',coalesce(w.stripe_subscription_id,s.stripe_subscription_id), 'basePriceId',a.price_id,
    'revision',coalesce(s.projection_revision,0),'lastEventCreatedAt',s.last_event_created_at,
    'bound',w.stripe_customer_id is not null, 'pendingEvents',pending,'objectBindings',bindings,
    'protectedWorkspace',false);
end $fn$;
revoke all on function public.read_capacity_sandbox_billing_context(uuid,text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.read_capacity_sandbox_billing_context(uuid,text,text,jsonb) to service_role;

-- Same transaction for the existing billing receipt, Capacity writer and credit.
-- A failed writer or credit cannot leave the Workspace in the paid state.
create function public.finish_capacity_sandbox_billing(p_snapshot text,p_envelope text)
returns bigint language plpgsql security definer set search_path = '' as $fn$
declare snapshot jsonb; command jsonb; target uuid; workspace public.workspaces%rowtype;
  admission public.workspace_capacity_checkout_contracts%rowtype; receipt record;
  entitlement public.ai_capacity_workspace_entitlements%rowtype; budget bigint; revision bigint; v_grant_key text;
begin
  if auth.role() is distinct from 'service_role' or p_snapshot is null or p_envelope is null
     or octet_length(p_snapshot)>65536 or octet_length(p_envelope)>65536 then
    raise exception 'capacity_sandbox_finish_denied';
  end if;
  snapshot:=p_snapshot::jsonb;
  command:=p_envelope::jsonb->0;
  target:=(command->>'p_workspace_id')::uuid;
  -- Match the Capacity writer lock order before the Billing controller.
  perform pg_advisory_xact_lock(hashtextextended(target::text,41001));
  select * into strict workspace from public.workspaces where id=target;
  select * into strict admission from public.workspace_capacity_checkout_contracts where workspace_id=target;
  if workspace.test_access_flags->'capacity_checkout_synthetic' is distinct from 'true'::jsonb
     or workspace.billing_manual_override is distinct from false or admission.owner_user_id<>workspace.owner_user_id
     or not exists(select 1 from auth.users u where u.id=workspace.owner_user_id and u.deleted_at is null
       and u.raw_app_meta_data->'capacity_checkout_synthetic'='true'::jsonb)
     or admission.price_id is distinct from snapshot->>'basePriceId'
     or command->>'p_event_stream' is distinct from 'lifecycle'
     or cardinality(array(select jsonb_array_elements_text(command->'p_resolved_event_ids')))=0
     or (snapshot->>'status'='active' and (coalesce((snapshot->'latestInvoice'->>'amountPaid')::bigint,0)<=0
       or (snapshot->'latestInvoice'->>'amountPaid')::bigint<(snapshot->'latestInvoice'->>'amountDue')::bigint))
     or (workspace.stripe_customer_id is null and (snapshot->>'status' is distinct from 'active'
       or not exists(select 1 from public.workspace_stripe_billing_events e
         where e.event_id in (select jsonb_array_elements_text(command->'p_resolved_event_ids'))
           and e.event_type in ('checkout.session.completed','checkout.session.async_payment_succeeded')
           and e.binding_mode='checkout' and e.workspace_id_candidate=target and not e.workspace_candidate_conflict
           and e.signature_verified_at<=admission.admitted_until))) then
    raise exception 'capacity_sandbox_finish_denied';
  end if;
  perform set_config('fanmind.capacity_sandbox_finish',target::text,true);
  select * into strict receipt from public.reconcile_workspace_stripe_billing_projection(
    target, command->>'p_event_stream',command->>'p_stripe_request_id',
    (command->>'p_snapshot_observed_at')::timestamptz, encode(sha256(convert_to(p_envelope,'UTF8')),'hex'),
    (command->>'p_expected_revision')::bigint,command->>'p_customer_id',command->>'p_subscription_id',
    command->'p_projection',array(select jsonb_array_elements_text(command->'p_resolved_event_ids')),command->'p_object_bindings'
  );
  perform set_config('fanmind.capacity_sandbox_finish','',true);
  -- Revalidate admission and owner after the canonical controller has locked
  -- the Workspace. Any mismatch rolls back the projection and receipt.
  select * into strict workspace from public.workspaces where id=target;
  perform 1 from public.workspace_capacity_checkout_contracts a
    where a.workspace_id=target and a.owner_user_id=workspace.owner_user_id
      and a.owner_user_id=admission.owner_user_id and a.package_id=admission.package_id
      and a.price_id=admission.price_id and a.admitted_until=admission.admitted_until for share;
  if not found or workspace.billing_manual_override is distinct from false
     or workspace.test_access_flags->'capacity_checkout_synthetic' is distinct from 'true'::jsonb then
    raise exception 'capacity_sandbox_finish_denied';
  end if;
  perform 1 from auth.users u where u.id=workspace.owner_user_id and u.email_confirmed_at is not null
    and u.deleted_at is null and u.raw_app_meta_data->'capacity_checkout_synthetic'='true'::jsonb for share;
  if not found then raise exception 'capacity_sandbox_finish_denied'; end if;
  select * into entitlement from public.ai_capacity_workspace_entitlements where workspace_id=target for update;
  if receipt.result_status='duplicate_reconciliation' then
    -- Successful first execution committed the three steps together. Never run
    -- the writer again against a possibly newer lifecycle for a replay.
    return receipt.result_revision;
  end if;
  revision:=public.sync_ai_capacity_entitlement(p_snapshot,p_envelope,coalesce(entitlement.revision,0));
  select * into strict entitlement from public.ai_capacity_workspace_entitlements where workspace_id=target;
  if revision<>entitlement.revision or entitlement.package_id<>admission.package_id
     or (command->'p_projection'->>'billing_status'='active' and not entitlement.active) then
    raise exception 'capacity_sandbox_entitlement_unconfirmed';
  end if;
  if entitlement.active then
    v_grant_key:='stripe-period:'||entitlement.billing_period_key;
    select g.granted_eur_microcents into budget from public.ai_capacity_grants g
      where g.workspace_id=target and g.grant_key=v_grant_key;
    if not found then
      select case entitlement.package_id when 'capacity_99' then package_99_budget_eur_microcents
        when 'capacity_199' then package_199_budget_eur_microcents when 'capacity_312' then package_312_budget_eur_microcents end
        into strict budget from public.ai_capacity_admin_policy where singleton_id=1 for share;
    end if;
    perform public.ai_capacity_grant_credit(target,'included_period',v_grant_key,
      entitlement.package_id,entitlement.billing_period_key,entitlement.period_start,entitlement.period_end,null,budget,'{}'::jsonb);
  end if;
  return receipt.result_revision;
end $fn$;
revoke all on function public.finish_capacity_sandbox_billing(text,text) from public, anon, authenticated, service_role;
grant execute on function public.finish_capacity_sandbox_billing(text,text) to service_role;

commit;

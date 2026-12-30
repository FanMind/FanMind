begin;

-- Separate protected change. Reuse existing Workspace, admission,
-- Stripe event/reconciliation and Capacity tables. No data or flags are seeded.
-- A synthetic test account carries a server-owned Auth marker. Ordinary accounts
-- are admitted only after an operator adds the approved terms revision here.
create table public.capacity_public_checkout (
  singleton_id smallint primary key default 1 check (singleton_id = 1),
  terms_version text not null check (terms_version <> '' and terms_version <> '2026-06-v1'),
  enabled boolean not null default false
);
alter table public.capacity_public_checkout enable row level security;
revoke all on public.capacity_public_checkout from public, anon, authenticated, service_role;

-- The Stripe session handed out for the current admission. A changed selection
-- must name it after Stripe has confirmed that it can no longer be paid.
create table public.workspace_capacity_checkout_sessions (
  workspace_id uuid primary key references public.workspace_capacity_checkout_contracts(workspace_id) on delete cascade,
  session_id text not null unique check (session_id ~ '^cs_(test|live)_[A-Za-z0-9]+$')
);
alter table public.workspace_capacity_checkout_sessions enable row level security;
revoke all on public.workspace_capacity_checkout_sessions from public, anon, authenticated, service_role;

create function public.prepare_capacity_sandbox_workspace(
  p_user uuid, p_name text, p_package text, p_price text, p_terms text, p_released_session text
) returns uuid language plpgsql security definer set search_path = '' as $fn$
declare
  owner_email text;
  scope text;
  w public.workspaces%rowtype;
  admission public.workspace_capacity_checkout_contracts%rowtype;
begin
  if auth.role() is distinct from 'service_role' or p_terms is null
     or p_package is null or p_package not in ('capacity_99', 'capacity_199', 'capacity_312')
     or p_name is null or length(btrim(p_name)) not between 1 and 160 then
    raise exception 'capacity_sandbox_admission_denied';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  select email, case when raw_app_meta_data -> 'capacity_checkout_synthetic' = 'true'::jsonb then 'synthetic' else 'public' end
    into owner_email, scope from auth.users
   where id = p_user and email_confirmed_at is not null and deleted_at is null for share;
  if not found or owner_email is null or lower(owner_email) = 'sandra.m@fanmind.ch'
     or (scope = 'synthetic' and p_terms !~ '^20[0-9]{2}-(0[1-9]|1[0-2])-v[1-9][0-9]{0,2}$') then
    raise exception 'capacity_sandbox_admission_denied';
  end if;
  if scope = 'public' then
    perform 1 from public.capacity_public_checkout where enabled and terms_version = p_terms for share;
    if not found then raise exception 'capacity_sandbox_admission_denied'; end if;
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
    -- Only an unpaid, unbound account Workspace of this Owner may be admitted.
    if w.plan_id is distinct from 'pilot' or w.commercial_option is distinct from 'pilot_only'
       or w.billing_status is distinct from 'pending_payment_setup' or w.workspace_access_mode is distinct from 'active'
       or w.billing_manual_override is distinct from false or w.billing_suspended_at is not null
       or w.stripe_customer_id is not null or w.stripe_subscription_id is not null
       or w.stripe_checkout_session_id is not null or w.stripe_payment_intent_id is not null
       or coalesce(w.test_access_flags, '{}') - 'account_workspace' - 'capacity_checkout' <> '{}'
       or coalesce(w.test_access_flags ->> 'capacity_checkout', scope) <> scope
       or not exists(select 1 from public.workspace_members where workspace_id=w.id and user_id=p_user and role='owner')
       or exists(select 1 from public.workspace_stripe_billing_events where workspace_id=w.id or workspace_id_candidate=w.id) then
      raise exception 'capacity_sandbox_admission_conflict';
    end if;
    select * into admission from public.workspace_capacity_checkout_contracts where workspace_id = w.id for update;
    if found then
      if admission.owner_user_id <> p_user then raise exception 'capacity_sandbox_admission_conflict'; end if;
      if p_released_session is null and admission.package_id = p_package and admission.price_id = p_price
         and admission.admitted_until > statement_timestamp() + interval '100 minutes'
         and w.payment_terms_version = p_terms and w.payment_terms_accepted_by_user_id = p_user then
        return w.id;
      end if;
      if exists(select 1 from public.workspace_capacity_checkout_sessions
        where workspace_id = w.id and session_id is distinct from p_released_session) then
        raise exception 'capacity_checkout_session_open';
      end if;
      delete from public.workspace_capacity_checkout_sessions where workspace_id = w.id;
    end if;
    update public.workspaces set payment_collection_method = 'card', payment_terms_version = p_terms,
      payment_terms_accepted_at = statement_timestamp(), payment_terms_accepted_by_user_id = p_user,
      test_access_flags = coalesce(test_access_flags, '{}') || jsonb_build_object('capacity_checkout', scope),
      billing_updated_at = statement_timestamp(), billing_updated_by_user_id = p_user
     where id = w.id;
  else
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
      false, p_terms, statement_timestamp(), p_user, jsonb_build_object('capacity_checkout', scope), 'active',
      statement_timestamp(), p_user
    ) returning * into w;
    insert into public.workspace_members (workspace_id, user_id, role) values (w.id, p_user, 'owner');
  end if;
  insert into public.workspace_capacity_checkout_contracts
    (workspace_id, owner_user_id, billing_contract_version, package_id, price_id, admitted_until)
    values (w.id, p_user, 'capacity_v2', p_package, p_price, statement_timestamp() + interval '12 hours')
    on conflict (workspace_id) do update set package_id = excluded.package_id, price_id = excluded.price_id,
      admitted_at = excluded.admitted_at, admitted_until = excluded.admitted_until;
  return w.id;
end $fn$;
revoke all on function public.prepare_capacity_sandbox_workspace(uuid,text,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.prepare_capacity_sandbox_workspace(uuid,text,text,text,text,text) to service_role;

-- Without a session: return the one already handed out. With a session: record
-- it once for exactly the admission it was created for.
create function public.capacity_checkout_session(p_user uuid, p_workspace uuid, p_session text, p_admitted_until timestamptz)
returns text language plpgsql security definer set search_path = '' as $fn$
declare target uuid; recorded text;
begin
  if auth.role() is distinct from 'service_role' or p_user is null then raise exception 'capacity_checkout_session_denied'; end if;
  select c.workspace_id into target from public.workspace_capacity_checkout_contracts c
    join public.workspaces ws on ws.id=c.workspace_id and ws.owner_user_id=p_user
   where c.owner_user_id=p_user and (p_session is null
     or (c.workspace_id=p_workspace and c.admitted_until=p_admitted_until)) for update of c;
  if target is null then
    if p_session is null then return null; end if;
    raise exception 'capacity_checkout_session_denied';
  end if;
  if p_session is not null then
    insert into public.workspace_capacity_checkout_sessions(workspace_id, session_id) values (target, p_session)
      on conflict (workspace_id) do nothing;
  end if;
  select session_id into recorded from public.workspace_capacity_checkout_sessions where workspace_id=target;
  return recorded;
end $fn$;
revoke all on function public.capacity_checkout_session(uuid,uuid,text,timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.capacity_checkout_session(uuid,uuid,text,timestamptz) to service_role;

-- Keep a disabled or misdirected application from activating an admitted
-- Sandbox Workspace through the generic Billing projection.
create function public.guard_capacity_sandbox_billing()
returns trigger language plpgsql set search_path = '' as $fn$
begin
  if old.test_access_flags ? 'capacity_checkout'
    and new.test_access_flags->'capacity_checkout' is distinct from old.test_access_flags->'capacity_checkout' then
    raise exception 'capacity_sandbox_marker_is_immutable';
  end if;
  if new.test_access_flags ? 'capacity_checkout'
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

-- Keep initial Checkout admission immutable. Store each authorized transition
-- beside it and retain applied history as the recurring Price authority.
create table public.workspace_capacity_package_changes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspace_capacity_checkout_contracts(workspace_id) on delete cascade,
  owner_user_id uuid not null,
  from_price_id text not null references fanmind_capacity_private.package_prices(price_id),
  to_price_id text not null references fanmind_capacity_private.package_prices(price_id),
  period_start bigint not null,
  effective_at bigint not null,
  stripe_schedule_id text unique check (stripe_schedule_id ~ '^sub_sched_[A-Za-z0-9_]+$'),
  status text not null check (status in ('preparing','scheduled','withdrawing','withdrawn','applied','ended')),
  created_at timestamptz not null default statement_timestamp(),
  check (from_price_id <> to_price_id and period_start > 0 and effective_at > period_start),
  check (status not in ('scheduled','withdrawing','withdrawn','applied') or stripe_schedule_id is not null)
);
alter table public.workspace_capacity_package_changes enable row level security;
revoke all on public.workspace_capacity_package_changes from public, anon, authenticated, service_role;
create unique index capacity_package_change_pending on public.workspace_capacity_package_changes(workspace_id)
  where status in ('preparing','scheduled','withdrawing');
create unique index capacity_package_change_applied on public.workspace_capacity_package_changes(workspace_id,effective_at desc)
  where status='applied';

-- Serialize the two provider commands against pending package changes. This
-- record coordinates retries; the signed Billing receipt owns Workspace state.
create table public.workspace_capacity_cancellation_requests (
  workspace_id uuid primary key references public.workspace_capacity_checkout_contracts(workspace_id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  desired boolean not null,
  period_start bigint not null,
  effective_at bigint not null,
  reconciled_at timestamptz,
  check (period_start > 0 and effective_at > period_start)
);
alter table public.workspace_capacity_cancellation_requests enable row level security;
revoke all on public.workspace_capacity_cancellation_requests from public, anon, authenticated, service_role;

create function public.capacity_sandbox_package_change(
  p_workspace uuid,p_user uuid,p_action text,p_price text,p_request uuid,p_schedule text
) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  w public.workspaces%rowtype;
  initial public.workspace_capacity_checkout_contracts%rowtype;
  entitlement public.ai_capacity_workspace_entitlements%rowtype;
  change public.workspace_capacity_package_changes%rowtype;
  previous public.workspace_capacity_package_changes%rowtype;
  cancellation public.workspace_capacity_cancellation_requests%rowtype;
  desired_cancellation boolean;
  current_price text;
  target_package text;
  current_package text;
  started bigint;
  boundary bigint;
  owner_targets uuid[];
begin
  if auth.role() is distinct from 'service_role' or p_action is null or p_user is null then
    raise exception 'capacity_package_change_denied';
  end if;
  if p_workspace is null then
    select array_agg(c.workspace_id) into owner_targets from public.workspace_capacity_checkout_contracts c
      join public.workspaces ws on ws.id=c.workspace_id and ws.owner_user_id=p_user
      where c.owner_user_id=p_user and ws.test_access_flags ? 'capacity_checkout';
    if cardinality(owner_targets) is distinct from 1 then raise exception 'capacity_package_change_denied'; end if;
    p_workspace:=owner_targets[1];
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_workspace::text,41001));
  select * into w from public.workspaces where id=p_workspace and owner_user_id=p_user for share;
  if not found or coalesce(w.test_access_flags->>'capacity_checkout','') not in ('synthetic','public')
    or w.billing_manual_override is distinct from false or w.stripe_customer_id is null or w.stripe_subscription_id is null
    or not exists(select 1 from public.workspace_members where workspace_id=p_workspace and user_id=p_user and role='owner')
    or not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null and deleted_at is null
      and (w.test_access_flags->>'capacity_checkout'='public' or raw_app_meta_data->'capacity_checkout_synthetic'='true'::jsonb)) then
    raise exception 'capacity_package_change_denied';
  end if;
  select * into strict initial from public.workspace_capacity_checkout_contracts where workspace_id=p_workspace and owner_user_id=p_user;
  select * into change from public.workspace_capacity_package_changes where workspace_id=p_workspace
    and status in ('preparing','scheduled','withdrawing') for update;
  if change.id is not null and change.owner_user_id<>p_user then raise exception 'capacity_package_change_denied'; end if;
  select * into previous from public.workspace_capacity_package_changes
    where workspace_id=p_workspace and status='applied' order by effective_at desc limit 1;
  current_price:=coalesce(previous.to_price_id,initial.price_id);
  select package_id into strict current_package from fanmind_capacity_private.package_prices where price_id=current_price and active;
  select * into cancellation from public.workspace_capacity_cancellation_requests where workspace_id=p_workspace and reconciled_at is null for update;

  if p_action in ('cancel_request','cancel_revoke') then
    if change.id is not null then raise exception 'capacity_package_change_withdraw_required'; end if;
    desired_cancellation:=p_action='cancel_request';
    select * into strict entitlement from public.ai_capacity_workspace_entitlements where workspace_id=p_workspace;
    started:=extract(epoch from entitlement.period_start)::bigint;
    boundary:=extract(epoch from entitlement.period_end)::bigint;
    if w.billing_status is distinct from 'active' or w.workspace_access_mode is distinct from 'active'
      or w.billing_suspended_at is not null or entitlement.package_id<>current_package
      or w.billing_current_period_end_at is distinct from entitlement.period_end
      or entitlement.period_start>clock_timestamp() or entitlement.period_end<=clock_timestamp()+interval '2 minutes'
      or (w.subscription_effective_end_at is not null and w.subscription_effective_end_at is distinct from entitlement.period_end) then
      raise exception 'capacity_sandbox_cancellation_denied';
    end if;
    if cancellation.id is not null then
      if cancellation.desired is distinct from desired_cancellation or cancellation.effective_at<>boundary
        or cancellation.period_start<>started then raise exception 'capacity_sandbox_cancellation_pending'; end if;
    elsif w.subscription_cancel_at_period_end is distinct from desired_cancellation then
      insert into public.workspace_capacity_cancellation_requests(workspace_id,desired,period_start,effective_at)
        values(p_workspace,desired_cancellation,started,boundary)
        on conflict (workspace_id) do update set id=excluded.id,desired=excluded.desired,
          period_start=excluded.period_start,effective_at=excluded.effective_at,reconciled_at=null
        returning * into cancellation;
    end if;
  elsif p_action='begin' then
    if cancellation.id is not null then raise exception 'capacity_sandbox_cancellation_pending'; end if;
    if change.id is not null and (change.to_price_id is distinct from p_price or change.status='withdrawing'
      or change.effective_at<=extract(epoch from clock_timestamp())) then
      raise exception 'capacity_package_change_pending';
    end if;
    if change.id is null then
      select * into strict entitlement from public.ai_capacity_workspace_entitlements where workspace_id=p_workspace;
      select package_id into strict target_package from fanmind_capacity_private.package_prices where price_id=p_price and active;
      started:=extract(epoch from entitlement.period_start)::bigint;
      boundary:=extract(epoch from entitlement.period_end)::bigint;
      if p_price is null or p_price=current_price or not entitlement.active or entitlement.package_id<>current_package
        or w.billing_status is distinct from 'active' or w.workspace_access_mode is distinct from 'active'
        or w.billing_suspended_at is not null or w.subscription_cancel_at_period_end is not false
        or w.subscription_effective_end_at is not null or entitlement.period_end is distinct from w.billing_current_period_end_at
        or entitlement.period_start>clock_timestamp() or entitlement.period_end<=clock_timestamp()+interval '2 minutes'
        or not exists(select 1 from public.ai_capacity_admin_policy where singleton_id=1 and global_capacity_enabled
          and not emergency_spend_freeze and package_sales_activation_ready
          and case target_package when 'capacity_99' then package_99_sales_enabled
            when 'capacity_199' then package_199_sales_enabled when 'capacity_312' then package_312_sales_enabled end) then
        raise exception 'capacity_package_change_denied';
      end if;
      insert into public.workspace_capacity_package_changes
        (workspace_id,owner_user_id,from_price_id,to_price_id,period_start,effective_at,status)
        values(p_workspace,p_user,current_price,p_price,started,boundary,'preparing') returning * into change;
    end if;
  elsif p_action<>'status' then
    if change.id is null or change.id is distinct from p_request or change.effective_at<=extract(epoch from clock_timestamp())
      or (p_action in ('bind','schedule','withdraw') and w.subscription_cancel_at_period_end is not false) then
      raise exception 'capacity_package_change_conflict';
    end if;
    if p_action='bind' and change.status='preparing' and p_schedule ~ '^sub_sched_[A-Za-z0-9_]+$'
      and (change.stripe_schedule_id is null or change.stripe_schedule_id=p_schedule) then
      update public.workspace_capacity_package_changes set stripe_schedule_id=p_schedule where id=change.id returning * into change;
    elsif p_action='schedule' and change.status in ('preparing','scheduled') and change.stripe_schedule_id=p_schedule then
      update public.workspace_capacity_package_changes set status='scheduled' where id=change.id returning * into change;
    elsif p_action='withdraw' and change.status in ('scheduled','withdrawing') and change.stripe_schedule_id is not null
      and change.effective_at>extract(epoch from clock_timestamp()+interval '2 minutes') then
      update public.workspace_capacity_package_changes set status='withdrawing' where id=change.id returning * into change;
    elsif p_action='withdrawn' and change.status='withdrawing' and change.stripe_schedule_id=p_schedule then
      update public.workspace_capacity_package_changes set status='withdrawn' where id=change.id returning * into change;
    else raise exception 'capacity_package_change_conflict';
    end if;
  end if;
  return jsonb_build_object('customerId',w.stripe_customer_id,'subscriptionId',w.stripe_subscription_id,
    'workspaceId',w.id,'currentPackage',current_package,'currentPrice',current_price,'cancellationPending',w.subscription_cancel_at_period_end,
    'previousScheduleId',previous.stripe_schedule_id,'previousRequestId',previous.id,
    'cancellationIntent',case when cancellation.id is not null then jsonb_build_object('id',cancellation.id,
      'desired',cancellation.desired,'startsAt',cancellation.period_start,'effectiveAt',cancellation.effective_at) else null end,
    'change',case when change.id is not null and change.status <> 'withdrawn' then jsonb_build_object(
      'id',change.id,'fromPrice',change.from_price_id,'toPrice',change.to_price_id,'status',change.status,
      'startsAt',change.period_start,'effectiveAt',change.effective_at,'scheduleId',change.stripe_schedule_id,
      'createdAt',floor(extract(epoch from change.created_at))::bigint,
      'toPackage',(select package_id from fanmind_capacity_private.package_prices where price_id=change.to_price_id)) else null end);
end $fn$;
revoke all on function public.capacity_sandbox_package_change(uuid,uuid,text,text,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.capacity_sandbox_package_change(uuid,uuid,text,text,uuid,text) to service_role;

-- Return only the existing authority and ledger evidence for an admitted test Workspace.
-- A signed Checkout may propose an unbound Workspace; other events require a known
-- Workspace, or remain in the canonical event ledger until Checkout supplies a binding.
create function public.read_capacity_sandbox_billing_context(
  p_workspace uuid, p_customer text, p_subscription text, p_references jsonb
) returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare ids uuid[]; w public.workspaces%rowtype; a public.workspace_capacity_checkout_contracts%rowtype;
  s public.workspace_stripe_billing_streams%rowtype; pending jsonb; bindings jsonb;
  current_price text; change public.workspace_capacity_package_changes%rowtype;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'capacity_sandbox_context_denied'; end if;
  select array_agg(distinct ws.id) into ids from public.workspaces ws
   join public.workspace_capacity_checkout_contracts c on c.workspace_id=ws.id
   where ws.test_access_flags ? 'capacity_checkout'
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
       and (w.test_access_flags->>'capacity_checkout'='public' or u.raw_app_meta_data->'capacity_checkout_synthetic'='true'::jsonb)) then
    raise exception 'capacity_sandbox_context_conflict';
  end if;
  select * into s from public.workspace_stripe_billing_streams where workspace_id=w.id and event_stream='lifecycle';
  select coalesce((select to_price_id from public.workspace_capacity_package_changes
    where workspace_id=w.id and status='applied' order by effective_at desc limit 1),a.price_id) into current_price;
  select * into change from public.workspace_capacity_package_changes where workspace_id=w.id and status='scheduled';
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
    'subscriptionId',coalesce(w.stripe_subscription_id,s.stripe_subscription_id), 'basePriceId',current_price,
    'packageChange',case when change.id is not null then jsonb_build_object('id',change.id,'fromPrice',change.from_price_id,
      'toPrice',change.to_price_id,'effectiveAt',change.effective_at,'scheduleId',change.stripe_schedule_id,
      'toPackage',(select package_id from fanmind_capacity_private.package_prices where price_id=change.to_price_id)) else null end,
    'revision',coalesce(s.projection_revision,0),'lastEventCreatedAt',s.last_event_created_at,
    'admittedUntil',a.admitted_until,'bound',w.stripe_customer_id is not null, 'pendingEvents',pending,'objectBindings',bindings,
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
  current_price text; expected_package text; applied_change boolean;
  change public.workspace_capacity_package_changes%rowtype; paid_line jsonb;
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
  select coalesce((select to_price_id from public.workspace_capacity_package_changes
    where workspace_id=target and status='applied' order by effective_at desc limit 1),admission.price_id) into current_price;
  select * into change from public.workspace_capacity_package_changes where workspace_id=target
    and status in ('preparing','scheduled','withdrawing') for update;
  applied_change:=current_price is distinct from snapshot->>'basePriceId';
  select package_id into strict expected_package from fanmind_capacity_private.package_prices
    where price_id=snapshot->>'basePriceId' and active for share;
  if coalesce(workspace.test_access_flags->>'capacity_checkout','') not in ('synthetic','public')
     or workspace.billing_manual_override is distinct from false or admission.owner_user_id<>workspace.owner_user_id
     or not exists(select 1 from auth.users u where u.id=workspace.owner_user_id and u.deleted_at is null
       and (workspace.test_access_flags->>'capacity_checkout'='public' or u.raw_app_meta_data->'capacity_checkout_synthetic'='true'::jsonb))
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
  if applied_change then
    paid_line:=snapshot->'transitionInvoice';
    if change.id is null or change.status<>'scheduled' or change.owner_user_id<>workspace.owner_user_id
      or change.from_price_id<>current_price or change.to_price_id is distinct from snapshot->>'basePriceId'
      or change.id::text is distinct from snapshot->>'transitionId' or snapshot->'items'->0->>'start' is distinct from change.effective_at::text
      or (snapshot->>'observedAt')::timestamptz<to_timestamp(change.effective_at)
      or (snapshot->>'status'='active' and (not coalesce((paid_line->>'verified')::boolean,false)
        or paid_line->>'invoiceId' is distinct from snapshot->'latestInvoice'->>'id'
        or paid_line->>'priceId' is distinct from change.to_price_id
        or paid_line->>'periodStart' is distinct from change.effective_at::text
        or paid_line->>'periodEnd' is distinct from snapshot->'items'->0->>'end')) then
      raise exception 'capacity_sandbox_package_change_unconfirmed';
    end if;
  elsif change.id is not null and snapshot->>'status'='active'
    and (snapshot->'items'->0->>'start')::bigint>=change.effective_at then
    raise exception 'capacity_sandbox_package_change_unresolved';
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
     or coalesce(workspace.test_access_flags->>'capacity_checkout','') not in ('synthetic','public') then
    raise exception 'capacity_sandbox_finish_denied';
  end if;
  perform 1 from auth.users u where u.id=workspace.owner_user_id and u.email_confirmed_at is not null
    and u.deleted_at is null
    and (workspace.test_access_flags->>'capacity_checkout'='public' or u.raw_app_meta_data->'capacity_checkout_synthetic'='true'::jsonb) for share;
  if not found then raise exception 'capacity_sandbox_finish_denied'; end if;
  select * into entitlement from public.ai_capacity_workspace_entitlements where workspace_id=target for update;
  if receipt.result_status='duplicate_reconciliation' then
    -- Successful first execution committed the three steps together. Never run
    -- the writer again against a possibly newer lifecycle for a replay.
    return receipt.result_revision;
  end if;
  update public.workspace_capacity_cancellation_requests c set reconciled_at=statement_timestamp()
    where c.workspace_id=target and c.reconciled_at is null and (
      snapshot->>'status' in ('canceled','incomplete_expired')
      or c.effective_at<(snapshot->'items'->0->>'end')::bigint
      or (c.effective_at=(snapshot->'items'->0->>'end')::bigint and c.desired=(snapshot->>'cancelAtPeriodEnd')::boolean
        and (snapshot->>'cancelAt' is null or (c.desired and (snapshot->>'cancelAt')::bigint=c.effective_at))));
  if snapshot->>'status' in ('canceled','incomplete_expired') and change.id is not null then
    update public.workspace_capacity_package_changes set status='ended' where id=change.id;
  end if;
  if applied_change and snapshot->>'status'<>'active' then
    -- Billing records dunning, but the new package has not been paid for.
    if entitlement.active is distinct from false then raise exception 'capacity_sandbox_entitlement_unconfirmed'; end if;
    return receipt.result_revision;
  end if;
  if applied_change and entitlement.period_end is distinct from to_timestamp(change.effective_at) then
    raise exception 'capacity_sandbox_package_change_unconfirmed';
  end if;
  revision:=public.sync_ai_capacity_entitlement(p_snapshot,p_envelope,coalesce(entitlement.revision,0));
  select * into strict entitlement from public.ai_capacity_workspace_entitlements where workspace_id=target;
  if revision<>entitlement.revision or entitlement.package_id<>expected_package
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
  if applied_change then
    update public.workspace_capacity_package_changes set status='applied' where id=change.id;
  end if;
  return receipt.result_revision;
end $fn$;
revoke all on function public.finish_capacity_sandbox_billing(text,text) from public, anon, authenticated, service_role;
grant execute on function public.finish_capacity_sandbox_billing(text,text) to service_role;

commit;

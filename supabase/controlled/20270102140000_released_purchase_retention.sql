-- Draft. Ends the storage of Stripe IDs that no Workspace owns any more.
-- Needs 20270102120000_capacity_repurchase.sql and has to be installed before the
-- first purchase is released. Changes no existing row. The periods below are
-- proposals, see docs/legal/RELEASED_PURCHASE_RETENTION.md.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $guard$
begin
  if to_regprocedure('public.release_refunded_capacity_purchase(uuid,text,text)') is null
     or to_regclass('public.admin_notifications') is null or to_regclass('public.operations_audit_log') is null then
    raise exception using errcode = '55000', message = 'released_purchase_retention_predecessor_missing';
  end if;
  -- An earlier release can no longer be assigned to its Workspace.
  if exists (select 1 from public.workspace_stripe_billing_events
    where workspace_id is null and workspace_id_candidate is null and processing_state = 'ignored') then
    raise exception using errcode = '55000', message = 'released_purchase_retention_too_late';
  end if;
end
$guard$;

-- The periods in days. One row, changed with a plain update.
create table public.billing_retention_settings (
  singleton boolean primary key default true check (singleton),
  ownerless_event_days integer not null default 90 check (ownerless_event_days between 30 and 3650),
  admin_reference_days integer not null default 365 check (admin_reference_days between 30 and 3650)
);
insert into public.billing_retention_settings default values;

-- Which Workspace a released purchase belonged to. Goes with the Workspace.
create table public.workspace_released_capacity_purchases (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  stripe_customer_id text not null,
  stripe_subscription_id text not null,
  released_at timestamptz not null default statement_timestamp(),
  primary key (workspace_id, stripe_subscription_id)
);

alter table public.billing_retention_settings enable row level security;
alter table public.workspace_released_capacity_purchases enable row level security;
revoke all on table public.billing_retention_settings, public.workspace_released_capacity_purchases
  from public, anon, authenticated, service_role;
grant select, update (ownerless_event_days, admin_reference_days) on table public.billing_retention_settings to service_role;

create function public.remember_released_capacity_purchase()
returns trigger language plpgsql set search_path = '' as $function$
begin
  insert into public.workspace_released_capacity_purchases (workspace_id, stripe_customer_id, stripe_subscription_id)
  values (coalesce(old.workspace_id, old.workspace_id_candidate), new.stripe_customer_id, new.stripe_subscription_id)
  on conflict do nothing;
  return null;
end
$function$;
revoke all on function public.remember_released_capacity_purchase() from public, anon, authenticated, service_role;
create trigger remember_released_capacity_purchase after update on public.workspace_stripe_billing_events
  for each row when (coalesce(old.workspace_id, old.workspace_id_candidate) is not null
    and new.workspace_id is null and new.workspace_id_candidate is null
    and new.processing_state = 'ignored' and new.processing_reason = 'stale_event' and new.stripe_subscription_id is not null)
  execute function public.remember_released_capacity_purchase();

-- Runs when the Workspace is deleted. It has to run BEFORE the cascade removes
-- the row: only then PostgreSQL uses the rights of the table owner. An AFTER
-- trigger would use those of the caller, who may not delete events, and would
-- stop the deletion of the whole account.
create function public.forget_released_capacity_purchase()
returns trigger language plpgsql set search_path = '' as $function$
begin
  delete from public.workspace_stripe_billing_events e
   where e.workspace_id is null and e.workspace_id_candidate is null
     and e.processing_state = 'ignored' and e.processing_reason = 'stale_event'
     and (e.stripe_subscription_id = old.stripe_subscription_id
       or (e.stripe_subscription_id is null and e.stripe_customer_id = old.stripe_customer_id));
  return old;
end
$function$;
revoke all on function public.forget_released_capacity_purchase() from public, anon, authenticated, service_role;
create trigger forget_released_capacity_purchase before delete on public.workspace_released_capacity_purchases
  for each row execute function public.forget_released_capacity_purchase();

-- Every stored Stripe event also clears what has expired, so no timer is needed.
-- A failure here never stops the event itself, and a locked table delays it only
-- briefly: each wait ends after one second and is then such a failure.
create function public.expire_ownerless_billing_references()
returns trigger language plpgsql set search_path = '' set lock_timeout = '1s' as $function$
declare
  v_event_days integer;
  v_admin_days integer;
begin
  select ownerless_event_days, admin_reference_days into strict v_event_days, v_admin_days
    from public.billing_retention_settings;

  -- Never an event that an existing Workspace may still need.
  delete from public.workspace_stripe_billing_events where event_id in (
    select e.event_id from public.workspace_stripe_billing_events e
     where e.workspace_id is null
       and e.signature_verified_at < statement_timestamp() - make_interval(days => v_event_days)
       and not exists (select 1 from public.workspaces w where w.id = e.workspace_id_candidate
         or w.stripe_customer_id = e.stripe_customer_id or w.stripe_subscription_id = e.stripe_subscription_id)
       and not exists (select 1 from public.workspace_stripe_billing_streams s
         where s.stripe_customer_id = e.stripe_customer_id or s.stripe_subscription_id = e.stripe_subscription_id)
       and not exists (select 1 from public.workspace_released_capacity_purchases r
         where r.stripe_customer_id = e.stripe_customer_id or r.stripe_subscription_id = e.stripe_subscription_id)
     order by e.signature_verified_at limit 100 for update of e skip locked);

  delete from public.admin_notifications where id in (
    select n.id from public.admin_notifications n
     where n.source in ('capacity_foreign_discount', 'capacity_payment_reversal')
       and n.created_at < statement_timestamp() - make_interval(days => v_admin_days)
       and not exists (select 1 from public.workspaces w where w.id::text = n.metadata ->> 'workspace_id')
     order by n.created_at limit 100 for update of n skip locked);

  -- The decision itself stays in the log, only the invoice number goes.
  update public.operations_audit_log set technical_reference = null where id in (
    select a.id from public.operations_audit_log a
     where a.action in ('allow_capacity_repurchase', 'activate_foreign_discount_purchase', 'resolve_payment_reversal')
       and a.technical_reference is not null
       and a.created_at < statement_timestamp() - make_interval(days => v_admin_days)
       and not exists (select 1 from public.workspaces w where w.id = a.target_id)
     order by a.created_at limit 100 for update of a skip locked);
  return null;
exception when others then
  raise warning 'billing_retention_failed';
  return null;
end
$function$;
revoke all on function public.expire_ownerless_billing_references() from public, anon, authenticated, service_role;
create trigger expire_ownerless_billing_references after insert on public.workspace_stripe_billing_events
  for each statement execute function public.expire_ownerless_billing_references();
commit;

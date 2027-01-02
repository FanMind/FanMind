-- Rollback of 20270102140000_released_purchase_retention.sql. Stops while a released
-- purchase exists: without the table its Stripe IDs could never be assigned again.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $guard$
begin
  if exists (select 1 from public.workspace_released_capacity_purchases) then
    raise exception using errcode = '55000', message = 'released_purchase_retention_in_use';
  end if;
end
$guard$;
drop trigger expire_ownerless_billing_references on public.workspace_stripe_billing_events;
drop trigger remember_released_capacity_purchase on public.workspace_stripe_billing_events;
drop table public.workspace_released_capacity_purchases, public.billing_retention_settings;
drop function public.expire_ownerless_billing_references();
drop function public.remember_released_capacity_purchase();
drop function public.forget_released_capacity_purchase();
commit;

-- Rollback of 20270102120000_capacity_repurchase.sql. Purchases already released stay released.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop trigger if exists settle_released_capacity_event on public.workspace_stripe_billing_events;
drop function if exists public.settle_released_capacity_event();
drop function if exists public.is_released_capacity_purchase(text, text);
drop function if exists public.release_refunded_capacity_purchase(uuid, text, text);
commit;

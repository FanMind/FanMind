-- Rollback of ai_capacity_sandbox_customer_chain.sql, only while nothing was ever
-- sold or prepared. It stops before any change once one of the tables has a row,
-- a Workspace carries the purchase marker or a later file is still installed.
-- The credit tables and workspace_capacity_checkout_contracts stay installed.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local row_security = off;
select pg_advisory_xact_lock(hashtextextended('fanmind-capacity-install-v1', 0));
lock table public.workspaces, public.workspace_capacity_checkout_contracts, public.workspace_capacity_checkout_sessions,
  public.workspace_capacity_package_changes, public.workspace_capacity_cancellation_requests, public.capacity_public_checkout
  in access exclusive mode;
do $rollback$
begin
  if exists (select from pg_catalog.pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('release_refunded_capacity_purchase', 'is_released_capacity_purchase', 'settle_released_capacity_event')) then
    raise exception 'capacity_purchase_rollback_repurchase_installed';
  end if;
  if exists (select from public.workspace_capacity_checkout_contracts) or exists (select from public.workspace_capacity_checkout_sessions)
     or exists (select from public.workspace_capacity_package_changes) or exists (select from public.workspace_capacity_cancellation_requests)
     or exists (select from public.capacity_public_checkout) or exists (select from public.workspaces where test_access_flags ? 'capacity_checkout') then
    raise exception 'capacity_purchase_rollback_in_use';
  end if;
end $rollback$;
drop trigger guard_capacity_sandbox_billing on public.workspaces;
drop function public.guard_capacity_sandbox_billing();
drop function public.finish_capacity_sandbox_billing(text, text);
drop function public.read_capacity_sandbox_billing_context(uuid, text, text, jsonb);
drop function public.capacity_sandbox_package_change(uuid, uuid, text, text, uuid, text);
drop function public.capacity_checkout_session(uuid, uuid, text, timestamptz);
drop function public.prepare_capacity_sandbox_workspace(uuid, text, text, text, text, text);
drop table public.workspace_capacity_cancellation_requests;
drop table public.workspace_capacity_package_changes;
drop table public.workspace_capacity_checkout_sessions;
drop table public.capacity_public_checkout;
commit;

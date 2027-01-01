-- Controlled Staging-only extension of social_provider_connections.sql: allows
-- the read-only Threads provider. Never apply through a normal deploy/db push.
-- No provider calls, no activation, no new grants. Existing X/TikTok rows stay.
-- After this file the base schema verification reports drift by design, because
-- it compares with the unextended artifact. See docs/integrations/THREADS.md.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
do $preflight$
begin
  if (select count(*) from pg_constraint where contype='c'
      and conrelid in ('public.social_provider_connections'::regclass,'public.social_provider_oauth_attempts'::regclass)
      and conname in ('social_provider_connections_provider_check','social_provider_oauth_attempts_provider_check')
      and pg_get_constraintdef(oid) = 'CHECK ((provider = ANY (ARRAY[''tiktok''::text, ''x''::text])))') <> 2
    or to_regprocedure('public.fanmind_social_claim_read(uuid,uuid,text,uuid,uuid,boolean)') is null
  then raise exception 'social_threads_base_schema_required'; end if;
end $preflight$;
alter table public.social_provider_connections drop constraint social_provider_connections_provider_check,
  add constraint social_provider_connections_provider_check check (provider in ('tiktok','x','threads'));
alter table public.social_provider_oauth_attempts drop constraint social_provider_oauth_attempts_provider_check,
  add constraint social_provider_oauth_attempts_provider_check check (provider in ('tiktok','x','threads'));
-- Same body as before; only the providers with a read preview changed.
-- "create or replace" keeps the service-role-only execute grant.
create or replace function public.fanmind_social_claim_read(p_workspace uuid,p_user uuid,p_provider text,p_revision uuid,p_lease uuid,p_initial_only boolean default false)
returns setof public.social_provider_connections language plpgsql security invoker set search_path = '' as $$
begin
  if not public.fanmind_social_owner(p_workspace,p_user) or p_provider not in ('x','threads') or p_lease is null then return; end if;
  return query update public.social_provider_connections set lease_id=p_lease,lease_until=now()+interval '2 minutes',next_read_at=now()+interval '15 minutes',initial_read_pending=false
  where workspace_id=p_workspace and provider=p_provider and revision=p_revision and next_read_at<=now()
    and (lease_until is null or lease_until<now()) and (not p_initial_only or initial_read_pending) returning *;
end $$;
commit;

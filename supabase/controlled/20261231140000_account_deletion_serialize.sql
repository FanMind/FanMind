-- PROPOSAL v2 / CONTROLLED / UNAPPLIED. Never run from a Web deploy or `supabase db push`.
-- Apply at a quiet time with no account deletion running.
-- The trigger sits on auth.users and is NOT contained in backups or dumps of the
-- public schema only: after such a restore run this script again.
-- A deletion that waits longer than 8s for another one aborts with SQLSTATE
-- 55P03 and nothing of it is applied; repeat it (processor: --resume).
-- Two concurrent Auth user deletions can deadlock: each first removes its own
-- Workspaces (cascade) and then clears references in the other's rows
-- (ON DELETE SET NULL). This serializes Auth user deletions. The statement-level
-- trigger runs before the first row of the statement is locked; the lock is
-- released at commit or rollback. No data, grant or key is changed. Idempotent.
-- Not covered: a concurrent direct write to workspace_analysis_settings.
-- Rollback: 20261231140000_account_deletion_serialize_rollback.sql
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create or replace function public.serialize_account_deletion()
returns trigger
language plpgsql
security invoker
set search_path = ''
set lock_timeout = '8s'
as $function$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('fanmind.account_deletion', 0));
  return null;
end
$function$;

revoke all on function public.serialize_account_deletion()
  from public, anon, authenticated, service_role;

-- "or replace" needs only TRIGGER on auth.users, a DROP would need ownership.
create or replace trigger fanmind_serialize_account_deletion
  before delete on auth.users
  for each statement execute function public.serialize_account_deletion();

commit;

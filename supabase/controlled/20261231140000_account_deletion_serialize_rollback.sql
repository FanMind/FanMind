-- Rollback v2 of 20261231140000_account_deletion_serialize.sql. No data is touched.
-- Apply at a quiet time with no account deletion running.
--
-- DROP TRIGGER needs ownership of auth.users. On Supabase the role postgres is no
-- superuser and may not own that table; this script then fails with
-- "must be owner of relation users" and changes nothing. Emergency path: run only
-- the statement below (as the owner of the function). The trigger stays but no
-- longer locks anything. Re-running the v2 script restores the lock.
--
--   create or replace function public.serialize_account_deletion()
--   returns trigger language plpgsql security invoker set search_path = ''
--   as $function$ begin return null; end $function$;
--
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

drop trigger if exists fanmind_serialize_account_deletion on auth.users;
drop function if exists public.serialize_account_deletion();

commit;

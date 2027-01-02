-- Rollback of 20270102090000_free_access_codes.sql. Deletes the list of codes.
-- Access that was already granted stays and is managed in the admin area.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop function if exists public.set_free_access_ai_limit(uuid, uuid, integer);
drop function if exists public.release_expired_free_workspace(uuid);
drop function if exists public.redeem_free_access_code(uuid, text);
drop table if exists public.free_access_codes;
commit;

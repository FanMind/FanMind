-- Rollback of 20261231160000_merge_workspace_contacts.sql: removes the merge
-- function. The app then merges step by step as before. Contacts that were
-- already merged stay merged. Safe to run again. Changes no rows.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if current_user <> 'postgres' then
    raise exception 'contact_merge_function_wrong_role';
  end if;
  if exists (
    select 1 from pg_proc
     where pronamespace = 'public'::regnamespace
       and proname = 'merge_workspace_contacts'
       and md5(replace(prosrc, E'\r', '')) not in (
         '6d19358332af793df41b4e9185f9ea72', '9c328366288d93c4b9ab1b52d58cea79')
  ) then
    raise exception 'contact_merge_function_unexpected_function';
  end if;
end
$preflight$;

drop function if exists public.merge_workspace_contacts(uuid, uuid, uuid[], boolean, boolean);

notify pgrst, 'reload schema';

commit;

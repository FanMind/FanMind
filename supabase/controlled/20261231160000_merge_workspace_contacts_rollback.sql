-- Rollback of 20261231160000_merge_workspace_contacts.sql: removes the merge
-- function, the six insert triggers and their function. The app then merges
-- step by step as before. Contacts that were already merged stay merged.
-- Safe to run again. Changes no rows.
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
       and md5(replace(prosrc, E'\r', '')) <> '79473568abf4bc6d8729c5e43d3a0175'
  ) or exists (
    select 1 from pg_proc
     where pronamespace = 'public'::regnamespace
       and proname = 'redirect_merged_contact_reference'
       and md5(replace(prosrc, E'\r', '')) <> '50a45405c04fbe03fbd16af2792ac928'
  ) then
    raise exception 'contact_merge_function_unexpected_function';
  end if;
end
$preflight$;

drop function if exists public.merge_workspace_contacts(uuid, uuid, uuid[], boolean, boolean);
drop trigger if exists redirect_merged_contact_reference on public.conversations;
drop trigger if exists redirect_merged_contact_reference on public.conversation_messages;
drop trigger if exists redirect_merged_contact_reference on public.memories;
drop trigger if exists redirect_merged_contact_reference on public.followups;
drop trigger if exists redirect_merged_contact_reference on public.conversation_summaries;
drop trigger if exists redirect_merged_contact_reference on public.website_chat_message_receipts;
drop function if exists public.redirect_merged_contact_reference();

notify pgrst, 'reload schema';

commit;

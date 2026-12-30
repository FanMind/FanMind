-- CONTROLLED rollback of 20261230120000_account_deletion_restrict_release.sql.
-- Restores the previous keys. It does not restore deleted accounts or rows, and
-- it does not switch analyses back on that lost their confirmer.
-- Aborts as a whole if a surviving Character already has no author: assigning
-- an author is a data decision and is deliberately not automated here.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $rollback$
begin
  if to_regclass('public.chat_characters') is not null then
    if exists (select 1 from public.chat_characters where created_by_user_id is null) then
      raise exception 'account_deletion_release_rollback_blocked_null_author';
    end if;
    alter table public.chat_characters
      drop constraint chat_characters_created_by_user_id_fkey,
      alter column created_by_user_id set not null,
      add constraint chat_characters_created_by_user_id_fkey
        foreign key (created_by_user_id) references auth.users(id) on delete restrict;
  end if;

  if to_regclass('public.workspace_chat_admin_capabilities') is not null then
    alter table public.workspace_chat_admin_capabilities
      drop constraint workspace_chat_admin_capabilities_granted_to_user_id_fkey,
      add constraint workspace_chat_admin_capabilities_granted_to_user_id_fkey
        foreign key (granted_to_user_id) references auth.users(id) on delete restrict;
  end if;

  if to_regclass('public.workspace_analysis_settings') is not null then
    drop trigger if exists workspace_analysis_settings_confirmer_removed
      on public.workspace_analysis_settings;
  end if;
end
$rollback$;

drop function if exists public.disable_analysis_without_confirmer();

drop function if exists public.account_deletion_dependencies_released();
drop trigger if exists workspaces_release_capacity_entitlement on public.workspaces;
drop function if exists public.release_capacity_entitlement_on_workspace_delete();

notify pgrst, 'reload schema';
commit;

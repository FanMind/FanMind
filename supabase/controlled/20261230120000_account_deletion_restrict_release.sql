-- CONTROLLED / UNAPPLIED. Never run from a Web deploy or `supabase db push`.
-- Three legacy ON DELETE RESTRICT keys and the analysis consent CHECK (ON DELETE
-- SET NULL on confirmed_by) block the Auth user deletion. Idempotent; each table
-- is optional, so the order relative to the SQL that creates them does not matter
-- for this script. If one of them is (re)installed later, run this script again.
-- Rollback: 20261230120000_account_deletion_restrict_release_rollback.sql
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- A Character in another Workspace survives; only the author reference is cleared.
-- Characters of the deleted user's own Workspaces are removed by the existing cascade.
do $release$
begin
  if to_regclass('public.chat_characters') is not null then
    alter table public.chat_characters
      drop constraint chat_characters_created_by_user_id_fkey,
      alter column created_by_user_id drop not null,
      add constraint chat_characters_created_by_user_id_fkey
        foreign key (created_by_user_id) references auth.users(id) on delete set null;
  end if;

  -- The row is nothing but the deleted user's own permission.
  if to_regclass('public.workspace_chat_admin_capabilities') is not null then
    alter table public.workspace_chat_admin_capabilities
      drop constraint workspace_chat_admin_capabilities_granted_to_user_id_fkey,
      add constraint workspace_chat_admin_capabilities_granted_to_user_id_fkey
        foreign key (granted_to_user_id) references auth.users(id) on delete cascade;
  end if;
end
$release$;

-- The capacity entitlement is a rebuildable billing projection. Its RESTRICT key
-- is part of the pinned installed-capacity catalogue and stays unchanged; the row
-- is removed in the same statement that removes its Workspace.
-- SECURITY INVOKER: only a caller that may already delete the row does so (the
-- Auth cascade runs as the table owner). Everyone else keeps the RESTRICT result.
create or replace function public.release_capacity_entitlement_on_workspace_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if pg_catalog.to_regclass('public.ai_capacity_workspace_entitlements') is null then
    return old;
  end if;
  if pg_catalog.has_table_privilege('public.ai_capacity_workspace_entitlements', 'DELETE') then
    delete from public.ai_capacity_workspace_entitlements where workspace_id = old.id;
  end if;
  return old;
end
$function$;

revoke all on function public.release_capacity_entitlement_on_workspace_delete()
  from public, anon, authenticated, service_role;

drop trigger if exists workspaces_release_capacity_entitlement on public.workspaces;
create trigger workspaces_release_capacity_entitlement
  before delete on public.workspaces
  for each row execute function public.release_capacity_entitlement_on_workspace_delete();

-- The analysis consent CHECK requires confirmed_by while any analysis is enabled,
-- so clearing it on account deletion fails. Without its confirmer the analysis is
-- switched off; the CHECK and all stored data stay. pg_trigger_depth() in WHEN is
-- 0 for a direct UPDATE, which therefore keeps being rejected by the CHECK.
create or replace function public.disable_analysis_without_confirmer()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.fan_analysis_enabled := false;
  new.conversation_analysis_enabled := false;
  new.user_voice_analysis_enabled := false;
  new.content_insights_enabled := false;
  return new;
end
$function$;

revoke all on function public.disable_analysis_without_confirmer()
  from public, anon, authenticated, service_role;

do $analysis$
begin
  if to_regclass('public.workspace_analysis_settings') is not null then
    drop trigger if exists workspace_analysis_settings_confirmer_removed
      on public.workspace_analysis_settings;
    create trigger workspace_analysis_settings_confirmer_removed
      before update of confirmed_by on public.workspace_analysis_settings
      for each row
      when (old.confirmed_by is not null and new.confirmed_by is null
        and pg_catalog.pg_trigger_depth() > 0)
      execute function public.disable_analysis_without_confirmer();
  end if;
end
$analysis$;

-- Read-only catalogue check used by the account-deletion processor before it
-- removes anything. It reflects the current keys, not a stored marker.
create or replace function public.account_deletion_dependencies_released()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    not exists (
      select 1
      from pg_catalog.pg_constraint k
      join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
      where k.contype = 'f'
        and k.confrelid = pg_catalog.to_regclass('auth.users')
        and (
          (k.conrelid = pg_catalog.to_regclass('public.chat_characters')
            and a.attname = 'created_by_user_id' and k.confdeltype <> 'n')
          or
          (k.conrelid = pg_catalog.to_regclass('public.workspace_chat_admin_capabilities')
            and a.attname = 'granted_to_user_id' and k.confdeltype <> 'c')
        )
    )
    and exists (
      select 1
      from pg_catalog.pg_trigger t
      where t.tgrelid = pg_catalog.to_regclass('public.workspaces')
        and t.tgname = 'workspaces_release_capacity_entitlement'
        and t.tgenabled in ('O', 'A')
    )
    and (
      pg_catalog.to_regclass('public.workspace_analysis_settings') is null
      or exists (
        select 1
        from pg_catalog.pg_trigger t
        where t.tgrelid = pg_catalog.to_regclass('public.workspace_analysis_settings')
          and t.tgname = 'workspace_analysis_settings_confirmer_removed'
          and t.tgenabled in ('O', 'A')
      )
    )
$function$;

revoke all on function public.account_deletion_dependencies_released()
  from public, anon, authenticated;
grant execute on function public.account_deletion_dependencies_released()
  to service_role;

notify pgrst, 'reload schema';
commit;

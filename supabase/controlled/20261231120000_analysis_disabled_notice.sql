-- CONTROLLED / UNAPPLIED. Never run from a Web deploy or `supabase db push`.
-- When an account deletion switches a Workspace's analyses off because their
-- confirmer is gone (20261230120000), the Workspace owner gets an in-app notice.
-- The row holds the Workspace and the time only: nothing about the deleted user.
-- The deletion must neither fail nor wait because of the notice. The table has
-- therefore no foreign key (no lock on the Workspace row) and no unique
-- Workspace column (no wait on another notice row); a Workspace may briefly hold
-- more than one row. A deleted Workspace takes its rows along by the trigger on
-- its analysis settings row.
-- Apply together with 20261230120000 and before the first account deletion;
-- earlier switch-offs are not recorded afterwards. Idempotent.
-- The triggers on workspace_analysis_settings are only created if that table
-- exists. If it is missing now and (re)installed later, run this script again.
-- Rollback: 20261231120000_analysis_disabled_notice_rollback.sql
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

create table if not exists public.workspace_analysis_disabled_notices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  disabled_at timestamptz not null default now()
);
create index if not exists workspace_analysis_disabled_notices_workspace_id_idx
  on public.workspace_analysis_disabled_notices (workspace_id);

alter table public.workspace_analysis_disabled_notices enable row level security;
revoke all on table public.workspace_analysis_disabled_notices
  from public, anon, authenticated, service_role;
-- Read it and dismiss it: the Workspace owner only. Only the triggers write.
grant select, delete on table public.workspace_analysis_disabled_notices to authenticated;
-- The server role switches analyses on, which removes the notice. That needs
-- DELETE and the Workspace column only.
grant select (workspace_id), delete on table public.workspace_analysis_disabled_notices
  to service_role;

drop policy if exists workspace_analysis_disabled_notices_owner_select
  on public.workspace_analysis_disabled_notices;
create policy workspace_analysis_disabled_notices_owner_select
  on public.workspace_analysis_disabled_notices for select to authenticated
  using (exists (
    select 1 from public.workspaces w
    where w.id = workspace_analysis_disabled_notices.workspace_id
      and w.owner_user_id = auth.uid()
  ));

drop policy if exists workspace_analysis_disabled_notices_owner_delete
  on public.workspace_analysis_disabled_notices;
create policy workspace_analysis_disabled_notices_owner_delete
  on public.workspace_analysis_disabled_notices for delete to authenticated
  using (exists (
    select 1 from public.workspaces w
    where w.id = workspace_analysis_disabled_notices.workspace_id
      and w.owner_user_id = auth.uid()
  ));

-- All three functions are SECURITY INVOKER: the database backup accepts no
-- further SECURITY DEFINER function in public. The two triggers of the deletion
-- paths run BEFORE the row, so inside the foreign key action, which runs as the
-- table owner. AFTER triggers would run as the deleting role, and the Auth role
-- has no rights here. Each function checks its rights first: it never makes the
-- deletion or the change it is attached to fail.

-- A Workspace owned by the deleted user disappears with the account and gets no
-- notice.
create or replace function public.record_analysis_disabled_notice()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if pg_catalog.has_table_privilege('public.workspace_analysis_disabled_notices', 'INSERT')
    and pg_catalog.has_table_privilege('public.workspaces', 'SELECT') then
    insert into public.workspace_analysis_disabled_notices (workspace_id, disabled_at)
    select w.id, pg_catalog.now()
    from public.workspaces w
    where w.id = new.workspace_id
      and w.owner_user_id is distinct from old.confirmed_by;
  end if;
  return new;
end
$function$;

create or replace function public.clear_analysis_disabled_notice()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if pg_catalog.has_table_privilege('public.workspace_analysis_disabled_notices', 'DELETE')
    and pg_catalog.has_column_privilege(
      'public.workspace_analysis_disabled_notices', 'workspace_id', 'SELECT') then
    delete from public.workspace_analysis_disabled_notices
    where workspace_id = new.workspace_id;
  end if;
  return null;
end
$function$;

-- Replaces ON DELETE CASCADE. A deleted Workspace cascades to its settings row,
-- whose trigger removes the notices. That row is locked first, so a notice that
-- a concurrent account deletion is just writing is seen. A notice locked right
-- now is being dismissed by the owner and is skipped: no waiting here.
create or replace function public.remove_analysis_disabled_notices()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  -- UPDATE is what FOR UPDATE needs; the foreign key action has it.
  if pg_catalog.has_table_privilege('public.workspace_analysis_disabled_notices', 'UPDATE')
    and pg_catalog.has_table_privilege('public.workspaces', 'SELECT') then
    delete from public.workspace_analysis_disabled_notices
    where id in (
      select n.id from public.workspace_analysis_disabled_notices n
      where n.workspace_id = old.workspace_id
        and not exists (
          select 1 from public.workspaces w where w.id = old.workspace_id
        )
      for update skip locked
    );
  end if;
  return old;
end
$function$;

revoke all on function public.remove_analysis_disabled_notices()
  from public, anon, authenticated, service_role;
-- An earlier draft of this script removed the notices by a trigger on
-- workspaces. It would call the function above with the wrong row.
drop trigger if exists workspaces_remove_analysis_disabled_notices on public.workspaces;

revoke all on function public.record_analysis_disabled_notice()
  from public, anon, authenticated, service_role;
revoke all on function public.clear_analysis_disabled_notice()
  from public, anon, authenticated, service_role;

do $triggers$
begin
  if to_regclass('public.workspace_analysis_settings') is not null then
    drop trigger if exists workspace_analysis_settings_remove_disabled_notices
      on public.workspace_analysis_settings;
    create trigger workspace_analysis_settings_remove_disabled_notices
      before delete on public.workspace_analysis_settings
      for each row
      execute function public.remove_analysis_disabled_notices();

    -- Only the Auth cascade (depth > 0) that actually turned something off.
    -- BEFORE triggers fire by name: ..._confirmer_removed (20261230120000) has
    -- switched the flags off when this one evaluates its condition.
    drop trigger if exists workspace_analysis_settings_record_disabled_notice
      on public.workspace_analysis_settings;
    create trigger workspace_analysis_settings_record_disabled_notice
      before update of confirmed_by on public.workspace_analysis_settings
      for each row
      when (old.confirmed_by is not null and new.confirmed_by is null
        and pg_catalog.pg_trigger_depth() > 0
        and (old.fan_analysis_enabled or old.conversation_analysis_enabled
          or old.user_voice_analysis_enabled or old.content_insights_enabled)
        and not (new.fan_analysis_enabled or new.conversation_analysis_enabled
          or new.user_voice_analysis_enabled or new.content_insights_enabled))
      execute function public.record_analysis_disabled_notice();

    drop trigger if exists workspace_analysis_settings_clear_disabled_notice
      on public.workspace_analysis_settings;
    create trigger workspace_analysis_settings_clear_disabled_notice
      after insert or update of fan_analysis_enabled, conversation_analysis_enabled,
        user_voice_analysis_enabled, content_insights_enabled
      on public.workspace_analysis_settings
      for each row
      when (new.fan_analysis_enabled or new.conversation_analysis_enabled
        or new.user_voice_analysis_enabled or new.content_insights_enabled)
      execute function public.clear_analysis_disabled_notice();
  end if;
end
$triggers$;

notify pgrst, 'reload schema';
commit;

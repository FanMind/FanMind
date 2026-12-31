-- CONTROLLED rollback of 20261231120000_analysis_disabled_notice.sql.
-- Removes the notice table including notices that are still open. Analysis
-- settings and account deletion stay as they are. The app works without it.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $rollback$
begin
  if to_regclass('public.workspace_analysis_settings') is not null then
    drop trigger if exists workspace_analysis_settings_record_disabled_notice
      on public.workspace_analysis_settings;
    drop trigger if exists workspace_analysis_settings_clear_disabled_notice
      on public.workspace_analysis_settings;
    drop trigger if exists workspace_analysis_settings_remove_disabled_notices
      on public.workspace_analysis_settings;
  end if;
end
$rollback$;

-- Trigger of an earlier draft; the function cannot be dropped while it exists.
drop trigger if exists workspaces_remove_analysis_disabled_notices on public.workspaces;
drop function if exists public.remove_analysis_disabled_notices();

drop function if exists public.record_analysis_disabled_notice();
drop function if exists public.clear_analysis_disabled_notice();
drop table if exists public.workspace_analysis_disabled_notices;

notify pgrst, 'reload schema';
commit;

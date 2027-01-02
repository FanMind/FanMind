-- CONTROLLED / UNAPPLIED. Deletes all campaigns and their fan lists for good.
-- Contacts and messages are not touched. Needs the Owner's approval.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
drop table if exists public.workspace_campaign_recipients;
drop table if exists public.workspace_campaigns;
drop function if exists public.keep_released_workspace_campaign();
commit;
notify pgrst, 'reload schema';

-- Rolls back 20270101230000_meta_customer_channel_indexes.sql, only on a
-- database without 20260803120000 and after 20261231130000 was rolled back.
begin;
set local lock_timeout = '5s';
drop index if exists public.social_connections_active_external_account_unique_idx;
drop index if exists public.social_connections_id_workspace_unique_idx;
drop index if exists public.conversations_id_workspace_unique_idx;
commit;

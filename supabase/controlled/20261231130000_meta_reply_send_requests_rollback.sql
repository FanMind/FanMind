-- Rolls back 20261231130000_meta_reply_send_requests.sql.
-- First set FANMIND_META_REPLY_ENABLED to false. The send log is lost; sent
-- messages stay in the conversation history. Only with the owner's approval.
begin;
set local lock_timeout = '5s';
drop table if exists public.meta_reply_send_requests;
notify pgrst, 'reload schema';
commit;

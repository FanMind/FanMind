-- Rollback for 20261231170000_whatsapp_cloud_contact_phone.sql. Disconnect all
-- WhatsApp connections in FanMind, revoke the token at Meta and switch the
-- feature off first. The stored phone numbers are lost.

begin;
set local lock_timeout = '5s';
drop function if exists public.link_whatsapp_cloud_contact_thread(uuid, uuid, text, text);
drop index if exists public.contacts_whatsapp_phone_unique_idx;
alter table public.contacts drop column if exists whatsapp_phone;
notify pgrst, 'reload schema';
commit;

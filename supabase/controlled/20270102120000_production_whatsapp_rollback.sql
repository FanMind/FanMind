-- CONTROLLED / UNAPPLIED. Way back for 20270102120000_production_whatsapp.sql.
-- Applying needs the Owner's approval. BEFORE: disconnect every WhatsApp
-- connection in FanMind, revoke the token at Meta, switch the feature off.
-- Lost: receive receipts, the send log, the stored phone numbers and the
-- WhatsApp identity fields of messages. Message texts and contacts stay.
-- Once WhatsApp messages are stored, the forward file can no longer be applied
-- again without manual work; it then aborts.
--   set fanmind.target_project_ref = 'drqkpdvtbbrrdwmtrodz';
-- Take a fresh backup first. With stored phone numbers it aborts, unless
--   set fanmind.whatsapp_rollback_discard_phones = 'yes';
begin;
set local lock_timeout = '5s';
set local statement_timeout = '90s';
set local search_path = pg_catalog, pg_temp;

do $guard$
declare
  phones bigint := 0;
begin
  if current_setting('fanmind.target_project_ref', true) is distinct from 'drqkpdvtbbrrdwmtrodz' then
    raise exception 'whatsapp_target_not_confirmed';
  end if;
  if current_user <> 'postgres' then
    raise exception 'whatsapp_role_not_postgres';
  end if;
  lock table public.social_connections, public.contacts, public.conversation_messages
    in access exclusive mode;
  if exists (select 1 from public.social_connections where platform = 'whatsapp' and status = 'connected') then
    raise exception 'whatsapp_disconnect_first';
  end if;
  if exists (select 1 from pg_attribute where attrelid = 'public.contacts'::regclass
              and attname = 'whatsapp_phone' and not attisdropped) then
    execute 'select count(*) from public.contacts where whatsapp_phone is not null' into phones;
  end if;
  if phones > 0 and current_setting('fanmind.whatsapp_rollback_discard_phones', true) is distinct from 'yes' then
    raise exception 'whatsapp_phone_numbers_present: %', phones;
  end if;
end
$guard$;

-- Part 4 (W5)
drop function if exists public.link_whatsapp_cloud_contact_thread(uuid, uuid, text, text);
drop index if exists public.contacts_whatsapp_phone_unique_idx;
alter table public.contacts drop column if exists whatsapp_phone;

-- Part 3 (W4)
drop table if exists public.whatsapp_cloud_send_requests;

-- Part 2 (P3)
drop trigger if exists conversation_messages_whatsapp_identity_immutable on public.conversation_messages;
drop policy if exists conversation_messages_whatsapp_identity_server_insert on public.conversation_messages;
drop policy if exists conversation_messages_whatsapp_identity_server_update on public.conversation_messages;

drop function if exists public.disconnect_whatsapp_cloud_inbound_connection(uuid, uuid);
drop function if exists public.store_whatsapp_cloud_inbound_message(uuid, uuid, uuid, uuid, text, text, text, text, text, text, timestamptz, text);
drop function if exists public.claim_whatsapp_cloud_inbound_message(uuid, uuid, text, text, text, integer);
drop function if exists public.whatsapp_cloud_inbound_schema_state();
drop function if exists public.protect_whatsapp_cloud_message_identity();

drop table if exists public.whatsapp_cloud_webhook_receipts;

drop index if exists public.conversation_messages_whatsapp_identity_unique_idx;
alter table public.conversation_messages
  drop constraint if exists conversation_messages_whatsapp_identity_check,
  drop constraint if exists conversation_messages_whatsapp_connection_workspace_fk,
  drop column if exists whatsapp_social_connection_id,
  drop column if exists whatsapp_phone_number_id,
  drop column if exists whatsapp_payload_fingerprint;
drop index if exists public.conversation_messages_id_workspace_unique_idx;
drop index if exists public.social_connections_active_whatsapp_phone_unique_idx;

-- Part 1 (P2). A later member data boundary owns the function. The indexes
-- belong to 20270101120000 and stay.
do $part1$
begin
  if to_regprocedure('public.workspace_owner_active_mutation_allowed(uuid)') is null then
    drop function if exists public.workspace_processing_allowed_contract(text,text,text,boolean,text,text,jsonb,timestamptz);
  end if;
end
$part1$;

notify pgrst, 'reload schema';
commit;

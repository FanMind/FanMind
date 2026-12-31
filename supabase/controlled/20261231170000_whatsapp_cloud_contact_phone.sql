-- WhatsApp Cloud: phone number on the contact (E.164) and assignment of new
-- WhatsApp threads to that contact. Controlled SQL: never part of a Web deploy
-- or generic db push. Apply only to an explicitly bound, separately approved
-- target, after 20260817230000_whatsapp_cloud_inbound_foundation and only when
-- the backup worker runs the contract that knows the link function.
-- Rollback: suffix _rollback.sql.

begin;
set local lock_timeout = '5s';

alter table public.contacts
  add column whatsapp_phone text
  constraint contacts_whatsapp_phone_format check (whatsapp_phone ~ '^\+[1-9][0-9]{6,14}$');

create unique index contacts_whatsapp_phone_unique_idx
  on public.contacts (workspace_id, whatsapp_phone)
  where whatsapp_phone is not null and lower(coalesce(status, '')) <> 'archived';

create function public.link_whatsapp_cloud_contact_thread(
  p_workspace_id uuid,
  p_social_connection_id uuid,
  p_phone_number_id text,
  p_sender_id text
)
returns table (linked boolean)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  thread_id text := p_social_connection_id::text || ':' || p_phone_number_id || ':' || p_sender_id;
  target_contact_id uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.social_connections as connection
     where connection.id = p_social_connection_id
       and connection.workspace_id = p_workspace_id
       and connection.platform = 'whatsapp'
       and connection.status = 'connected'
       and connection.page_id = p_phone_number_id
  ) then
    return query select false;
    return;
  end if;
  -- Same lock as store_whatsapp_cloud_inbound_message.
  perform pg_advisory_xact_lock(
    hashtextextended(p_social_connection_id::text || ':whatsapp-thread:' || thread_id, 0)
  );
  select contact.id into target_contact_id
    from public.contacts as contact
   where contact.workspace_id = p_workspace_id
     and contact.whatsapp_phone = '+' || p_sender_id
     and lower(coalesce(contact.status, '')) <> 'archived';
  if target_contact_id is null then
    return query select false;
    return;
  end if;
  if exists (
    select 1 from public.conversations as conversation
     where conversation.workspace_id = p_workspace_id
       and conversation.source_platform = 'whatsapp'
       and conversation.external_thread_id = thread_id
  ) then
    -- The chat stays where it is, unless its contact was archived.
    update public.conversation_messages as message
       set contact_id = target_contact_id
      from public.conversations as conversation, public.contacts as previous
     where conversation.workspace_id = p_workspace_id
       and conversation.external_thread_id = thread_id
       and previous.id = conversation.contact_id
       and lower(coalesce(previous.status, '')) = 'archived'
       and message.workspace_id = p_workspace_id
       and message.conversation_id = conversation.id;
    update public.conversations as conversation
       set contact_id = target_contact_id
      from public.contacts as previous
     where conversation.workspace_id = p_workspace_id
       and conversation.external_thread_id = thread_id
       and previous.id = conversation.contact_id
       and lower(coalesce(previous.status, '')) = 'archived';
    return query select found;
    return;
  end if;
  insert into public.conversations (
    workspace_id, contact_id, status, priority, source_platform, source_type, external_thread_id
  ) values (
    p_workspace_id, target_contact_id, 'open', 'normal', 'whatsapp', 'whatsapp_messages', thread_id
  );
  return query select true;
end
$function$;

revoke all on function public.link_whatsapp_cloud_contact_thread(uuid, uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.link_whatsapp_cloud_contact_thread(uuid, uuid, text, text)
  to service_role;

notify pgrst, 'reload schema';
commit;

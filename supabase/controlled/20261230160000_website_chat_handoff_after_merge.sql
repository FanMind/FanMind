-- Lets a website-chat handoff succeed after its contact was merged into a
-- contact from another channel, and keeps an address that is already on the
-- target contact. Replaces only request_website_chat_handoff().
-- Controlled SQL: never part of a Web deploy or generic db push. Apply only to
-- an explicitly bound, separately approved target.
--
-- Requires 20260904120000_website_chat_handoff.sql. Works with and without
-- 20261230140000_contact_reference_workspace_binding.sql, in any order.
-- Running 20260904120000 again restores the old function; then run this again.
-- Safe to run again. Changes no rows. Rollback: suffix _rollback.sql.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
begin
  if current_user <> 'postgres' then
    raise exception 'website_chat_handoff_merge_wrong_role';
  end if;
  -- Known bodies only: original ae9dc5e6, merge-aware a2860d13.
  if not exists (
    select 1 from pg_proc
     where oid = to_regprocedure('public.request_website_chat_handoff(uuid,text,text,uuid,text,text)')
       and md5(prosrc) in ('ae9dc5e63f9efef25795bbb74e318c0b', 'a2860d13302d4e5656f82cfe627c7f96')
  ) then
    raise exception 'website_chat_handoff_merge_unexpected_function';
  end if;
end
$preflight$;

create or replace function public.request_website_chat_handoff(
  p_public_installation_id uuid,
  p_origin text,
  p_visitor_subject_hash text,
  p_client_handoff_id uuid,
  p_email text,
  p_consent_version text
)
returns table (
  accepted boolean,
  duplicate boolean,
  conversation_id uuid,
  handoff_id uuid
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := statement_timestamp();
  v_session record;
  v_existing public.website_chat_handoffs%rowtype;
  v_contact_id uuid;
  v_conversation_id uuid;
  v_note_message_id uuid;
  v_handoff_id uuid;
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if p_origin is null
     or p_visitor_subject_hash !~ '^[0-9a-f]{64}$'
     or p_client_handoff_id is null
     or p_email is distinct from v_email
     or char_length(v_email) not between 3 and 254
     or v_email ~ '[[:space:]]'
     or v_email !~ '^[^@]+@[^@]+[.][^@]+$'
     or p_consent_version is null
     or char_length(p_consent_version) not between 1 and 80 then
    return query select false, false, null::uuid, null::uuid;
    return;
  end if;

  select session.*, installation.message_retention_days
    into v_session
    from public.website_chat_visitor_sessions as session
    join public.website_chat_installations as installation
      on installation.id = session.installation_id
     and installation.workspace_id = session.workspace_id
     and installation.enabled = true
     and installation.consent_version = p_consent_version
    join public.website_chat_allowed_origins as allowed_origin
      on allowed_origin.installation_id = session.installation_id
     and allowed_origin.workspace_id = session.workspace_id
     and allowed_origin.origin = session.origin
     and allowed_origin.verified_at is not null
   where installation.public_installation_id = p_public_installation_id
     and session.origin = p_origin
     and session.visitor_subject_hash = p_visitor_subject_hash
     and session.consent_version = p_consent_version
     and session.revoked_at is null
     and session.expires_at > v_now
     and public.website_chat_processing_allowed(session.workspace_id)
   for update of session;

  if not found then
    return query select false, false, null::uuid, null::uuid;
    return;
  end if;

  select handoff.*
    into v_existing
    from public.website_chat_handoffs as handoff
   where handoff.session_id = v_session.id;
  if found then
    return query
      select true, true, v_existing.conversation_id, v_existing.id;
    return;
  end if;

  select receipt.contact_id, receipt.conversation_id
    into v_contact_id, v_conversation_id
    from public.website_chat_message_receipts as receipt
   where receipt.session_id = v_session.id
   order by receipt.created_at asc
   limit 1;
  if v_contact_id is null or v_conversation_id is null then
    return query select false, false, null::uuid, null::uuid;
    return;
  end if;

  -- A contact merge moves the conversation. Its current contact counts, not the
  -- one from the first receipt. The lock keeps a parallel merge out until commit.
  select conversation.contact_id
    into v_contact_id
    from public.conversations as conversation
   where conversation.id = v_conversation_id
     and conversation.workspace_id = v_session.workspace_id
   for update;
  if not found then
    raise exception 'website_chat_handoff_conversation_update_failed';
  end if;

  insert into public.conversation_messages (
    workspace_id, conversation_id, contact_id, direction, message_type,
    source_platform, source_type, source_url, external_message_id,
    author_label, content, created_at
  ) values (
    v_session.workspace_id, v_conversation_id, v_contact_id, 'note', 'note',
    'website-chat', 'form', p_origin, p_client_handoff_id::text,
    'FanMind Website-Assistent',
    'Besucher bittet um eine persönliche Antwort per E-Mail.', v_now
  )
  returning id into v_note_message_id;

  update public.contacts
     -- The handle is set only on a website contact that has none yet (or the
     -- same address). After a merge it may belong to another channel or to an
     -- earlier handoff: then it stays and the address goes to the notes, under
     -- the label of the contact merge, which the AI payload filter removes.
     set handle = case
           when source_platform = 'website-chat'
            and coalesce(nullif(lower(btrim(handle)), ''), v_email) = v_email
           then v_email else handle end,
         internal_notes = case
           when source_platform = 'website-chat'
            and coalesce(nullif(lower(btrim(handle)), ''), v_email) = v_email
           then internal_notes
           else concat_ws(E'\n\n', nullif(btrim(internal_notes), ''),
             'Alias aus zusammengeführtem Kontakt: ' || v_email ||
             ' (E-Mail für persönliche Antwort, Website-Chat)')
         end,
         tags = array(
           select distinct tag
             from unnest(coalesce(tags, '{}'::text[]) ||
                         array['website-chat', 'website-chat-handoff']) as tag
         )
   where id = v_contact_id
     and workspace_id = v_session.workspace_id;
  if not found then
    raise exception 'website_chat_handoff_contact_update_failed';
  end if;

  update public.conversations
     set status = 'open',
         priority = 'high',
         ai_status = 'partial',
         next_step = 'Persönlich per E-Mail antworten'
   where id = v_conversation_id
     and workspace_id = v_session.workspace_id
     and contact_id = v_contact_id;
  if not found then
    raise exception 'website_chat_handoff_conversation_update_failed';
  end if;

  insert into public.website_chat_handoffs (
    session_id, installation_id, workspace_id, client_handoff_id,
    contact_id, conversation_id, note_message_id, visitor_email_fingerprint,
    consent_version, consent_purpose, consent_granted_at, status,
    expires_at, created_at
  ) values (
    v_session.id, v_session.installation_id, v_session.workspace_id,
    p_client_handoff_id, v_contact_id, v_conversation_id, v_note_message_id,
    encode(extensions.digest(convert_to(v_email, 'UTF8'), 'sha256'), 'hex'),
    p_consent_version, 'human_reply_by_email', v_now, 'requested',
    v_now + make_interval(
      days => least(v_session.message_retention_days, 90)
    ), v_now
  )
  returning id into v_handoff_id;

  update public.website_chat_visitor_sessions
     set last_seen_at = v_now
   where id = v_session.id;

  return query select true, false, v_conversation_id, v_handoff_id;
end;
$function$;

revoke all on function public.request_website_chat_handoff(
  uuid, text, text, uuid, text, text
) from public, anon, authenticated, service_role;
grant execute on function public.request_website_chat_handoff(
  uuid, text, text, uuid, text, text
) to service_role;

do $postflight$
declare
  handoff_function oid := to_regprocedure(
    'public.request_website_chat_handoff(uuid,text,text,uuid,text,text)'
  );
begin
  if not exists (
       select 1 from pg_proc
        where oid = handoff_function
          and md5(prosrc) = 'a2860d13302d4e5656f82cfe627c7f96'
          and not prosecdef
          and proconfig = array['search_path=public, pg_temp']::text[]
     )
     or has_function_privilege('anon', handoff_function, 'EXECUTE')
     or has_function_privilege('authenticated', handoff_function, 'EXECUTE')
     or not has_function_privilege('service_role', handoff_function, 'EXECUTE') then
    raise exception 'website_chat_handoff_merge_postflight_failed';
  end if;
end
$postflight$;

commit;

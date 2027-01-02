-- CONTROLLED / UNAPPLIED. Staging only (vshyhvgcmrlagvfnvomc), where
-- 20260817230000 is already installed. Makes the receive receipt keep only a
-- hash of the message id and converts the existing receipts. Production gets
-- this with 20270102120000 and never runs this file. The backup worker needs the
-- contract that knows these bodies first. Safe to run again.
-- Rollback: 20270102130000_whatsapp_receipt_id_hash_rollback.sql
--   set fanmind.target_project_ref = 'vshyhvgcmrlagvfnvomc';
begin;
set local lock_timeout = '5s';
set local statement_timeout = '90s';
set local search_path = pg_catalog, public, pg_temp;

do $guard$
begin
  if current_setting('fanmind.target_project_ref', true) is distinct from 'vshyhvgcmrlagvfnvomc' then
    raise exception 'whatsapp_receipt_hash_target_not_confirmed';
  end if;
  if current_user <> 'postgres' then
    raise exception 'whatsapp_receipt_hash_role_not_postgres';
  end if;
  if to_regclass('public.whatsapp_cloud_webhook_receipts') is null then
    raise exception 'whatsapp_receipt_hash_receive_missing';
  end if;
  lock table public.whatsapp_cloud_webhook_receipts in access exclusive mode;
end
$guard$;

create or replace function public.claim_whatsapp_cloud_inbound_message(
  p_workspace_id uuid,
  p_social_connection_id uuid,
  p_phone_number_id text,
  p_external_message_id text,
  p_payload_fingerprint text,
  p_lease_seconds integer default 120
)
returns table (receipt_id uuid, lease_token uuid, outcome text)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  normalized_phone_number_id text := btrim(coalesce(p_phone_number_id, ''));
  normalized_message_id text := btrim(coalesce(p_external_message_id, ''));
  receipt_message_id text := 'wamid.' || pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(normalized_message_id, 'UTF8')), 'hex');
  normalized_payload_fingerprint text :=
    btrim(coalesce(p_payload_fingerprint, ''));
  claimed_receipt public.whatsapp_cloud_webhook_receipts%rowtype;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if normalized_phone_number_id !~ '^[1-9][0-9]{5,31}$'
     or char_length(normalized_message_id) not between 1 and 512
     or normalized_message_id ~ '[[:cntrl:]]'
     or normalized_message_id !~ '^wamid\.[A-Za-z0-9+/_=-]+$'
     or normalized_payload_fingerprint !~ '^[0-9a-f]{64}$'
     or p_lease_seconds not between 30 and 300 then
    raise exception 'whatsapp_cloud_claim_input_invalid' using errcode = '22023';
  end if;
  perform 1
    from public.social_connections as connection
   where connection.id = p_social_connection_id
     and connection.workspace_id = p_workspace_id
     and connection.platform = 'whatsapp'
     and connection.provider = 'meta_whatsapp_cloud'
     and connection.status = 'connected'
     and connection.webhook_subscribed
     and connection.page_id = normalized_phone_number_id
   for update;
  if not found then
    raise exception 'whatsapp_cloud_connection_unavailable' using errcode = '23503';
  end if;

  insert into public.whatsapp_cloud_webhook_receipts (
    workspace_id,
    social_connection_id,
    phone_number_id,
    external_message_id,
    payload_fingerprint,
    status,
    attempt_count,
    lease_token,
    lease_until
  ) values (
    p_workspace_id,
    p_social_connection_id,
    normalized_phone_number_id,
    receipt_message_id,
    normalized_payload_fingerprint,
    'processing',
    1,
    gen_random_uuid(),
    now() + make_interval(secs => p_lease_seconds)
  )
  on conflict (
    social_connection_id,
    phone_number_id,
    external_message_id
  ) do nothing
  returning * into claimed_receipt;

  if found then
    return query select claimed_receipt.id, claimed_receipt.lease_token, 'claimed'::text;
    return;
  end if;

  select receipt.*
    into claimed_receipt
    from public.whatsapp_cloud_webhook_receipts as receipt
   where receipt.social_connection_id = p_social_connection_id
     and receipt.phone_number_id = normalized_phone_number_id
     and receipt.external_message_id = receipt_message_id
   for update;

  if not found then
    raise exception 'whatsapp_cloud_receipt_identity_missing'
      using errcode = '23503';
  end if;
  if claimed_receipt.workspace_id is distinct from p_workspace_id
     or claimed_receipt.payload_fingerprint is distinct from
        normalized_payload_fingerprint then
    return query select claimed_receipt.id, null::uuid, 'conflict'::text;
    return;
  end if;

  if claimed_receipt.status = 'stored' then
    return query select claimed_receipt.id, null::uuid, 'duplicate'::text;
    return;
  end if;
  if claimed_receipt.status = 'cancelled' then
    return query select claimed_receipt.id, null::uuid, 'cancelled'::text;
    return;
  end if;
  if claimed_receipt.status = 'processing'
     and claimed_receipt.lease_until >= now() then
    return query select claimed_receipt.id, null::uuid, 'in_progress'::text;
    return;
  end if;
  if claimed_receipt.attempt_count >= 5 then
    return query select claimed_receipt.id, null::uuid, 'exhausted'::text;
    return;
  end if;

  update public.whatsapp_cloud_webhook_receipts as receipt
     set status = 'processing',
         attempt_count = receipt.attempt_count + 1,
         lease_token = gen_random_uuid(),
         lease_until = now() + make_interval(secs => p_lease_seconds),
         conversation_message_id = null,
         last_error_code = null,
         updated_at = now()
   where receipt.id = claimed_receipt.id
  returning receipt.* into claimed_receipt;

  return query select claimed_receipt.id, claimed_receipt.lease_token, 'claimed'::text;
end
$function$;

create or replace function public.store_whatsapp_cloud_inbound_message(
  p_workspace_id uuid,
  p_social_connection_id uuid,
  p_receipt_id uuid,
  p_lease_token uuid,
  p_phone_number_id text,
  p_sender_id text,
  p_external_message_id text,
  p_external_thread_id text,
  p_author_label text,
  p_content text,
  p_received_at timestamptz,
  p_payload_fingerprint text
)
returns table (conversation_message_id uuid, outcome text)
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  claimed_receipt public.whatsapp_cloud_webhook_receipts%rowtype;
  connection_record public.social_connections%rowtype;
  workspace_record public.workspaces%rowtype;
  normalized_phone_number_id text := btrim(coalesce(p_phone_number_id, ''));
  normalized_sender_id text := btrim(coalesce(p_sender_id, ''));
  normalized_message_id text := btrim(coalesce(p_external_message_id, ''));
  receipt_message_id text := 'wamid.' || pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(normalized_message_id, 'UTF8')), 'hex');
  normalized_thread_id text := btrim(coalesce(p_external_thread_id, ''));
  normalized_author_label text := btrim(coalesce(p_author_label, ''));
  normalized_content text := btrim(coalesce(p_content, ''));
  normalized_payload_fingerprint text :=
    btrim(coalesce(p_payload_fingerprint, ''));
  normalized_received_at text;
  fingerprint_material text;
  expected_payload_fingerprint text;
  connection_bound_thread_id text;
  connection_bound_contact_handle text;
  workspace_allowed boolean := false;
  target_contact_id uuid;
  target_conversation_id uuid;
  stored_message_id uuid;
  stored_message_fingerprint text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if normalized_phone_number_id !~ '^[1-9][0-9]{5,31}$'
     or normalized_sender_id !~ '^[1-9][0-9]{5,31}$'
     or char_length(normalized_message_id) not between 1 and 512
     or normalized_message_id ~ '[[:cntrl:]]'
     or normalized_message_id !~ '^wamid\.[A-Za-z0-9+/_=-]+$'
     or normalized_thread_id <> (normalized_phone_number_id || ':' || normalized_sender_id)
     or char_length(normalized_author_label) not between 1 and 160
     or normalized_author_label ~ '[[:cntrl:]]'
     or char_length(normalized_content) not between 1 and 4096
     or normalized_payload_fingerprint !~ '^[0-9a-f]{64}$'
     or p_received_at is null
     or p_received_at is distinct from date_trunc('second', p_received_at)
     or p_received_at < timestamptz '2000-01-01 00:00:00+00'
     or p_received_at > now() + interval '1 day' then
    raise exception 'whatsapp_cloud_store_input_invalid' using errcode = '22023';
  end if;

  normalized_received_at := to_char(
    p_received_at at time zone 'UTC',
    'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
  );
  select string_agg(
           octet_length(normalized_value)::text || ':' || normalized_value,
           '' order by ordinal
         )
    into fingerprint_material
    from unnest(array[
      'whatsapp',
      'whatsapp_messages',
      'dm',
      'text',
      'inbound',
      normalized_content,
      normalized_message_id,
      normalized_thread_id,
      normalized_author_label,
      normalized_phone_number_id,
      normalized_sender_id,
      normalized_received_at
    ]::text[]) with ordinality as normalized(normalized_value, ordinal);
  expected_payload_fingerprint := pg_catalog.encode(
    pg_catalog.sha256(
      pg_catalog.convert_to(fingerprint_material, 'UTF8')
    ),
    'hex'
  );
  if expected_payload_fingerprint is distinct from
     normalized_payload_fingerprint then
    return query select null::uuid, 'conflict'::text;
    return;
  end if;
  connection_bound_thread_id :=
    p_social_connection_id::text || ':' || normalized_thread_id;
  connection_bound_contact_handle :=
    p_social_connection_id::text || ':' || normalized_sender_id;

  select connection.*
    into connection_record
    from public.social_connections as connection
   where connection.id = p_social_connection_id
     and connection.workspace_id = p_workspace_id
   for update;
  if not found then
    return query select null::uuid, 'connection_unavailable'::text;
    return;
  end if;

  if connection_record.platform is distinct from 'whatsapp'
     or connection_record.provider is distinct from 'meta_whatsapp_cloud'
     or connection_record.status is distinct from 'connected'
     or connection_record.webhook_subscribed is distinct from true
     or connection_record.page_id is distinct from normalized_phone_number_id then
    return query select null::uuid, 'connection_unavailable'::text;
    return;
  end if;

  select receipt.*
    into claimed_receipt
    from public.whatsapp_cloud_webhook_receipts as receipt
   where receipt.id = p_receipt_id
     and receipt.workspace_id = p_workspace_id
     and receipt.social_connection_id = p_social_connection_id
     and receipt.phone_number_id = normalized_phone_number_id
     and receipt.status = 'processing'
     and receipt.lease_token = p_lease_token
     and receipt.lease_until >= now()
     and receipt.external_message_id = receipt_message_id
   for update;
  if not found then
    return query select null::uuid, 'stale_lease'::text;
    return;
  end if;
  if claimed_receipt.payload_fingerprint is distinct from
     normalized_payload_fingerprint then
    return query select null::uuid, 'conflict'::text;
    return;
  end if;

  select workspace.*
    into workspace_record
    from public.workspaces as workspace
   where workspace.id = p_workspace_id
   for share;
  if not found then
    return query select null::uuid, 'processing_blocked'::text;
    return;
  end if;

  workspace_allowed := public.workspace_processing_allowed_contract(
    workspace_record.workspace_access_mode,
    workspace_record.subscription_effective_end_at::text,
    workspace_record.billing_status,
    workspace_record.billing_manual_override,
    workspace_record.billing_grace_until::text,
    workspace_record.billing_suspended_at::text,
    coalesce(workspace_record.test_access_flags, '{}'::jsonb),
    now()
  );

  if not workspace_allowed then
    update public.whatsapp_cloud_webhook_receipts as receipt
       set status = 'cancelled',
           lease_token = null,
           lease_until = null,
           conversation_message_id = null,
           last_error_code = null,
           updated_at = now()
     where receipt.id = p_receipt_id
       and receipt.workspace_id = p_workspace_id
       and receipt.social_connection_id = p_social_connection_id
       and receipt.status = 'processing'
       and receipt.lease_token = p_lease_token;
    return query select null::uuid, 'processing_blocked'::text;
    return;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      p_social_connection_id::text || ':whatsapp-message:' ||
      normalized_phone_number_id || ':' || normalized_message_id,
      0
    )
  );

  select message.id, message.whatsapp_payload_fingerprint
    into stored_message_id, stored_message_fingerprint
    from public.conversation_messages as message
   where message.workspace_id = p_workspace_id
     and message.source_platform = 'whatsapp'
     and message.whatsapp_social_connection_id = p_social_connection_id
     and message.whatsapp_phone_number_id = normalized_phone_number_id
     and message.external_message_id = normalized_message_id
   order by message.created_at asc, message.id asc
   limit 1;
  if stored_message_id is not null then
    if stored_message_fingerprint is distinct from
       normalized_payload_fingerprint then
      return query select null::uuid, 'conflict'::text;
      return;
    end if;
    update public.whatsapp_cloud_webhook_receipts as receipt
       set status = 'stored',
           lease_token = null,
           lease_until = null,
           conversation_message_id = stored_message_id,
           last_error_code = null,
           updated_at = now()
     where receipt.id = claimed_receipt.id;
    return query select stored_message_id, 'duplicate'::text;
    return;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      p_social_connection_id::text || ':whatsapp-thread:' ||
      connection_bound_thread_id,
      0
    )
  );

  select conversation.contact_id, conversation.id
    into target_contact_id, target_conversation_id
    from public.conversations as conversation
     where conversation.workspace_id = p_workspace_id
       and conversation.source_platform = 'whatsapp'
       and conversation.external_thread_id = connection_bound_thread_id
   order by conversation.updated_at desc, conversation.id asc
   limit 1;

  if target_contact_id is null then
    select contact.id
      into target_contact_id
      from public.contacts as contact
     where contact.workspace_id = p_workspace_id
       and contact.source_platform = 'whatsapp'
       and contact.handle = connection_bound_contact_handle
     order by contact.updated_at desc, contact.id asc
     limit 1;
  end if;

  if target_contact_id is null then
    insert into public.contacts (
      workspace_id,
      display_name,
      handle,
      source_platform,
      language,
      status,
      tags,
      summary
    ) values (
      p_workspace_id,
      normalized_author_label,
      connection_bound_contact_handle,
      'whatsapp',
      'de',
      'new',
      array['whatsapp']::text[],
      'Automatisch aus einem eingehenden WhatsApp-Cloud-Webhook angelegt.'
    )
    returning id into target_contact_id;
  end if;

  if target_conversation_id is null then
    select conversation.id
      into target_conversation_id
      from public.conversations as conversation
     where conversation.workspace_id = p_workspace_id
       and conversation.contact_id = target_contact_id
       and conversation.source_platform = 'whatsapp'
       and conversation.external_thread_id = connection_bound_thread_id
     order by conversation.updated_at desc, conversation.id asc
     limit 1;
  end if;

  if target_conversation_id is null then
    insert into public.conversations (
      workspace_id,
      contact_id,
      status,
      priority,
      source_platform,
      source_type,
      external_thread_id,
      external_message_id,
      last_inbound_at,
      last_message_preview,
      ai_status,
      next_step
    ) values (
      p_workspace_id,
      target_contact_id,
      'open',
      'normal',
      'whatsapp',
      'whatsapp_messages',
      connection_bound_thread_id,
      normalized_message_id,
      p_received_at,
      left(normalized_content, 240),
      'partial',
      'Antwort vorbereiten'
    )
    returning id into target_conversation_id;
  end if;

  insert into public.conversation_messages (
    workspace_id,
    conversation_id,
    contact_id,
    direction,
    message_type,
    source_platform,
    source_type,
    external_thread_id,
    external_message_id,
    original_author_label,
    original_text_excerpt,
    author_label,
    content,
    attachments,
    message_kind,
    whatsapp_social_connection_id,
    whatsapp_phone_number_id,
    whatsapp_payload_fingerprint,
    created_at,
    seen_at
  ) values (
    p_workspace_id,
    target_conversation_id,
    target_contact_id,
    'inbound',
    'dm',
    'whatsapp',
    'whatsapp_messages',
    connection_bound_thread_id,
    normalized_message_id,
    normalized_author_label,
    left(normalized_content, 500),
    normalized_author_label,
    normalized_content,
    null,
    'text',
    p_social_connection_id,
    normalized_phone_number_id,
    normalized_payload_fingerprint,
    p_received_at,
    null
  )
  returning id into stored_message_id;

  update public.conversations as conversation
     set status = 'open',
         source_platform = 'whatsapp',
         source_type = 'whatsapp_messages',
         external_thread_id = connection_bound_thread_id,
         external_message_id = case
           when conversation.last_inbound_at is null
             or p_received_at >= conversation.last_inbound_at
           then normalized_message_id
           else conversation.external_message_id
         end,
         last_inbound_at = greatest(
           coalesce(conversation.last_inbound_at, p_received_at),
           p_received_at
         ),
         last_message_preview = case
           when conversation.last_inbound_at is null
             or p_received_at >= conversation.last_inbound_at
           then left(normalized_content, 240)
           else conversation.last_message_preview
         end,
         ai_status = 'partial',
         next_step = 'Antwort vorbereiten',
         updated_at = case
           when conversation.last_inbound_at is null
             or p_received_at >= conversation.last_inbound_at
           then now()
           else conversation.updated_at
         end
   where conversation.id = target_conversation_id
     and conversation.workspace_id = p_workspace_id;

  update public.social_connections as connection
     set last_event_at = now(),
         updated_at = now()
   where connection.id = p_social_connection_id
     and connection.workspace_id = p_workspace_id;

  update public.whatsapp_cloud_webhook_receipts as receipt
     set status = 'stored',
         lease_token = null,
         lease_until = null,
         conversation_message_id = stored_message_id,
         last_error_code = null,
         updated_at = now()
   where receipt.id = claimed_receipt.id;

  return query select stored_message_id, 'stored'::text;
end
$function$;

update public.whatsapp_cloud_webhook_receipts
   set external_message_id = 'wamid.' || pg_catalog.encode(
     pg_catalog.sha256(pg_catalog.convert_to(external_message_id, 'UTF8')), 'hex')
 where external_message_id !~ '^wamid\.[0-9a-f]{64}$';

do $function_attestation$
declare
  function_record record;
  canonical_definition text;
  attestation text;
begin
  for function_record in
    select function_definition.*,
           function_language.lanname,
           format(
             '%I.%I(%s)',
             function_namespace.nspname,
             function_definition.proname,
             pg_get_function_identity_arguments(function_definition.oid)
           ) as signature
      from pg_proc as function_definition
      join pg_namespace as function_namespace
        on function_namespace.oid = function_definition.pronamespace
      join pg_language as function_language
        on function_language.oid = function_definition.prolang
     where function_namespace.nspname = 'public'
       and function_definition.proname in ('claim_whatsapp_cloud_inbound_message', 'store_whatsapp_cloud_inbound_message')
  loop
    canonical_definition := concat_ws(
      '|',
      function_record.signature,
      function_record.lanname,
      function_record.proowner::text,
      function_record.prokind::text,
      function_record.provolatile::text,
      function_record.proparallel::text,
      function_record.prosecdef::text,
      function_record.proretset::text,
      function_record.proisstrict::text,
      function_record.proleakproof::text,
      function_record.procost::text,
      function_record.prorows::text,
      function_record.prosupport::text,
      function_record.provariadic::text,
      coalesce(function_record.protrftypes::text, '<null>'),
      coalesce(function_record.probin, '<null>'),
      coalesce(function_record.prosqlbody::text, '<null>'),
      function_record.prorettype::text,
      function_record.proargtypes::text,
      coalesce(function_record.proallargtypes::text, '<null>'),
      coalesce(function_record.proargmodes::text, '<null>'),
      coalesce(function_record.proargnames::text, '<null>'),
      function_record.pronargs::text,
      function_record.pronargdefaults::text,
      coalesce(pg_get_expr(function_record.proargdefaults, 0), '<null>'),
      coalesce(function_record.proconfig::text, '<null>'),
      function_record.prosrc,
      coalesce(function_record.proacl::text, '<null>')
    );
    attestation := 'fanmind-whatsapp:v1:sha256:' || pg_catalog.encode(
      pg_catalog.sha256(
        pg_catalog.convert_to(canonical_definition, 'UTF8')
      ),
      'hex'
    );
    execute format(
      'comment on function %s is %L',
      function_record.signature,
      attestation
    );
  end loop;
end
$function_attestation$;

do $postcheck$
declare
  ready boolean;
begin
  perform set_config('request.jwt.claim.role', 'service_role', true),
          set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select s.ready into ready from public.whatsapp_cloud_inbound_schema_state() s;
  perform set_config('request.jwt.claim.role', '', true), set_config('request.jwt.claims', '', true);
  if ready is not true then
    raise exception 'whatsapp_receipt_hash_receive_not_ready';
  end if;
end
$postcheck$;

notify pgrst, 'reload schema';
commit;

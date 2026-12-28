// Offline-only historical SQL-generation fixture, extracted from the original
// FanMind manual-flow runner. No CLI, browser, network, or SQL execution.
import { createHash } from 'node:crypto';
import { evaluateChatAdminStagingControlEnvironment } from '../../src/lib/chatAdminStagingControlPolicy.mjs';
import { CHAT_ADMIN_POSTFLIGHT_SQL } from '../../scripts/operations/chat-admin-staging-runner.mjs';
import { STAGING_SYNTHETIC_PRIMARY_WORKSPACE_NAME, STAGING_SYNTHETIC_SECONDARY_WORKSPACE_NAME } from '../../src/lib/stagingSyntheticFixturePolicy.mjs';
import { validateChatAdminUsageWitness } from '../../src/lib/chatAdminUsageWitness.mjs';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export function canonicalChatAdminFixtureId(value) {
  const id=typeof value==='string'?value.trim().toLowerCase():'';
  if(!UUID.test(id))throw Error('CHAT_ADMIN_MANUAL_FLOW_ERROR=fixture_identity');
  return id;
}

export const MANUAL_FLOW_CONFIRMATION = "run-chat-admin-manual-flow";

export const MANUAL_FLOW_TASK_ID = "FM-ADMINCHAT-STAGING-HARNESS-20261011-01";

const ID_KEYS = ["STAGING_WORKSPACE_ID", "SECOND_WORKSPACE_ID", "OWNER_ID", "MEMBER_ID", "FOREIGN_OWNER_ID", "PLATFORM_ADMIN_ID", "CHARACTER_A_ID", "CHARACTER_B_ID", "CONVERSATION_A_ID", "CONVERSATION_B_ID"];

const DATA_ID_KEYS = ["FAN_A_ID","FAN_B_ID","FAN_A_CREATION_ID","FAN_B_CREATION_ID","FOREIGN_CHARACTER_ID"];

const fail = (code) => { throw new Error(`CHAT_ADMIN_MANUAL_FLOW_ERROR=${code}`); };

export const MANUAL_FLOW_EXPECTED_COUNTS = Object.freeze({characters:3,fans:2,conversations:2,messages:41,usage_ok:10});

export function expectedManualFlowCounts(witness) {
  const attempts=validateChatAdminUsageWitness(witness,true);
  return {...MANUAL_FLOW_EXPECTED_COUNTS,usage_error:attempts.filter(value=>value.status==='error').length};
}

const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;

const identities = (env) => Object.fromEntries(ID_KEYS.map(key => [key, canonicalChatAdminFixtureId(env[`FANMIND_CHAT_ADMIN_${key}`])]));

const uuidFromMarker = (marker,label) => { const value=createHash("sha256").update(`${marker}:${label}`).digest("hex").slice(0,32).split("");value[12]="4";value[16]="8";return `${value.slice(0,8).join("")}-${value.slice(8,12).join("")}-${value.slice(12,16).join("")}-${value.slice(16,20).join("")}-${value.slice(20).join("")}`; };

export const createManualFlowReceiptDataIds = marker => Object.fromEntries(DATA_ID_KEYS.map(key=>[key,uuidFromMarker(marker,key)]));

const dataIdsFor = createManualFlowReceiptDataIds;

export function validateManualFlowEnvironment(env) {
  // Reuse the read-only target contract, with a NEW independent write confirmation.
  // This does not dispatch or reuse the historical schema/DB acceptance action.
  const policy = evaluateChatAdminStagingControlEnvironment({ ...env,
    FANMIND_ENABLE_NON_PRODUCTION_WRITES:"false", FANMIND_NON_PRODUCTION_WRITE_ACK:"",
    FANMIND_CHAT_ADMIN_SCHEMA_CONFIRM:"verify-chat-admin-schema",
  });
  if (!policy.ok || env.NEXT_PUBLIC_APP_URL !== "https://staging.fanmind.ch" ||
      env.FANMIND_ENABLE_NON_PRODUCTION_WRITES !== "true" ||
      env.FANMIND_NON_PRODUCTION_WRITE_ACK !== "I_UNDERSTAND_NON_PRODUCTION_ONLY" ||
      env.FANMIND_CHAT_ADMIN_MANUAL_CONFIRM !== MANUAL_FLOW_CONFIRMATION ||
      env.FANMIND_CHAT_ADMIN_TASK_ID !== MANUAL_FLOW_TASK_ID) fail("boundary");
  const ids = identities(env);
  if (new Set(Object.values(ids)).size !== ID_KEYS.length) fail("fixture_identity");
  const emails = [env.FANMIND_STAGING_E2E_EMAIL,env.FANMIND_STAGING_E2E_SECONDARY_EMAIL];
  if (emails.some(email => typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) || !/staging|synthetic|test/iu.test(email)) || emails[0].toLowerCase() === emails[1].toLowerCase()) fail("fixture_email");
  const adminEmail=String(env.FANMIND_STAGING_ADMIN_E2E_EMAIL??'').trim().toLowerCase();
  const adminEmails=String(env.FANMIND_ADMIN_EMAILS??'').split(',').map(email=>email.trim().toLowerCase()).filter(Boolean);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(adminEmail)||!adminEmails.includes(adminEmail)||[...emails.map(email=>email.toLowerCase()),'fanmind-ai-member-staging@example.invalid'].includes(adminEmail))fail('fixture_admin');
  // Existing admin login follows admin-e2e-staging's configured-password contract.
  // Synthetic owner fixture credentials retain their separate minimum length.
  for(const [password,minimum,code] of [
    [env.FANMIND_STAGING_E2E_PASSWORD,16,"fixture_primary_credential"],
    [env.FANMIND_STAGING_E2E_SECONDARY_PASSWORD,16,"fixture_secondary_credential"],
    [env.FANMIND_STAGING_ADMIN_E2E_PASSWORD,1,"fixture_admin_credential"],
  ]) if(typeof password!=="string"||password.length<minimum||/[\r\n]/u.test(password))fail(code);
  return ids;
}

function fixtureContract(env, ids) {
  const owner=literal(ids.OWNER_ID), foreign=literal(ids.FOREIGN_OWNER_ID), member=literal(ids.MEMBER_ID);
  const ws=literal(ids.STAGING_WORKSPACE_ID), second=literal(ids.SECOND_WORKSPACE_ID);
  return `
  if (select count(*) from public.workspaces where
    (id=${ws}::uuid and owner_user_id=${owner}::uuid and name=${literal(STAGING_SYNTHETIC_PRIMARY_WORKSPACE_NAME)}) or
    (id=${second}::uuid and owner_user_id=${foreign}::uuid and name=${literal(STAGING_SYNTHETIC_SECONDARY_WORKSPACE_NAME)})) <> 2 then raise exception 'fixture_workspace'; end if;
  if exists(select 1 from public.workspaces where id in (${ws}::uuid,${second}::uuid) and
    (test_access_flags->>'staging_synthetic_fixture' is distinct from 'true' or workspace_access_mode is distinct from 'active' or billing_status is distinct from 'active'
    or stripe_customer_id is not null or stripe_subscription_id is not null or stripe_checkout_session_id is not null or stripe_payment_intent_id is not null or stripe_mandate_id is not null)) then raise exception 'fixture_not_synthetic'; end if;
  if (select count(*) from auth.users where email_confirmed_at is not null and raw_user_meta_data->>'fanmind_staging_fixture_version'='1' and (
    (id=${owner}::uuid and lower(email)=lower(${literal(env.FANMIND_STAGING_E2E_EMAIL)}) and raw_user_meta_data->>'fanmind_staging_fixture'='primary') or
    (id=${foreign}::uuid and lower(email)=lower(${literal(env.FANMIND_STAGING_E2E_SECONDARY_EMAIL)}) and raw_user_meta_data->>'fanmind_staging_fixture'='secondary') or
    (id=${member}::uuid and lower(email)='fanmind-ai-member-staging@example.invalid' and raw_user_meta_data->>'fanmind_staging_fixture'='ai_member'))) <> 3 then raise exception 'fixture_auth'; end if;
  if (select count(*) from public.workspace_members where user_id in (${owner}::uuid,${foreign}::uuid,${member}::uuid)) <> 3 or
     (select count(*) from public.workspace_members where (user_id=${owner}::uuid and workspace_id=${ws}::uuid and role='owner') or (user_id=${foreign}::uuid and workspace_id=${second}::uuid and role='owner') or (user_id=${member}::uuid and workspace_id=${ws}::uuid and role='member')) <> 3 then raise exception 'fixture_membership'; end if;
  if not exists(select 1 from auth.users where id=${literal(ids.PLATFORM_ADMIN_ID)}::uuid and email_confirmed_at is not null and lower(trim(email))=${literal(env.FANMIND_STAGING_ADMIN_E2E_EMAIL.trim().toLowerCase())}) then raise exception 'fixture_admin'; end if;`;
}

export function buildManualFlowSql(mode, env, receipt) {
  const ids=validateManualFlowEnvironment(env);
  if (!['prepare','verify','cleanup','absence'].includes(mode) || !/^[0-9a-f]{32}$/u.test(receipt.marker ?? '') || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(receipt.startedAt ?? '') || JSON.stringify(receipt.dataIds)!==JSON.stringify(dataIdsFor(receipt.marker))) fail('receipt');
  const ws=literal(ids.STAGING_WORKSPACE_ID), owner=literal(ids.OWNER_ID);
  const a=literal(ids.CHARACTER_A_ID), b=literal(ids.CHARACTER_B_ID), started=literal(receipt.startedAt);
  const fanA=literal(receipt.dataIds.FAN_A_ID), fanB=literal(receipt.dataIds.FAN_B_ID);
  const creationA=literal(receipt.dataIds.FAN_A_CREATION_ID), creationB=literal(receipt.dataIds.FAN_B_CREATION_ID);
  const conversationA=literal(ids.CONVERSATION_A_ID), conversationB=literal(ids.CONVERSATION_B_ID);
  const foreignCharacter=literal(receipt.dataIds.FOREIGN_CHARACTER_ID), second=literal(ids.SECOND_WORKSPACE_ID), foreignOwner=literal(ids.FOREIGN_OWNER_ID);
  const marker=literal(`FanMind synthetic manual acceptance ${receipt.marker}`);
  const ownedCharacters=`((id in (${a}::uuid,${b}::uuid) and workspace_id=${ws}::uuid and created_by_user_id=${owner}::uuid) or (id=${foreignCharacter}::uuid and workspace_id=${second}::uuid and created_by_user_id=${foreignOwner}::uuid)) and bio=${marker} and created_at = ${started}::timestamptz and profile_image_path is null`;
  const ownedFans=`((id=${fanA}::uuid and character_id=${a}::uuid and creation_id=${creationA}::uuid and display_name='FM Synthetic Fan A') or (id=${fanB}::uuid and character_id=${b}::uuid and creation_id=${creationB}::uuid and display_name='FM Synthetic Fan B')) and workspace_id=${ws}::uuid and platform='OnlyFans' and notes=${marker} and created_at=${started}::timestamptz`;
  const ownedConversations=`((id=${conversationA}::uuid and character_id=${a}::uuid and fan_id=${fanA}::uuid) or (id=${conversationB}::uuid and character_id=${b}::uuid and fan_id=${fanB}::uuid)) and workspace_id=${ws}::uuid and created_at=${started}::timestamptz`;
  const ownedMessages=`workspace_id=${ws}::uuid and ((character_id=${a}::uuid and fan_id=${fanA}::uuid and conversation_id=${conversationA}::uuid) or (character_id=${b}::uuid and fan_id=${fanB}::uuid and conversation_id=${conversationB}::uuid)) and created_at>=${started}::timestamptz`;
  const reservedCharacters=`${a}::uuid,${b}::uuid,${foreignCharacter}::uuid`;
  const childFans=`character_id in (${reservedCharacters})`;
  const childConversations=`character_id in (${reservedCharacters}) or fan_id in (${fanA}::uuid,${fanB}::uuid)`;
  const childMessages=`character_id in (${reservedCharacters}) or fan_id in (${fanA}::uuid,${fanB}::uuid) or conversation_id in (${conversationA}::uuid,${conversationB}::uuid)`;
  const usage=`workspace_id=${ws}::uuid and user_id=${owner}::uuid and feature = 'chat_admin_reply' and source_route='/api/chatadmin/reply-suggestions'`;
  const sessions=`user_id in (${owner}::uuid,${foreignOwner}::uuid,${literal(ids.PLATFORM_ADMIN_ID)}::uuid) and created_at>=${started}::timestamptz`;
  const occupied=`exists(select 1 from public.workspace_chat_admin_capabilities where workspace_id=${ws}::uuid) or exists(select 1 from public.chat_characters where id in (${reservedCharacters})) or exists(select 1 from public.chat_character_fans where id in (${fanA}::uuid,${fanB}::uuid) or creation_id in (${creationA}::uuid,${creationB}::uuid) or ${childFans}) or exists(select 1 from public.chat_character_conversations where id in (${conversationA}::uuid,${conversationB}::uuid) or ${childConversations}) or exists(select 1 from public.chat_character_messages where ${childMessages})`;
  const dataResidue=`exists(select 1 from public.workspace_chat_admin_capabilities where workspace_id=${ws}::uuid) or exists(select 1 from public.chat_characters where id in (${reservedCharacters})) or exists(select 1 from public.chat_character_fans where id in (${fanA}::uuid,${fanB}::uuid) or creation_id in (${creationA}::uuid,${creationB}::uuid) or ${childFans}) or exists(select 1 from public.chat_character_conversations where id in (${conversationA}::uuid,${conversationB}::uuid) or ${childConversations}) or exists(select 1 from public.chat_character_messages where ${childMessages}) or exists(select 1 from public.ai_usage_events where ${usage} and created_at>=${started}::timestamptz)`;
  const residue=`${dataResidue} or exists(select 1 from auth.sessions where ${sessions})`;
  const common=`\\set ON_ERROR_STOP on\nbegin;\nset local lock_timeout='5s';\nset local statement_timeout='30s';\n`;
  const contract=fixtureContract(env,ids);
  const owned=`
  if exists(select 1 from public.workspace_chat_admin_capabilities where workspace_id=${ws}::uuid and not(granted_to_user_id=${owner}::uuid and chat_admin_multi_character and created_at=${started}::timestamptz)) or
     exists(select 1 from public.chat_characters where id in (${a}::uuid,${b}::uuid,${foreignCharacter}::uuid) and not(${ownedCharacters})) or
     exists(select 1 from public.chat_character_fans where (id in (${fanA}::uuid,${fanB}::uuid) or creation_id in (${creationA}::uuid,${creationB}::uuid) or ${childFans}) and not(${ownedFans})) or
     exists(select 1 from public.chat_character_conversations where (id in (${conversationA}::uuid,${conversationB}::uuid) or ${childConversations}) and not(${ownedConversations})) or
     exists(select 1 from public.chat_character_messages where (${childMessages}) and not(${ownedMessages}))
     then raise exception 'cleanup_identity_drift'; end if;`;
  if(mode==='prepare')return `${common}
lock table public.workspace_chat_admin_capabilities, public.chat_characters, public.chat_character_fans, public.chat_character_conversations, public.chat_character_messages in share row exclusive mode;
do $guard$ begin ${contract}
  if ${occupied} then raise exception 'fixture_identity_occupied'; end if;
end $guard$;
insert into public.workspace_chat_admin_capabilities(workspace_id,granted_to_user_id,chat_admin_multi_character,created_at,updated_at) values(${ws}::uuid,${owner}::uuid,true,${started}::timestamptz,${started}::timestamptz);
insert into public.chat_characters(id,workspace_id,created_by_user_id,display_name,public_age,bio,languages,personality,writing_style,emoji_style,sentence_style,flirt_style,sales_rules,status,created_at,updated_at) values
(${a}::uuid,${ws}::uuid,${owner}::uuid,'FM Synthetic Character A',24,${marker},array['Deutsch'],'ruhig und freundlich','kurze ruhige Sätze','keine','kurz','respektvoll','nur gespeicherte Angebote und Preise','active',${started}::timestamptz,${started}::timestamptz),
(${b}::uuid,${ws}::uuid,${owner}::uuid,'FM Synthetic Character B',28,${marker},array['Deutsch'],'fröhlich und freundlich','fröhliche natürliche Sätze','sparsam','kurz','respektvoll','nur gespeicherte Angebote und Preise','active',${started}::timestamptz,${started}::timestamptz),
(${foreignCharacter}::uuid,${second}::uuid,${foreignOwner}::uuid,'FM Synthetic Foreign Character',26,${marker},array['Deutsch'],'sachlich und freundlich','kurze sachliche Sätze','keine','kurz','respektvoll','kein Verkauf und kein Druck','active',${started}::timestamptz,${started}::timestamptz);
insert into public.chat_character_fans(id,workspace_id,character_id,display_name,handle,platform,language,status,summary,notes,creation_id,revision,created_at,updated_at) values
(${fanA}::uuid,${ws}::uuid,${a}::uuid,'FM Synthetic Fan A','@fm-synthetic-a','OnlyFans','Deutsch','active','Lieblingsfarbe: türkis',${marker},${creationA}::uuid,1,${started}::timestamptz,${started}::timestamptz),
(${fanB}::uuid,${ws}::uuid,${b}::uuid,'FM Synthetic Fan B','@fm-synthetic-b','OnlyFans','Deutsch','active','Lieblingsfarbe: orange',${marker},${creationB}::uuid,1,${started}::timestamptz,${started}::timestamptz);
update public.chat_character_conversations set id=case fan_id when ${fanA}::uuid then ${conversationA}::uuid else ${conversationB}::uuid end,created_at=${started}::timestamptz,updated_at=${started}::timestamptz where workspace_id=${ws}::uuid and fan_id in (${fanA}::uuid,${fanB}::uuid);
commit;
select 'CHAT_ADMIN_MANUAL_PREPARE=PASS';`;
  if(mode==='cleanup')return `${common}
lock table public.workspace_chat_admin_capabilities, public.chat_characters, public.chat_character_fans, public.chat_character_conversations, public.chat_character_messages in share row exclusive mode;
do $guard$ begin ${contract} ${owned} end $guard$;
delete from public.ai_usage_events where ${usage} and created_at >= ${started}::timestamptz;
delete from public.chat_character_messages where ${ownedMessages};
delete from public.chat_character_conversations where ${ownedConversations};
delete from public.chat_character_fans where ${ownedFans};
delete from public.chat_characters where ${ownedCharacters};
delete from public.workspace_chat_admin_capabilities where workspace_id=${ws}::uuid and granted_to_user_id=${owner}::uuid and created_at = ${started}::timestamptz;
do $empty$ begin if ${dataResidue} then raise exception 'cleanup_incomplete'; end if; end $empty$;
commit;
select 'CHAT_ADMIN_MANUAL_CLEANUP=PASS';`;
  if(mode==='absence')return `${common}set transaction read only;
do $empty$ begin if ${residue} then raise exception 'cleanup_incomplete'; end if; end $empty$;
rollback;
select 'CHAT_ADMIN_MANUAL_ABSENCE=PASS';`;
  const attempts=validateChatAdminUsageWitness(receipt.usageWitness,true);
  const expected=expectedManualFlowCounts(receipt.usageWitness);
  const witnessRows=attempts.map(value=>`(${literal(value.id)}::uuid,${literal(value.status)})`).join(',');
  return `${common}set transaction read only;
do $guard$ begin ${contract} ${owned}
  raise notice 'CHAT_ADMIN_MANUAL_COUNTS=%',jsonb_build_object('expected',${literal(JSON.stringify(expected))}::jsonb,'actual',jsonb_build_object(
    'characters',(select count(*) from public.chat_characters where ${ownedCharacters}),
    'fans',(select count(*) from public.chat_character_fans where ${ownedFans}),
    'conversations',(select count(*) from public.chat_character_conversations where ${ownedConversations}),
    'messages',(select count(*) from public.chat_character_messages where ${ownedMessages}),
    'usage_ok',(select count(*) from public.ai_usage_events where ${usage} and status='ok' and created_at>=${started}::timestamptz),
    'usage_error',(select count(*) from public.ai_usage_events where ${usage} and status='error' and created_at>=${started}::timestamptz)));
  if (select count(*) from public.chat_characters where ${ownedCharacters})<>3 or (select count(*) from public.chat_character_fans where ${ownedFans})<>2 or (select count(*) from public.chat_character_conversations where ${ownedConversations})<>2 or (select count(*) from public.chat_character_messages where ${ownedMessages})<>41 or (select count(*) from public.ai_usage_events where ${usage} and status='ok' and created_at>=${started}::timestamptz)<>10 or (select count(*) from public.ai_usage_events where ${usage} and status='error' and created_at>=${started}::timestamptz)<>${expected.usage_error} then raise exception 'runtime_effect_missing'; end if;
  if (select count(*) from public.ai_usage_events where ${usage} and created_at>=${started}::timestamptz)<>${attempts.length} or exists(select 1 from (values ${witnessRows}) expected_attempt(id,status) where not exists(select 1 from public.ai_usage_events actual_attempt where actual_attempt.id=expected_attempt.id and actual_attempt.status=expected_attempt.status and ${usage} and created_at>=${started}::timestamptz)) then raise exception 'runtime_usage_witness_mismatch'; end if;
  if not exists(select 1 from public.chat_character_fans where id=${fanA}::uuid and customer_tier='blue') or not exists(select 1 from public.chat_character_fans where id=${fanB}::uuid and customer_tier='green') then raise exception 'customer_tier_persistence_missing'; end if;
  if (select count(*) from public.chat_characters where id in (${a}::uuid,${b}::uuid) and jsonb_array_length(sales_playbook->'offers')=4)<>2 or not exists(select 1 from public.chat_character_messages confirmed where ${ownedMessages} and confirmed.direction='confirmed_reply' and exists(select 1 from public.chat_character_messages suggested where suggested.workspace_id=confirmed.workspace_id and suggested.character_id=confirmed.character_id and suggested.fan_id=confirmed.fan_id and suggested.conversation_id=confirmed.conversation_id and suggested.direction='suggested_reply' and suggested.content=confirmed.content)) then raise exception 'persisted_offer_or_confirmation_missing'; end if;
end $guard$;
set local role authenticated;
select set_config('request.jwt.claim.sub',${owner},true);
do $owner$ begin if (select count(*) from public.chat_characters where id in (${a}::uuid,${b}::uuid))<>2 or (select count(*) from public.chat_character_fans where id in (${fanA}::uuid,${fanB}::uuid))<>2 or exists(select 1 from public.chat_characters where id=${foreignCharacter}::uuid) then raise exception 'owner_character_isolation'; end if; end $owner$;
select set_config('request.jwt.claim.sub',${literal(ids.MEMBER_ID)},true);
do $denied$ begin if exists(select 1 from public.chat_characters where id in (${a}::uuid,${b}::uuid,${foreignCharacter}::uuid)) or exists(select 1 from public.chat_character_fans where id in (${fanA}::uuid,${fanB}::uuid)) or exists(select 1 from public.workspace_chat_admin_capabilities where workspace_id=${ws}::uuid) then raise exception 'member_read_allowed'; end if; end $denied$;
select set_config('request.jwt.claim.sub',${literal(ids.FOREIGN_OWNER_ID)},true);
do $denied$ begin if exists(select 1 from public.chat_characters where id in (${a}::uuid,${b}::uuid)) or exists(select 1 from public.chat_character_fans where id in (${fanA}::uuid,${fanB}::uuid)) or exists(select 1 from public.workspace_chat_admin_capabilities where workspace_id=${ws}::uuid) then raise exception 'foreign_read_allowed'; end if; end $denied$;
select set_config('request.jwt.claim.sub',${literal(ids.PLATFORM_ADMIN_ID)},true);
do $denied$ begin if exists(select 1 from public.chat_characters where id in (${a}::uuid,${b}::uuid,${foreignCharacter}::uuid)) or exists(select 1 from public.chat_character_fans where id in (${fanA}::uuid,${fanB}::uuid)) or exists(select 1 from public.workspace_chat_admin_capabilities where workspace_id=${ws}::uuid) then raise exception 'admin_read_allowed'; end if; end $denied$;
rollback;
select 'CHAT_ADMIN_MANUAL_VERIFY=PASS';`;
}

export function buildCurrentChatAdminBasePostflight(base = CHAT_ADMIN_POSTFLIGHT_SQL) {
  const parents = "table_name in ('workspace_chat_admin_capabilities','chat_characters')";
  for (const [counter, actualScope] of [
    ["schema_mismatch", parents + " and column_name <> 'sales_playbook'"],
    ["constraint_valid", parents + " and not (table_name = 'chat_characters' and definition = 'checkjsonb_typeofsales_playbook=''object''andoctet_lengthsales_playbook<=18000')"],
    ["privilege_mismatch", parents],
  ]) {
    const original = [
      "  ), mismatch as (",
      "    (select * from expected except select * from actual)",
      "    union all",
      "    (select * from actual except select * from expected)",
      "  )",
      `  select count(*) into ${counter} from mismatch;`,
    ].join("\n");
    const replacement = [
      "  ), mismatch as (",
      `    (select * from expected where ${parents} except select * from actual where ${actualScope})`,
      "    union all",
      `    (select * from actual where ${actualScope} except select * from expected where ${parents})`,
      "  )",
      `  select count(*) into ${counter} from mismatch;`,
    ].join("\n");
    if (base.split(original).length !== 2) fail('schema_contract');
    base = base.replace(original, replacement);
  }
  const substitutions = [
    [
    "  where roles = '{authenticated}'::name[]\n    and (",
    "  where roles = '{authenticated}'::name[]\n    and tablename in ('workspace_chat_admin_capabilities','chat_characters')\n    and ("
  ],
  [
    "  select count(*) into policy_count\n  from pg_policies\n  where schemaname = 'public'\n    and tablename in (\n      'workspace_chat_admin_capabilities',\n      'chat_characters',\n      'chat_character_conversations',\n      'chat_character_messages'\n    );",
    "  select count(*) into policy_count\n  from pg_policies\n  where schemaname = 'public'\n    and tablename in ('workspace_chat_admin_capabilities','chat_characters');"
  ],
  [
    "or policy_count <> 4",
    "or policy_count <> 2"
  ],
  [
    "or policy_valid <> 4",
    "or policy_valid <> 2"
  ]
  ];
  for (const [original, replacement] of substitutions) {
    if (base.split(original).length !== 2) fail('schema_contract');
    base = base.replace(original, replacement);
  }
  return base;
}

export const CURRENT_CHAT_ADMIN_BASE_POSTFLIGHT_SQL = buildCurrentChatAdminBasePostflight();

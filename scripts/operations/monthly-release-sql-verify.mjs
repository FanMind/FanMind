// Read-only adapters for the existing monthly controller. No apply entry point.
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseEnv} from 'node:util';
import {SQL_PROOFS,sha256} from './monthly-release-control.mjs';
import {sourcePackage,catalogueSql as capacityCatalogueSql,REFERENCE} from './ai-capacity-install-contract.mjs';
import {consentCatalogueSql,classifyConsent} from './support-ai-consent-contract.mjs';
import {assertReference,catalogueSql as supportCatalogueSql,roleBoundarySql,classify as classifySupport,REFERENCE_PATH as SUPPORT_REFERENCE} from './support-centre-schema.mjs';
import {recoveryPostflightSql} from './workspace-provisioning-recovery.mjs';
import {targetFor,readProductionFile} from './support-production-control.mjs';
const SHA=/^[a-f0-9]{40}$/u;
const fail=()=>{throw Error('monthly_sql_verification_blocked');};
const literal=value=>"'"+JSON.stringify(value).replaceAll("'","''")+"'::jsonb";
const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const SANDBOX_ABSENCE_ADAPTER='sandbox_customer_chain_absent';
const sandboxRuntimeFlags=['FANMIND_STAGING_CAPACITY_CHECKOUT_READY','FANMIND_STAGING_CAPACITY_CUSTOMER_CHAIN_ENABLED','FANMIND_PRODUCTION_CAPACITY_CHECKOUT_READY'];

function assertSandboxRuntimeDisabled(env) {
 if (sandboxRuntimeFlags.some(key=>![undefined,'','false'].includes(env[key]))) fail();
}

// Retained media data of the separated application: read-only catalogue queries,
// generated from the reviewed sources and pinned here (LF line endings).
const RETAINED_MEDIA_STATES=Object.freeze({
 media_catalogue:{path:'scripts/operations/legacy-media-catalogue-state.sql',sha256:'c57e0d5c85fe22c51983ebc3ba0fc9e5c0c26c52956f8243f50db420a7200003',state:'extended'},
 media_storage:{path:'scripts/operations/legacy-media-storage-state.sql',sha256:'03cd660d7c2ab744225d20177c989c8b9a363e826dd16645ae96d8a1b6937dec',state:'ready'},
});
function retainedMediaCheck(id){
 const {path,sha256:digest,state}=RETAINED_MEDIA_STATES[id];
 const query=readFileSync(path,'utf8').replace(/\r\n/gu,'\n');
 if(sha256(query)!==digest)fail();
 return {query,accept:raw=>raw===state};
}

export function sqlAdapter(id){const entry=Object.entries(SQL_PROOFS).find(([,a])=>a.evidenceVersion===2&&a.id===id);if(!entry)fail();return {path:entry[0],...entry[1]};}
export function assertMonthlySqlRequest(e){
 const adapter=sqlAdapter(e.MONTHLY_SQL_ADAPTER);
 if(e.MONTHLY_SQL_ACTION!=='verify'||e.MONTHLY_SQL_CONFIRMATION!=='verify-monthly-sql-only'||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||e.GITHUB_ACTOR_ID!=='270165082'||e.GITHUB_REF!=='refs/heads/main'||e.GITHUB_REPOSITORY!=='FanMind/FanMind'||!SHA.test(e.GITHUB_SHA??'')||e.MONTHLY_SQL_CANDIDATE!==e.GITHUB_SHA||!SHA.test(e.MONTHLY_SQL_BASE??'')||![e.MONTHLY_SQL_BASE,e.MONTHLY_SQL_CANDIDATE].includes(e.MONTHLY_SQL_LIVE)||!SHA.test(e.MONTHLY_SQL_TREE??'')||e.MONTHLY_SQL_SHA256!==adapter.sqlSha256)fail();
 if(adapter.id==='support_consent'&&e.FANMIND_SUPPORT_PERSISTENT_CONSENT_VERSION)fail();
 if(adapter.id===SANDBOX_ABSENCE_ADAPTER)assertSandboxRuntimeDisabled(e);
 const owner=(e.FANMIND_ADMIN_EMAILS??'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean)[0];
 const target=targetFor({...e,FANMIND_SUPPORT_REVIEWED_COMMIT:e.GITHUB_SHA,FANMIND_SUPPORT_CONFIRM:'support-production-verify'},'verify',owner);
 return {adapter,target};
}

// No application rows or RPCs: prove the complete effective field boundary.
export function workspaceFieldProtectionStateSql(){
 const editable="ARRAY['name','organization_name','street_address','postal_code','city','country','vat_id','tax_number','company_register_number','company_register_court']::text[]";
 return `SELECT (
 EXISTS(SELECT FROM pg_class WHERE oid='public.workspaces'::regclass AND relkind='r' AND relrowsecurity AND relowner='postgres'::regrole)
 AND NOT has_table_privilege('anon','public.workspaces','INSERT')
 AND NOT has_table_privilege('authenticated','public.workspaces','INSERT')
 AND has_table_privilege('service_role','public.workspaces','INSERT')
 AND has_table_privilege('service_role','public.workspaces','UPDATE')
 AND (SELECT count(*) FROM pg_attribute WHERE attrelid='public.workspaces'::regclass AND attnum>0 AND NOT attisdropped AND attname::text=ANY(${editable}))=10
 AND NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='public.workspaces'::regclass AND a.attnum>0 AND NOT a.attisdropped AND (
  has_column_privilege('anon','public.workspaces',a.attname,'INSERT') OR has_column_privilege('authenticated','public.workspaces',a.attname,'INSERT')
  OR has_column_privilege('anon','public.workspaces',a.attname,'UPDATE')
  OR has_column_privilege('authenticated','public.workspaces',a.attname,'UPDATE') IS DISTINCT FROM (a.attname::text=ANY(${editable}))))
 AND (SELECT count(*) FROM pg_policy p WHERE p.polrelid='public.workspaces'::regclass
  AND p.polname IN('workspaces_update_owner','workspaces_update_owner_boundary') AND p.polcmd='w'
  AND p.polroles=ARRAY['authenticated'::regrole::oid]
  AND p.polpermissive=(p.polname='workspaces_update_owner')
  AND pg_get_expr(p.polqual,p.polrelid)='(owner_user_id = auth.uid())'
  AND pg_get_expr(p.polwithcheck,p.polrelid)='(owner_user_id = auth.uid())')=2
 AND EXISTS(SELECT FROM pg_policy p WHERE p.polrelid='public.workspaces'::regclass AND p.polname='admin_crm_entitlement_boundary'
  AND NOT p.polpermissive AND p.polcmd='*' AND p.polroles=ARRAY['authenticated'::regrole::oid]
  AND pg_get_expr(p.polqual,p.polrelid)='admin_crm_read_allowed(id)'
  AND pg_get_expr(p.polwithcheck,p.polrelid)='admin_crm_read_allowed(id)')
 );`;
}
const exactPostgresFunction = `p.proowner=to_regrole('postgres') AND p.prokind='f'
  AND NOT p.proleakproof AND NOT p.proisstrict AND p.proparallel='u'
  AND p.pronargdefaults=0 AND p.provariadic=0 AND p.prosupport=0 AND p.proretset`;

function checkoutContractStateSql(source) {
 const functionBody = source.match(/as \$contract\$([^]*?)\$contract\$;/u)?.[1];
 if (!functionBody) fail();
 const columns = [
  ['workspace_id','uuid',null], ['owner_user_id','uuid',null],
  ['billing_contract_version','text',null], ['package_id','text',null],
  ['price_id','text',null], ['admitted_at','timestamp with time zone','statement_timestamp()'],
  ['admitted_until','timestamp with time zone',null],
 ];
 const constraints = [
  "CHECK (((admitted_until > admitted_at) AND (admitted_until <= (admitted_at + '12:00:00'::interval))))",
  "CHECK ((billing_contract_version = 'capacity_v2'::text))",
  "CHECK ((package_id = ANY (ARRAY['capacity_99'::text, 'capacity_199'::text, 'capacity_312'::text])))",
  'FOREIGN KEY (price_id) REFERENCES fanmind_capacity_private.package_prices(price_id)',
  'FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE',
  'PRIMARY KEY (workspace_id)',
 ].sort();
 return `WITH target AS (
  SELECT to_regclass('public.workspace_capacity_checkout_contracts') AS relation,
         to_regprocedure('public.read_ai_capacity_checkout_contract(uuid,uuid)') AS rpc
 )
 SELECT coalesce((
  EXISTS(SELECT FROM pg_class c WHERE c.oid=target.relation AND c.relkind='r'
   AND c.relowner=to_regrole('postgres') AND c.relpersistence='p' AND c.relrowsecurity
   AND NOT c.relforcerowsecurity AND NOT c.relispartition AND c.reloptions IS NULL
   AND NOT EXISTS(SELECT FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) acl WHERE acl.grantee<>c.relowner))
  AND (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum)
   FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
   WHERE a.attrelid=target.relation AND a.attnum>0 AND NOT a.attisdropped)=${literal(columns)}
  AND NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid=target.relation AND attnum>0
   AND (attisdropped OR NOT attnotnull OR attacl IS NOT NULL OR attidentity<>'' OR attgenerated<>''))
  AND (SELECT jsonb_agg(pg_get_constraintdef(oid) ORDER BY pg_get_constraintdef(oid) COLLATE "C")
   FROM pg_constraint WHERE conrelid=target.relation)=${literal(constraints)}
  AND NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid=target.relation AND (NOT convalidated OR condeferrable))
  AND (SELECT count(*)=1 AND bool_and(indisprimary AND indisvalid AND indisready AND indislive)
   FROM pg_index WHERE indrelid=target.relation)
  AND NOT EXISTS(SELECT FROM pg_policy WHERE polrelid=target.relation)
  AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid=target.relation AND NOT tgisinternal)
  AND NOT EXISTS(SELECT FROM pg_rewrite WHERE ev_class=target.relation)
  AND NOT EXISTS(SELECT FROM pg_inherits WHERE inhrelid=target.relation OR inhparent=target.relation)
  AND (SELECT count(*)=1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='read_ai_capacity_checkout_contract')
  AND EXISTS(SELECT FROM pg_proc p WHERE p.oid=target.rpc AND ${exactPostgresFunction}
   AND p.prosecdef AND p.provolatile='s' AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='sql')
   AND p.proconfig=ARRAY['search_path=""']
   AND p.proargnames=ARRAY['p_workspace_id','p_owner_user_id','package_id','price_id','eligible']
   AND pg_get_function_result(p.oid)='TABLE(package_id text, price_id text, eligible boolean)'
   AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='${sha256(functionBody)}'
   AND has_function_privilege('service_role',p.oid,'EXECUTE')
   AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
   AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
   AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    WHERE acl.grantee<>p.proowner AND (acl.grantee<>to_regrole('service_role') OR acl.is_grantable)))
 ),false) FROM target;`;
}

function workspaceProvisioningBoundarySql() {
 return `SELECT (
  (SELECT count(*)=2 FROM pg_class c
    WHERE c.oid IN(to_regclass('public.workspaces'),to_regclass('public.workspace_members'))
    AND c.relkind='r' AND c.relpersistence='p' AND c.relrowsecurity AND c.relowner=to_regrole('postgres'))
  AND NOT has_schema_privilege('anon','public','CREATE')
  AND NOT has_schema_privilege('authenticated','public','CREATE')
  AND EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.ensure_current_user_workspace(text,text,boolean)')
   AND ${exactPostgresFunction} AND p.provolatile='v')
 );`;
}

function sandboxCustomerChainAbsenceSql() {
 return `SELECT (
  to_regclass('public.workspaces') IS NOT NULL
  AND NOT EXISTS(SELECT FROM pg_catalog.pg_proc
    WHERE pronamespace='public'::regnamespace AND proname IN(
      'prepare_capacity_sandbox_workspace','guard_capacity_sandbox_billing','capacity_sandbox_package_change','capacity_checkout_session',
      'read_capacity_sandbox_billing_context','finish_capacity_sandbox_billing'))
  AND NOT EXISTS(SELECT FROM pg_catalog.pg_class
    WHERE relnamespace='public'::regnamespace AND relname IN(
      'workspace_capacity_package_changes','workspace_capacity_cancellation_requests',
      'workspace_capacity_checkout_sessions','capacity_public_checkout',
      'capacity_package_change_pending','capacity_package_change_applied',
      'workspace_capacity_package_changes_pkey','workspace_capacity_package_changes_stripe_schedule_id_key',
      'workspace_capacity_cancellation_requests_pkey'))
  AND NOT EXISTS(SELECT FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid
    WHERE c.relnamespace='public'::regnamespace AND t.tgname='guard_capacity_sandbox_billing')
 );`;
}

// Catalogue only: every reference must be the validated, enforced composite key.
// The receipts table is optional, exactly as in the controlled script.
function contactReferenceBindingStateSql() {
 return `WITH wanted(child,name,parent,child_columns,parent_columns,on_update,optional) AS (VALUES
  ('conversations','conversations_contact_id_fkey','contacts',ARRAY['workspace_id','contact_id'],ARRAY['workspace_id','id'],'a',false),
  ('conversation_messages','conversation_messages_contact_id_fkey','contacts',ARRAY['workspace_id','contact_id'],ARRAY['workspace_id','id'],'a',false),
  ('conversation_messages','conversation_messages_conversation_id_fkey','conversations',ARRAY['workspace_id','contact_id','conversation_id'],ARRAY['workspace_id','contact_id','id'],'c',false),
  ('memories','memories_contact_id_fkey','contacts',ARRAY['workspace_id','contact_id'],ARRAY['workspace_id','id'],'a',false),
  ('followups','followups_contact_id_fkey','contacts',ARRAY['workspace_id','contact_id'],ARRAY['workspace_id','id'],'a',false),
  ('website_chat_message_receipts','website_chat_message_receipts_conversation_id_fkey','conversations',ARRAY['workspace_id','contact_id','conversation_id'],ARRAY['workspace_id','contact_id','id'],'c',true)
 )
 SELECT coalesce(bool_and(
  (SELECT count(*)=1 FROM pg_constraint k WHERE k.contype='f'
    AND k.conrelid=to_regclass('public.'||w.child) AND k.confrelid=to_regclass('public.'||w.parent))
  AND EXISTS(SELECT FROM pg_constraint k WHERE k.contype='f' AND k.conname=w.name
    AND k.conrelid=to_regclass('public.'||w.child) AND k.confrelid=to_regclass('public.'||w.parent)
    AND k.convalidated AND NOT k.condeferrable
    AND k.confdeltype='c' AND k.confupdtype=w.on_update::"char" AND k.confmatchtype='s'
    AND (SELECT array_agg(a.attname::text ORDER BY u.ord) FROM unnest(k.conkey) WITH ORDINALITY u(num,ord)
      JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=u.num)=w.child_columns
    AND (SELECT array_agg(a.attname::text ORDER BY u.ord) FROM unnest(k.confkey) WITH ORDINALITY u(num,ord)
      JOIN pg_attribute a ON a.attrelid=k.confrelid AND a.attnum=u.num)=w.parent_columns
    AND NOT EXISTS(SELECT FROM pg_trigger t WHERE t.tgconstraint=k.oid AND t.tgenabled NOT IN('O','A')))
  AND NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('public.'||w.child)
    AND a.attname::text=ANY(w.child_columns) AND NOT a.attnotnull)
 ),false) FROM wanted w WHERE NOT w.optional OR to_regclass('public.'||w.child) IS NOT NULL;`;
}

// Exact function: owner, attributes, signature, body and the complete ACL.
function websiteChatHandoffMergeStateSql() {
 return `SELECT (
  (SELECT count(*)=1 FROM pg_proc WHERE pronamespace=to_regnamespace('public') AND proname='request_website_chat_handoff')
  AND EXISTS(SELECT FROM pg_proc p
   WHERE p.oid=to_regprocedure('public.request_website_chat_handoff(uuid,text,text,uuid,text,text)')
   AND ${exactPostgresFunction} AND NOT p.prosecdef AND p.provolatile='v'
   AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql')
   AND p.proconfig=ARRAY['search_path=public, pg_temp']
   AND p.proargnames=ARRAY['p_public_installation_id','p_origin','p_visitor_subject_hash','p_client_handoff_id','p_email','p_consent_version','accepted','duplicate','conversation_id','handoff_id']
   AND pg_get_function_result(p.oid)='TABLE(accepted boolean, duplicate boolean, conversation_id uuid, handoff_id uuid)'
   AND md5(p.prosrc)='a2860d13302d4e5656f82cfe627c7f96'
   AND has_function_privilege('service_role',p.oid,'EXECUTE')
   AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
   AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
   AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    WHERE acl.grantee<>p.proowner AND (acl.grantee<>to_regrole('service_role') OR acl.is_grantable)))
 );`;
}

// Exact function and statement trigger. A replaced (emergency) body, a disabled
// or row-level trigger or any extra grant blocks. tgtype 10 is BEFORE DELETE
// on statement level.
function accountDeletionSerializeStateSql() {
 return `SELECT (
  (SELECT count(*)=1 FROM pg_proc WHERE pronamespace=to_regnamespace('public') AND proname='serialize_account_deletion')
  AND EXISTS(SELECT FROM pg_proc p
   WHERE p.oid=to_regprocedure('public.serialize_account_deletion()')
   AND p.proowner=to_regrole('postgres') AND p.prokind='f' AND NOT p.prosecdef AND NOT p.proleakproof
   AND NOT p.proisstrict AND NOT p.proretset AND p.provolatile='v' AND p.proparallel='u'
   AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql')
   AND p.prorettype='pg_catalog.trigger'::regtype
   AND p.proconfig=ARRAY['search_path=""','lock_timeout=8s']
   AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='7ec5f6bbd64791dd8bc36407741f351496dfbaed521883301f4c3abbe8332c01'
   AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    WHERE acl.grantee<>p.proowner))
  AND EXISTS(SELECT FROM pg_trigger t
   WHERE t.tgrelid=to_regclass('auth.users') AND t.tgname='fanmind_serialize_account_deletion'
   AND t.tgfoid=to_regprocedure('public.serialize_account_deletion()')
   AND NOT t.tgisinternal AND t.tgenabled IN('O','A') AND t.tgqual IS NULL
   AND t.tgtype=10)
 );`;
}

// Exact merge function (one overload, owner, attributes, body, complete ACL)
// and the exact redirect function with its six enabled insert triggers.
// tgtype 7 is BEFORE INSERT on row level.
function contactMergeFunctionStateSql() {
 return `SELECT (
  (SELECT count(*)=1 FROM pg_proc WHERE pronamespace=to_regnamespace('public') AND proname='merge_workspace_contacts')
  AND EXISTS(SELECT FROM pg_proc p
   WHERE p.oid=to_regprocedure('public.merge_workspace_contacts(uuid,uuid,uuid[],boolean,boolean)')
   AND p.proowner=to_regrole('postgres') AND p.prokind='f' AND NOT p.proretset AND p.prorettype='jsonb'::regtype
   AND NOT p.proleakproof AND NOT p.proisstrict AND p.proparallel='u' AND NOT p.prosecdef AND p.provolatile='v'
   AND p.pronargdefaults=0 AND p.provariadic=0 AND p.prosupport=0
   AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql')
   AND p.proconfig=ARRAY['search_path=public, pg_temp']
   AND p.proargnames=ARRAY['p_workspace_id','p_target_contact_id','p_source_contact_ids','p_block_creator','p_require_whatsapp']
   AND md5(replace(p.prosrc,chr(13),''))='79473568abf4bc6d8729c5e43d3a0175'
   AND has_function_privilege('service_role',p.oid,'EXECUTE')
   AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
   AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
   AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    WHERE acl.grantee<>p.proowner AND (acl.grantee<>to_regrole('service_role') OR acl.is_grantable)))
  AND EXISTS(SELECT FROM pg_proc p
   WHERE p.oid=to_regprocedure('public.redirect_merged_contact_reference()')
   AND p.proowner=to_regrole('postgres') AND p.prosecdef AND p.prorettype='pg_catalog.trigger'::regtype
   AND p.proconfig=ARRAY['search_path=public, pg_temp']
   AND md5(replace(p.prosrc,chr(13),''))='50a45405c04fbe03fbd16af2792ac928'
   AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
    WHERE acl.grantee<>p.proowner))
  AND (SELECT array_agg(c.relname::text ORDER BY c.relname::text COLLATE "C") FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
   WHERE t.tgfoid=to_regprocedure('public.redirect_merged_contact_reference()') AND NOT t.tgisinternal
   AND c.relnamespace=to_regnamespace('public') AND t.tgenabled IN('O','A') AND t.tgqual IS NULL AND t.tgtype=7)
   =ARRAY['conversation_messages','conversation_summaries','conversations','followups','memories','website_chat_message_receipts']
 );`;
}

export function monthlySqlQueries(id){
 const adapter=sqlAdapter(id);
 const source=readFileSync(adapter.path,'utf8');
 if(sha256(source)!==adapter.sqlSha256)fail();
 if(id===SANDBOX_ABSENCE_ADAPTER)return [{query:sandboxCustomerChainAbsenceSql(),accept:raw=>raw==='t'}];
 if(id==='checkout_contract')return [{query:checkoutContractStateSql(source),accept:raw=>raw==='t'}];
 if(id==='workspace_provisioning')return [
  {query:recoveryPostflightSql(),accept:raw=>{
   const state=JSON.parse(raw);
   return state?.owner_unique===true && state.membership_unique===true && state.rpc_exact===true;
  }},
  {query:workspaceProvisioningBoundarySql(),accept:raw=>raw==='t'},
 ];
 if(id==='workspace_fields')return [{query:workspaceFieldProtectionStateSql(),accept:raw=>raw==='t'}];
 // A recovery adapter proves the very same installed state as its forward one.
 if(id==='contact_reference_binding'||id==='contact_reference_binding_rollback')return [{query:contactReferenceBindingStateSql(),accept:raw=>raw==='t'}];
 if(id==='website_chat_handoff_merge'||id==='website_chat_handoff_merge_rollback')return [{query:websiteChatHandoffMergeStateSql(),accept:raw=>raw==='t'}];
 if(id==='account_deletion_serialize'||id==='account_deletion_serialize_rollback')return [{query:accountDeletionSerializeStateSql(),accept:raw=>raw==='t'}];
 if(id==='contact_merge_function'||id==='contact_merge_function_rollback')return [{query:contactMergeFunctionStateSql(),accept:raw=>raw==='t'}];
 if(id==='capacity_writer'){
  sourcePackage();const ref=JSON.parse(readFileSync(REFERENCE,'utf8'));
  if(sha256(JSON.stringify(ref.catalogue))!==ref.catalogue_sha256)fail();
  return [{query:capacityCatalogueSql(),accept:raw=>canonical(JSON.parse(raw))===canonical(ref.catalogue)}];
 }
 if(id==='support_consent'){
  const ref=JSON.parse(readFileSync(SUPPORT_REFERENCE,'utf8'));assertReference(ref);
  return [{query:consentCatalogueSql(),accept:raw=>classifyConsent(JSON.parse(raw))==='EXACT'},
   {query:supportCatalogueSql(),accept:raw=>classifySupport(JSON.parse(raw),ref)==='EXACT'},
   {query:roleBoundarySql(),accept:raw=>raw==='t'}];
 }
 if(Object.hasOwn(RETAINED_MEDIA_STATES,id))return [retainedMediaCheck(id)];
 fail();
}
export async function collectMonthlySql(e,deps){
 const {adapter,target}=assertMonthlySqlRequest(e);
 await deps.assertSource();await deps.assertLive(e.MONTHLY_SQL_LIVE);
 if(adapter.id===SANDBOX_ABSENCE_ADAPTER)await deps.assertSandboxRuntime();
 const checks=monthlySqlQueries(adapter.id);
 if(adapter.id==='support_consent'){
  const quote=s=>"'"+s.replaceAll("'","''")+"'";
  checks.push({query:`SELECT count(*)=1 FROM public.support_centre_owners o JOIN auth.users u ON u.id=o.user_id WHERE lower(u.email) IN(${target.emails.map(quote).join(',')}) AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<clock_timestamp());`,accept:raw=>raw==='t'});
 }
 // One read-only repeatable-read snapshot for all checks; never call a DB RPC.
 const results=await deps.readSnapshot(checks.map(c=>c.query),target);
 if(!Array.isArray(results)||results.length!==checks.length||!checks.every((c,i)=>c.accept(results[i])))fail();
 await deps.assertLive(e.MONTHLY_SQL_LIVE);await deps.assertSource();
 if(adapter.id===SANDBOX_ABSENCE_ADAPTER)await deps.assertSandboxRuntime();
 return {ADAPTER:adapter.id,PATH:adapter.path,SHA256:adapter.sqlSha256,TARGET:'production',PROJECT:'drqkpdvtbbrrdwmtrodz',BASE:e.MONTHLY_SQL_BASE,LIVE:e.MONTHLY_SQL_LIVE,CANDIDATE:e.MONTHLY_SQL_CANDIDATE,TREE:e.MONTHLY_SQL_TREE,ACTION:'verify',STATE:adapter.state??'EXACT',RESULT:'verified'};
}
function run(){
 const e=process.env;assertMonthlySqlRequest(e);if(process.getuid()!==0)fail();
 const exec=(file,args,input,env={PATH:'/usr/bin:/bin',LANG:'C'})=>execFileSync(file,args,{input,env,encoding:'utf8',timeout:45000,maxBuffer:2*1024*1024,stdio:['pipe','pipe','pipe']}).trim();
 let sandboxEnvironmentHash;
 const dir=mkdtempSync(join(tmpdir(),'fanmind-monthly-sql-'));
 try{
  const pass=readProductionFile(e.FANMIND_BACKUP_PGPASSFILE,[0],[0o600],65536).content;
  const passfile=join(dir,'pgpass');writeFileSync(passfile,pass,{flag:'wx',mode:0o600});
  return collectMonthlySql(e,{
   assertSource:()=>{const r=JSON.parse(readProductionFile('.monthly-reviewed-source',[0],[0o600],256).content);if(r.commit!==e.GITHUB_SHA||r.tree!==e.MONTHLY_SQL_TREE)fail();},
   assertLive:base=>{const v=JSON.parse(exec('/usr/bin/curl',['-q','-fsS','--proto','=https','--max-time','15','--max-filesize','16384','https://fanmind.ch/api/version']));if(v.application!=='fanmind'||v.runtimeEnvironment!=='production'||v.releaseCommit!==base)fail();},
   assertSandboxRuntime:()=>{
    // Check the application file independently of the merged Node environment:
    // a duplicate flag in the backup worker file must not hide an enabled app flag.
    const appOwner=Number(exec('/usr/bin/id',['-u','ubuntu']));
    if(!Number.isSafeInteger(appOwner)||appOwner<=0)fail();
    const {content}=readProductionFile('/var/www/fanmind/.env.production',[0,appOwner],[0o600,0o640],1048576);
    assertSandboxRuntimeDisabled(parseEnv(content));
    const digest=sha256(content);
    if(sandboxEnvironmentHash!==undefined&&sandboxEnvironmentHash!==digest)fail();
    sandboxEnvironmentHash=digest;
   },
   readSnapshot:(queries,target)=>{
    const sql="BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;SET LOCAL statement_timeout='10s';SET LOCAL lock_timeout='3s';SET LOCAL row_security=off;SET LOCAL search_path=pg_catalog,public;"+queries.map(q=>q.trim().replace(/;$/u,'')+';').join('\n')+'ROLLBACK;';
    const raw=exec('/usr/bin/psql',['--no-password','--no-psqlrc','-qAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=sqlstate'],sql,{PATH:'/usr/bin:/bin',LANG:'C',PGHOST:target.host,PGPORT:'5432',PGDATABASE:'postgres',PGUSER:target.user,PGPASSFILE:passfile,PGSSLMODE:'verify-full',PGSSLROOTCERT:resolve('config/certificates/supabase-root-2021-ca.crt'),PGCONNECT_TIMEOUT:'10',PGOPTIONS:'-c default_transaction_read_only=on'});
    return raw.split('\n');
   },
  }).finally(()=>rmSync(dir,{recursive:true,force:true}));
 }catch(error){rmSync(dir,{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const result=await run();for(const [key,value]of Object.entries(result))console.log(`MONTHLY_SQL_${key}=${value}`);}
 catch{console.error('MONTHLY_SQL_RESULT=blocked');process.exitCode=1;}
}

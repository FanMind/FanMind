#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { constants,openSync,fstatSync,readFileSync,closeSync,writeFileSync,renameSync,unlinkSync,fsyncSync,realpathSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { buildSupabaseApiKeyHeaders } from '../../src/lib/supabase/apiKeyPolicy.mjs';
import { isRestrictedStripeInvoicePortalConfiguration } from '../../src/lib/stripeCustomerPortal.mjs';
import { isStripeTestSecretKey, STRIPE_OUTBOUND_API_VERSION } from '../../src/lib/stripeKeyPolicy.mjs';
import { evaluatePublicHealth } from '../public-health-policy.mjs';

export const STAGING_PROJECT='vshyhvgcmrlagvfnvomc';
const PRODUCTION_PROJECT='drqkpdvtbbrrdwmtrodz';
const ORIGIN='https://staging.fanmind.ch';
const ROOT='/var/www/fanmind-staging';
const ENV_FILE=ROOT+'/.env.production';
const OVERRIDES=['/etc/fanmind-staging/runtime-secrets.env',ROOT+'/.release.env'];
export const FLAGS=['FANMIND_SUPPORT_CENTRE_ENABLED','FANMIND_CHAT_ADMIN_MEDIA_ENABLED'];
const WIDGET_SECRET='FANMIND_WEBSITE_CHAT_SESSION_SECRET';
const widgetAction=action=>action==='prepare-widget';
const diagnosticAction=action=>['activate-diagnostics','deactivate-diagnostics'].includes(action);
const DIAGNOSTIC_FLAGS=['FANMIND_INAPP_HELP_DIAGNOSTICS_ENABLED','FANMIND_INAPP_HELP_AUTOMATIC_CHECKS_ENABLED'];
const ANALYSIS='FANMIND_CHAT_ADMIN_MEDIA_ANALYSIS_ENABLED';
const PORTAL_KEY='STRIPE_BILLING_PORTAL_CONFIGURATION';
const PORTAL_ID='bpc_1UibTlPSYMcFG13mYQaD1LCv';
const PORTAL_ACCOUNT='acct_1TnMJbPSYMcFG13m';
const PORTAL_PREDECESSOR='c3746dc9554e428e2229319258b1858266d6b982';
const PORTAL_BACKUP_RECEIPT='/var/backups/fanmind-staging/owner-20261201-c3746dc/backup-receipt.json';
const portalAction=action=>action==='bind-stripe-invoice-portal';
const SHA=/^[a-f0-9]{40}$/u;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
const fail=code=>{throw new Error(code);};
const supportOnly=action=>['verify-support','activate-support','deactivate-support'].includes(action);
const enabledAction=action=>['activate','activate-support'].includes(action);

export function assertStagingRuntimeTarget(env,action){
 if((!portalAction(action)&&!['activate','deactivate','verify-support','activate-support','deactivate-support','prepare-widget','activate-diagnostics','deactivate-diagnostics'].includes(action))||env.GITHUB_REPOSITORY!=='FanMind/FanMind'||env.GITHUB_REF!=='refs/heads/main'||env.GITHUB_EVENT_NAME!=='workflow_dispatch')fail('execution_boundary');
 if(!SHA.test(env.GITHUB_SHA??'')||env.REVIEWED_COMMIT!==env.GITHUB_SHA||env.CONFIRMATION!==`staging-support-media-${action}`)fail('source_binding');
 if(env.FANMIND_RUNTIME_ENVIRONMENT!=='staging'||env.NEXT_PUBLIC_APP_URL!==ORIGIN||env.NEXT_PUBLIC_SUPABASE_URL!==`https://${STAGING_PROJECT}.supabase.co`||env.FANMIND_TARGET_SUPABASE_PROJECT_REF!==STAGING_PROJECT||env.FANMIND_PRODUCTION_SUPABASE_PROJECT_REF!==PRODUCTION_PROJECT)fail('target_binding');
 if(portalAction(action)){
  if(env.GITHUB_ACTOR!=='Bernds-tech'||env.GITHUB_ACTOR_ID!=='270165082'||env.GITHUB_TRIGGERING_ACTOR!=='Bernds-tech'||
   env.GITHUB_RUN_ATTEMPT!=='1'||!/^[1-9]\d{0,19}$/u.test(env.GITHUB_RUN_ID??'')||
   env.GITHUB_WORKFLOW_REF!=='FanMind/FanMind/.github/workflows/staging-support-media-runtime.yml@refs/heads/main')fail('portal_actor_binding');
  if(env.FANMIND_RELEASE_COMMIT!==env.GITHUB_SHA||env.PORTAL_CONFIGURATION_ID!==PORTAL_ID||
   !isStripeTestSecretKey(env.STRIPE_SECRET_KEY)||!['true','false'].includes(env.FANMIND_STRIPE_BILLING_WRITE_FREEZE))fail('portal_runtime_binding');
  return;
 }
 if(env[ANALYSIS]!==undefined&&env[ANALYSIS]!=='false')fail('analysis_must_remain_disabled');
 for(const key of ['FANMIND_OPERATIONS_EMAIL_ENABLED','FANMIND_SERVER_ERROR_EMAIL_ENABLED','FANMIND_ENABLE_TELEGRAM_SEND'])if(env[key]!=='false')fail('external_delivery_not_disabled');
 if(!UUID.test(env.SUPPORT_OWNER_UUID??'')||!/^\d{1,20}$/u.test(env.GITHUB_RUN_ID??''))fail('owner_or_run_binding');
 if((enabledAction(action)||widgetAction(action)||action==='activate-diagnostics')&&(env.SUPPORT_SCHEMA_VERIFIED!=='true'||env.SUPPORT_RETENTION_VERIFIED!=='true'))fail('schema_verification_required');
}

export function renderStagingPortalBinding(original,overrides,requested){
 if(requested!==PORTAL_ID)fail('portal_configuration_id');
 const pattern=/^[ \t]*(?:export[ \t]+)?STRIPE_BILLING_PORTAL_CONFIGURATION[ \t]*=.*$/gmu;
 const count=text=>Array.from(text.matchAll(pattern)).length;
 const value=parseEnv(original)[PORTAL_KEY], rows=count(original);
 if(rows>1||overrides.some(text=>count(text)>0||parseEnv(text)[PORTAL_KEY]!==undefined))fail('portal_configuration_ambiguous');
 if(rows===1&&value===requested)return original;
 if(rows!==0||value!==undefined)fail('portal_configuration_conflict');
 return original+(original.endsWith('\n')?'':'\n')+`${PORTAL_KEY}=${requested}\n`;
}

export async function verifyStagingPortalProvider(stripeKey,configurationId,read=json){
 if(!isStripeTestSecretKey(stripeKey)||configurationId!==PORTAL_ID)fail('portal_provider_binding');
 const api='https://api.stripe.com/v1/';
 const headers={Authorization:`Bearer ${stripeKey.trim()}`,'Stripe-Version':STRIPE_OUTBOUND_API_VERSION};
 const account=await read(api+'account',headers);
 if(account?.object!=='account'||account.id!==PORTAL_ACCOUNT)fail('portal_provider_account');
 const configuration=await read(api+`billing_portal/configurations/${PORTAL_ID}`,headers);
 if(!isRestrictedStripeInvoicePortalConfiguration(configuration,configurationId))fail('portal_provider_configuration');
}

export function assertPortalBackupOrder(receipt,now=Date.now()){
 const verified=Date.parse(receipt?.verified_at??'');
 if(receipt?.version!==1||receipt.project!==STAGING_PROJECT||receipt.release_commit!==PORTAL_PREDECESSOR||
  !SHA.test(receipt.controller_commit??'')||!/^[1-9]\d{0,19}$/u.test(receipt.github_run_id??'')||
  !['database_sha256','roles_sha256'].every(key=>/^[a-f0-9]{64}$/u.test(receipt[key]??''))||
  !Number.isFinite(verified)||verified>now)fail('portal_backup_order_unconfirmed');
}

export function assertPrivatePortalBackupOrder(){
 try{
  if(realpathSync(PORTAL_BACKUP_RECEIPT)!==PORTAL_BACKUP_RECEIPT)fail('portal_backup_order_unconfirmed');
  assertPortalBackupOrder(JSON.parse(privateFile(PORTAL_BACKUP_RECEIPT)));
 }catch{fail('portal_backup_order_unconfirmed');}
}

export function renderStagingRuntimeFlags(original,overrides,enabled,onlySupport=false){
 let text=original;
 for(const key of onlySupport?['FANMIND_SUPPORT_CENTRE_ENABLED']:[...FLAGS,ANALYSIS]){
  const pattern=new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=.*$`,'gm');
  const rows=[...text.matchAll(pattern)];
  if(rows.length>1||rows.some(r=>!/=\s*(?:true|false)\s*$/u.test(r[0])))fail('ambiguous_flag');
  if(overrides.some(value=>new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=`,'m').test(value)))fail('override_flag');
  const line=`${key}=${key===ANALYSIS?'false':String(enabled)}`;
  text=rows.length?text.replace(pattern,line):text+(text.endsWith('\n')?'':'\n')+line+'\n';
 }
 return text;
}

/** Add only a missing internal Staging session key. Never rotate or print it. */
export function renderStagingWidgetSecret(original,overrides,candidate){
 const pattern=/^[ \t]*(?:export[ \t]+)?FANMIND_WEBSITE_CHAT_SESSION_SECRET[ \t]*=.*$/gm;
 const rows=[...original.matchAll(pattern)];
 if(rows.length>1||overrides.some(v=>new RegExp(pattern.source,'m').test(v)))fail('widget_secret_override');
 if(rows.length&&!/=[ \t]*(?:""|''|)[ \t]*$/.test(rows[0][0]))fail('widget_secret_already_present');
 if(!/^[a-f0-9]{64}$/.test(candidate))fail('widget_secret_invalid');
 const line=`${WIDGET_SECRET}=${candidate}`;
 return rows.length?original.replace(pattern,line):original+(original.endsWith('\n')?'':'\n')+line+'\n';
}

export function renderStagingDiagnostics(original,overrides,enabled){
 let text=original;
 for(const key of DIAGNOSTIC_FLAGS){
  const pattern=new RegExp(`^[ \t]*(?:export[ \t]+)?${key}[ \t]*=.*$`,'gm');
  const rows=[...text.matchAll(pattern)];
  if(rows.length>1||rows.some(r=>!/=\s*(?:true|false)\s*$/.test(r[0]))||overrides.some(v=>new RegExp(pattern.source,'m').test(v)))fail('diagnostic_flag_ambiguous');
  const line=`${key}=${String(enabled)}`;
  text=rows.length?text.replace(pattern,line):text+(text.endsWith('\n')?'':'\n')+line+'\n';
 }
 return text;
}
function execute(command,args,code='host_operation_failed'){
 const result=spawnSync(command,args,{encoding:'utf8',timeout:60000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']});
 if(result.error||result.status!==0)fail(code);
 return result.stdout;
}
function privateFile(path,{secret=false}={}){
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const before=fstatSync(fd);
  if(!before.isFile()||before.nlink!==1||before.size<1||before.size>1048576||
   (secret?(before.uid!==0||(before.mode&0o777)!==0o640):(before.uid!==process.getuid()||(before.mode&0o777)!==0o600)))fail('protected_file_invalid');
  const text=readFileSync(fd,'utf8'),after=fstatSync(fd);
  if(before.ino!==after.ino||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs)fail('protected_file_changed');
  return text;
 }finally{closeSync(fd);}
}
function replace(text){
 const temporary=ENV_FILE+'.support-media-'+randomBytes(12).toString('hex');
 try{writeFileSync(temporary,text,{mode:0o600,flag:'wx'});renameSync(temporary,ENV_FILE);}
 finally{try{unlinkSync(temporary);}catch{}}
}
async function json(url,headers,timeout=15000){
 const r=await fetch(url,{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout)});
 if(!r.ok)fail('target_read_failed');
 const reader=r.body.getReader();let size=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536)fail('target_read_failed');chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function verifyRelease(env,timeout=15000){
 const value=await json(ORIGIN+'/api/version',undefined,timeout);
 if(value.application!=='fanmind'||value.runtimeEnvironment!=='staging'||value.releaseCommit!==env.GITHUB_SHA)fail('live_release_mismatch');
}
export async function waitForStagingRelease(probe,{now=Date.now,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),timeoutMs=45000}={}){
 const deadline=now()+timeoutMs;
 for(;;){
  try{await probe();return;}
  catch(error){
   if(error?.message!=='target_read_failed'&&!['TypeError','TimeoutError'].includes(error?.name))throw error;
   if(now()>=deadline)fail('service_startup_timeout');
   await pause(Math.min(750,deadline-now()));
  }
 }
}
function failureStage(error){
 const allowed=['target_read_failed','live_release_mismatch','service_startup_timeout','restart_command_failed','service_inactive','service_not_running','effective_flags_mismatch','rollback_effective_flags_mismatch','override_configuration_changed','configuration_changed','portal_runtime_mismatch','portal_health_unconfirmed','portal_source_stale'];
 return allowed.includes(error?.message)?error.message:'operation_failed';
}
// Values remain private; callers receive fixed booleans only, never secret material.
export function supportRuntimeCapabilities(env){
 const text=key=>typeof env[key]==='string'?env[key].trim():'';
 return {
  widgetSessionConfigured:text('FANMIND_WEBSITE_CHAT_SESSION_SECRET').length>=32,
  diagnosticsEnabled:env.FANMIND_INAPP_HELP_DIAGNOSTICS_ENABLED==='true',
  automaticChecksEnabled:env.FANMIND_INAPP_HELP_AUTOMATIC_CHECKS_ENABLED==='true',
  repairEnabled:env.FANMIND_INAPP_HELP_REPAIR_ENABLED==='true',
  emailConfigured:Boolean(text('RESEND_API_KEY')&&text('FANMIND_NOTIFICATION_FROM')),
 };
}
function processSnapshot(expectedStripeKey){
 const pid=execute('/usr/bin/systemctl',['show','fanmind-staging.service','--property=MainPID','--value']).trim();
 if(!/^[1-9][0-9]{0,9}$/u.test(pid))fail('service_not_running');
 // No new sudo rights are installed. Missing existing authority stops before writes.
 const bytes=readFileSync(`/proc/${pid}/environ`,'utf8');
 if(bytes.length>1048576)fail('process_environment_invalid');
 const values=Object.fromEntries(bytes.split('\0').filter(line=>line.indexOf('=')>0).map(line=>{const i=line.indexOf('=');return [line.slice(0,i),line.slice(i+1)];}));
 return {flags:Object.fromEntries(Object.entries(values).filter(([key])=>[...FLAGS,ANALYSIS,...DIAGNOSTIC_FLAGS].includes(key))),capabilities:supportRuntimeCapabilities(values),
  ...(expectedStripeKey?{portal:{
   binding:values[PORTAL_KEY],freeze:values.FANMIND_STRIPE_BILLING_WRITE_FREEZE,source:values.FANMIND_RELEASE_COMMIT,
   target:values.FANMIND_RUNTIME_ENVIRONMENT==='staging'&&values.NEXT_PUBLIC_APP_URL===ORIGIN&&
    values.NEXT_PUBLIC_SUPABASE_URL===`https://${STAGING_PROJECT}.supabase.co`&&
    values.FANMIND_TARGET_SUPABASE_PROJECT_REF===STAGING_PROJECT&&values.FANMIND_PRODUCTION_SUPABASE_PROJECT_REF===PRODUCTION_PROJECT,
   stripeKeyMatches:values.STRIPE_SECRET_KEY?.trim()===expectedStripeKey,
  }}:{})};
}
function processFlags(){return processSnapshot().flags;}
function assertPortalProcess(portal,env,expectedBinding,code='portal_runtime_mismatch'){
 if(!portal?.target||portal.source!==env.GITHUB_SHA||!portal.stripeKeyMatches||
  portal.binding!==expectedBinding||portal.freeze!==env.FANMIND_STRIPE_BILLING_WRITE_FREEZE)fail(code);
}
export async function changeStagingRuntime({before,after,beforeWrite,write,restart,verify,verifyRollback,read,restoreOnFailure=true}){
 if(beforeWrite)await beforeWrite();
 try{write(after);restart();await verify();}
 catch(error){
  console.error(`STAGING_SUPPORT_MEDIA_FAILURE_STAGE=${failureStage(error)}`);
  if(!restoreOnFailure)fail('deactivation_failed_reconciliation_required');
  // A concurrent config change must never be overwritten by rollback.
  if(read()!==after)fail('rollback_configuration_changed');
  try{write(before);restart();await verifyRollback();}catch(error){console.error(`STAGING_SUPPORT_MEDIA_ROLLBACK_STAGE=${failureStage(error)}`);fail('rollback_failed');}
  fail('activation_failed_rolled_back');
 }
}
export async function runStagingRuntime(action,env=process.env){
 assertStagingRuntimeTarget(env,action);
 await verifyRelease(env);
 const bindingPortal=portalAction(action);
 const headers=buildSupabaseApiKeyHeaders(env.SUPABASE_SERVICE_ROLE_KEY);
 if(!bindingPortal&&!headers.apikey)fail('staging_service_key_missing');
 const api=`https://${STAGING_PROJECT}.supabase.co/rest/v1/`;
 if(enabledAction(action)||widgetAction(action)||action==='activate-diagnostics'){
  const owners=await json(api+'support_centre_owners?select=user_id&limit=2',headers);
  if(!Array.isArray(owners)||owners.length!==1||owners[0].user_id!==env.SUPPORT_OWNER_UUID)fail('existing_owner_binding_missing');
 }
 if(action==='verify-support'){
  const {flags,capabilities}=processSnapshot();
  const owners=await json(api+'support_centre_owners?select=user_id&limit=2',headers);
  const ownerBound=Array.isArray(owners)&&owners.length===1&&owners[0].user_id===env.SUPPORT_OWNER_UUID;
  const workspaces=ownerBound?await json(api+`workspaces?select=id&owner_user_id=eq.${encodeURIComponent(owners[0].user_id)}&limit=2`,headers):[];
  console.log(`STAGING_SUPPORT_ENABLED=${flags.FANMIND_SUPPORT_CENTRE_ENABLED==='true'}`);
  console.log(`STAGING_WIDGET_SESSION_CONFIGURED=${capabilities.widgetSessionConfigured}`);
  console.log(`STAGING_SUPPORT_DIAGNOSTICS_ENABLED=${capabilities.diagnosticsEnabled}`);
  console.log(`STAGING_SUPPORT_AUTOMATIC_CHECKS_ENABLED=${capabilities.automaticChecksEnabled}`);
  console.log(`STAGING_SUPPORT_REPAIR_ENABLED=${capabilities.repairEnabled}`);
  console.log(`STAGING_SUPPORT_EMAIL_CONFIGURED=${capabilities.emailConfigured}`);
  console.log(`STAGING_SUPPORT_OWNER_BOUND=${ownerBound}`);
  console.log(`STAGING_SUPPORT_WORKSPACE_UNIQUE=${Array.isArray(workspaces)&&workspaces.length===1}`);
  console.log(`STAGING_SUPPORT_OPENAI_CONFIGURED=${Boolean(env.OPENAI_API_KEY?.trim())}`);
  console.log(`STAGING_SUPPORT_RATE_LIMIT_CONFIGURED=${(env.FANMIND_SHARED_RATE_LIMIT_SECRET?.trim().length??0)>=32}`);
  const journal=spawnSync('/usr/bin/journalctl',['--unit=fanmind-staging.service','--since=-1 hour','--no-pager','--output=cat','--grep=^PUBLIC_SUPPORT_FAILURE=support_disabled$'],{encoding:'utf8',timeout:5000,maxBuffer:65536,stdio:['ignore','pipe','pipe']});
  const disabledRequestObserved=!journal.error&&journal.status===0&&journal.stdout.split(/\r?\n/).some(line=>line==='PUBLIC_SUPPORT_FAILURE=support_disabled');
  console.log(`STAGING_SUPPORT_DISABLED_REQUEST_LOG=${disabledRequestObserved?'observed':'not_confirmed'}`);
  console.log(`STAGING_SUPPORT_SOURCE=${env.GITHUB_SHA}`);
  return;
 }
 const before=privateFile(ENV_FILE),overrides=OVERRIDES.map((p,i)=>privateFile(p,{secret:i===0}));
 const verifyOverrides=()=>{if(OVERRIDES.some((p,i)=>privateFile(p,{secret:i===0})!==overrides[i]))fail('override_configuration_changed');};
 const stripeKey=bindingPortal?env.STRIPE_SECRET_KEY.trim():undefined;
 const initial=processSnapshot(stripeKey),current=initial.flags;
 const verifyPortalRuntime=async(expectedBinding,expectedText,code)=>{
  if(privateFile(ENV_FILE)!==expectedText)fail('configuration_changed');
  assertPortalProcess(processSnapshot(stripeKey).portal,env,expectedBinding,code);
  if(!evaluatePublicHealth(await json(ORIGIN+'/api/health')).ok)fail('portal_health_unconfirmed');
 };
 const verifyPortalMain=async()=>{
  const main=await json('https://api.github.com/repos/FanMind/FanMind/branches/main',{Accept:'application/vnd.github+json'});
  if(main?.protected!==true||main.commit?.sha!==env.GITHUB_SHA)fail('portal_source_stale');
 };
 if(widgetAction(action)&&initial.capabilities.widgetSessionConfigured){
  console.log('STAGING_WIDGET_PREPARE=ALREADY_CONFIGURED');return;
 }
 if((widgetAction(action)||action==='activate-diagnostics')&&current.FANMIND_SUPPORT_CENTRE_ENABLED!=='true')fail('support_must_be_enabled');
 const after=bindingPortal?renderStagingPortalBinding(before,overrides,env.PORTAL_CONFIGURATION_ID):diagnosticAction(action)?renderStagingDiagnostics(before,overrides,action==='activate-diagnostics'):widgetAction(action)?renderStagingWidgetSecret(before,overrides,randomBytes(32).toString('hex')):renderStagingRuntimeFlags(before,overrides,enabledAction(action),supportOnly(action));
 if(bindingPortal){
  assertPrivatePortalBackupOrder();
  if(env[PORTAL_KEY]!==parseEnv(before)[PORTAL_KEY])fail('portal_configuration_ambiguous');
  assertPortalProcess(initial.portal,env,env[PORTAL_KEY]);
  await verifyStagingPortalProvider(stripeKey,env.PORTAL_CONFIGURATION_ID);
  if(after===before){
   verifyOverrides();
   await verifyPortalRuntime(PORTAL_ID,before);
   await verifyPortalMain();
   verifyOverrides();
   console.log('STAGING_STRIPE_INVOICE_PORTAL_BINDING=ALREADY_BOUND');
   return;
  }
 }
 execute('/usr/bin/sudo',['-n','-l','/usr/bin/systemctl','restart','fanmind-staging.service'],'restart_authority_missing');
 if(!bindingPortal&&current[ANALYSIS]!==undefined&&current[ANALYSIS]!=='false')fail('running_analysis_not_disabled');
 const prior=Object.fromEntries([...FLAGS,ANALYSIS,...DIAGNOSTIC_FLAGS].map(key=>[key,current[key]==='true']));
 const receiptPath=ROOT+`/.support-media-runtime-${env.GITHUB_RUN_ID}.json`;
 const receipt={version:1,source:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,action,prior,priorWidgetConfigured:initial.capabilities.widgetSessionConfigured,
  ...(bindingPortal?{portalConfiguration:PORTAL_ID,priorPortalConfigured:false,billingFreeze:initial.portal.freeze}:{}),phase:'prepared'};
 const receiptFd=openSync(receiptPath,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
 let receiptStat;
 try{writeFileSync(receiptFd,JSON.stringify(receipt)+'\n');fsyncSync(receiptFd);receiptStat=fstatSync(receiptFd);}finally{closeSync(receiptFd);}
 const directoryFd=openSync(ROOT,constants.O_RDONLY|constants.O_DIRECTORY);
 try{fsyncSync(directoryFd);}finally{closeSync(directoryFd);}
 const updateReceipt=phase=>{
  const fd=openSync(receiptPath,constants.O_WRONLY|constants.O_APPEND|constants.O_NOFOLLOW);
  try{const stat=fstatSync(fd);if(!stat.isFile()||stat.nlink!==1||stat.ino!==receiptStat.ino||stat.dev!==receiptStat.dev||stat.uid!==process.getuid()||(stat.mode&0o777)!==0o600)fail('receipt_changed');writeFileSync(fd,JSON.stringify({...receipt,phase})+'\n');fsyncSync(fd);}finally{closeSync(fd);}
 };
 try{await changeStagingRuntime({before,after,beforeWrite:bindingPortal?verifyPortalMain:undefined,restoreOnFailure:!['deactivate','deactivate-support','deactivate-diagnostics'].includes(action),read:()=>privateFile(ENV_FILE),write:text=>{verifyOverrides();if(privateFile(ENV_FILE)!==(text===after?before:after))fail('configuration_changed');if(bindingPortal&&text===after)assertPortalProcess(processSnapshot(stripeKey).portal,env,env[PORTAL_KEY]);replace(text);},restart:()=>{
  execute('/usr/bin/sudo',['-n','/usr/bin/systemctl','restart','fanmind-staging.service'],'restart_command_failed');
  execute('/usr/bin/systemctl',['is-active','--quiet','fanmind-staging.service'],'service_inactive');
 },verify:async()=>{
  verifyOverrides();
  await waitForStagingRelease(()=>verifyRelease(env,5000));
  verifyOverrides();
  if(bindingPortal){await verifyPortalRuntime(PORTAL_ID,after);await verifyPortalMain();verifyOverrides();return;}
  const flags=processFlags();
  if(diagnosticAction(action)){
   if(DIAGNOSTIC_FLAGS.some(key=>flags[key]!==String(action==='activate-diagnostics'))||[...FLAGS,ANALYSIS].some(key=>(flags[key]??'false')!==(current[key]??'false')))fail('effective_flags_mismatch');
  }else if(widgetAction(action)){
   if(!processSnapshot().capabilities.widgetSessionConfigured||[...FLAGS,ANALYSIS].some(key=>(flags[key]??'false')!==(current[key]??'false')))fail('effective_flags_mismatch');
  }else if(supportOnly(action)){
   if(flags.FANMIND_SUPPORT_CENTRE_ENABLED!==String(enabledAction(action))||['FANMIND_CHAT_ADMIN_MEDIA_ENABLED',ANALYSIS].some(key=>(flags[key]??'false')!==(current[key]??'false')))fail('effective_flags_mismatch');
  }else if(FLAGS.some(key=>flags[key]!==String(enabledAction(action)))||flags[ANALYSIS]!=='false')fail('effective_flags_mismatch');
 },verifyRollback:async()=>{
  verifyOverrides();
  await waitForStagingRelease(()=>verifyRelease(env,5000));
  verifyOverrides();
  if(bindingPortal){await verifyPortalRuntime(env[PORTAL_KEY],before,'rollback_effective_flags_mismatch');verifyOverrides();return;}
  const snapshot=processSnapshot(),restored=snapshot.flags;
  if(widgetAction(action)&&snapshot.capabilities.widgetSessionConfigured!==initial.capabilities.widgetSessionConfigured)fail('rollback_effective_flags_mismatch');
  if([...FLAGS,ANALYSIS,...DIAGNOSTIC_FLAGS].some(key=>(restored[key]??'false')!==(current[key]??'false')))fail('rollback_effective_flags_mismatch');
 }});updateReceipt('verified');}
 catch(error){updateReceipt(error?.message==='activation_failed_rolled_back'?'rolled_back_verified':error?.message==='portal_source_stale'?'preflight_blocked':'reconciliation_required');throw error;}
 console.log(`STAGING_SUPPORT_MEDIA_ACTION=${action}`);
 console.log(`STAGING_SUPPORT_MEDIA_SOURCE=${env.GITHUB_SHA}`);
 console.log(`STAGING_SUPPORT_MEDIA_RUN=${env.GITHUB_RUN_ID}`);
 console.log(`STAGING_SUPPORT_MEDIA_PRIOR=${JSON.stringify(prior)}`);
 if(widgetAction(action))console.log('STAGING_WIDGET_PREPARE=PASS');
 if(bindingPortal)console.log('STAGING_STRIPE_INVOICE_PORTAL_BINDING=PASS');
 console.log('STAGING_SUPPORT_MEDIA_CONTROL=PASS');
 console.log('STAGING_SUPPORT_MEDIA_LIVE_ACCEPTANCE=PENDING');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 runStagingRuntime(process.argv[2]).catch(error=>{console.error(`STAGING_SUPPORT_MEDIA_ERROR=${/^[a-z_]+$/u.test(error?.message??'')?error.message:'operation_failed'}`);process.exitCode=1;});
}

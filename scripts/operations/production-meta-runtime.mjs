#!/usr/bin/env node
// Production-only controller. No connection/token copying, schema or CRM writes.
import { constants, openSync, fstatSync, closeSync, readFileSync, writeFileSync, renameSync, unlinkSync, fsyncSync, chownSync, lstatSync, realpathSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderMetaConfiguration, validMetaKey } from './staging-meta-runtime.mjs';
import { changeStagingRuntime, waitForStagingRelease } from './staging-support-media-runtime.mjs';
import { CHANNEL_ACTIONS, FACEBOOK_SWITCH_ACTIONS, INSTAGRAM_SWITCH_ACTIONS, channelInput, channelPlan, facebookChannelReadiness, instagramChannelReadiness, instagramReadiness, META_REPLY_ACTIONS, META_REPLY_REVIEW_ACTIONS, metaReplyPlan, metaReplyReadiness, nginxMetaLogBoundary, nginxWhatsappLogBoundary, renderChannelConfiguration, whatsappReadiness } from './channel-runtime-policy.mjs';
import { buildSupabaseApiKeyHeaders } from '../../src/lib/supabase/apiKeyPolicy.mjs';
import { META_GRAPH_API_VERSION } from '../../src/lib/metaIntegrationPolicy.mjs';
export const APP = '2214477125984114';
const ROOT = '/var/www/fanmind', ENV = ROOT + '/.env.production', CURRENT = '/var/www/fanmind-current';
const ORIGIN = 'https://fanmind.ch', CALLBACK = ORIGIN + '/api/integrations/facebook/callback';
const PROJECT = 'drqkpdvtbbrrdwmtrodz';
const FIELDS = ['FACEBOOK_APP_ID','FACEBOOK_APP_SECRET','FACEBOOK_REDIRECT_URI','FANMIND_TOKEN_ENCRYPTION_KEY','FACEBOOK_WEBHOOK_VERIFY_TOKEN'];
const PM2_OWNED_FLAGS = ['FANMIND_SUPPORT_CENTRE_ENABLED'];
const SHA = /^[a-f0-9]{40}$/u;
const ACTIONS = ['inspect','configure','subscribe-webhook','subscribe-instagram-webhook','subscribe-whatsapp-webhook',...CHANNEL_ACTIONS,...INSTAGRAM_SWITCH_ACTIONS,...FACEBOOK_SWITCH_ACTIONS,...META_REPLY_ACTIONS,...META_REPLY_REVIEW_ACTIONS];
const fail = code => { throw new Error(code); };
export function assertProductionMetaTarget(values, control, action) {
  if (!ACTIONS.includes(action) || control.GITHUB_REPOSITORY !== 'FanMind/FanMind' ||
      control.GITHUB_REF !== 'refs/heads/main' || control.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
      control.GITHUB_ACTOR_ID !== '270165082' || !SHA.test(control.GITHUB_SHA ?? '') ||
      control.REVIEWED_COMMIT !== control.GITHUB_SHA || !SHA.test(control.LIVE_COMMIT ?? '') ||
      control.CONFIRMATION !== `production-meta-${action}` || control.META_SETUP_APP_ID !== APP ||
      !/^\d{1,20}$/u.test(control.GITHUB_RUN_ID ?? '')) fail('control_binding');
  // A root slash is the same fixed origin, as in the existing Support controller.
  if (![ORIGIN, ORIGIN + '/'].includes(values.NEXT_PUBLIC_APP_URL)) fail('app_origin_mismatch');
  if (values.NEXT_PUBLIC_SUPABASE_URL !== `https://${PROJECT}.supabase.co`) fail('database_target_mismatch');
  if (values.FANMIND_RUNTIME_ENVIRONMENT !== 'production') fail('environment_target_mismatch');
  for (const name of ['FACEBOOK_APP_ID','META_APP_ID']) {
    if (/^\d{5,32}$/u.test(values[name] ?? '') && values[name] !== APP) fail('app_conflict');
  }
}
export function productionMetaReadiness(values) {
  return { appId: values.FACEBOOK_APP_ID === APP,
    appSecret: /^[a-f0-9]{32}$/iu.test(values.FACEBOOK_APP_SECRET ?? ''),
    callback: values.FACEBOOK_REDIRECT_URI === CALLBACK,
    encryption: validMetaKey(values.FANMIND_TOKEN_ENCRYPTION_KEY),
    webhook: /^[A-Za-z0-9_-]{32,128}$/u.test(values.FACEBOOK_WEBHOOK_VERIFY_TOKEN ?? '') };
}
function execute(bin,args,env={PATH:'/usr/local/bin:/usr/bin:/bin',LANG:'C.UTF-8'}) {
  const r=spawnSync(bin,args,{encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024,env});
  if(r.error || r.status !== 0) fail('host_command_failed'); return r.stdout.trim();
}
function privateFile(path,owner) {
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const a=fstatSync(fd);
    if(!a.isFile() || a.nlink!==1 || ![0,owner].includes(a.uid) || ![0o600,0o640].includes(a.mode&0o777) || a.size<1 || a.size>1048576) fail('private_file_invalid');
    const text=readFileSync(fd,'utf8'), b=fstatSync(fd);
    if(a.ino!==b.ino || a.size!==b.size || a.mtimeMs!==b.mtimeMs || a.ctimeMs!==b.ctimeMs) fail('private_file_changed');
    return {text,stat:a};
  } finally {closeSync(fd);}
}
async function json(url,headers={},options={},request=fetch) {
  const r=await request(url,{...options,headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!r.ok) fail('provider_request_failed');
  const reader=r.body.getReader(),chunks=[];let size=0;
  try {for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>65536)fail('response_too_large');chunks.push(part.value);}}
  finally {await reader.cancel().catch(()=>{});}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function assertProductionRuntimeConsistency(values, running, liveCommit, managed = running) {
  // /proc is the exec-time environment; PM2 can populate a cluster worker later.
  // Require exact PM2 markers, and reject any contradictory startup marker.
  if(managed.FANMIND_RUNTIME_ENVIRONMENT!=='production')fail('process_environment_mismatch');
  if(managed.FANMIND_RELEASE_COMMIT!==liveCommit)fail('process_release_mismatch');
  for(const source of [running,managed]) {
    if(source.FANMIND_RUNTIME_ENVIRONMENT!==undefined && source.FANMIND_RUNTIME_ENVIRONMENT!=='production')fail('startup_environment_conflict');
    if(source.FANMIND_RELEASE_COMMIT!==undefined && source.FANMIND_RELEASE_COMMIT!==liveCommit)fail('startup_release_conflict');
    for(const name of ['META_APP_ID','META_APP_SECRET','META_WEBHOOK_APP_SECRET','META_REDIRECT_URI','META_WEBHOOK_VERIFY_TOKEN']) {
      if(source[name] && source[name]!==values[name])fail('inherited_configuration_conflict');
    }
    for(const [name,value] of Object.entries(values)) {
      if(name==='FANMIND_RELEASE_COMMIT'||PM2_OWNED_FLAGS.includes(name))continue; // Preserve PM2-owned state separately.
      if(source[name]!==undefined && source[name]!==value)fail('inherited_configuration_conflict');
    }
  }
}
export function assertProductionManagedPreserved(before, after, fileKeys, managedNames = FIELDS) {
  for(const name of new Set([...fileKeys.filter(name=>!managedNames.includes(name)),...PM2_OWNED_FLAGS])) {
    if((before[name]!==undefined||PM2_OWNED_FLAGS.includes(name)) && after[name]!==before[name])fail('unrelated_process_drift');
  }
}
export async function verifyProductionAppSecret(secret,request=fetch) {
  if(!/^[a-f0-9]{32}$/iu.test(secret??''))fail('input_invalid');
  const app=await json(`https://graph.facebook.com/${META_GRAPH_API_VERSION}/${APP}?fields=id`,{Authorization:`Bearer ${APP}|${secret}`},{},request);
  if(app?.id!==APP)fail('app_secret_identity_invalid');
}
// Sets one app subscription of the pinned Production app. A subscription with
// another callback or extra fields is a conflict and is never overwritten.
async function ensureProductionSubscription({object,path,wanted,secret,verifyToken,write,request,saveSnapshot,keepOthers=false,tolerated=[],removable=[]}) {
  const url=`https://graph.facebook.com/${META_GRAPH_API_VERSION}/${APP}/subscriptions`;
  const headers={Authorization:`Bearer ${APP}|${secret}`};
  const callback=ORIGIN+path;
  const validate=data=>{
    if(!Array.isArray(data?.data)||data.data.length>20||data.paging?.next)fail('subscription_inventory_invalid');
    const found=data.data.filter(x=>x.object===object);
    if(found.length>1)fail('subscription_inventory_invalid');
    const p=found[0];
    if(p && (p.callback_url!==callback||!Array.isArray(p.fields)||p.fields.some(f=>!wanted.includes(f.name)&&!tolerated.includes(f.name)&&!removable.includes(f.name))))fail('subscription_conflict');
    return p?.active===true && wanted.every(name=>p.fields.some(f=>f.name===name)) && !p.fields.some(f=>removable.includes(f.name));
  };
  // Meta does not promise an order, so compare the other subscriptions sorted.
  const others=data=>JSON.stringify(data.data.filter(x=>x.object!==object)
    .map(x=>JSON.stringify({...x,fields:Array.isArray(x.fields)?x.fields.map(f=>JSON.stringify(f)).sort():x.fields})).sort());
  const original=await json(url,headers,{},request);
  if(validate(original))return true;
  if(!write)return false;
  // Writing replaces the field list, so a tolerated extra field would be lost.
  if(original.data.some(x=>x.object===object&&x.fields.some(f=>tolerated.includes(f.name))))fail('subscription_conflict');
  if(typeof saveSnapshot!=='function')fail('subscription_snapshot_required');
  await saveSnapshot(original);
  const body=new URLSearchParams({object,callback_url:callback,verify_token:verifyToken,fields:wanted.join(',')});
  if((await json(url,{...headers,'Content-Type':'application/x-www-form-urlencoded'},{method:'POST',body},request))?.success!==true)fail('subscription_unconfirmed');
  const after=await json(url,headers,{},request);
  if(!validate(after)||(keepOthers&&others(after)!==others(original)))fail('subscription_readback_failed');
  return true;
}
export async function productionAppSubscription(values,write=false,request=fetch,{saveSnapshot,object='page'}={}) {
  // Instagram asks for direct messages only. An existing comments field from an
  // earlier run is accepted as it is, never added or removed here.
  // The Page asks for messages only as well; an earlier "feed" is removed.
  const wanted={page:['messages'],instagram:['messages']}[object];
  if(!wanted)fail('subscription_inventory_invalid');
  if(object==='instagram'&&!Object.values(instagramReadiness(values,ORIGIN)).every(Boolean))fail('configuration_incomplete');
  if(!Object.values(productionMetaReadiness(values)).every(Boolean)) fail('configuration_incomplete');
  return ensureProductionSubscription({object,path:'/api/webhooks/meta',wanted,secret:values.FACEBOOK_APP_SECRET,
    verifyToken:values.FACEBOOK_WEBHOOK_VERIFY_TOKEN,write,request,saveSnapshot,tolerated:object==='instagram'?['comments']:[],removable:object==='page'?['feed']:[]});
}
// Meta verifies this callback with the verify token in the query string, so the
// nginx log boundary is checked before the first provider call.
export async function subscribeProductionPageWebhook(values,nginxConfiguration,request=fetch,{saveSnapshot}={}) {
  if(!nginxMetaLogBoundary(nginxConfiguration,new URL(ORIGIN).hostname))fail('nginx_log_boundary_missing');
  await verifyProductionAppSecret(values.FACEBOOK_APP_SECRET,request);
  await productionAppSubscription(values,true,request,{saveSnapshot});
}
export async function subscribeProductionInstagramWebhook(values,nginxConfiguration,request=fetch,{saveSnapshot}={}) {
  if(!nginxMetaLogBoundary(nginxConfiguration,new URL(ORIGIN).hostname))fail('nginx_log_boundary_missing');
  await verifyProductionAppSecret(values.FACEBOOK_APP_SECRET,request);
  await productionAppSubscription(values,true,request,{object:'instagram',saveSnapshot});
}
// Meta verifies the callback with a GET that carries the verify token in the
// query string, so nginx must already keep that route out of its logs. All
// checks run before the first provider call. The verify token comes only from
// the server environment file, never from the workflow.
export async function subscribeProductionWhatsAppWebhook(values,nginxConfiguration,request=fetch,{saveSnapshot}={}) {
  if(values.FACEBOOK_APP_ID!==APP||!/^[a-f0-9]{32}$/iu.test(values.FACEBOOK_APP_SECRET??''))fail('subscription_identity_invalid');
  if(!Object.values(whatsappReadiness(values)).every(Boolean))fail('whatsapp_readiness_incomplete');
  if(values.WHATSAPP_CLOUD_APP_SECRET!==values.FACEBOOK_APP_SECRET)fail('whatsapp_identity_invalid');
  if(!nginxWhatsappLogBoundary(nginxConfiguration,new URL(ORIGIN).hostname))fail('nginx_log_boundary_missing');
  await verifyProductionAppSecret(values.FACEBOOK_APP_SECRET,request);
  await ensureProductionSubscription({object:'whatsapp_business_account',path:'/api/webhooks/whatsapp',wanted:['messages'],
    secret:values.WHATSAPP_CLOUD_APP_SECRET,verifyToken:values.WHATSAPP_CLOUD_WEBHOOK_VERIFY_TOKEN,write:true,request,saveSnapshot,keepOthers:true});
}
// Code without the workspace limit ignores FANMIND_INSTAGRAM_WORKSPACE_ID but
// obeys FANMIND_INSTAGRAM_ENABLED, which would open Instagram to every
// workspace. So each enforcing file of the live release must carry the limit.
export const INSTAGRAM_LIMIT_MARKERS = Object.freeze({
  'src/lib/channelAvailability.mjs': 'export function isInstagramWorkspaceAllowed(',
  'src/app/channels/instagramWebhookActions.ts': 'isMetaChannelEnabledForWorkspace(process.env, "instagram", ',
});
export function assertProductionInstagramLimit(readReleaseFile) {
  for(const [path,marker] of Object.entries(INSTAGRAM_LIMIT_MARKERS)) {
    let text;
    try{text=readReleaseFile(path);}catch{fail('instagram_limit_missing_in_release');}
    if(typeof text!=='string'||!text.includes(marker))fail('instagram_limit_missing_in_release');
  }
}
// Same reason as for Instagram: older code obeys FANMIND_FACEBOOK_ENABLED but
// ignores FANMIND_FACEBOOK_WORKSPACE_ID.
export const FACEBOOK_LIMIT_MARKERS = Object.freeze({
  'src/lib/channelAvailability.mjs': 'export function isFacebookWorkspaceAllowed(',
  'src/lib/metaWebhook.ts': 'isFacebookDataAccessAllowed(process.env, ',
  'src/app/channels/facebookWebhookActions.ts': 'isFacebookDataAccessAllowed(process.env, ',
});
export function assertProductionFacebookLimit(readReleaseFile) {
  for(const [path,marker] of Object.entries(FACEBOOK_LIMIT_MARKERS)) {
    let text;
    try{text=readReleaseFile(path);}catch{fail('facebook_limit_missing_in_release');}
    if(typeof text!=='string'||!text.includes(marker))fail('facebook_limit_missing_in_release');
  }
}
// Older code reads an empty reply workspace as "every workspace" and ignores the
// review entry, so replying is switched on only for a release with the limit.
export const META_REPLY_LIMIT_MARKERS = Object.freeze({
  'src/lib/metaReplyPolicy.mjs': 'FANMIND_META_REPLY_REVIEW_WORKSPACE_ID',
  'src/lib/channelAvailability.mjs': 'export function isFacebookWorkspaceAllowed(',
});
export function assertProductionMetaReplyLimit(readReleaseFile) {
  for(const [path,marker] of Object.entries(META_REPLY_LIMIT_MARKERS)) {
    let text;
    try{text=readReleaseFile(path);}catch{fail('meta_reply_limit_missing_in_release');}
    if(typeof text!=='string'||!text.includes(marker))fail('meta_reply_limit_missing_in_release');
  }
}
// The same read-only query the send route depends on, with the server key that
// is already on the host. Without the send log nothing could be sent anyway.
export async function assertProductionMetaReplyStorage(values,request=fetch) {
  let rows;
  try{
    rows=await json(`https://${PROJECT}.supabase.co/rest/v1/meta_reply_send_requests?select=id&limit=1`,
      buildSupabaseApiKeyHeaders(values.SUPABASE_SERVICE_ROLE_KEY),{},request);
  }catch{fail('meta_reply_table_unavailable');}
  if(!Array.isArray(rows)||rows.length>1)fail('meta_reply_table_unavailable');
}
// A release without this state reads "all" as unusable and admits nobody.
export function assertProductionInstagramOpenState(readReleaseFile) {
  let text;
  try{text=readReleaseFile('src/lib/channelAvailability.mjs');}catch{fail('instagram_open_state_missing_in_release');}
  if(typeof text!=='string'||!text.includes('export const INSTAGRAM_ALL_WORKSPACES = "all";'))fail('instagram_open_state_missing_in_release');
}
// A release without the review access ignores its settings, so allowing it
// there would only look as if the reviewer had access.
export function assertProductionInstagramReview(readReleaseFile) {
  let text;
  try{text=readReleaseFile('src/lib/channelAvailability.mjs');}catch{fail('instagram_review_missing_in_release');}
  if(typeof text!=='string'||!text.includes('export const INSTAGRAM_REVIEW_MAX_DAYS = 60;'))fail('instagram_review_missing_in_release');
}
export async function productionMetaTransaction({before,after,saveSnapshot,...operations}) {
  await saveSnapshot(before);
  await changeStagingRuntime({before,after,...operations});
}
function durableSnapshot(path,content) {
  const fd=openSync(path,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600);
  try{writeFileSync(fd,content);fsyncSync(fd);}finally{closeSync(fd);}
  const d=openSync(ROOT,constants.O_DIRECTORY);try{fsyncSync(d);}finally{closeSync(d);}
}
export async function runProductionMeta(action,control=process.env) {
  const owner=Number(execute('/usr/bin/id',['-u','ubuntu']));
  const {text:before,stat}=privateFile(ENV,owner), values=parseEnv(before);
  assertProductionMetaTarget({...values,FANMIND_RUNTIME_ENVIRONMENT:values.FANMIND_RUNTIME_ENVIRONMENT ?? 'production'},control,action);
  if(realpathSync(CURRENT)!==`/var/www/fanmind-releases/${control.LIVE_COMMIT}`)fail('release_link_mismatch');
  for(const filename of ['.env.local','.env.production.local'])if(lstatExists(CURRENT+'/'+filename)||lstatExists(ROOT+'/'+filename))fail('unmanaged_env_override');
  if(realpathSync(CURRENT+'/.env.production')!==ENV)fail('environment_link_mismatch');
  const pm2=['/usr/bin/pm2','/usr/local/bin/pm2'].find(lstatExists);if(!pm2)fail('pm2_missing');
  const processes=()=>{
    const list=JSON.parse(execute('/usr/bin/sudo',['-n','-u','ubuntu','-H',pm2,'jlist'])).filter(p=>p.name==='fanmind');
    const p=list[0];if(list.length!==1||p.pm2_env.status!=='online'||p.pm2_env.exec_mode!=='cluster_mode'||p.pm2_env.pm_cwd!==CURRENT||p.pm2_env.FANMIND_RELEASE_COMMIT!==control.LIVE_COMMIT)fail('process_contract');
    return p;
  };
  const processEnv=p=>Object.fromEntries(readFileSync(`/proc/${p.pid}/environ`,'utf8').split('\0').filter(s=>s.indexOf('=')>0).map(s=>{const i=s.indexOf('=');return[s.slice(0,i),s.slice(i+1)];}));
  const initial=processes(), baseline=processEnv(initial);
  assertProductionRuntimeConsistency(values,baseline,control.LIVE_COMMIT,initial.pm2_env);
  // Next loads .env after process creation; inherited values must never override it.
  const channel=CHANNEL_ACTIONS.includes(action)||INSTAGRAM_SWITCH_ACTIONS.includes(action)||FACEBOOK_SWITCH_ACTIONS.includes(action);
  const reply=META_REPLY_ACTIONS.includes(action)||META_REPLY_REVIEW_ACTIONS.includes(action);
  for(const name of FIELDS)if(baseline[name]!==undefined && baseline[name]!==values[name])fail('inherited_configuration_conflict');
  const live=async()=>{let v;try{v=await json(ORIGIN+'/api/version');}catch{fail('target_read_failed');}if(v.application!=='fanmind'||v.runtimeEnvironment!=='production'||v.releaseCommit!==control.LIVE_COMMIT)fail('live_release_mismatch');};
  await live();
  const nginxConfiguration=()=>execute('/usr/sbin/nginx',['-T']);
  const logBoundary=()=>nginxWhatsappLogBoundary(nginxConfiguration(),'fanmind.ch');
  if(action==='inspect') {
    console.log(`PRODUCTION_META_READINESS=${JSON.stringify(productionMetaReadiness(values))}`);
    console.log(`PRODUCTION_INSTAGRAM_LOGIN_READINESS=${JSON.stringify(instagramReadiness(values,ORIGIN))}`);
    console.log(`PRODUCTION_INSTAGRAM_CHANNEL=${JSON.stringify({...instagramChannelReadiness(values),nginxLogBoundary:nginxMetaLogBoundary(nginxConfiguration(),'fanmind.ch')})}`);
    console.log(`PRODUCTION_FACEBOOK_CHANNEL=${JSON.stringify({...facebookChannelReadiness(values),nginxLogBoundary:nginxMetaLogBoundary(nginxConfiguration(),'fanmind.ch')})}`);
    console.log(`PRODUCTION_WHATSAPP_READINESS=${JSON.stringify({...whatsappReadiness(values),nginxLogBoundary:logBoundary()})}`);
    console.log(`PRODUCTION_META_REPLY_READINESS=${JSON.stringify(metaReplyReadiness(values))}`);
    return;
  }
  if(action==='subscribe-webhook'){await subscribeProductionPageWebhook(values,nginxConfiguration(),fetch,{saveSnapshot:inventory=>durableSnapshot(ENV+'.meta-subscription-before-'+control.GITHUB_RUN_ID,JSON.stringify({appId:APP,inventory}))});console.log('PRODUCTION_META_APP_SUBSCRIPTION=PASS');return;}
  if(action==='subscribe-instagram-webhook'){await subscribeProductionInstagramWebhook(values,nginxConfiguration(),fetch,{saveSnapshot:inventory=>durableSnapshot(ENV+'.meta-subscription-before-'+control.GITHUB_RUN_ID,JSON.stringify({appId:APP,inventory}))});console.log('PRODUCTION_INSTAGRAM_SUBSCRIPTION=PASS');return;}
  if(action==='subscribe-whatsapp-webhook'){await subscribeProductionWhatsAppWebhook(values,nginxConfiguration(),fetch,{saveSnapshot:inventory=>durableSnapshot(ENV+'.meta-subscription-before-'+control.GITHUB_RUN_ID,JSON.stringify({appId:APP,inventory}))});console.log('PRODUCTION_WHATSAPP_APP_SUBSCRIPTION=PASS');return;}
  // CURRENT was matched to LIVE_COMMIT above. Checked before any change.
  if(action==='enable-facebook'){
    assertProductionFacebookLimit(path=>readFileSync(CURRENT+'/'+path,'utf8'));
    if(values.FACEBOOK_APP_ID!==APP)fail('app_conflict');
  }
  if(action==='enable-instagram')assertProductionInstagramLimit(path=>readFileSync(CURRENT+'/'+path,'utf8'));
  if(action==='open-instagram-for-all'||action==='limit-instagram-to-one-workspace')assertProductionInstagramLimit(path=>readFileSync(CURRENT+'/'+path,'utf8'));
  if(action==='open-instagram-for-all'){
    assertProductionInstagramOpenState(path=>readFileSync(CURRENT+'/'+path,'utf8'));
    if(!nginxMetaLogBoundary(nginxConfiguration(),'fanmind.ch'))fail('nginx_log_boundary_missing');
  }
  if(action==='allow-instagram-review-workspace'){
    assertProductionInstagramLimit(path=>readFileSync(CURRENT+'/'+path,'utf8'));
    assertProductionInstagramReview(path=>readFileSync(CURRENT+'/'+path,'utf8'));
  }
  if(action==='enable-meta-reply'||action==='allow-meta-reply-review-workspace'){
    assertProductionMetaReplyLimit(path=>readFileSync(CURRENT+'/'+path,'utf8'));
    await assertProductionMetaReplyStorage(values);
  }
  let after, managedNames=FIELDS;
  if(reply){
    const plan=metaReplyPlan(action,values,channelInput(control),{encryptionValid:validMetaKey(values.FANMIND_TOKEN_ENCRYPTION_KEY)});
    managedNames=Object.keys(plan);
    after=renderChannelConfiguration(before,[],plan);
  } else if(channel){
    const plan=channelPlan(action,values,channelInput(control),{origin:ORIGIN,encryptionValid:validMetaKey(values.FANMIND_TOKEN_ENCRYPTION_KEY)});
    if(action==='configure-whatsapp'){
      if(values.FACEBOOK_APP_ID!==APP)fail('app_conflict');
      if(!logBoundary())fail('nginx_log_boundary_missing');
      await verifyProductionAppSecret(values.FACEBOOK_APP_SECRET);
    }
    managedNames=Object.keys(plan);
    after=renderChannelConfiguration(before,[],plan);
  } else {
  const secret=[values.FACEBOOK_APP_SECRET,values.META_APP_SECRET,control.META_SETUP_APP_SECRET].find(v=>/^[a-f0-9]{32}$/iu.test(v??''));
  // Existing shared aliases must agree with this app; never overwrite them.
  for(const name of ['META_APP_SECRET','META_WEBHOOK_APP_SECRET'])if(values[name] && !/replace_with_|^your_/iu.test(values[name]) && values[name]!==secret)fail('secret_alias_conflict');
  await verifyProductionAppSecret(secret);
  let tokensPresent=true;
  if(!validMetaKey(values.FANMIND_TOKEN_ENCRYPTION_KEY)){
    const u=new URL(values.NEXT_PUBLIC_SUPABASE_URL+'/rest/v1/social_connections');
    u.searchParams.set('select','id');u.searchParams.set('page_access_token_encrypted','not.is.null');u.searchParams.set('limit','1');
    const rows=await json(u,buildSupabaseApiKeyHeaders(values.SUPABASE_SERVICE_ROLE_KEY));
    if(!Array.isArray(rows)||rows.length>1)fail('token_inventory_invalid');tokensPresent=rows.length>0;
  }
  after=renderMetaConfiguration(before,[],{appId:APP,appSecret:secret,webhookToken:randomBytes(32).toString('base64url')},{tokensPresent,callback:CALLBACK});
  }
  const desired=parseEnv(after);
  for(const source of [baseline,initial.pm2_env])for(const name of managedNames)if(source[name]!==undefined && source[name]!==desired[name])fail('inherited_configuration_conflict');
  const saveSnapshot=text=>durableSnapshot(ENV+'.meta-before-'+control.GITHUB_RUN_ID,text);
  const write=text=>{
    if(privateFile(ENV,owner).text!==(text===after?before:after))fail('configuration_changed');
    const temp=ENV+'.meta-'+randomBytes(12).toString('hex');let f;
    try{f=openSync(temp,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,stat.mode&0o777);writeFileSync(f,text);chownSync(temp,stat.uid,stat.gid);fsyncSync(f);closeSync(f);f=undefined;renameSync(temp,ENV);const d=openSync(ROOT,constants.O_DIRECTORY);try{fsyncSync(d);}finally{closeSync(d);}}
    finally{if(f!==undefined)closeSync(f);try{unlinkSync(temp);}catch{}}
  };
  const restart=()=>execute('/usr/bin/sudo',['-n','-u','ubuntu','-H','/usr/bin/env',`FANMIND_RELEASE_COMMIT=${control.LIVE_COMMIT}`,`FANMIND_CURRENT_RELEASE_LINK=${CURRENT}`,'FANMIND_PM2_APP_NAME=fanmind',pm2,'reload',CURRENT+'/ops/pm2/fanmind.production.config.cjs','--only','fanmind','--update-env']);
  const verify=async(expected)=>{
    await waitForStagingRelease(live);const p=processes(),running=processEnv(p);
    assertProductionRuntimeConsistency(expected,running,control.LIVE_COMMIT,p.pm2_env);
    for(const name of Object.keys(values))if(!managedNames.includes(name)&&baseline[name]!==undefined&&running[name]!==baseline[name])fail('unrelated_process_drift');
    assertProductionManagedPreserved(initial.pm2_env,p.pm2_env,Object.keys(values),managedNames);
    if(p.pm2_env.FANMIND_SUPPORT_CENTRE_ENABLED!==initial.pm2_env.FANMIND_SUPPORT_CENTRE_ENABLED)fail('support_drift');
    const health=await json(ORIGIN+'/api/health');if(health.status!=='ok'&&health.status!=='healthy')fail('health_failed');
  };
  await productionMetaTransaction({before,after,saveSnapshot,read:()=>privateFile(ENV,owner).text,write,restart,verify:()=>verify(desired),verifyRollback:()=>verify(values)});
  console.log('PRODUCTION_META_CONFIGURATION=PASS');
  console.log(`PRODUCTION_META_READINESS=${JSON.stringify(productionMetaReadiness(desired))}`);
  if(reply)console.log(`PRODUCTION_META_REPLY_READINESS=${JSON.stringify(metaReplyReadiness(desired))}`);
  if(channel){
    console.log(`PRODUCTION_INSTAGRAM_LOGIN_READINESS=${JSON.stringify(instagramReadiness(desired,ORIGIN))}`);
    console.log(`PRODUCTION_INSTAGRAM_CHANNEL=${JSON.stringify(instagramChannelReadiness(desired))}`);
    console.log(`PRODUCTION_FACEBOOK_CHANNEL=${JSON.stringify(facebookChannelReadiness(desired))}`);
    console.log(`PRODUCTION_WHATSAPP_READINESS=${JSON.stringify(whatsappReadiness(desired))}`);
  }
}
function lstatExists(p){try{return Boolean(lstatSync(p));}catch{return false;}}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{await runProductionMeta(process.argv[2]);}catch(error){
    const allowed=['control_binding','target_binding','app_origin_mismatch','database_target_mismatch','environment_target_mismatch','process_environment_mismatch','process_release_mismatch','startup_environment_conflict','startup_release_conflict','app_conflict','private_file_invalid','private_file_changed','release_link_mismatch','unmanaged_env_override','environment_link_mismatch','pm2_missing','process_contract','inherited_configuration_conflict','live_release_mismatch','secret_alias_conflict','token_inventory_invalid','input_invalid','existing_tokens_require_key_recovery','configuration_incomplete','subscription_conflict','provider_request_failed','host_command_failed','unrelated_process_drift','support_drift','health_failed','app_secret_identity_invalid',
      'meta_reply_limit_missing_in_release','meta_reply_table_unavailable','meta_reply_configuration_conflict','meta_reply_not_limited_to_one_workspace','meta_reply_review_workspace_is_own','meta_reply_review_until_invalid','meta_reply_review_configuration_conflict',
      'facebook_login_incomplete','facebook_limit_missing_in_release','facebook_channel_configuration_conflict',
      'instagram_unified_active','instagram_login_incomplete','instagram_limit_missing_in_release','instagram_open_state_missing_in_release','instagram_not_limited_to_one_workspace','instagram_not_enabled','instagram_open_reply_not_limited','instagram_review_missing_in_release','instagram_review_workspace_is_own','instagram_review_until_invalid','instagram_review_reply_not_limited','instagram_review_configuration_conflict','instagram_channel_configuration_conflict','channel_action_invalid','encryption_key_missing','service_key_missing','channel_input_invalid','instagram_existing_configuration_conflict','facebook_app_secret_missing','whatsapp_existing_configuration_conflict','ambiguous_configuration','override_conflict','nginx_log_boundary_missing',
      'subscription_identity_invalid','whatsapp_readiness_incomplete','whatsapp_identity_invalid','subscription_inventory_invalid','subscription_snapshot_required','subscription_unconfirmed','subscription_readback_failed','response_too_large'];
    console.error('PRODUCTION_META_CONFIGURATION=FAIL');console.error('PRODUCTION_META_CODE='+ (allowed.includes(error.message)?error.message:'operation_failed'));process.exitCode=1;
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { channelPlan, renderChannelConfiguration, instagramReadiness, whatsappReadiness, nginxWhatsappLogBoundary, nginxMetaLogBoundary, instagramChannelReadiness, instagramReviewState, CHANNEL_ACTIONS, INSTAGRAM_SWITCH_ACTIONS, THREADS_ACTIONS, threadsPlan, threadsReadiness, META_REPLY_ACTIONS, META_REPLY_REVIEW_ACTIONS, metaReplyPlan, metaReplyReadiness, channelInput } from '../scripts/operations/channel-runtime-policy.mjs';
import { assertMetaTarget, assertMetaReplyStorage } from '../scripts/operations/staging-meta-runtime.mjs';
import { isMetaReplyEnabledForWorkspace } from '../src/lib/metaReplyPolicy.mjs';
import { isSocialPilotEnabled } from '../src/lib/socialProviderPolicy.mjs';
import { assertProductionManagedPreserved, productionAppSubscription, subscribeProductionInstagramWebhook, APP } from '../scripts/operations/production-meta-runtime.mjs';

const origin='https://fanmind.ch';
const base={SUPABASE_SERVICE_ROLE_KEY:'synthetic',FACEBOOK_APP_SECRET:'a'.repeat(32)};
const input={instagramAppId:'1234567890',instagramAppSecret:'b'.repeat(32),whatsappVerifyToken:'synthetic_'.repeat(4),whatsappWorkspaceId:'00000000-0000-4000-8000-000000000000'};
const options={origin,encryptionValid:true};
const plan=(action,values=base,patch={},extra={})=>channelPlan(action,values,{...input,...patch},{...options,...extra});

test('Instagram Login is written without login mode and keeps unrelated lines',()=>{
 const after=renderChannelConfiguration('KEEP=1\n',[],plan('configure-instagram-login'));
 const values=parseEnv(after);
 assert.ok(after.startsWith('KEEP=1\n'));
 assert.equal(values.INSTAGRAM_LOGIN_MODE,undefined);
 assert.ok(Object.values(instagramReadiness(values,origin)).every(Boolean));
 assert.equal(renderChannelConfiguration(after,[],plan('configure-instagram-login',{...base,...values})),after);
 assert.equal(renderChannelConfiguration(after,[],plan('remove-instagram-login',values)),'KEEP=1\n');
});
test('existing Instagram values are never replaced except the reviewed Staging Unified setup',()=>{
 const unified={...base,INSTAGRAM_LOGIN_MODE:'unified',INSTAGRAM_APP_ID:'1547928503809961',INSTAGRAM_UNIFIED_CONFIG_ID:'2150411132228815'};
 assert.throws(()=>plan('configure-instagram-login',unified),/instagram_existing_configuration_conflict/);
 assert.throws(()=>plan('configure-instagram-login',{...base,INSTAGRAM_APP_ID:'99999999'}),/instagram_existing_configuration_conflict/);
 assert.throws(()=>plan('remove-instagram-login',unified),/instagram_unified_active/);
 const after=renderChannelConfiguration('INSTAGRAM_LOGIN_MODE=unified\nINSTAGRAM_UNIFIED_CONFIG_ID=2150411132228815\n',[],plan('configure-instagram-login',unified,{},{replaceUnified:true}));
 assert.equal(parseEnv(after).INSTAGRAM_LOGIN_MODE,undefined);
 assert.equal(parseEnv(after).INSTAGRAM_UNIFIED_CONFIG_ID,undefined);
});
test('WhatsApp takes the server app secret, requires long token and one workspace, disable removes all',()=>{
 const after=renderChannelConfiguration('KEEP=1',[],plan('configure-whatsapp'));
 const values=parseEnv(after);
 assert.equal(values.WHATSAPP_CLOUD_APP_SECRET,base.FACEBOOK_APP_SECRET);
 assert.ok(Object.values(whatsappReadiness(values)).every(Boolean));
 assert.equal(renderChannelConfiguration(after,[],plan('disable-whatsapp')),'KEEP=1\n');
 for(const patch of [{whatsappVerifyToken:'short'},{whatsappVerifyToken:''},{whatsappWorkspaceId:''}])assert.throws(()=>plan('configure-whatsapp',base,patch),/channel_input_invalid/);
 assert.throws(()=>plan('configure-whatsapp',{...base,WHATSAPP_CLOUD_WEBHOOK_VERIFY_TOKEN:'other'}),/whatsapp_existing_configuration_conflict/);
});
test('missing prerequisites, duplicates and overrides fail closed with fixed codes',()=>{
 for(const action of ['configure-instagram-login','configure-whatsapp']){
  assert.throws(()=>plan(action,base,{},{encryptionValid:false}),/encryption_key_missing/);
  assert.throws(()=>plan(action,{}),/service_key_missing/);
 }
 assert.throws(()=>plan('unknown'),/channel_action_invalid/);
 assert.throws(()=>renderChannelConfiguration('INSTAGRAM_APP_ID=1\nINSTAGRAM_APP_ID=2\n',[],plan('configure-instagram-login')),/ambiguous_configuration/);
 assert.throws(()=>renderChannelConfiguration('',['FANMIND_WHATSAPP_ENABLED=true'],plan('disable-whatsapp')),/override_conflict/);
});
test('managed channel names may change, unrelated PM2 values may not',()=>{
 const names=Object.keys(plan('configure-whatsapp'));
 assert.doesNotThrow(()=>assertProductionManagedPreserved({FANMIND_WHATSAPP_ENABLED:'x'},{},names,names));
 assert.throws(()=>assertProductionManagedPreserved({OTHER:'1'},{OTHER:'2'},['OTHER'],names),/unrelated_process_drift/);
});
test('nginx boundary requires silent logging in every HTTPS server block of the host',()=>{
 const location='location = /api/webhooks/whatsapp { access_log off; error_log /dev/null crit; proxy_pass http://127.0.0.1:3000; }';
 const server=body=>`server { listen 443 ssl; server_name fanmind.ch www.fanmind.ch; ${body} location / { proxy_pass http://127.0.0.1:3000; } }`;
 assert.equal(nginxWhatsappLogBoundary(server(location),'fanmind.ch'),true);
 assert.equal(nginxWhatsappLogBoundary(server(''),'fanmind.ch'),false);
 assert.equal(nginxWhatsappLogBoundary(server('# '+location),'fanmind.ch'),false);
 assert.equal(nginxWhatsappLogBoundary(server(location)+server(''),'fanmind.ch'),false);
 assert.equal(nginxWhatsappLogBoundary(server(location),'staging.fanmind.ch'),false);
});
test('Instagram subscription only touches object instagram and needs complete settings',async()=>{
 const values={FACEBOOK_APP_ID:APP,FACEBOOK_APP_SECRET:'a'.repeat(32),FACEBOOK_REDIRECT_URI:origin+'/api/integrations/facebook/callback',FANMIND_TOKEN_ENCRYPTION_KEY:'b'.repeat(64),FACEBOOK_WEBHOOK_VERIFY_TOKEN:'synthetic'.repeat(8),INSTAGRAM_APP_ID:'1234567890',INSTAGRAM_APP_SECRET:'b'.repeat(32),INSTAGRAM_REDIRECT_URI:origin+'/api/integrations/instagram/callback'};
 const item={object:'instagram',active:true,callback_url:origin+'/api/webhooks/meta',fields:[{name:'messages'}]};
 let reads=0,sent;
 assert.equal(await productionAppSubscription(values,true,async(_u,o)=>{
  if(o.method==='POST'){sent=o.body;return Response.json({success:true});}
  return Response.json({data:++reads===1?[]:[item]});
 },{object:'instagram',saveSnapshot:()=>{}}),true);
 assert.equal(sent.get('object'),'instagram');assert.equal(sent.get('fields'),'messages');
 await assert.rejects(productionAppSubscription({...values,INSTAGRAM_APP_ID:''},true,async()=>Response.json({data:[]}),{object:'instagram'}),/configuration_incomplete/);
});
test('both workflows offer the actions, take secrets only from GitHub and never print them',()=>{
 for(const [file,scope] of [['staging-meta-runtime.yml','STAGING'],['production-meta-runtime.yml','PRODUCTION']]){
  const text=readFileSync('.github/workflows/'+file,'utf8');
  for(const action of CHANNEL_ACTIONS)assert.ok(text.includes(action),action);
  for(const action of INSTAGRAM_SWITCH_ACTIONS)assert.equal(text.includes(action),scope==='PRODUCTION',action);
  for(const name of ['INSTAGRAM_APP_SECRET','WHATSAPP_VERIFY_TOKEN'])assert.ok(text.includes('secrets.FANMIND_'+scope+'_'+name));
  assert.doesNotMatch(text,/(?:echo|printf)[^\n]*(?:SECRET|TOKEN)/u);
  assert.doesNotMatch(text,/CHANNEL_\w+="?\$/u);
 }
 assert.match(readFileSync('.github/workflows/production-meta-runtime.yml','utf8'),/scripts\/operations\/channel-runtime-policy\.mjs/);
});

const staging={origin:'https://staging.fanmind.ch',project:'vshyhvgcmrlagvfnvomc'};
const threadsInput={threadsAppId:'5555555555',threadsAppSecret:'c'.repeat(32),threadsWorkspaceId:input.whatsappWorkspaceId};
const threadsBase={...base,FACEBOOK_APP_ID:'1547928503809961'};
const threads=(action,values=threadsBase,patch={},extra={})=>threadsPlan(action,values,{...threadsInput,...patch},{...staging,connectionsPresent:false,generateKey:()=>'d'.repeat(64),...extra});
test('Threads settings switch exactly the source gate on; switching off keeps what deletion needs',()=>{
 const after=renderChannelConfiguration('KEEP=1\n',[],threads('configure-threads'));
 const values=parseEnv(after);
 const runtime={...values,FANMIND_RUNTIME_ENVIRONMENT:'staging',NEXT_PUBLIC_SUPABASE_URL:`https://${staging.project}.supabase.co`,FANMIND_PRODUCTION_SUPABASE_PROJECT_REF:'drqkpdvtbbrrdwmtrodz'};
 assert.ok(after.startsWith('KEEP=1\n'));
 assert.ok(Object.values(threadsReadiness(values,staging)).every(Boolean));
 assert.equal(isSocialPilotEnabled('threads',threadsInput.threadsWorkspaceId,runtime),true);
 for(const other of ['x','tiktok'])assert.equal(isSocialPilotEnabled(other,threadsInput.threadsWorkspaceId,runtime),false);
 const again=threads('configure-threads',{...threadsBase,...values},{threadsAppSecret:'e'.repeat(32)},{connectionsPresent:true,generateKey:()=>assert.fail('existing key must stay')});
 assert.equal(again.FANMIND_SOCIAL_TOKEN_KEY,'d'.repeat(64));assert.equal(again.FANMIND_THREADS_CLIENT_SECRET,'e'.repeat(32));
 const off=parseEnv(renderChannelConfiguration(after,[],threads('disable-threads',values)));
 assert.equal(isSocialPilotEnabled('threads',threadsInput.threadsWorkspaceId,{...runtime,FANMIND_THREADS_PILOT_APPROVED:off.FANMIND_THREADS_PILOT_APPROVED}),false);
 for(const name of ['FANMIND_THREADS_CLIENT_SECRET','FANMIND_SOCIAL_TOKEN_KEY'])assert.equal(off[name],values[name]);
});
test('Threads settings reject the wrong app, lost keys and existing differing values',()=>{
 for(const patch of [{threadsAppId:''},{threadsAppSecret:'short'},{threadsWorkspaceId:'x'}])assert.throws(()=>threads('configure-threads',threadsBase,patch),/channel_input_invalid/);
 for(const patch of [{threadsAppId:threadsBase.FACEBOOK_APP_ID},{threadsAppSecret:base.FACEBOOK_APP_SECRET}])assert.throws(()=>threads('configure-threads',threadsBase,patch),/threads_identity_invalid/);
 assert.throws(()=>threads('configure-threads',threadsBase,{}, {connectionsPresent:true}),/existing_tokens_require_key_recovery/);
 assert.throws(()=>threads('configure-threads',{...threadsBase,FANMIND_SOCIAL_TOKEN_KEY:'broken'}),/threads_token_key_invalid/);
 for(const change of [{FANMIND_THREADS_CLIENT_ID:'66666666'},{FANMIND_APP_URL:'https://elsewhere.example'},{FANMIND_SOCIAL_PILOT_WORKSPACE_IDS:'11111111-1111-4111-8111-111111111111'}])
  assert.throws(()=>threads('configure-threads',{...threadsBase,...change}),/threads_existing_configuration_conflict/);
 assert.throws(()=>threads('configure-threads',{}),/service_key_missing/);assert.throws(()=>threads('unknown'),/channel_action_invalid/);
});
test('Threads never wakes a dormant X or TikTok approval through the shared switch',()=>{
 for(const name of ['FANMIND_X_PILOT_APPROVED','FANMIND_TIKTOK_PILOT_APPROVED']){
  for(const shared of [{},{FANMIND_SOCIAL_PILOT_ENABLED:'false'}])
   assert.throws(()=>threads('configure-threads',{...threadsBase,...shared,[name]:'true'}),/threads_other_pilot_dormant/);
  assert.equal(threads('configure-threads',{...threadsBase,[name]:'true',FANMIND_SOCIAL_PILOT_ENABLED:'true'}).FANMIND_THREADS_PILOT_APPROVED,'true');
  assert.equal(threads('configure-threads',{...threadsBase,[name]:'false'}).FANMIND_THREADS_PILOT_APPROVED,'true');
  assert.deepEqual(threads('disable-threads',{...threadsBase,[name]:'true'}),{FANMIND_THREADS_PILOT_APPROVED:undefined});
 }
});
test('Threads actions exist on Staging only and take the secret only from GitHub',()=>{
 const workflow=name=>readFileSync('.github/workflows/'+name,'utf8');
 for(const action of THREADS_ACTIONS){
  assert.ok(workflow('staging-meta-runtime.yml').includes(action));assert.ok(!CHANNEL_ACTIONS.includes(action));
  assert.throws(()=>plan(action),/channel_action_invalid/);
  assert.throws(()=>assertMetaTarget({},{},action),/control_binding/);
 }
 assert.ok(workflow('staging-meta-runtime.yml').includes('secrets.FANMIND_STAGING_THREADS_APP_SECRET'));
 assert.doesNotMatch(workflow('production-meta-runtime.yml'),/threads/iu);
});

const instagramValues={FACEBOOK_APP_ID:APP,FACEBOOK_APP_SECRET:'a'.repeat(32),FACEBOOK_REDIRECT_URI:origin+'/api/integrations/facebook/callback',FANMIND_TOKEN_ENCRYPTION_KEY:'b'.repeat(64),FACEBOOK_WEBHOOK_VERIFY_TOKEN:'synthetic'.repeat(8),INSTAGRAM_APP_ID:'1234567890',INSTAGRAM_APP_SECRET:'b'.repeat(32),INSTAGRAM_REDIRECT_URI:origin+'/api/integrations/instagram/callback'};
const metaLocation='location = /api/webhooks/meta { access_log off; error_log /dev/null crit; proxy_pass http://127.0.0.1:3000; }';
const tlsServer=body=>`server { listen 443 ssl; server_name fanmind.ch www.fanmind.ch; ${body} location / { proxy_pass http://127.0.0.1:3000; } }`;

test('Instagram is switched on for exactly one workspace and off again without touching the login',()=>{
 const workspace='00000000-0000-4000-8000-000000000000';
 const ready={...base,...instagramValues};
 const enable=(values=ready,id=workspace)=>plan('enable-instagram',values,{instagramWorkspaceId:id});
 const after=renderChannelConfiguration('KEEP=1\nFANMIND_INSTAGRAM_ENABLED=false\n',[],enable());
 const values=parseEnv(after);
 assert.equal(values.FANMIND_INSTAGRAM_WORKSPACE_ID,workspace);
 assert.deepEqual(instagramChannelReadiness(values),{enabled:true,workspace:true});
 assert.equal(renderChannelConfiguration(after,[],enable({...ready,...values})),after);
 assert.equal(renderChannelConfiguration(after,[],plan('disable-instagram',{})),'KEEP=1\n');
 for(const id of ['',undefined,'*',workspace+','+workspace])assert.throws(()=>plan('enable-instagram',ready,{instagramWorkspaceId:id}),/channel_input_invalid/);
 assert.throws(()=>enable({...ready,FANMIND_INSTAGRAM_WORKSPACE_ID:'11111111-1111-4111-8111-111111111111'}),/instagram_channel_configuration_conflict/);
 assert.throws(()=>enable(base),/instagram_login_incomplete/);
 assert.throws(()=>enable({...ready,INSTAGRAM_LOGIN_MODE:'unified'}),/instagram_unified_active/);
 assert.throws(()=>plan('enable-instagram',ready,{instagramWorkspaceId:workspace},{encryptionValid:false}),/encryption_key_missing/);
 assert.ok(!CHANNEL_ACTIONS.some(action=>INSTAGRAM_SWITCH_ACTIONS.includes(action)),'Staging does not offer the switch');
});
test('Instagram subscription calls Meta only behind the nginx log boundary of the Meta route',async()=>{
 const whatsappOnly=metaLocation.replace('/meta','/whatsapp');
 assert.equal(nginxMetaLogBoundary(tlsServer(metaLocation),'fanmind.ch'),true);
 for(const configuration of ['',tlsServer(''),tlsServer('# '+metaLocation),tlsServer(whatsappOnly),tlsServer(metaLocation)+tlsServer(''),tlsServer(metaLocation.replace('access_log off;',''))]){
  let calls=0;
  await assert.rejects(subscribeProductionInstagramWebhook(instagramValues,configuration,async()=>{calls++;return Response.json({id:APP});},{saveSnapshot:()=>{}}),/nginx_log_boundary_missing/);
  assert.equal(calls,0);
 }
 const subscribed={object:'instagram',active:true,callback_url:origin+'/api/webhooks/meta',fields:[{name:'messages'}]};
 let reads=0,sent;
 await subscribeProductionInstagramWebhook(instagramValues,tlsServer(metaLocation),async(url,o)=>{
  if(String(url).includes('?fields=id'))return Response.json({id:APP});
  if(o.method==='POST'){sent=o.body;return Response.json({success:true});}
  return Response.json({data:++reads===1?[]:[subscribed]});
 },{saveSnapshot:()=>{}});
 assert.equal(sent.get('fields'),'messages');
});
test('an existing Instagram comments field is kept as it is and never overwritten',async()=>{
 const item=(active,...names)=>({object:'instagram',active,callback_url:origin+'/api/webhooks/meta',fields:names.map(name=>({name}))});
 const run=found=>{let posts=0;return productionAppSubscription(instagramValues,true,async(_u,o)=>{if(o.method==='POST')posts++;return Response.json({data:[found]});},{object:'instagram',saveSnapshot:()=>{}}).finally(()=>assert.equal(posts,0));};
 assert.equal(await run(item(true,'messages','comments')),true);
 await assert.rejects(run(item(false,'messages','comments')),/subscription_conflict/);
 await assert.rejects(run(item(true,'comments')),/subscription_conflict/);
 await assert.rejects(run(item(true,'messages','mentions')),/subscription_conflict/);
});

test('Instagram opens for all only from one workspace, and the way back only narrows',()=>{
 const workspace='00000000-0000-4000-8000-000000000000';
 const input_={instagramWorkspaceId:workspace};
 const one={...base,...instagramValues,FANMIND_INSTAGRAM_ENABLED:'true',FANMIND_INSTAGRAM_WORKSPACE_ID:workspace};
 const open=renderChannelConfiguration('KEEP=1\n',[],plan('open-instagram-for-all',one,input_));
 assert.equal(parseEnv(open).FANMIND_INSTAGRAM_WORKSPACE_ID,'all');
 assert.equal(parseEnv(open).FANMIND_INSTAGRAM_ENABLED,'true');
 assert.deepEqual(instagramChannelReadiness(parseEnv(open)),{enabled:true,workspace:false,allWorkspaces:true});
 for(const patch of [{FANMIND_INSTAGRAM_ENABLED:undefined},{FANMIND_INSTAGRAM_ENABLED:'false'},{FANMIND_INSTAGRAM_WORKSPACE_ID:undefined},{FANMIND_INSTAGRAM_WORKSPACE_ID:''},{FANMIND_INSTAGRAM_WORKSPACE_ID:'all'},{FANMIND_INSTAGRAM_WORKSPACE_ID:workspace+','+workspace}]){
  assert.throws(()=>plan('open-instagram-for-all',{...one,...patch},input_),/instagram_not_limited_to_one_workspace/);
 }
 assert.throws(()=>plan('open-instagram-for-all',{...one,INSTAGRAM_APP_ID:''},input_),/instagram_login_incomplete/);
 assert.throws(()=>plan('open-instagram-for-all',{...one,INSTAGRAM_LOGIN_MODE:'unified'},input_),/instagram_unified_active/);
 assert.throws(()=>plan('open-instagram-for-all',one,input_,{encryptionValid:false}),/encryption_key_missing/);
 // Replying must not open along with receiving.
 for(const reply of [{FANMIND_META_REPLY_ENABLED:'true'},{FANMIND_META_REPLY_ENABLED:' true '},{FANMIND_META_REPLY_ENABLED:'true',FANMIND_META_REPLY_WORKSPACE_ID:''},{FANMIND_META_REPLY_ENABLED:'true',FANMIND_META_REPLY_WORKSPACE_ID:'all'},{FANMIND_META_REPLY_ENABLED:'true',FANMIND_META_REPLY_WORKSPACE_ID:workspace+','+workspace}]){
  assert.throws(()=>plan('open-instagram-for-all',{...one,...reply},input_),/instagram_open_reply_not_limited/);
 }
 for(const reply of [{FANMIND_META_REPLY_ENABLED:'false'},{FANMIND_META_REPLY_ENABLED:'true',FANMIND_META_REPLY_WORKSPACE_ID:workspace}]){
  assert.deepEqual(plan('open-instagram-for-all',{...one,...reply},input_),{FANMIND_INSTAGRAM_ENABLED:'true',FANMIND_INSTAGRAM_WORKSPACE_ID:'all'});
 }
 // Back: no key or login needed, the same result as before opening.
 const back=renderChannelConfiguration(open,[],plan('limit-instagram-to-one-workspace',parseEnv(open),input_,{encryptionValid:false}));
 assert.equal(parseEnv(back).FANMIND_INSTAGRAM_WORKSPACE_ID,workspace);
 assert.equal(parseEnv(back).FANMIND_INSTAGRAM_ENABLED,'true');
 assert.throws(()=>plan('limit-instagram-to-one-workspace',{},input_),/instagram_not_enabled/);
 assert.throws(()=>plan('limit-instagram-to-one-workspace',parseEnv(open),{instagramWorkspaceId:'all'}),/channel_input_invalid/);
 assert.throws(()=>plan('limit-instagram-to-one-workspace',{...one,FANMIND_INSTAGRAM_WORKSPACE_ID:'11111111-1111-4111-8111-111111111111'},input_),/instagram_channel_configuration_conflict/);
 assert.throws(()=>plan('enable-instagram',{...one,FANMIND_INSTAGRAM_WORKSPACE_ID:'all'},input_),/instagram_channel_configuration_conflict/);
 assert.equal(renderChannelConfiguration(open,[],plan('disable-instagram',{})),'KEEP=1\n');
});

test('one review workspace is allowed for a bounded time and cleared by every scope change',()=>{
 const own='00000000-0000-4000-8000-000000000000', extra='11111111-1111-4111-8111-111111111111';
 const now=Date.parse('2027-01-10T15:00:00Z');
 const one={...base,...instagramValues,FANMIND_INSTAGRAM_ENABLED:'true',FANMIND_INSTAGRAM_WORKSPACE_ID:own};
 const allow=(values=one,id=extra,until='2027-02-10')=>plan('allow-instagram-review-workspace',values,{instagramReviewWorkspaceId:id,instagramReviewUntil:until},{now});
 const after=renderChannelConfiguration('KEEP=1\n',[],allow());
 const stored={...one,...parseEnv(after)};
 assert.equal(instagramReviewState(stored,now),'active');
 assert.equal(stored.FANMIND_INSTAGRAM_WORKSPACE_ID,own);
 assert.deepEqual(Object.keys(allow()),['FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID','FANMIND_INSTAGRAM_REVIEW_UNTIL']);
 assert.doesNotThrow(()=>allow(stored,extra,'2027-02-20'));
 for(const until of ['2027-01-10','2027-03-11'])assert.doesNotThrow(()=>allow(one,extra,until),until);
 for(const until of ['',undefined,'2027-01-09','2027-03-12','2027-02-30','10.02.2027','2027-02-10T00:00:00Z'])assert.throws(()=>allow(one,extra,until===undefined?null:until),/instagram_review_until_invalid/,String(until));
 for(const id of ['','all',extra+','+own])assert.throws(()=>allow(one,id),/channel_input_invalid/);
 assert.throws(()=>allow(one,own),/instagram_review_workspace_is_own/);
 assert.throws(()=>allow(stored,'22222222-2222-4222-8222-222222222222'),/instagram_review_configuration_conflict/);
 for(const patch of [{FANMIND_INSTAGRAM_ENABLED:'false'},{FANMIND_INSTAGRAM_WORKSPACE_ID:'all'},{FANMIND_INSTAGRAM_WORKSPACE_ID:undefined}])assert.throws(()=>allow({...one,...patch}),/instagram_not_limited_to_one_workspace/);
 assert.throws(()=>allow({...one,INSTAGRAM_APP_ID:''}),/instagram_login_incomplete/);
 // Replying must not reach the review workspace through a missing limit.
 for(const id of [undefined,'','all',own+','+extra])assert.throws(()=>allow({...one,FANMIND_META_REPLY_ENABLED:'true',FANMIND_META_REPLY_WORKSPACE_ID:id}),/instagram_review_reply_not_limited/,String(id));
 for(const reply of [{FANMIND_META_REPLY_ENABLED:'false'},{FANMIND_META_REPLY_ENABLED:'true',FANMIND_META_REPLY_WORKSPACE_ID:own},{FANMIND_META_REPLY_ENABLED:'true',FANMIND_META_REPLY_WORKSPACE_ID:extra}]){
  assert.doesNotThrow(()=>allow({...one,...reply}));
 }
 assert.ok(readFileSync('scripts/operations/production-meta-runtime.mjs','utf8').includes("'instagram_review_reply_not_limited',"));
 // Removing only touches the review names; the own access stays.
 assert.equal(renderChannelConfiguration(after,[],plan('remove-instagram-review-workspace',{})),'KEEP=1\n');
 const input_={instagramWorkspaceId:own};
 for(const action of ['disable-instagram','open-instagram-for-all','limit-instagram-to-one-workspace']){
  const values=parseEnv(renderChannelConfiguration(after,[],plan(action,stored,input_)));
  assert.equal(values.FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID,undefined,action);
  assert.equal(values.FANMIND_INSTAGRAM_REVIEW_UNTIL,undefined,action);
 }
 // Switching on drops a left-over entry, a repeated enable keeps a running one.
 const leftover={...stored,FANMIND_INSTAGRAM_ENABLED:undefined};
 assert.ok('FANMIND_INSTAGRAM_REVIEW_UNTIL' in plan('enable-instagram',leftover,input_));
 assert.ok(!('FANMIND_INSTAGRAM_REVIEW_UNTIL' in plan('enable-instagram',stored,input_)));
});

const replyWorkspace='00000000-0000-4000-8000-000000000000';
const replyPlan=(action,values=base,id=replyWorkspace,encryptionValid=true)=>metaReplyPlan(action,values,channelInput({CHANNEL_META_REPLY_WORKSPACE_ID:id}),{encryptionValid});
test('reply by click is switched on for exactly one workspace and off again',()=>{
 const after=renderChannelConfiguration('KEEP=1\nFANMIND_META_REPLY_ENABLED=false\n',[],replyPlan('enable-meta-reply'));
 const values=parseEnv(after);
 assert.deepEqual(metaReplyReadiness(values),{enabled:true,workspace:true});
 assert.equal(isMetaReplyEnabledForWorkspace(values,replyWorkspace),true);
 assert.equal(isMetaReplyEnabledForWorkspace(values,'11111111-1111-4111-8111-111111111111'),false);
 assert.equal(renderChannelConfiguration(after,[],replyPlan('enable-meta-reply',{...base,...values})),after);
 assert.equal(renderChannelConfiguration(after,[],replyPlan('disable-meta-reply',{},'',false)),'KEEP=1\n');
 for(const id of ['',undefined,'*',replyWorkspace+','+replyWorkspace])assert.throws(()=>replyPlan('enable-meta-reply',base,id??''),/channel_input_invalid/);
 assert.throws(()=>replyPlan('enable-meta-reply',{...base,FANMIND_META_REPLY_WORKSPACE_ID:'11111111-1111-4111-8111-111111111111'}),/meta_reply_configuration_conflict/);
 assert.throws(()=>replyPlan('enable-meta-reply',{}),/service_key_missing/);
 assert.throws(()=>replyPlan('enable-meta-reply',base,replyWorkspace,false),/encryption_key_missing/);
 assert.throws(()=>replyPlan('unknown'),/channel_action_invalid/);
 assert.throws(()=>renderChannelConfiguration('',['FANMIND_META_REPLY_ENABLED=true'],replyPlan('disable-meta-reply')),/override_conflict/);
});
test('reply by click needs the send log table and stops on any failed read',async()=>{
 const values={NEXT_PUBLIC_SUPABASE_URL:`https://${staging.project}.supabase.co`,SUPABASE_SERVICE_ROLE_KEY:'synthetic'};
 const calls=[];
 await assertMetaReplyStorage(values,async(url,options)=>{calls.push([url,options.method]);return Response.json([]);});
 assert.deepEqual(calls,[[values.NEXT_PUBLIC_SUPABASE_URL+'/rest/v1/meta_reply_send_requests?select=id&limit=1',undefined]]);
 for(const answer of [async()=>new Response('{}',{status:404}),async()=>Response.json({}),async()=>{throw new Error('network');}])
  await assert.rejects(assertMetaReplyStorage(values,answer),/^Error: meta_reply_table_unavailable$/);
});
test('both controllers check the reply table before changing anything',()=>{
 const workflow=name=>readFileSync('.github/workflows/'+name,'utf8');
 for(const action of META_REPLY_ACTIONS){
  assert.ok(workflow('staging-meta-runtime.yml').includes(action));assert.ok(!CHANNEL_ACTIONS.includes(action));
  assert.throws(()=>plan(action),/channel_action_invalid/);
  assert.throws(()=>assertMetaTarget({},{},action),/control_binding/);
 }
 for(const action of META_REPLY_ACTIONS)assert.ok(workflow('production-meta-runtime.yml').includes(action));
 for(const action of META_REPLY_REVIEW_ACTIONS)assert.ok(!workflow('staging-meta-runtime.yml').includes(action));
 const controller=readFileSync('scripts/operations/staging-meta-runtime.mjs','utf8');
 const check=controller.indexOf('await assertMetaReplyStorage(effective)');
 assert.ok(check>0&&check<controller.indexOf('const snapshot = ENV'));
});
test('the Staging reply switch takes its workspace from its own variable only',()=>{
 const workflow=readFileSync('.github/workflows/staging-meta-runtime.yml','utf8');
 assert.ok(workflow.includes('CHANNEL_META_REPLY_WORKSPACE_ID: ${{ vars.FANMIND_STAGING_META_REPLY_WORKSPACE_ID }}'));
 assert.doesNotMatch(workflow,/CHANNEL_META_REPLY_WORKSPACE_ID:[^\n]*WHATSAPP/u);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import './server-channel-runtime.cases.mjs';
import './runtime-archive-imports.cases.mjs';
import './production-whatsapp-subscription.cases.mjs';
import { assertProductionMetaTarget, assertProductionRuntimeConsistency, assertProductionManagedPreserved, verifyProductionAppSecret, productionMetaTransaction, productionMetaReadiness, productionAppSubscription, assertProductionInstagramLimit, assertProductionInstagramOpenState, assertProductionInstagramReview, subscribeProductionPageWebhook, INSTAGRAM_LIMIT_MARKERS, APP } from '../scripts/operations/production-meta-runtime.mjs';
import { renderMetaConfiguration } from '../scripts/operations/staging-meta-runtime.mjs';
const values={FANMIND_RUNTIME_ENVIRONMENT:'production',NEXT_PUBLIC_APP_URL:'https://fanmind.ch',NEXT_PUBLIC_SUPABASE_URL:'https://drqkpdvtbbrrdwmtrodz.supabase.co',FACEBOOK_APP_ID:APP,FACEBOOK_APP_SECRET:'a'.repeat(32),FACEBOOK_REDIRECT_URI:'https://fanmind.ch/api/integrations/facebook/callback',FANMIND_TOKEN_ENCRYPTION_KEY:'b'.repeat(64),FACEBOOK_WEBHOOK_VERIFY_TOKEN:'synthetic'.repeat(8)};
const control={GITHUB_REPOSITORY:'FanMind/FanMind',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTOR_ID:'270165082',GITHUB_SHA:'c'.repeat(40),REVIEWED_COMMIT:'c'.repeat(40),LIVE_COMMIT:'d'.repeat(40),CONFIRMATION:'production-meta-inspect',META_SETUP_APP_ID:APP,GITHUB_RUN_ID:'123'};
test('Production controller rejects Staging, other apps, actors, branches and mismatched release inputs',()=>{
 assert.doesNotThrow(()=>assertProductionMetaTarget(values,control,'inspect'));
 for(const patch of [{FANMIND_RUNTIME_ENVIRONMENT:'staging'},{NEXT_PUBLIC_APP_URL:'https://staging.fanmind.ch'},{NEXT_PUBLIC_SUPABASE_URL:'https://vshyhvgcmrlagvfnvomc.supabase.co'},{FACEBOOK_APP_ID:'1547928503809961'},{META_APP_ID:'1637976007865045'}])assert.throws(()=>assertProductionMetaTarget({...values,...patch},control,'inspect'));
 for(const patch of [{GITHUB_EVENT_NAME:'push'},{GITHUB_EVENT_NAME:'pull_request'},{GITHUB_REF:'refs/heads/feature'},{GITHUB_ACTOR_ID:'other'},{GITHUB_SHA:'e'.repeat(40)},{LIVE_COMMIT:''},{META_SETUP_APP_ID:'1547928503809961'},{CONFIRMATION:'staging-meta-inspect'}])assert.throws(()=>assertProductionMetaTarget(values,{...control,...patch},'inspect'));
});
test('shared renderer preserves valid encryption and unrelated settings, blocks key replacement when dependent data exist',()=>{
 const original='FANMIND_SUPPORT_CENTRE_ENABLED=true\nSTRIPE_SECRET_KEY=synthetic-preserve\nFANMIND_TOKEN_ENCRYPTION_KEY='+values.FANMIND_TOKEN_ENCRYPTION_KEY+'\n';
 const requested={appId:APP,appSecret:values.FACEBOOK_APP_SECRET,webhookToken:values.FACEBOOK_WEBHOOK_VERIFY_TOKEN};
 const rendered=renderMetaConfiguration(original,[],requested,{tokensPresent:true,callback:values.FACEBOOK_REDIRECT_URI});
 assert.ok(rendered.startsWith('FANMIND_SUPPORT_CENTRE_ENABLED=true\nSTRIPE_SECRET_KEY=synthetic-preserve\n'));assert.ok(rendered.includes(values.FANMIND_TOKEN_ENCRYPTION_KEY));assert.ok(rendered.includes(values.FACEBOOK_REDIRECT_URI));
 assert.throws(()=>renderMetaConfiguration('',[],requested,{tokensPresent:true,callback:values.FACEBOOK_REDIRECT_URI}),/existing_tokens_require_key_recovery/);
 assert.throws(()=>renderMetaConfiguration('',[],requested,{callback:'https://foreign.invalid/callback'}),/callback_invalid/);
 assert.equal(Object.values(productionMetaReadiness(values)).every(Boolean),true);
});
test('app subscription verifies exact Production callback and messages only; conflicts never mutate, success must read back',async()=>{
 const page={object:'page',active:true,callback_url:'https://fanmind.ch/api/webhooks/meta',fields:[{name:'messages'}]};
 const calls=[];const request=async(url,options)=>{calls.push({url,options});return Response.json({data:[page]});};
 assert.equal(await productionAppSubscription(values,true,request),true);assert.equal(calls.length,1);
 assert.ok(calls[0].url.includes(APP));assert.equal(calls[0].options.method,undefined);
 let writes=0;
 await assert.rejects(productionAppSubscription(values,true,async(_u,o)=>{if(o.method==='POST')writes++;return Response.json({data:[{...page,callback_url:'https://staging.fanmind.ch/api/webhooks/meta'}]});}),/subscription_conflict/);assert.equal(writes,0);
 let reads=0;
 assert.equal(await productionAppSubscription(values,true,async(_u,o)=>{
  if(o.method==='POST'){writes++;assert.equal(o.body.get('fields'),'messages');return Response.json({success:true});}
  return Response.json({data:++reads===1?[]:[page]});
 },{saveSnapshot:inventory=>assert.deepEqual(inventory,{data:[]})}),true);assert.equal(writes,1);assert.equal(reads,2);
});
test('Production control shares deployment lock and protected environment, never exports secrets as command arguments',()=>{
 const workflow=readFileSync('.github/workflows/production-meta-runtime.yml','utf8');
 assert.match(workflow,/group: fanmind-production-deploy/);assert.match(workflow,/environment: production/);assert.match(workflow,/git merge-base --is-ancestor/);assert.match(workflow,/--preserve-env=META_SETUP_APP_SECRET/);
 assert.doesNotMatch(workflow,/META_SETUP_APP_SECRET="\$/);
});

test('wrong inherited target/service key/aliases fail before setup; PM2 release marker remains exactly live-bound',()=>{
 const file={...values,SUPABASE_SERVICE_ROLE_KEY:'synthetic-production'};
 const running={...file,FANMIND_RELEASE_COMMIT:control.LIVE_COMMIT};
 assert.doesNotThrow(()=>assertProductionRuntimeConsistency(file,running,control.LIVE_COMMIT));
 for(const name of ['META_APP_ID','META_APP_SECRET','META_WEBHOOK_APP_SECRET','META_REDIRECT_URI','META_WEBHOOK_VERIFY_TOKEN'])assert.throws(()=>assertProductionRuntimeConsistency(file,{...running,[name]:'synthetic-staging-alias'},control.LIVE_COMMIT));
 for(const patch of [{NEXT_PUBLIC_SUPABASE_URL:'https://vshyhvgcmrlagvfnvomc.supabase.co'},{NEXT_PUBLIC_APP_URL:'https://staging.fanmind.ch'},{SUPABASE_SERVICE_ROLE_KEY:'synthetic-staging'},{FACEBOOK_APP_SECRET:'f'.repeat(32)},{FANMIND_RUNTIME_ENVIRONMENT:'staging'},{FANMIND_RELEASE_COMMIT:'e'.repeat(40)}])assert.throws(()=>assertProductionRuntimeConsistency(file,{...running,...patch},control.LIVE_COMMIT));
});
test('secret must authenticate exact pinned Production app before configuration can be changed',async()=>{
 let count=0;
 await verifyProductionAppSecret(values.FACEBOOK_APP_SECRET,async(url,options)=>{count++;assert.ok(url.includes(APP+'?fields=id'));assert.ok(options.headers.Authorization.startsWith('Bearer '+APP+'|'));return Response.json({id:APP});});
 assert.equal(count,1);
 await assert.rejects(verifyProductionAppSecret('e'.repeat(32),async()=>Response.json({error:{code:190}},{status:400})),/provider_request_failed/);
 await assert.rejects(verifyProductionAppSecret('e'.repeat(32),async()=>Response.json({id:'1547928503809961'})),/app_secret_identity_invalid/);
});

test('actual Production transaction snapshots first, verifies reload and rolls back failed health without overwriting concurrent changes',async()=>{
 let current='before', events=[];
 const operations={before:'before',after:'after',saveSnapshot:async value=>{assert.equal(value,'before');events.push('snapshot');},read:()=>current,write:value=>{events.push('write:'+value);current=value;},restart:()=>events.push('restart'),verify:async()=>{events.push('verify');throw Error('target_read_failed');},verifyRollback:async()=>events.push('rollback-verified')};
 await assert.rejects(productionMetaTransaction(operations),/activation_failed_rolled_back/);
 assert.equal(current,'before');assert.deepEqual(events,['snapshot','write:after','restart','verify','write:before','restart','rollback-verified']);
 events=[];current='before';
 await assert.rejects(productionMetaTransaction({...operations,saveSnapshot:async()=>{throw Error('snapshot_failed');}}),/snapshot_failed/);assert.deepEqual(events,[]);assert.equal(current,'before');
 await assert.rejects(productionMetaTransaction({...operations,verify:async()=>{current='concurrent';throw Error('target_read_failed');}}),/rollback_configuration_changed/);assert.equal(current,'concurrent');
});

test('automatic registration validation cannot reach the protected host job or deployment lock',()=>{
 const workflow=readFileSync('.github/workflows/production-meta-runtime.yml','utf8').replace(/\r\n/gu,'\n');
 const validation=workflow.split('  validate:')[1].split('  control:')[0];
 const host=workflow.split('  control:')[1];
 assert.match(workflow,/push:\n    branches: \[main\]\n    paths: \[.github\/workflows\/production-meta-runtime.yml\]/u);
 assert.match(validation,/if: github.event_name != 'workflow_dispatch'/u);
 assert.match(validation,/runs-on: ubuntu-24.04/u);
 assert.doesNotMatch(validation,/environment:|secrets\.|self-hosted|sudo|concurrency:/u);
 assert.match(host,/if: github.event_name == 'workflow_dispatch' && github.ref == 'refs\/heads\/main'/u);
 assert.match(host,/concurrency:\n      group: fanmind-production-deploy\n      cancel-in-progress: false/u);
 assert.match(host,/environment: production/u);
 assert.match(host,/github.actor_id == '270165082'/u);
 assert.match(host,/github.triggering_actor == github.actor && /u);
 assert.match(host,/inputs.reviewed_commit == github.sha/u);
});

test('Production remote guard accepts the existing transferred-repository aliases and rejects foreign remotes',()=>{
 // Windows has no /bin/bash: use the bash shipped with Git, never the WSL launcher, which would drop META_TEST_REMOTE.
 const bash=process.platform==='win32'?resolve(execFileSync('git',['--exec-path'],{encoding:'utf8'}).trim(),'../../../bin/bash.exe'):'/bin/bash';
 // A CRLF checkout must not leak carriage returns into the extracted shell code.
 const workflow=readFileSync('.github/workflows/production-meta-runtime.yml','utf8').replace(/\r\n/gu,'\n');
 const guard=workflow.match(/          case "\$\(git remote get-url origin\)" in[\s\S]*?          esac/u)[0]
   .replace('"$(git remote get-url origin)"','"$META_TEST_REMOTE"');
 for(const remote of ['git@github.com:FanMind/FanMind.git','https://github.com/FanMind/FanMind.git','git@github.com:Bernds-tech/FanMind.git','https://github.com/Bernds-tech/FanMind.git']){
  assert.equal(spawnSync(bash,['-c',guard],{env:{META_TEST_REMOTE:remote}}).status,0);
 }
 for(const remote of ['https://github.com/foreign/FanMind.git','git@github.com:FanMind/other.git','https://github.com.evil.invalid/FanMind/FanMind.git','https://user:secret@github.com/FanMind/FanMind.git','']){
  const result=spawnSync(bash,['-c',guard],{env:{META_TEST_REMOTE:remote},encoding:'utf8'});
  assert.notEqual(result.status,0);assert.equal(result.stdout.trim(),'PRODUCTION_META_SOURCE=remote_rejected');
 }
});

test('Production origin accepts only the fixed root with optional one slash and distinguishes wrong targets',()=>{
 assert.doesNotThrow(()=>assertProductionMetaTarget({...values,NEXT_PUBLIC_APP_URL:'https://fanmind.ch/'},control,'inspect'));
 for(const origin of ['https://fanmind.ch//','https://fanmind.ch/path','https://fanmind.ch?x=1','https://fanmind.ch/#x','https://fanmind.ch:443','https://user:secret@fanmind.ch','http://fanmind.ch','https://staging.fanmind.ch']){
  assert.throws(()=>assertProductionMetaTarget({...values,NEXT_PUBLIC_APP_URL:origin},control,'inspect'),/^Error: app_origin_mismatch$/u);
 }
 assert.throws(()=>assertProductionMetaTarget({...values,NEXT_PUBLIC_SUPABASE_URL:'https://foreign.supabase.co'},control,'inspect'),/^Error: database_target_mismatch$/u);
 assert.throws(()=>assertProductionMetaTarget({...values,FANMIND_RUNTIME_ENVIRONMENT:'staging'},control,'inspect'),/^Error: environment_target_mismatch$/u);
 assert.throws(()=>assertProductionRuntimeConsistency(values,{FANMIND_RUNTIME_ENVIRONMENT:'staging'},control.LIVE_COMMIT),/^Error: process_environment_mismatch$/u);
 assert.throws(()=>assertProductionRuntimeConsistency(values,{FANMIND_RUNTIME_ENVIRONMENT:'production',FANMIND_RELEASE_COMMIT:'f'.repeat(40)},control.LIVE_COMMIT),/^Error: process_release_mismatch$/u);
});

test('PM2-managed markers may be absent at exec time, but neither source may contradict the live target or file',()=>{
 const managed={FANMIND_RUNTIME_ENVIRONMENT:'production',FANMIND_RELEASE_COMMIT:control.LIVE_COMMIT};
 assert.doesNotThrow(()=>assertProductionRuntimeConsistency(values,{},control.LIVE_COMMIT,managed));
 assert.throws(()=>assertProductionRuntimeConsistency(values,{},control.LIVE_COMMIT,{}),/process_environment_mismatch/);
 for(const bad of [{FANMIND_RUNTIME_ENVIRONMENT:'staging'},{FANMIND_RELEASE_COMMIT:'e'.repeat(40)}]){
  assert.throws(()=>assertProductionRuntimeConsistency(values,bad,control.LIVE_COMMIT,managed));
  assert.throws(()=>assertProductionRuntimeConsistency(values,{},control.LIVE_COMMIT,{...managed,...bad}));
 }
 for(const bad of [{NEXT_PUBLIC_SUPABASE_URL:'https://foreign.supabase.co'},{SUPABASE_SERVICE_ROLE_KEY:'synthetic-other'},{FACEBOOK_APP_SECRET:'e'.repeat(32)},{META_APP_SECRET:'synthetic-alias'}]){
  assert.throws(()=>assertProductionRuntimeConsistency({...values,SUPABASE_SERVICE_ROLE_KEY:'synthetic-expected'},{},control.LIVE_COMMIT,{...managed,...bad}),/inherited_configuration_conflict/);
 }
});
test('real Linux process proves exec-time proc environment can omit subsequently managed markers',{skip:process.platform!=='linux'},()=>{
 const source=`import {readFileSync} from 'node:fs';
 import {assertProductionRuntimeConsistency} from './scripts/operations/production-meta-runtime.mjs';
 const startup=Object.fromEntries(readFileSync('/proc/self/environ','utf8').split('\\0').filter(x=>x.includes('=')).map(x=>{const i=x.indexOf('=');return[x.slice(0,i),x.slice(i+1)];}));
 process.env.FANMIND_RUNTIME_ENVIRONMENT='production';process.env.FANMIND_RELEASE_COMMIT='d'.repeat(40);
 if(startup.FANMIND_META_STARTUP_MARKER!=='present'||startup.FANMIND_RUNTIME_ENVIRONMENT!==undefined||startup.FANMIND_RELEASE_COMMIT!==undefined)process.exit(2);
 assertProductionRuntimeConsistency({},startup,'d'.repeat(40),process.env);
 console.log('MANAGED_RUNTIME_BOUNDARY=PASS');`;
 const result=spawnSync(process.execPath,['--input-type=module','-e',source],{env:{PATH:'/usr/bin:/bin',FANMIND_META_STARTUP_MARKER:'present'},encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);assert.equal(result.stdout.trim(),'MANAGED_RUNTIME_BOUNDARY=PASS');
});

test('reviewed PM2-owned Support flag may differ from the file but must survive reload unchanged',()=>{
 const file={...values,FANMIND_SUPPORT_CENTRE_ENABLED:'false'};
 const managed={FANMIND_RUNTIME_ENVIRONMENT:'production',FANMIND_RELEASE_COMMIT:control.LIVE_COMMIT,FANMIND_SUPPORT_CENTRE_ENABLED:'true'};
 assert.doesNotThrow(()=>assertProductionRuntimeConsistency(file,{},control.LIVE_COMMIT,managed));
 assert.doesNotThrow(()=>assertProductionManagedPreserved(managed,{...managed,FACEBOOK_APP_ID:APP,pm_uptime:123},Object.keys(file)));
 for(const name of ['FANMIND_SUPPORT_CENTRE_ENABLED']){
  assert.throws(()=>assertProductionManagedPreserved(managed,{...managed,[name]:'false'},[]),/unrelated_process_drift/);
  assert.throws(()=>assertProductionManagedPreserved(managed,{...managed,[name]:undefined},Object.keys(file)),/unrelated_process_drift/);
 }
 assert.throws(()=>assertProductionManagedPreserved({},managed,[]),/unrelated_process_drift/);
 assert.throws(()=>assertProductionManagedPreserved({...managed,STRIPE_SECRET_KEY:'synthetic-before'},{...managed,STRIPE_SECRET_KEY:'synthetic-after'},['STRIPE_SECRET_KEY']),/unrelated_process_drift/);
});

test('Instagram is switched on only when every enforcing file of the live release has the limit',()=>{
 const current=path=>readFileSync(path,'utf8');
 assert.deepEqual(Object.keys(INSTAGRAM_LIMIT_MARKERS),['src/lib/channelAvailability.mjs','src/app/channels/instagramWebhookActions.ts']);
 assert.doesNotThrow(()=>assertProductionInstagramLimit(current));
 for(const path of Object.keys(INSTAGRAM_LIMIT_MARKERS)){
  for(const old of ['','export function isMetaChannelEnabled() {}',undefined]){
   assert.throws(()=>assertProductionInstagramLimit(file=>file===path?old:current(file)),/^Error: instagram_limit_missing_in_release$/u);
  }
  assert.throws(()=>assertProductionInstagramLimit(file=>{if(file===path)throw new Error('ENOENT private path');return current(file);}),/^Error: instagram_limit_missing_in_release$/u);
 }
 // The check runs before the first write of the controller.
 const controller=readFileSync('scripts/operations/production-meta-runtime.mjs','utf8');
 const check=controller.indexOf("if(action==='enable-instagram')assertProductionInstagramLimit(path=>readFileSync(CURRENT+'/'+path,'utf8'));");
 assert.ok(check>0&&check<controller.indexOf('await productionMetaTransaction('));
 assert.ok(controller.indexOf('realpathSync(CURRENT)!==')<check);
 assert.match(controller,/'instagram_limit_missing_in_release',/u);
});

test('an earlier feed field of the Page subscription is taken out after a snapshot and read back',async()=>{
 const item=(...names)=>({object:'page',active:true,callback_url:'https://fanmind.ch/api/webhooks/meta',fields:names.map(name=>({name}))});
 const run=async(after,found=item('messages','feed'))=>{
  const seen={posts:[],snapshots:0};let reads=0;
  const result=productionAppSubscription(values,true,async(_u,o)=>{
   if(o.method==='POST'){seen.posts.push(o.body.get('fields'));return Response.json({success:true});}
   return Response.json({data:[++reads===1?found:after]});
  },{saveSnapshot:()=>{seen.snapshots++;}});
  return {result,seen};
 };
 const narrowed=await run(item('messages'));
 assert.equal(await narrowed.result,true);assert.deepEqual(narrowed.seen,{posts:['messages'],snapshots:1});
 // Meta kept the field: the action must not report success.
 await assert.rejects((await run(item('messages','feed'))).result,/subscription_readback_failed/u);
 // Anything else in the subscription stays a conflict and is not overwritten.
 const foreign=await run(item('messages'),item('messages','feed','mention'));
 await assert.rejects(foreign.result,/subscription_conflict/u);assert.deepEqual(foreign.seen.posts,[]);
});

test('the Page subscription calls Meta only behind the nginx log boundary',async()=>{
 const location='location = /api/webhooks/meta { access_log off; error_log /dev/null crit; }';
 const server=body=>`server { listen 443 ssl; server_name fanmind.ch; ${body} }`;
 for(const configuration of ['',server(''),server(location)+server('')]){
  let calls=0;
  await assert.rejects(subscribeProductionPageWebhook(values,configuration,async()=>{calls++;return Response.json({id:APP});},{saveSnapshot:()=>{}}),/nginx_log_boundary_missing/u);
  assert.equal(calls,0);
 }
 const page={object:'page',active:true,callback_url:'https://fanmind.ch/api/webhooks/meta',fields:[{name:'messages'}]};
 let reads=0,posts=0;
 await subscribeProductionPageWebhook(values,server(location),async(url,options)=>{
  if(String(url).includes('?fields=id'))return Response.json({id:APP});
  if(options.method==='POST'){posts++;return Response.json({success:true});}
  return Response.json({data:++reads===1?[]:[page]});
 },{saveSnapshot:()=>{}});
 assert.equal(posts,1);
 assert.match(readFileSync('scripts/operations/production-meta-runtime.mjs','utf8'),/if\(action==='subscribe-webhook'\)\{await subscribeProductionPageWebhook\(values,nginxConfiguration\(\)/u);
});

test('opening for all needs a live release that knows the state, checked before any write',()=>{
 const current=path=>readFileSync(path,'utf8');
 assert.doesNotThrow(()=>assertProductionInstagramOpenState(current));
 for(const old of ['','export function isInstagramWorkspaceAllowed(',undefined]){
  assert.throws(()=>assertProductionInstagramOpenState(()=>old),/^Error: instagram_open_state_missing_in_release$/u);
 }
 assert.throws(()=>assertProductionInstagramOpenState(()=>{throw new Error('ENOENT private path');}),/^Error: instagram_open_state_missing_in_release$/u);
 const controller=readFileSync('scripts/operations/production-meta-runtime.mjs','utf8').replace(/\r\n/gu,'\n');
 const write=controller.indexOf('await productionMetaTransaction(');
 for(const line of [
  "if(action==='open-instagram-for-all'||action==='limit-instagram-to-one-workspace')assertProductionInstagramLimit(",
  "assertProductionInstagramOpenState(path=>readFileSync(CURRENT+'/'+path,'utf8'));",
  "if(!nginxMetaLogBoundary(nginxConfiguration(),'fanmind.ch'))fail('nginx_log_boundary_missing');\n  }",
 ]){const at=controller.indexOf(line);assert.ok(at>0&&at<write,line);}
 for(const code of ['instagram_open_state_missing_in_release','instagram_not_limited_to_one_workspace','instagram_not_enabled','instagram_open_reply_not_limited'])assert.ok(controller.includes(`'${code}',`),code);
});

test('the review access needs a live release that knows it, checked before any write',()=>{
 assert.doesNotThrow(()=>assertProductionInstagramReview(path=>readFileSync(path,'utf8')));
 for(const old of ['','export const INSTAGRAM_ALL_WORKSPACES = "all";',undefined]){
  assert.throws(()=>assertProductionInstagramReview(()=>old),/^Error: instagram_review_missing_in_release$/u);
 }
 assert.throws(()=>assertProductionInstagramReview(()=>{throw new Error('ENOENT private path');}),/^Error: instagram_review_missing_in_release$/u);
 const controller=readFileSync('scripts/operations/production-meta-runtime.mjs','utf8');
 const at=controller.indexOf("assertProductionInstagramReview(path=>readFileSync(CURRENT+'/'+path,'utf8'));");
 assert.ok(at>0&&at<controller.indexOf('await productionMetaTransaction('));
 const workflow=readFileSync('.github/workflows/production-meta-runtime.yml','utf8');
 for(const name of ['REVIEW_WORKSPACE_ID','REVIEW_UNTIL']){
  assert.ok(workflow.includes('CHANNEL_INSTAGRAM_'+name+': ${{ '+(name.endsWith('_ID')?'secrets.FANMIND_PRODUCTION_INSTAGRAM_'+name+' || ':'')+'vars.FANMIND_PRODUCTION_INSTAGRAM_'+name+' }}'));
  assert.match(workflow,new RegExp('--preserve-env=[A-Z_,]*CHANNEL_INSTAGRAM_'+name+'[,\\s]','u'));
 }
});

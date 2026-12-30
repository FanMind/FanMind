import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { channelPlan, renderChannelConfiguration, instagramReadiness, whatsappReadiness, nginxWhatsappLogBoundary, CHANNEL_ACTIONS } from '../scripts/operations/channel-runtime-policy.mjs';
import { assertProductionManagedPreserved, productionAppSubscription, APP } from '../scripts/operations/production-meta-runtime.mjs';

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
 const item={object:'instagram',active:true,callback_url:origin+'/api/webhooks/meta',fields:[{name:'messages'},{name:'comments'}]};
 let reads=0,sent;
 assert.equal(await productionAppSubscription(values,true,async(_u,o)=>{
  if(o.method==='POST'){sent=o.body;return Response.json({success:true});}
  return Response.json({data:++reads===1?[]:[item]});
 },{object:'instagram',saveSnapshot:()=>{}}),true);
 assert.equal(sent.get('object'),'instagram');assert.equal(sent.get('fields'),'messages,comments');
 await assert.rejects(productionAppSubscription({...values,INSTAGRAM_APP_ID:''},true,async()=>Response.json({data:[]}),{object:'instagram'}),/configuration_incomplete/);
});
test('both workflows offer the actions, take secrets only from GitHub and never print them',()=>{
 for(const [file,scope] of [['staging-meta-runtime.yml','STAGING'],['production-meta-runtime.yml','PRODUCTION']]){
  const text=readFileSync('.github/workflows/'+file,'utf8');
  for(const action of CHANNEL_ACTIONS)assert.ok(text.includes(action),action);
  for(const name of ['INSTAGRAM_APP_SECRET','WHATSAPP_VERIFY_TOKEN'])assert.ok(text.includes('secrets.FANMIND_'+scope+'_'+name));
  assert.doesNotMatch(text,/(?:echo|printf)[^\n]*(?:SECRET|TOKEN)/u);
  assert.doesNotMatch(text,/CHANNEL_\w+="?\$/u);
 }
 assert.match(readFileSync('.github/workflows/production-meta-runtime.yml','utf8'),/scripts\/operations\/channel-runtime-policy\.mjs/);
});

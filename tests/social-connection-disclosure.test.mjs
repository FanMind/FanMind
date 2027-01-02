import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import {collectSupportExport} from '../src/lib/supportPrivacy.mjs';
import { buildSupabaseApiKeyHeaders } from '../src/lib/supabase/apiKeyPolicy.mjs';

const workspace='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const userId='synthetic-owner';
const email='owner@example.invalid';
const row={workspace_id:workspace,provider:'x',external_account_id:'synthetic-account',display_name:'Synthetic Creator',expires_at:'2026-09-12T12:00:00Z',connected_at:'2026-09-11T12:00:00Z'};

function load(path,deps,env={},rewrite=source=>source) {
  const exports={};
  const code=ts.transpileModule(rewrite(readFileSync(path,'utf8')),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  runInNewContext(code,{exports,URL,Request,Response,AbortSignal,Buffer,TextDecoder,process:{env},require:name=>{assert.ok(Object.hasOwn(deps,name),name);return deps[name]}});
  return exports;
}

class DisclosureFailure extends Error {}
const jsonResponse=(data,status=200)=>new Response(JSON.stringify(data),{status});

function protectedConnectionHarness({denied=false,foreign=false,member=false,revoked=false,status=200,data=[row],key='sb_secret_synthetic',network=false}={}) {
  const calls=[];let authorizations=0;
  const deps={
    'server-only':{},
    '@/lib/workspaceAuthorization':{requireAuthorizedWorkspace:async token=>{assert.equal(token,'synthetic-user-jwt');authorizations++;if(denied||(revoked&&authorizations>1))throw Error('unauthorized');return{user:{id:'owner'},workspace:{id:foreign?'other':workspace,owner_user_id:member?'different':'owner'}};}},
    '@/lib/supabase/config':{getSupabaseApiKeyHeaders:buildSupabaseApiKeyHeaders,getSupabaseRestUrl:table=>`https://stagingref.supabase.co/rest/v1/${table}`},
    '@/lib/dataDisclosurePagination':{DataDisclosureExportError:DisclosureFailure},
  };
  const run=load('src/lib/socialConnectionDisclosure.ts',deps,{SUPABASE_SERVICE_ROLE_KEY:key}).getSocialConnectionMetadataForDisclosure;
  const fetchImpl=async(url,options)=>{calls.push({url,options});if(network)throw Error('private backend text');return jsonResponse(data,status)};
  return{calls,run:()=>run(workspace,'synthetic-user-jwt',fetchImpl),authorizations:()=>authorizations};
}

test('protected provider metadata never exposes connection credentials',async()=>{
  for(const key of ['sb_secret_synthetic','eyJ.synthetic.service']) {
    const h=protectedConnectionHarness({key,data:[{...row,encrypted_token:'NEVER_EXPORT',refresh_token:'NEVER_EXPORT',revision:'internal'}]});
    const result=JSON.parse(JSON.stringify(await h.run()));
    assert.deepEqual(result,[row]);assert.equal(h.authorizations(),2);
    assert.equal(h.calls[0].url.searchParams.get('workspace_id'),`eq.${workspace}`);
    assert.equal(h.calls[0].options.redirect,'error');assert.equal(h.calls[0].options.cache,'no-store');
  }
});

test('protected provider metadata remains owner-only and fail-closed',async()=>{
  for(const options of [{denied:true},{foreign:true},{member:true},{key:''}]) {
    const h=protectedConnectionHarness(options);await assert.rejects(h.run());assert.equal(h.calls.length,0);
  }
  const revoked=protectedConnectionHarness({revoked:true});await assert.rejects(revoked.run());assert.equal(revoked.calls.length,1);
});

const expectedTables=[
  'profiles','workspace_members','workspaces','contacts','memories','followups','workspace_campaigns','workspace_campaign_recipients','conversations',
  'conversation_messages','conversation_summaries','contact_reply_targets','fan_analysis_reports',
  'contact_ai_profiles','workspace_voice_profiles','ai_usage_events','meta_webhook_events',
  'content_sources','content_metric_snapshots','communication_analysis_reports','workspace_analysis_settings','workspace_analysis_disabled_notices',
  'creators','creator_voice_profiles','creator_sales_playbooks','creator_commercial_events','creator_confirmed_chat_learning',
  'workspace_chat_admin_capabilities','chat_characters','chat_character_media','chat_character_media_policies','chat_character_media_folders','chat_character_fans','chat_character_current_facts','chat_character_conversations','chat_character_messages',
];

function collectorFixture(override=()=>undefined,token='synthetic-user-jwt',runtime='production',rewrite=undefined) {
  const calls=[];
  const config={SUPABASE_ACCESS_TOKEN_COOKIE:'cookie',getSupabaseHeaders:value=>({Authorization:`Bearer ${value}`}),getSupabaseRestUrl:table=>`https://synthetic.invalid/rest/v1/${table}`};
  const disclosure=load('src/lib/dataDisclosureMetaExport.ts',{
    'next/headers':{cookies:async()=>({get:()=>token?{value:token}:undefined})},
    '@/lib/supabase/config':config,
    '@/lib/dataDisclosurePagination':{DataDisclosureExportError:DisclosureFailure},
  },{FANMIND_RUNTIME_ENVIRONMENT:runtime},rewrite);
  const collector=disclosure.getWorkspaceMetaDataForDisclosure;
  const fetchImpl=async(url,options)=>{
    const table=url.pathname.split('/').at(-1);const offset=Number(url.searchParams.get('offset')||0);calls.push({table,offset,url,options});
    assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer synthetic-user-jwt');
    if(table==='profiles') {
      assert.equal(url.searchParams.get('id'),`eq.${userId}`);assert.equal(url.searchParams.get('workspace_id'),null);
    } else if(table==='workspace_members') {
      assert.equal(url.searchParams.get('workspace_id'),`eq.${workspace}`);assert.equal(url.searchParams.get('user_id'),`eq.${userId}`);
    } else if(table==='workspaces') {
      assert.equal(url.searchParams.get('id'),`eq.${workspace}`);assert.equal(url.searchParams.get('workspace_id'),null);
    } else assert.equal(url.searchParams.get('workspace_id'),`eq.${workspace}`);
    return (await override({table,offset,url,options,calls})) ?? jsonResponse([]);
  };
  return{calls,run:(id=workspace,uid=userId)=>collector(id,uid,fetchImpl),rolloutState:disclosure.CONFIRMED_CHAT_LEARNING_SCHEMA_STATE,isOptional:disclosure.isConfirmedChatLearningDisclosureOptional};
}

test('complete disclosure enumerates every browser-readable Production Creator data family',async()=>{
  const h=collectorFixture();const result=await h.run();
  assert.deepEqual(h.calls.map(x=>x.table).sort(),[...expectedTables].sort());assert.equal(result.length,expectedTables.length);
  assert.equal(h.calls.find(x=>x.table==='conversation_messages').url.searchParams.get('source_platform'),null,'all channels must be exported');
  assert.equal(h.calls.find(x=>x.table==='creator_confirmed_chat_learning').url.searchParams.get('order'),'generated_at.asc,proposal_id.asc');
  assert.ok(!h.calls.some(x=>x.table==='workspace_ai_prompt_settings'),'a table absent from current Production must not be invented as stored data');
});

test('switched-off analysis notices are exported in full, optional until installed and labelled',async()=>{
  const table='workspace_analysis_disabled_notices';
  const row={id:'notice-1',workspace_id:workspace,disabled_at:'2026-12-31T10:00:00Z'};
  const installed=collectorFixture(x=>x.table===table?jsonResponse([row]):undefined);
  const data=(await installed.run()).find(x=>x.key==='analysis_disabled_notices');
  assert.deepEqual(JSON.parse(JSON.stringify(data.rows)),[row]);
  assert.equal(installed.calls.find(x=>x.table===table).url.searchParams.get('order'),'disabled_at.asc,id.asc');

  const missing=collectorFixture(x=>x.table===table?jsonResponse({code:'PGRST205'},404):undefined);
  assert.equal((await missing.run()).find(x=>x.key==='analysis_disabled_notices').rows.length,0);
  const denied=collectorFixture(x=>x.table===table?jsonResponse({code:'42501'},403):undefined);
  await assert.rejects(denied.run(),DisclosureFailure);
  const foreign=collectorFixture(x=>x.table===table?jsonResponse([{...row,workspace_id:'foreign-workspace'}]):undefined);
  await assert.rejects(foreign.run(),DisclosureFailure);

  for(const [lang,label] of [['de',/Hinweise auf abgeschaltete Analysen/],['en',/Notices about switched-off analyses/]]) {
    const h=routeFixture({datasets:[{key:'analysis_disabled_notices',rows:[row]}]});
    assert.equal((await h.run(lang)).status,200);
    const lines=h.lines().join('\n');assert.match(lines,label);assert.match(lines,/2026-12-31T10:00:00Z/);
  }
});

test('confirmed-chat learning is optional while every runtime is preinstall and mandatory once Staging is installed',async()=>{
  const missingResponse=({table})=>table==='creator_confirmed_chat_learning'?jsonResponse({code:'PGRST205'},404):undefined;
  const staging=collectorFixture(missingResponse,'synthetic-user-jwt','staging');
  assert.equal(staging.rolloutState,'preinstall');assert.equal(staging.isOptional('preinstall'),true);assert.equal(staging.isOptional('installed'),false);
  assert.equal((await staging.run()).find(x=>x.key==='creator_confirmed_chat_learning').rows.length,0);

  // The later switch back to "installed" must again reject a missing table.
  const switched=collectorFixture(missingResponse,'synthetic-user-jwt','staging',source=>{
    const next=source.replace(/(STAGING_SCHEMA_STATE: ConfirmedChatLearningSchemaState =\s*)"preinstall"/u,'$1"installed"');
    assert.notEqual(next,source);return next;
  });
  assert.equal(switched.rolloutState,'installed');
  await assert.rejects(switched.run(),DisclosureFailure);

  // While preinstall, an existing table is still exported and other errors abort.
  const learning={proposal_id:'proposal-1',workspace_id:workspace};
  const present=collectorFixture(({table})=>table==='creator_confirmed_chat_learning'?jsonResponse([learning]):undefined,'synthetic-user-jwt','staging');
  assert.deepEqual(JSON.parse(JSON.stringify((await present.run()).find(x=>x.key==='creator_confirmed_chat_learning').rows)),[learning]);
  for(const answer of [()=>jsonResponse({code:'42501'},403),()=>jsonResponse({code:'XX000'},500),()=>{throw new Error('network')},()=>jsonResponse([{...learning,workspace_id:'foreign-workspace'}])]) {
    const failing=collectorFixture(({table})=>table==='creator_confirmed_chat_learning'?answer():undefined,'synthetic-user-jwt','staging');
    await assert.rejects(failing.run(),DisclosureFailure);
  }

  const production=collectorFixture(missingResponse,'synthetic-user-jwt','production');
  assert.equal(production.rolloutState,'preinstall');
  const datasets=await production.run();assert.equal(datasets.find(x=>x.key==='creator_confirmed_chat_learning').rows.length,0);

  const unknown=collectorFixture(missingResponse,'synthetic-user-jwt','unknown');
  assert.equal(unknown.rolloutState,'preinstall');

  const denied=collectorFixture(({table})=>table==='creator_confirmed_chat_learning'?jsonResponse({code:'42501'},403):undefined,'synthetic-user-jwt','production');
  await assert.rejects(denied.run(),DisclosureFailure);
});

test('profile, membership, workspace and social rows remain Creator-bound and credentials are stripped',async()=>{
  const h=collectorFixture(({table})=>{
    if(table==='profiles') return jsonResponse([{id:userId,email,display_name:'Creator',phone:'+43 1 234'}]);
    if(table==='workspace_members') return jsonResponse([{id:'membership-1',workspace_id:workspace,user_id:userId,role:'owner',created_at:'2026-09-01T00:00:00Z'}]);
    if(table==='workspaces') return jsonResponse([{id:workspace,name:'Creator workspace',billing_status:'active',stripe_customer_id:'cus_secret',api_key:'NEVER'}]);
    if(table==='social_connections') return jsonResponse([{id:'connection-1',workspace_id:workspace,platform:'instagram',page_name:'Creator page',page_access_token_encrypted:'NEVER',token_last_four:'1234',refresh_token:'NEVER'}]);
  });
  const result=await h.run();assert.equal(result.find(x=>x.key==='profile_record').rows[0].phone,'+43 1 234');assert.equal(result.find(x=>x.key==='membership_record').rows[0].role,'owner');
  const ws=result.find(x=>x.key==='workspace_record').rows[0];assert.equal(ws.name,'Creator workspace');assert.equal(ws.billing_status,'active');assert.equal(ws.stripe_customer_id,undefined);assert.equal(ws.api_key,undefined);
});

test('safe current and future CRM fields are preserved instead of narrow projections',async()=>{
  const h=collectorFixture(({table})=>table==='memories'?jsonResponse([{id:'memory-1',workspace_id:workspace,content:'PRESERVE_MEMORY',future_safe_field:'PRESERVE_FUTURE'}]):undefined);
  const data=(await h.run()).find(x=>x.key==='memories').rows[0];assert.equal(data.content,'PRESERVE_MEMORY');assert.equal(data.future_safe_field,'PRESERVE_FUTURE');assert.equal(h.calls.find(x=>x.table==='memories').url.searchParams.get('select'),'*');
});

test('foreign identity/workspace rows and failed active reads abort the complete export',async()=>{
  const foreignCases=[
    ['profiles',()=>jsonResponse([{id:'foreign-user'}])],
    ['workspace_members',()=>jsonResponse([{id:'membership-1',workspace_id:workspace,user_id:'foreign-user'}])],
    ['workspaces',()=>jsonResponse([{id:'foreign-workspace'}])],
    ['memories',()=>jsonResponse([{id:'memory-1',workspace_id:'foreign-workspace'}])],
    ['chat_character_media',()=>jsonResponse([{id:'media-1',workspace_id:'foreign-workspace'}])],
    ['chat_character_media_policies',()=>jsonResponse([{character_id:'character-1',workspace_id:'foreign-workspace'}])],
    ['chat_character_media_folders',()=>jsonResponse([{id:'folder-1',character_id:'character-1',workspace_id:'foreign-workspace'}])],
  ];
  for(const [target,response] of foreignCases) await assert.rejects(collectorFixture(({table})=>table===target?response():undefined).run(),DisclosureFailure);
  for(const response of [()=>jsonResponse({code:'PGRST205'},404),()=>jsonResponse({code:'42501'},403),()=>new Response('invalid-json',{status:200}),()=>jsonResponse({}),()=>{throw Error('PRIVATE_NETWORK_DETAIL')}]) {
    await assert.rejects(collectorFixture(({table})=>table==='memories'?response():undefined).run(),DisclosureFailure);
  }
});

test('pagination preserves every active record and later-page failure aborts instead of truncating',async()=>{
  const rows=Array.from({length:501},(_,index)=>({id:`memory-${index}`,workspace_id:workspace,content:`PRESERVE-${index}`}));
  const h=collectorFixture(({table,offset})=>table==='memories'?jsonResponse(rows.slice(offset,offset+500)):undefined);const data=(await h.run()).find(x=>x.key==='memories');assert.equal(data.rows.length,501);assert.equal(data.rows[500].content,'PRESERVE-500');
  await assert.rejects(collectorFixture(({table,offset})=>table==='memories'?(offset?jsonResponse({code:'PGRST002'},500):jsonResponse(rows.slice(0,500))):undefined).run(),DisclosureFailure);
});

test('missing session, workspace or user identity never reaches browser-readable endpoints',async()=>{
  for(const [id,uid,token] of [[workspace,userId,''],['',userId,'synthetic-user-jwt'],[workspace,'','synthetic-user-jwt']]) {
    const h=collectorFixture(undefined,token);await assert.rejects(h.run(id,uid),DisclosureFailure);assert.equal(h.calls.length,0);
  }
});

function privateFixture({member=false,foreign=false,key='sb_secret_synthetic',override=()=>undefined,runtime='production',persistent=false}={}) {
  const calls=[];let auths=0;
  const config={SUPABASE_ACCESS_TOKEN_COOKIE:'cookie',getSupabaseApiKeyHeaders:buildSupabaseApiKeyHeaders,getSupabaseRestUrl:table=>`https://synthetic.invalid/rest/v1/${table}`};
  const policy=load('src/lib/supportAIConsentPolicy.ts',{}, {FANMIND_RUNTIME_ENVIRONMENT:runtime,FANMIND_SUPPORT_PERSISTENT_CONSENT_VERSION:persistent?'support-ai-20261114-v1':''});
  const continuity=load('src/lib/supportContinuityServer.ts',{'server-only':{},'./supportCentrePolicy':{isSupportUuid:v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v)},'node:crypto':{},'@/lib/supabase/server':{},'./supportCentreServer':{},'./capacityBillingTarget.mjs':{}});
  const run=load('src/lib/dataDisclosurePrivateExport.ts',{
    '@/lib/supportPrivacy.mjs':{collectSupportExport},
    '@/lib/supportContinuityServer':continuity,
    '@/lib/supportAIConsentPolicy':policy,
    'server-only':{},
    '@/lib/socialConnectionDisclosure':load('src/lib/socialConnectionDisclosure.ts',{
      'server-only':{},
      '@/lib/workspaceAuthorization':{requireAuthorizedWorkspace:async token=>{assert.equal(token,'synthetic-user-jwt');auths++;return{user:{id:userId},workspace:{id:workspace,owner_user_id:userId}};}},
      '@/lib/supabase/config':config,
      '@/lib/dataDisclosurePagination':{DataDisclosureExportError:DisclosureFailure},
    },{SUPABASE_SERVICE_ROLE_KEY:key}),
    '@/lib/socialSignInAttemptDisclosure':load('src/lib/socialSignInAttemptDisclosure.ts',{
      'server-only':{},
      '@/lib/workspaceAuthorization':{requireAuthorizedWorkspace:async token=>{assert.equal(token,'synthetic-user-jwt');auths++;return{user:{id:userId},workspace:{id:workspace,owner_user_id:userId}};}},
      '@/lib/supabase/config':config,
      '@/lib/dataDisclosurePagination':{DataDisclosureExportError:DisclosureFailure},
    },{SUPABASE_SERVICE_ROLE_KEY:key}),
    'next/headers':{cookies:async()=>({get:()=>({value:'synthetic-user-jwt'})})},
    '@/lib/supabase/config':config,
    '@/lib/workspaceAuthorization':{requireAuthorizedWorkspace:async token=>{assert.equal(token,'synthetic-user-jwt');auths++;return{user:{id:foreign?'foreign':userId},workspace:{id:workspace,owner_user_id:member?'different':userId}};}},
    '@/lib/dataDisclosurePagination':{DataDisclosureExportError:DisclosureFailure},
  },{SUPABASE_SERVICE_ROLE_KEY:key,FANMIND_RUNTIME_ENVIRONMENT:runtime}).getPrivateAccountDataForDisclosure;
  const fetchImpl=async(url,options)=>{
    const table=url.pathname.split('/').at(-1);const offset=Number(url.searchParams.get('offset')||0);calls.push({table,offset,url,options});assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');
    if(table==='support_chat_read'||table==='support_chat_page') {
      const body=JSON.parse(options.body);assert.equal(body.p_actor,userId);assert.equal(body.p_workspace,workspace);
      return (await override({table,url,offset,body})) ?? jsonResponse([]);
    }
    if(table==='support_ai_consent_state') {
      assert.equal(JSON.parse(options.body).p_actor,userId);
      return (await override({table,url,offset})) ?? jsonResponse({granted:false,revision:2,version:'support-ai-20261114-v1',grantedAt:'2026-11-14T14:40:50Z',revokedAt:'2026-11-14T14:44:08Z'});
    }
    if(table==='social_connections') return (await override({table,url,offset})) ?? jsonResponse([{id:'c1',workspace_id:workspace,page_name:'Own page',page_access_token_encrypted:'NEVER_EXPORT',token_last_four:'NEVER_EXPORT',unexpected:'NEVER_EXPORT'}]);
    if(table==='pilot_inquiries') return (await override({table,url,offset})) ?? jsonResponse([{id:'p1',email,name:'Old inquiry',message:'Hello'}]);
    if(table==='referral_program_members') return (await override({table,url,offset})) ?? jsonResponse([{id:'rm1',workspace_id:workspace,user_id:userId,referral_code:'OWNCODE',eligible:true,status:'active'}]);
    if(table==='referrals') {
      const given=url.searchParams.get('referrer_workspace_id')!==null;
      return (await override({table,url,offset,given})) ?? (given
        ? jsonResponse([{id:'r1',referrer_workspace_id:workspace,referrer_user_id:userId,referred_workspace_id:'other-workspace',referred_user_id:'other-user',referral_code:'OWNCODE',status:'active'}])
        : jsonResponse([{id:'r2',referrer_workspace_id:'other-workspace',referrer_user_id:'other-user',referred_workspace_id:workspace,referred_user_id:userId,referral_code:'OTHER',status:'active'}]));
    }
    if(table==='referral_discount_snapshots') return (await override({table,url,offset})) ?? jsonResponse([{id:'rd1',workspace_id:workspace,discount_percent:5}]);
    if(table==='account_deletion_requests') return (await override({table,url,offset})) ?? jsonResponse([{id:'d1',workspace_id:workspace,user_id:userId,notification_email:email,status:'pending'}]);
    return (await override({table,url,offset})) ?? jsonResponse([]);
  };
  return{calls,auths:()=>auths,run:()=>run(workspace,userId,email,fetchImpl)};
}

test('owner-only service data includes own inquiry/referral/deletion records but strips counterparty identifiers',async()=>{
  const h=privateFixture();const result=await h.run();assert.equal(h.auths(),6);
  assert.deepEqual(h.calls.map(x=>x.table).sort(),['social_connections','social_provider_connections','social_provider_oauth_attempts','support_chat_read','support_ai_consent_state','account_deletion_requests','pilot_inquiries','referral_discount_snapshots','referral_program_members','referrals','referrals'].sort());
  const given=result.find(x=>x.key==='referrals_given').rows[0];const received=result.find(x=>x.key==='referrals_received').rows[0];
  assert.equal(given.relationship_role,'referrer');assert.equal(received.relationship_role,'referred');
  for(const item of [given,received]) {
    assert.equal(item.referrer_user_id,undefined);assert.equal(item.referred_user_id,undefined);assert.equal(item.referrer_workspace_id,undefined);assert.equal(item.referred_workspace_id,undefined);
  }
  assert.equal(result.find(x=>x.key==='pilot_inquiries').rows[0].email,email);
  assert.equal(result.find(x=>x.key==='account_deletion_requests').rows[0].notification_email,email);
});

test('private service reader rejects member/foreign identity, missing service key and out-of-scope rows',async()=>{
  for(const options of [{member:true},{foreign:true},{key:''}]) {const h=privateFixture(options);await assert.rejects(h.run(),DisclosureFailure);assert.equal(h.calls.length,0)}
  const foreignRow=privateFixture({override:({table})=>table==='referral_discount_snapshots'?jsonResponse([{id:'x',workspace_id:'foreign'}]):undefined});
  await assert.rejects(foreignRow.run(),DisclosureFailure);
});

function routeFixture({datasets=[],privateDatasets=[],failAt,authReadError=false,anonymous=false,noWorkspace=false,member=false,knownFailure=false}={}) {
  let input,pdfCalls=0,collectorArgs,privateArgs;
  const maybeFail=stage=>{if(failAt===stage)throw(knownFailure?new DisclosureFailure('PRIVATE_RAW_ERROR content_sources <script>'):Error('PRIVATE_RAW_ERROR font token'));};
  class TestNextResponse extends Response {static redirect(url){return new TestNextResponse(null,{status:307,headers:{Location:String(url)}})}}
  const pdf=load('src/lib/dataDisclosurePdf.ts',{'pdfnative':{}});
  const route=load('src/app/settings/profile/data-export/route.ts',{
    'next/server':{NextResponse:TestNextResponse},
    '@/lib/dashboardFeatures':{getCustomerOptionLabel:()=> 'Existing plan'},
    '@/lib/dataDisclosureExport':{DataDisclosureExportError:DisclosureFailure,getAllWorkspaceContactsForDisclosure:async()=>{maybeFail('contacts');return[{display_name:'Synthetic contact',summary:'PRESERVE_CONTACT'}]}},
    '@/lib/dataDisclosureMetaExport':{getWorkspaceMetaDataForDisclosure:async(...args)=>{collectorArgs=args;maybeFail('datasets');return datasets;}},
    '@/lib/dataDisclosurePrivateExport':{getPrivateAccountDataForDisclosure:async(...args)=>{privateArgs=args;maybeFail('private');return privateDatasets;}},
    '@/lib/dataDisclosureAuthProjection':{projectAuthAccountForDisclosure:()=>({created_at:'2026-01-01T00:00:00Z',providers:['email'],identities:[]})},
    '@/lib/supabase/server':{
      getSupabaseServerUser:async()=>{maybeFail('auth');return{data:{user:anonymous?null:{id:userId,email,user_metadata:{display_name:'Synthetic Creator',phone:'+43 1 234',role_audience:'Creator',preferred_plan:'starter',provider_token:'NEVER_EXPORT_PROVIDER',nested:{refresh_token:'NEVER_EXPORT_REFRESH',safe:'PRESERVE_SAFE'}}}},error:authReadError?{message:'PRIVATE_AUTH_ERROR'}:null}},
      getUserWorkspaceDashboard:async()=>{maybeFail('workspace');return{workspace:noWorkspace?null:{id:workspace,name:'Synthetic workspace',owner_user_id:member?'different':userId,role:member?'member':'owner',plan_id:'starter',commercial_option:'starter_no_setup_commitment',setup_fee_cents:0,monthly_fee_cents:31200,commitment_months:12}}},
    },
    '@/lib/dataDisclosurePdf':{createDataDisclosurePdf:async value=>{input=value;pdfCalls++;maybeFail('pdf');return Buffer.from('%PDF-1.7\nSYNTHETIC_TRANSPORT_ONLY')}},
  });
  return{run:(lang='de')=>route.GET(new Request(`https://fanmind.invalid/settings/profile/data-export?lang=${lang}`)),input:()=>input,pdfCalls:()=>pdfCalls,collectorArgs:()=>collectorArgs,privateArgs:()=>privateArgs,lines:()=>pdf.buildDataDisclosurePdfLines(input)};
}

test('successful disclosure binds both readers to the signed-in Creator and is explicitly complete',async()=>{
  const datasets=[{key:'profile_record',rows:[{id:userId,display_name:'Synthetic Creator'}]},{key:'membership_record',rows:[{id:'membership-1',workspace_id:workspace,user_id:userId,role:'owner'}]},{key:'workspace_record',rows:[{id:workspace,name:'Synthetic workspace',billing_status:'active'}]},{key:'memories',rows:[{id:'m1',workspace_id:workspace,content:'PRESERVE_MEMORY'}]},{key:'messages',rows:[{id:'msg1',workspace_id:workspace,source_platform:'x',content:'PRESERVE_X_MESSAGE'}]},{key:'creator_confirmed_chat_learning',rows:[{proposal_id:'p1',workspace_id:workspace,proposed_text:'PRESERVE_CONFIRMED_CHAT'}]}];
  const privateDatasets=[{key:'support_conversations',rows:[{question:'OWN_SUPPORT_QUESTION',answer:'OWN_SUPPORT_ANSWER'}]},{key:'support_ai_consent',rows:[{granted:false,revision:2,version:'support-ai-20261114-v1',grantedAt:'2026-11-14T14:40:50Z',revokedAt:'2026-11-14T14:44:08Z'}]},{key:'referral_membership',rows:[{workspace_id:workspace,user_id:userId,referral_code:'OWNCODE'}]}];
  const h=routeFixture({datasets,privateDatasets});const response=await h.run('de');
  assert.deepEqual(h.collectorArgs(),[workspace,userId]);assert.deepEqual(h.privateArgs(),[workspace,userId,email]);
  assert.equal(response.status,200);assert.equal(response.headers.get('X-FanMind-Disclosure-Status'),'complete');assert.match(response.headers.get('Content-Disposition'),/fanmind-datenauskunft\.pdf/);assert.doesNotMatch(response.headers.get('Content-Disposition'),/teilweise|partial/i);
  const lines=h.lines().join('\n');assert.match(lines,/Kontoprofil und gespeicherte Präferenzen/);assert.match(lines,/phone: \+43 1 234/);assert.match(lines,/PRESERVE_SAFE/);assert.match(lines,/Gespeichertes Nutzerprofil/);assert.match(lines,/PRESERVE_MEMORY/);assert.match(lines,/PRESERVE_X_MESSAGE/);assert.match(lines,/Bestätigte Chat-Lernevidenz/);assert.match(lines,/PRESERVE_CONFIRMED_CHAT/);assert.match(lines,/OWNCODE/);assert.match(lines,/OWN_SUPPORT_QUESTION/);assert.match(lines,/OWN_SUPPORT_ANSWER/);assert.match(lines,/support-ai-20261114-v1/);assert.match(lines,/revokedAt: 2026-11-14T14:44:08Z/);assert.doesNotMatch(lines,/NEVER_EXPORT|provider_token|refresh_token|Vollständigkeit nicht bestätigt|Teilauskunft/);
});

test('workspace members cannot export the Creator Workspace disclosure',async()=>{
  const h=routeFixture({member:true});const response=await h.run();assert.equal(response.status,403);assert.equal(h.pdfCalls(),0);assert.equal(h.collectorArgs(),undefined);assert.equal(h.privateArgs(),undefined);
});

test('an Auth read error cannot produce a PDF marked complete',async()=>{
  const h=routeFixture({authReadError:true});const response=await h.run();const html=await response.text();
  assert.equal(response.status,500);assert.equal(response.headers.get('X-FanMind-Disclosure-Status'),null);assert.equal(h.pdfCalls(),0);assert.doesNotMatch(html,/PRIVATE_AUTH_ERROR/u);
});

for(const locale of ['de','en']) for(const stage of ['auth','workspace','contacts','datasets','private','pdf']) {
  test(`${locale} ${stage} failure renders a safe actionable page and never returns an incomplete PDF`,async()=>{
    const h=routeFixture({failAt:stage,knownFailure:stage==='datasets'||stage==='private'});const response=await h.run(locale);const html=await response.text();
    assert.equal(response.status,(stage==='datasets'||stage==='private')?409:500);assert.equal(response.headers.get('Content-Type'),'text/html; charset=utf-8');assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');assert.match(response.headers.get('Content-Security-Policy'),/default-src 'none'/);
    assert.match(html,new RegExp(`<html lang="${locale}">`));assert.match(html,locale==='en'?/Try again/:/Erneut versuchen/);assert.match(html,locale==='en'?/complete data disclosure/i:/vollständige Datenauskunft/i);assert.doesNotMatch(html,/PRIVATE_RAW_ERROR|content_sources|<script|owner@example|SYNTHETIC_TRANSPORT/iu);assert.equal(h.pdfCalls(),stage==='pdf'?1:0);
  });
}

test('missing workspace is helpful and anonymous access still redirects to login',async()=>{
  const h=routeFixture({noWorkspace:true});const response=await h.run();assert.equal(response.status,404);assert.match(await response.text(),/Zurück zum Profil/);assert.equal(h.pdfCalls(),0);
  const anonymous=routeFixture({anonymous:true});const redirect=await anonymous.run();assert.equal(redirect.status,307);assert.equal(redirect.headers.get('Location'),'/login');assert.equal(redirect.headers.get('Cache-Control'),'private, no-store');assert.equal(anonymous.pdfCalls(),0);
});

test('untrusted locale is never reflected in error HTML or retry links',async()=>{
  for(const tag of ['script','SCRIPT','ScRiPt']) {const h=routeFixture({failAt:'datasets'});const response=await h.run(encodeURIComponent(`en"><${tag}>ATTACK</${tag}>`));const html=await response.text();assert.match(html,/<html lang="de">/);assert.doesNotMatch(html,/ATTACK|<script/iu)}
});

for(const locale of ['de','en']) {
  test(`real PDF ${locale} preserves complete Creator data across pages without a partial marker`,async()=>{
    const {mkdtemp,writeFile,rm}=await import('node:fs/promises');const {join}=await import('node:path');const {pathToFileURL}=await import('node:url');const {extractText,initNodeDecompression_parser}=await import('pdfnative');await initNodeDecompression_parser();
    const temp=await mkdtemp(join(process.cwd(),'.disclosure-1129-'));
    try {
      const output=ts.transpileModule(readFileSync('src/lib/dataDisclosurePdf.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;const file=join(temp,'pdf.mjs');await writeFile(file,output);const engine=await import(pathToFileURL(file).href);
      const h=routeFixture({datasets:[{key:'profile_record',rows:[{id:userId,display_name:'Synthetic Creator'}]},{key:'memories',rows:[{workspace_id:workspace,id:'memory-1',content:'PRESERVE_MEMORY'}]},{key:'messages',rows:[{workspace_id:workspace,id:'msg-1',content:'PRESERVE_MESSAGE'}]}],privateDatasets:[{key:'referral_membership',rows:[{workspace_id:workspace,user_id:userId,referral_code:'OWNCODE'}]}]});
      await h.run(locale);const input=h.input();input.contacts=Array.from({length:60},(_,i)=>({displayName:`Synthetic contact ${i+1}`,summary:`PRESERVED-${i+1}`}));const pdf=await engine.createDataDisclosurePdf(input);assert.equal(Buffer.from(pdf).subarray(0,5).toString(),'%PDF-');
      const pages=extractText(pdf),text=pages.map(p=>p.text).join('\n');assert.match(text,/PRESERVED-60/);assert.match(text,/PRESERVE_MEMORY/);assert.match(text,/PRESERVE_MESSAGE/);assert.match(text,/OWNCODE/);assert.doesNotMatch(text,/Completeness not confirmed|Vollständigkeit nicht bestätigt|Partial export|Teilauskunft/);assert.ok(pages.length>1);
    } finally {await rm(temp,{recursive:true,force:true})}
  });
}


test('private Character media disclosure handles absent preinstall tables and rejects denied reads',async()=>{
 for(const table of ['chat_character_media','chat_character_media_policies','chat_character_media_folders']){
  const missing=collectorFixture(({table:current})=>current===table?jsonResponse({code:'PGRST205'},404):undefined);
  const data=await missing.run();const rows=data.find(item=>item.key===table).rows;assert.ok(Array.isArray(rows));assert.equal(rows.length,0);
  const denied=collectorFixture(({table:current})=>current===table?jsonResponse({code:'42501'},403):undefined);
  await assert.rejects(denied.run(),DisclosureFailure);
 }
});


test('central private collector exports own Support pages and consent even when Help activation is off',async()=>{
  const turn=i=>({request_id:`10000000-0000-4000-8000-${String(i).padStart(12,'0')}`,question:`Own question ${i}`,answer:'Own answer',context:'support',unanswered:false,created_at:'2026-11-14T10:00:00Z',secret:'NEVER_EXPORT'});
  const h=privateFixture({override:({table})=>table==='support_chat_read'?jsonResponse(Array.from({length:100},(_,i)=>turn(101-i))):table==='support_chat_page'?jsonResponse([turn(1)]):undefined});
  const result=await h.run();const turns=result.find(d=>d.key==='support_conversations').rows;
  assert.equal(turns.length,101);assert.equal(turns[0].question,'Own question 1');
  const consent=result.find(d=>d.key==='support_ai_consent').rows[0];assert.equal(consent.granted,false);assert.equal(consent.revision,2);assert.equal(consent.version,'support-ai-20261114-v1');assert.equal(consent.revokedAt,'2026-11-14T14:44:08Z');assert.equal(consent.persistent_activation,false);
  const social=result.find(d=>d.key==='connections').rows[0];assert.equal(social.page_name,'Own page');assert.doesNotMatch(JSON.stringify(result),/NEVER_EXPORT/);
  const query=h.calls.find(c=>c.table==='social_connections').url.searchParams;assert.notEqual(query.get('select'),'*');assert.doesNotMatch(query.get('select'),/page_access_token_encrypted|token_last_four/);
});

test('support read failures, malformed consent, partial installation and foreign connection rows fail closed',async()=>{
  for(const override of [
    ({table})=>table==='support_chat_read'?jsonResponse({error:'private'},503):undefined,
    ({table})=>table==='support_ai_consent_state'?jsonResponse(null):undefined,
    ({table})=>table==='support_ai_consent_state'?jsonResponse({granted:true}):undefined,
    ({table})=>table==='social_connections'?jsonResponse([{workspace_id:'foreign'}]):undefined,
  ]) await assert.rejects(privateFixture({override}).run());
});

const missingFunctionBody=(name='support_ai_consent_state')=>({code:'PGRST202',details:null,hint:null,message:`Could not find the function public.${name}(p_actor, p_version) in the schema cache`});
const consentResponse=make=>({table})=>table==='support_ai_consent_state'?make():undefined;
const consentMissing=consentResponse(()=>jsonResponse(missingFunctionBody(),404));

test('an absent consent function completes the export and states that consent cannot be recorded',async()=>{
  for(const runtime of ['production','development','unknown']) {
    const h=privateFixture({runtime,override:consentMissing});const result=await h.run();
    assert.equal(h.auths(),6);
    assert.deepEqual(JSON.parse(JSON.stringify(result.find(d=>d.key==='support_ai_consent'))),{key:'support_ai_consent',rows:[],recordingUnavailable:true});
    assert.ok(result.some(d=>d.key==='support_conversations'));assert.ok(result.some(d=>d.key==='account_deletion_requests'));
  }
});

test('a hint naming another function still counts as an absent consent function',async()=>{
  for(const other of ['support_chat_privacy_state','support_ai_consent_state_v2']) {
    const hint=`Perhaps you meant to call the function public.${other}(p_actor, p_workspace)`;
    const result=await privateFixture({override:consentResponse(()=>jsonResponse({...missingFunctionBody(),hint},404))}).run();
    assert.equal(result.find(d=>d.key==='support_ai_consent').recordingUnavailable,true);
  }
});

test('an absent consent function stays an error while persistent consent is enabled',async()=>{
  for(const flags of [{runtime:'staging'},{persistent:true}]) {
    await assert.rejects(privateFixture({...flags,override:consentMissing}).run(),DisclosureFailure);
  }
});

test('every other consent function failure still aborts the export',async()=>{
  for(const make of [
    ()=>jsonResponse(missingFunctionBody('support_ai_consent_decide'),404),
    ()=>jsonResponse(missingFunctionBody('support_ai_consent_state_v2'),404),
    ()=>jsonResponse({code:'PGRST202'},404),
    ()=>jsonResponse({...missingFunctionBody(),hint:'Perhaps you meant to call the function public.support_ai_consent_state(p_actor)'},404),
    ()=>jsonResponse({...missingFunctionBody(),hint:undefined},404),
    ()=>jsonResponse({...missingFunctionBody(),code:'PGRST205'},404),
    ()=>jsonResponse(missingFunctionBody(),400),
    ()=>jsonResponse(missingFunctionBody(),401),
    ()=>jsonResponse(missingFunctionBody(),403),
    ()=>jsonResponse(missingFunctionBody(),500),
    ()=>new Response('not found',{status:404}),
    ()=>jsonResponse(null,404),
    ()=>new Response('invalid-json',{status:200}),
    ()=>jsonResponse(missingFunctionBody(),200),
    ()=>{throw new DOMException('timed out','TimeoutError')},
  ]) await assert.rejects(privateFixture({override:consentResponse(make)}).run());
});

test('an absent Support conversation function is never tolerated',async()=>{
  const override=({table})=>table==='support_chat_read'?jsonResponse(missingFunctionBody('support_chat_read'),404):undefined;
  await assert.rejects(privateFixture({override}).run(),DisclosureFailure);
  const consentNamed=({table})=>table==='support_chat_read'?jsonResponse(missingFunctionBody(),404):undefined;
  await assert.rejects(privateFixture({override:consentNamed}).run(),DisclosureFailure);
});


test('audited Production content preinstall permits only a missing-table response, not a partial active export',async()=>{
 const missing=({table})=>table==='content_sources'?jsonResponse({code:'PGRST205'},404):undefined;
 const datasets=await collectorFixture(missing,'synthetic-user-jwt','production').run();
 assert.equal(datasets.find(d=>d.key==='content_sources').rows.length,0);
 const route=routeFixture({datasets});const response=await route.run();
 assert.equal(response.status,200);assert.equal(response.headers.get('Content-Type'),'application/pdf');assert.equal(response.headers.get('X-FanMind-Disclosure-Status'),'complete');
 for(const runtime of ['staging','unknown','development'])await assert.rejects(collectorFixture(missing,'synthetic-user-jwt',runtime).run(),DisclosureFailure);
 for(const make of [()=>new Response('missing',{status:404}),()=>jsonResponse({code:'PGRST204',message:'Could not find column in schema cache'},400),()=>jsonResponse({code:'42501'},403),()=>jsonResponse({},401),()=>jsonResponse({code:'PGRST205'},500),()=>{throw Error('PRIVATE_NETWORK_DETAIL')}]){
  await assert.rejects(collectorFixture(({table})=>table==='content_sources'?make():undefined).run(),DisclosureFailure);
 }
 const stored=[{id:'content-1',workspace_id:workspace,body:'PRESERVE_INSTALLED_DATA'}];
 const data=await collectorFixture(({table})=>table==='content_sources'?jsonResponse(stored):undefined).run();assert.equal(data.find(d=>d.key==='content_sources').rows[0].body,'PRESERVE_INSTALLED_DATA');
});
test('a missing optional table is recognised from PostgREST 12 and 13, never another error',async()=>{
 const table='content_metric_snapshots';
 const only=make=>collectorFixture(x=>x.table===table?make():undefined);
 const undefinedTable=name=>({code:'42P01',details:null,hint:null,message:`relation "${name}" does not exist`});
 for(const body of [{code:'PGRST205'},undefinedTable(`public.${table}`),undefinedTable(table)]){
  const datasets=await only(()=>jsonResponse(body,404)).run();
  assert.equal(datasets.find(d=>d.key==='content_metrics').rows.length,0);
 }
 for(const make of [
  ()=>jsonResponse(undefinedTable('public.another_table'),404),
  ()=>jsonResponse({code:'42P01'},404),
  ()=>jsonResponse(undefinedTable(`public.${table}`),400),
  ()=>jsonResponse({...undefinedTable(`public.${table}`),code:'42501'},404),
 ])await assert.rejects(only(make).run(),DisclosureFailure);
 // Required tables stay required with either answer.
 await assert.rejects(collectorFixture(x=>x.table==='contacts'?jsonResponse(undefinedTable('public.contacts'),404):undefined).run(),DisclosureFailure);
});
test('an optional dataset never discards an earlier page or masks generic schema and permission errors',async()=>{
 const rows=Array.from({length:500},(_,i)=>({id:'metric-'+i,workspace_id:workspace}));
 await assert.rejects(collectorFixture(({table,offset})=>table==='content_metric_snapshots'?(offset?jsonResponse({code:'PGRST205'},404):jsonResponse(rows)):undefined).run(),DisclosureFailure);
 for(const make of [()=>new Response('not found',{status:404}),()=>jsonResponse({code:'PGRST204',message:'schema cache column missing'},400),()=>jsonResponse({code:'42501',message:'does not exist'},403)])await assert.rejects(collectorFixture(({table})=>table==='content_metric_snapshots'?make():undefined).run(),DisclosureFailure);
});
test('workspace disclosure excludes operator-only notes and provider references alongside credentials',async()=>{
 const rows=await collectorFixture(({table})=>table==='workspaces'?jsonResponse([{id:workspace,name:'OWN_WORKSPACE',billing_status:'active',billing_admin_note:'PRIVATE_ADMIN',billing_note:'PRIVATE_ADMIN',test_access_flags:{private:'PRIVATE_ADMIN'},last_invoice_id:'PRIVATE_PROVIDER',api_key:'PRIVATE_KEY'}]):undefined).run();
 const row=rows.find(d=>d.key==='workspace_record').rows[0];assert.equal(row.name,'OWN_WORKSPACE');assert.equal(row.billing_status,'active');assert.doesNotMatch(JSON.stringify(row),/PRIVATE_ADMIN|PRIVATE_PROVIDER|PRIVATE_KEY/);
});

for(const [locale,label,note] of [
  ['de','Gespeicherte Datensätze','In dieser Umgebung können keine Einwilligungsnachweise gespeichert werden.'],
  ['en','Stored records','Consent records cannot be stored in this environment.'],
]) test(`${locale} PDF counts no consent record without storage and prints only the localized note`,async()=>{
  const privateDatasets=await privateFixture({override:consentMissing}).run();
  const h=routeFixture({privateDatasets:privateDatasets.filter(d=>d.key==='support_ai_consent')});
  assert.equal((await h.run(locale)).status,200);
  const section=h.input().storedDataSections.at(-1);
  assert.equal(section.entries.length,0);assert.equal(section.emptyMessage,note);
  const lines=h.lines().join('\n');
  assert.ok(lines.includes(`${label}: 0`));assert.ok(lines.includes(note));
  assert.doesNotMatch(lines,/consent_recording_available|recordingUnavailable|persistent_activation|hinweis:|notice:/);
  assert.doesNotMatch(lines,locale==='de'?/cannot be stored/:/gespeichert werden/);
});

const LATE_CONNECTION_COLUMNS=['oauth_login_type','external_account_type','token_expires_at','permissions_verified_at','analytics_enabled'];
const undefinedColumn=(column,table='social_connections')=>({code:'42703',details:null,hint:null,message:`column ${table}.${column} does not exist`});
const connectionsDatabase=(absent,stored={})=>({table,url})=>{
  if(table!=='social_connections')return undefined;
  const select=url.searchParams.get('select').split(',');const missing=select.find(column=>absent.includes(column));
  return missing?jsonResponse(undefinedColumn(missing),400):jsonResponse([{id:'c1',workspace_id:workspace,page_name:'Own page',...stored}]);
};

test('connection columns absent from the database are omitted without invented values',async()=>{
  for(const absent of [LATE_CONNECTION_COLUMNS,['analytics_enabled']]) {
    const stored=Object.fromEntries(LATE_CONNECTION_COLUMNS.filter(c=>!absent.includes(c)).map(c=>[c,`STORED_${c}`]));
    const h=privateFixture({override:connectionsDatabase(absent,stored)});const result=await h.run();
    const own=JSON.parse(JSON.stringify(result.find(d=>d.key==='connections').rows));
    assert.deepEqual(own,[{id:'c1',workspace_id:workspace,page_name:'Own page',...stored}]);
    const queries=h.calls.filter(c=>c.table==='social_connections');
    assert.equal(queries.length,absent.length+1);
    const last=queries.at(-1).url.searchParams;const select=last.get('select').split(',');
    assert.deepEqual(LATE_CONNECTION_COLUMNS.filter(c=>!select.includes(c)).sort(),[...absent].sort());
    assert.equal(last.get('workspace_id'),`eq.${workspace}`);assert.ok(select.includes('workspace_id'));assert.ok(select.includes('page_name'));
  }
});

test('any other connection query failure aborts the export',async()=>{
  for(const [body,status] of [
    [undefinedColumn('page_name'),400],
    [undefinedColumn('analytics_enabled','contacts'),400],
    [{...undefinedColumn('analytics_enabled'),code:'PGRST204'},400],
    [undefinedColumn('analytics_enabled'),401],
    [undefinedColumn('analytics_enabled'),403],
    [undefinedColumn('analytics_enabled'),500],
    [{code:'42703'},400],
    [null,400],
  ]) {
    const h=privateFixture({override:({table})=>table==='social_connections'?jsonResponse(body,status):undefined});
    await assert.rejects(h.run(),DisclosureFailure);
    assert.equal(h.calls.filter(c=>c.table==='social_connections').length,1);
  }
  // A backend that keeps naming an already omitted column must not loop.
  const stuck=privateFixture({override:({table})=>table==='social_connections'?jsonResponse(undefinedColumn('analytics_enabled'),400):undefined});
  await assert.rejects(stuck.run(),DisclosureFailure);
  assert.equal(stuck.calls.filter(c=>c.table==='social_connections').length,2);
  // Omitting a column is never allowed to hide a later failure.
  const later=privateFixture({override:({table,url})=>table!=='social_connections'?undefined:url.searchParams.get('select').includes('analytics_enabled')?jsonResponse(undefinedColumn('analytics_enabled'),400):jsonResponse({code:'42501'},403)});
  await assert.rejects(later.run(),DisclosureFailure);
});

// Route, private collector and protected reader together; only HTTP is synthetic.
async function exportWithSocial(answer,locale='de') {
  const h=privateFixture({override:({table,url})=>table==='social_provider_connections'?answer(url):undefined});
  let collected,failure;
  try{collected=await h.run();}catch(error){failure=error;}
  const route=routeFixture(failure?{failAt:'private',knownFailure:true}:{privateDatasets:collected});
  const response=await route.run(locale);
  return{h,failure,response,section:()=>route.input().storedDataSections.find(s=>/Social-Konto-Verbindungen zu X|social account connections \(/u.test(s.title)),lines:()=>route.lines().join('\n')};
}

test('the export lists own social connections with account, status and times and never a token',async()=>{
  const secrets={encrypted_token:'NEVER_EXPORT_TOKEN',access_token:'NEVER_EXPORT_ACCESS',refresh_token:'NEVER_EXPORT_REFRESH',encrypted_verifier:'NEVER_EXPORT_VERIFIER',revision:'NEVER_EXPORT_REVISION',lease_id:'NEVER_EXPORT_LEASE'};
  for(const locale of ['de','en']) {
    const result=await exportWithSocial(()=>jsonResponse([{...row,...secrets},{...row,provider:'tiktok',external_account_id:'synthetic-tiktok',display_name:'Synthetic TikTok'},{...row,provider:'threads',external_account_id:'synthetic-threads',display_name:'Synthetic Threads'}]),locale);
    assert.equal(result.response.status,200);assert.equal(result.section().entries.length,3);
    const lines=result.lines();
    for(const value of ['provider: x','provider: tiktok','provider: threads','external_account_id: synthetic-account','external_account_id: synthetic-tiktok','display_name: Synthetic TikTok','status: connected','connected_at: 2026-09-11T12:00:00Z',locale==='de'?'Zugangsschlüssel gültig bis (nicht das Ende der Verbindung): 2026-09-12T12:00:00Z':'Access key valid until (not the end of the connection): 2026-09-12T12:00:00Z'])assert.ok(lines.includes(value),value);
    assert.doesNotMatch(lines,/NEVER_EXPORT|encrypted_token|access_token|refresh_token|encrypted_verifier|expires_at: 2026-09-12/u);
    assert.ok(lines.includes(locale==='de'?'Social-Konto-Verbindungen zu X, TikTok und Threads (ohne Zugangsschlüssel)':'X, TikTok and Threads social account connections (access keys not included)'));
    const query=result.h.calls.find(c=>c.table==='social_provider_connections').url.searchParams;
    assert.equal(query.get('select'),'workspace_id,provider,external_account_id,display_name,expires_at,connected_at');
    assert.equal(query.get('workspace_id'),`eq.${workspace}`);
  }
});

test('an export without social connections states zero records',async()=>{
  const result=await exportWithSocial(()=>jsonResponse([]));
  assert.equal(result.response.status,200);assert.equal(result.section().entries.length,0);
  assert.equal(result.section().emptyMessage,'In diesem Bereich sind keine Datensätze gespeichert.');
});

test('a missing social connection table keeps the export working and says so',async()=>{
  for(const body of [
    {code:'PGRST205',message:"Could not find the table 'public.social_provider_connections' in the schema cache"},
    {code:'42P01',message:'relation "public.social_provider_connections" does not exist'},
  ]) for(const [locale,notice] of [['de','Verbindungen zu X, TikTok und Threads sind hier noch nicht eingerichtet. Deshalb gibt es dazu keine Einträge.'],['en','Connections to X, TikTok and Threads are not set up here yet. There are therefore no entries for them.']]) {
    const result=await exportWithSocial(()=>jsonResponse(body,404),locale);
    assert.equal(result.response.status,200);assert.equal(result.section().entries.length,0);assert.equal(result.section().emptyMessage,notice);
    assert.ok(result.lines().includes(notice));
  }
});

test('other social connection failures and foreign Workspace rows abort without a PDF',async()=>{
  for(const answer of [
    ()=>jsonResponse([{...row,workspace_id:'foreign-workspace',display_name:'FOREIGN_ACCOUNT'}]),
    ()=>jsonResponse([row,{...row,provider:'tiktok',workspace_id:'foreign-workspace'}]),
    ()=>jsonResponse({code:'42501'},403),
    ()=>jsonResponse({code:'PGRST205',message:"Could not find the table 'public.other' in the schema cache"},404),
    ()=>jsonResponse({code:'XX000'},500),
    ()=>{throw Error('PRIVATE_NETWORK_DETAIL')},
  ]) {
    const result=await exportWithSocial(answer);
    assert.ok(result.failure instanceof DisclosureFailure);assert.equal(result.response.status,409);
    assert.doesNotMatch(await result.response.text(),/FOREIGN_ACCOUNT|PRIVATE_NETWORK_DETAIL/u);
  }
});

const attempt={workspace_id:workspace,user_id:userId,provider:'x',created_at:'2026-09-11T11:00:00Z',expires_at:'2026-09-11T11:10:00Z',consumed_at:null};
async function exportWithAttempts(answer,locale='de') {
  const h=privateFixture({override:({table,url})=>table==='social_provider_oauth_attempts'?answer(url):undefined});
  let collected,failure;
  try{collected=await h.run();}catch(error){failure=error;}
  const route=routeFixture(failure?{failAt:'private',knownFailure:true}:{privateDatasets:collected});
  const response=await route.run(locale);
  return{h,failure,response,section:()=>route.input().storedDataSections.find(s=>/Begonnene Anmeldungen|Started sign-ins/u.test(s.title)),lines:()=>route.lines().join('\n')};
}

test('the export lists own started sign-ins without state hash or verifier',async()=>{
  const secrets={state_hash:'NEVER_EXPORT_STATE',encrypted_verifier:'NEVER_EXPORT_VERIFIER'};
  for(const [locale,title] of [['de','Begonnene Anmeldungen bei X, TikTok und Threads'],['en','Started sign-ins with X, TikTok and Threads']]) {
    const result=await exportWithAttempts(()=>jsonResponse([{...attempt,...secrets},{...attempt,provider:'threads',consumed_at:'2026-09-11T11:05:00Z',...secrets}]),locale);
    assert.equal(result.response.status,200);assert.equal(result.section().title,title);assert.equal(result.section().entries.length,2);
    assert.equal(result.section().entries[0].fields.map(field=>field.split(':')[0]).join(),'provider,created_at,expires_at,consumed_at');
    const lines=result.lines();
    for(const value of ['provider: threads','created_at: 2026-09-11T11:00:00Z','expires_at: 2026-09-11T11:10:00Z','consumed_at: 2026-09-11T11:05:00Z'])assert.ok(lines.includes(value),value);
    assert.doesNotMatch(lines,/NEVER_EXPORT|state_hash|encrypted_verifier/u);
    const query=result.h.calls.find(c=>c.table==='social_provider_oauth_attempts').url.searchParams;
    assert.equal(query.get('select'),'workspace_id,user_id,provider,created_at,expires_at,consumed_at');
    assert.equal(query.get('workspace_id'),`eq.${workspace}`);assert.equal(query.get('user_id'),`eq.${userId}`);
  }
});

test('an export without started sign-ins states zero records',async()=>{
  const result=await exportWithAttempts(()=>jsonResponse([]));
  assert.equal(result.response.status,200);assert.equal(result.section().entries.length,0);
  assert.equal(result.section().emptyMessage,'In diesem Bereich sind keine Datensätze gespeichert.');
});

test('a missing sign-in attempt table keeps the export working and says so',async()=>{
  for(const body of [
    {code:'PGRST205',message:"Could not find the table 'public.social_provider_oauth_attempts' in the schema cache"},
    {code:'42P01',message:'relation "public.social_provider_oauth_attempts" does not exist'},
  ]) {
    const result=await exportWithAttempts(()=>jsonResponse(body,404));
    assert.equal(result.response.status,200);assert.equal(result.section().entries.length,0);
    assert.equal(result.section().emptyMessage,'Verbindungen zu X, TikTok und Threads sind hier noch nicht eingerichtet. Deshalb gibt es dazu keine Einträge.');
  }
});

test('other sign-in attempt failures and foreign rows abort without a PDF',async()=>{
  for(const answer of [
    ()=>jsonResponse([{...attempt,workspace_id:'foreign-workspace'}]),
    ()=>jsonResponse([{...attempt,user_id:'foreign-user'}]),
    ()=>jsonResponse({code:'42501'},403),
    ()=>jsonResponse({code:'PGRST205',message:"Could not find the table 'public.social_provider_connections' in the schema cache"},404),
    ()=>jsonResponse({code:'XX000'},500),
    ()=>new Response('invalid-json',{status:200}),
    ()=>{throw Error('PRIVATE_NETWORK_DETAIL')},
  ]) {
    const result=await exportWithAttempts(answer);
    assert.ok(result.failure instanceof DisclosureFailure);assert.equal(result.response.status,409);
    assert.doesNotMatch(await result.response.text(),/foreign-user|PRIVATE_NETWORK_DETAIL/u);
  }
});

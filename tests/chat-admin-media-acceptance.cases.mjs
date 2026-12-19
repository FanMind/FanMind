import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,symlinkSync,writeFileSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mediaAcceptanceBinding,assertMediaWriteApproval,assertMediaFixture,MEDIA_ACCEPTANCE_MODEL,MEDIA_DELETION_WORKFLOW_REF,mediaDeletionStorageUrl,mediaRequestAllowed,ownsMediaResource,originalState,digest,MEDIA_ACCEPTANCE_CHARACTER_ID,mediaOwnerMappingSql,assertMediaStoragePresent,singleMediaUpload,mediaExerciseWithCleanup} from '../scripts/operations/chat-admin-media-acceptance-policy.mjs';
import {saveMediaRecovery,loadMediaRecovery,assertMediaUploadRevision,mediaUploadFailureDiagnostic,warmDeletionCdn,observeDeletionCdnAbsence,exerciseDeletion,cleanupDeletion} from '../scripts/operations/chat-admin-media-acceptance.mjs';
import {OPERATOR_USER,OPERATOR_WORKSPACE} from '../src/lib/stagingOperatorIdentity.mjs';
const ids=Array.from({length:6},(_,i)=>`${i+1}0000000-1111-4111-8111-111111111111`);
ids[0]=MEDIA_ACCEPTANCE_CHARACTER_ID;ids[1]=OPERATOR_WORKSPACE;ids[3]=OPERATOR_USER;
const env={GITHUB_REPOSITORY:'FanMind/FanMind',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_SHA:'a'.repeat(40),GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',FANMIND_CHAT_ADMIN_REVIEWED_COMMIT:'a'.repeat(40),FANMIND_RUNTIME_ENVIRONMENT:'staging',NEXT_PUBLIC_APP_URL:'https://staging.fanmind.ch',FANMIND_TARGET_API_ORIGIN:'https://staging.fanmind.ch',FANMIND_PRODUCTION_API_ORIGIN:'https://fanmind.ch',FANMIND_TARGET_SUPABASE_PROJECT_REF:'vshyhvgcmrlagvfnvomc',FANMIND_PRODUCTION_SUPABASE_PROJECT_REF:'drqkpdvtbbrrdwmtrodz',NEXT_PUBLIC_SUPABASE_URL:'https://vshyhvgcmrlagvfnvomc.supabase.co',FANMIND_ENABLE_NON_PRODUCTION_WRITES:'false',FANMIND_NON_PRODUCTION_WRITE_ACK:'',FANMIND_CHAT_ADMIN_MEDIA_MODE:'media-probe',FANMIND_CHAT_ADMIN_MANUAL_CONFIRM:'run-chat-admin-media-probe',FANMIND_CHAT_ADMIN_MEDIA_CHARACTER_ID:ids[0],FANMIND_CHAT_ADMIN_STAGING_WORKSPACE_ID:ids[1],FANMIND_CHAT_ADMIN_SECOND_WORKSPACE_ID:ids[2],FANMIND_CHAT_ADMIN_OWNER_ID:ids[3],FANMIND_CHAT_ADMIN_FOREIGN_OWNER_ID:ids[4]};
const b=mediaAcceptanceBinding(env),app='https://staging.fanmind.ch';
const deletionEnv={...env,GITHUB_WORKFLOW_REF:MEDIA_DELETION_WORKFLOW_REF,GITHUB_ACTOR:'Bernds-tech',GITHUB_ACTOR_ID:'270165082',
 FANMIND_CHAT_ADMIN_MEDIA_MODE:'media-deletion',FANMIND_CHAT_ADMIN_MANUAL_CONFIRM:'run-chat-admin-media-deletion',
 FANMIND_CHAT_ADMIN_MEDIA_WRITE_APPROVAL:'approve-synthetic-media-deletion-and-cleanup',
 FANMIND_ENABLE_NON_PRODUCTION_WRITES:'true',FANMIND_NON_PRODUCTION_WRITE_ACK:'I_UNDERSTAND_NON_PRODUCTION_ONLY'};
const original={character:{id:ids[0],workspace_id:ids[1],display_name:MEDIA_ACCEPTANCE_MODEL,status:'active',revision:1,sales_playbook:{offers:[{id:'evening',name:'Abendkleidung',currency:'EUR',recommendedPriceMinor:2500}]}},assets:[],folders:[{id:ids[5],workspace_id:ids[1],character_id:ids[0],name:'Abendkleidung',offer_id:'evening',revision:1}],policy:{enabled:false},catalogue_enabled:true,video_enabled:true,pricing_v2_enabled:true};
test('media dispatch rejects Production, stale sources, missing dedicated Model binding and duplicate identities',()=>{
 assert.equal(b.marker,'FM1425-E2E-123-1');
 for(const patch of [{GITHUB_REPOSITORY:'other/repo'},{GITHUB_REF:'refs/heads/feature'},{GITHUB_EVENT_NAME:'push'},{GITHUB_SHA:'b'.repeat(40)},{NEXT_PUBLIC_APP_URL:'https://fanmind.ch'},{FANMIND_TARGET_API_ORIGIN:'https://fanmind.ch'},{FANMIND_TARGET_SUPABASE_PROJECT_REF:'drqkpdvtbbrrdwmtrodz'},{FANMIND_RUNTIME_ENVIRONMENT:'production'},{FANMIND_CHAT_ADMIN_MEDIA_CHARACTER_ID:''},{FANMIND_CHAT_ADMIN_FOREIGN_OWNER_ID:ids[3]},{FANMIND_CHAT_ADMIN_MANUAL_CONFIRM:'run-chat-admin-manual-flow'},{GITHUB_RUN_ID:'../../private'}])assert.throws(()=>mediaAcceptanceBinding({...env,...patch}),/BLOCKED/);
});
test('probe never authorizes media writes; acceptance requires every independent acknowledgement',()=>{
 assert.throws(()=>assertMediaWriteApproval(env));
 const approved={...env,FANMIND_CHAT_ADMIN_MEDIA_MODE:'media-acceptance',FANMIND_CHAT_ADMIN_MEDIA_WRITE_APPROVAL:'approve-synthetic-media-lifecycle-and-cleanup',FANMIND_ENABLE_NON_PRODUCTION_WRITES:'true',FANMIND_NON_PRODUCTION_WRITE_ACK:'I_UNDERSTAND_NON_PRODUCTION_ONLY'};
 assert.doesNotThrow(()=>assertMediaWriteApproval(approved));
 for(const k of ['FANMIND_CHAT_ADMIN_MEDIA_MODE','FANMIND_CHAT_ADMIN_MEDIA_WRITE_APPROVAL','FANMIND_ENABLE_NON_PRODUCTION_WRITES','FANMIND_NON_PRODUCTION_WRITE_ACK'])assert.throws(()=>assertMediaWriteApproval({...approved,[k]:''}));
});
test('only the exact existing synthetic Model with live catalogue and preserved category25EUR is admissible',()=>{
 assert.doesNotThrow(()=>assertMediaFixture(original,b));
 for(const patch of [{display_name:'Aurela Foss'},{id:ids[5]},{workspace_id:ids[2]},{status:'inactive'}])assert.throws(()=>assertMediaFixture({...original,character:{...original.character,...patch}},b));
 assert.throws(()=>assertMediaFixture({...original,video_enabled:false},b));
 assert.throws(()=>assertMediaFixture({...original,character:{...original.character,sales_playbook:{offers:[{...original.character.sales_playbook.offers[0],recommendedPriceMinor:2499}]}}},b));
 assert.throws(()=>assertMediaFixture({...original,assets:[{id:ids[5],workspace_id:ids[2],character_id:ids[0],revision:1}]},b));
});
test('network boundary denies direct Storage, SQL, providers, redirects, analysis, foreign Models and probe mutations',()=>{
 for(const url of ['https://fanmind.ch/api/chatadmin/media','https://api.openai.com/v1/responses','https://vshyhvgcmrlagvfnvomc.supabase.co/storage/v1/object/x','https://vshyhvgcmrlagvfnvomc.supabase.co/rest/v1/chat_characters'])assert.equal(mediaRequestAllowed(url,'POST',b,{}),false);
 const write={...b,mode:'media-acceptance'},body={character_id:ids[0],action:'save_folder'};
 assert.equal(mediaRequestAllowed(`${app}/api/chatadmin/media/catalogue`,'PATCH',b,body),false);
 assert.equal(mediaRequestAllowed(`${app}/api/chatadmin/media/catalogue`,'PATCH',write,body),true);
 for(const [path,method,data] of [['/api/chatadmin/media/analyze','POST',body],['/api/chatadmin/characters','DELETE',body],['/api/chatadmin/media/catalogue','PATCH',{...body,character_id:ids[5]}],['/api/chatadmin/reply-suggestions','POST',body]])assert.equal(mediaRequestAllowed(app+path,method,write,data),false);
});
test('cleanup ownership requires run marker AND exact Model and Workspace; real and earlier fixtures never qualify',()=>{
 const asset={id:ids[5],workspace_id:ids[1],character_id:ids[0],original_filename:`${b.marker}.png`};assert.equal(ownsMediaResource(asset,b,'asset'),true);
 for(const patch of [{workspace_id:ids[2]},{character_id:ids[4]},{original_filename:'Abendkleidung.png'},{original_filename:'FM1425-E2E-122-1.png'}])assert.equal(ownsMediaResource({...asset,...patch},b,'asset'),false);
 assert.equal(ownsMediaResource({...asset,name:'Abendkleidung'},b,'folder'),false);
});
test('preservation baseline detects changed existing prices and unrelated rows while ignoring only this run resources',()=>{
 const asset={id:ids[4],workspace_id:ids[1],character_id:ids[0],original_filename:`${b.marker}.png`};
 assert.equal(digest(originalState({...original,assets:[asset]},b)),digest(originalState(original,b)));
 const changed=structuredClone(original);changed.character.sales_playbook.offers[0].recommendedPriceMinor=3500;assert.notEqual(digest(originalState(changed,b)),digest(originalState(original,b)));
 const foreign={...asset,original_filename:'other.png'};assert.notEqual(digest(originalState({...original,assets:[foreign]},b)),digest(originalState(original,b)));
});
test('recovery reader rejects stale runs, changed source, symlinks and insecure files before cleanup',()=>{
 const dir=mkdtempSync(join(tmpdir(),'fm-media-receipt-test-'));try{
  const e={...env,RUNNER_TEMP:dir},file=join(dir,'fanmind-chatadmin-media-recovery.json');
  assert.throws(()=>loadMediaRecovery(e,b),/receipt_missing/);
  const source=['scripts/operations/chat-admin-media-acceptance.mjs','scripts/operations/chat-admin-media-acceptance-policy.mjs','.github/workflows/chat-admin-manual-flow-staging.yml','src/lib/stagingOperatorIdentity.mjs'];
  // A foreign-source receipt must fail even with a matching target and run.
  const receipt={binding:b,source:'0'.repeat(64),baseline:'a'.repeat(64),storage:`0:${'a'.repeat(32)}`,folderIds:ids.slice(0,3),assetIds:[],offerIds:[]};
  saveMediaRecovery(e,receipt);assert.throws(()=>loadMediaRecovery(e,b),/receipt_binding/);rmSync(file);
  receipt.source=createHash('sha256').update(Buffer.concat(source.map(f=>readFileSync(f)))).digest('hex');
  saveMediaRecovery(e,receipt);assert.deepEqual(loadMediaRecovery(e,b),receipt);assert.throws(()=>loadMediaRecovery(e,{...b,run:'124'}),/receipt_binding/);rmSync(file);
  symlinkSync(join(process.cwd(),source[0]),file);assert.throws(()=>loadMediaRecovery(e,b),/receipt_file/);rmSync(file);
  writeFileSync(file,'{}',{mode:0o644});chmodSync(file,0o644);assert.throws(()=>loadMediaRecovery(e,b),/receipt_file/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('workflow keeps the old runner isolated, serializes media with deployment and persists recovery before mutation',()=>{
 const workflow=readFileSync('.github/workflows/chat-admin-manual-flow-staging.yml','utf8');const media=workflow.slice(workflow.indexOf('\n  media:\n'));
 assert.match(media,/group: fanmind-staging-deploy/);assert.match(media,/environment: staging/);assert.match(media,/runs-on: ubuntu-24.04/);assert.ok(media.indexOf(' --prepare')<media.indexOf('id: media_recovery'));assert.ok(media.indexOf('id: media_recovery')<media.indexOf(' --run'));assert.match(media,/always\(\).*media-acceptance.*media_recovery.outcome == 'success'/);assert.doesNotMatch(media,/--apply|SERVICE_ROLE|db push|ssh /);
});

test('media uses exact Operator identity independently of the unrelated manual-flow primary configuration',()=>{
 const actual=mediaAcceptanceBinding({...env,FANMIND_CHAT_ADMIN_OWNER_ID:ids[4],FANMIND_CHAT_ADMIN_STAGING_WORKSPACE_ID:ids[2]});
 assert.equal(actual.ids.OWNER_ID,OPERATOR_USER);assert.equal(actual.ids.STAGING_WORKSPACE_ID,OPERATOR_WORKSPACE);
 for(const key of ['OWNER_ID','STAGING_WORKSPACE_ID','MEDIA_CHARACTER_ID'])assert.throws(()=>mediaOwnerMappingSql({...b,ids:{...b.ids,[key]:ids[5]}}),/synthetic_owner_model_mapping/);
 const sql=mediaOwnerMappingSql(b);assert.match(sql,/staging_operator_workspace/);assert.match(sql,/cap.granted_to_user_id=u.id/);assert.match(sql,/status='processing'/);
 const media=readFileSync('.github/workflows/chat-admin-manual-flow-staging.yml','utf8').split('\n  media:\n')[1];
 assert.match(media,/FANMIND_STAGING_ADMIN_E2E_EMAIL/);assert.doesNotMatch(media,/vars.FANMIND_CHAT_ADMIN_OWNER_ID|vars.FANMIND_CHAT_ADMIN_STAGING_WORKSPACE_ID|secrets.FANMIND_STAGING_E2E_PASSWORD/);
});
test('missing Model, duplicate upload events and incomplete uploads cannot be accepted',()=>{
 assert.throws(()=>assertMediaFixture({...original,character:null},b));
 const asset={id:ids[5],workspace_id:ids[1],character_id:ids[0],original_filename:`${b.marker}.png`,media_type:'image',folder_id:ids[5],available:true,deleted:false};
 assert.equal(singleMediaUpload({assets:[asset]},b,'png','image',ids[5]),asset);
 for(const assets of [[],[asset,asset],[{...asset,available:false}],[{...asset,deleted:true}],[{...asset,workspace_id:ids[2]}]])assert.throws(()=>singleMediaUpload({assets},b,'png','image',ids[5]),/upload_binding/);
});
test('Storage proof requires one exact owned object, never zero or duplicate acknowledgements',()=>{
 const asset={id:ids[5],workspace_id:ids[1],character_id:ids[0],original_filename:`${b.marker}.png`,media_type:'image'};
 assert.doesNotThrow(()=>assertMediaStoragePresent(sql=>{assert.ok(sql.includes(`${ids[1]}/${ids[0]}/${ids[5]}.webp`));assert.ok(sql.includes(`owner_id='${ids[3]}'`));return '1';},b,asset));
 for(const result of ['0','2',''])assert.throws(()=>assertMediaStoragePresent(()=>result,b,asset),/storage_presence/);
});
test('failed completion always cleans up and neither exercise nor cleanup failure becomes success',async()=>{
 for(const [exerciseFails,cleanupFails] of [[false,false],[true,false],[false,true],[true,true]]){
  const calls=[],exerciseError=Error('exercise_failure'),cleanupError=Error('cleanup_failure');const run=mediaExerciseWithCleanup(async()=>{calls.push('exercise');if(exerciseFails)throw exerciseError;},async()=>{calls.push('cleanup');if(cleanupFails)throw cleanupError;});
  if(exerciseFails&&cleanupFails)await assert.rejects(run,error=>error instanceof AggregateError&&error.message==='MEDIA_ACCEPTANCE_BLOCKED=exercise_and_cleanup'&&error.errors[0]===exerciseError&&error.errors[1]===cleanupError);
  else if(exerciseFails||cleanupFails)await assert.rejects(run,error=>error===(exerciseFails?exerciseError:cleanupError));else await run;
  assert.deepEqual(calls,['exercise','cleanup']);
 }
});

test('upload uses the post-folder UI revision and blocks a stale or foreign library before upload',()=>{
 const current=structuredClone(original);current.character.revision+=4;
 assert.throws(()=>assertMediaUploadRevision(original,current,b),/upload_revision/);
 assert.doesNotThrow(()=>assertMediaUploadRevision(current,current,b));
 assert.throws(()=>assertMediaUploadRevision({...current,character:{...current.character,workspace_id:ids[2]}},current,b),/model_or_flags/);
 const afterPng=structuredClone(current);afterPng.character.revision++;
 assert.throws(()=>assertMediaUploadRevision(current,afterPng,b),/upload_revision/);
 assert.doesNotThrow(()=>assertMediaUploadRevision(afterPng,afterPng,b));
 const source=readFileSync('scripts/operations/chat-admin-media-acceptance.mjs','utf8');
 const exercise=source.slice(source.indexOf('async function exercise('),source.indexOf('export async function runMediaAcceptance('));
 const finalMove=exercise.indexOf("folder:{...folder,parent_id:parent}");
 assert.ok(finalMove>0&&finalMove<exercise.indexOf("await page.goto('/chatadmin')"),'all API folder changes must precede UI loading');
 const beforeUpload=exercise.indexOf('assertMediaUploadRevision(uiLibrary,await library(owner,b),b);',exercise.indexOf('for(const [ext,kind,folderId]'));
 assert.ok(beforeUpload>=0&&beforeUpload<exercise.indexOf('uploadButton.click()'));
 assert.ok(exercise.includes('📁 ${b.marker}-renamed öffnen'));
 assert.ok(exercise.includes('Ordnerinhalt: ${b.marker}-renamed'));
 assert.match(exercise,/uiLibrary=await response.json\(\)/);
});
test('upload failure diagnostic emits only bounded status, allowlisted error and request duration',async()=>{
 const response=(body,headers={'content-type':'application/json'},duration=12.3)=>({status:()=>409,finished:async()=>null,request:()=>({timing:()=>({responseEnd:duration})}),headers:()=>headers,body:async()=>Buffer.from(body)});
 assert.deepEqual(await mediaUploadFailureDiagnostic(response('{"error":"stale_media_context","token":"PRIVATE","payload":"PRIVATE"}')),{status:409,error:'stale_media_context',duration_ms:13});
 for(const body of ['{"error":"PRIVATE\\nTOKEN"}','<html>PRIVATE</html>','{"error":"stale_media_context","padding":"'+ 'PRIVATE'.repeat(200)+'"}']){
  const value=await mediaUploadFailureDiagnostic(response(body));assert.deepEqual(value,{status:409,error:'unclassified',duration_ms:13});assert.ok(!JSON.stringify(value).includes('PRIVATE'));
 }
 assert.deepEqual(await mediaUploadFailureDiagnostic(response('{"error":"stale_media_context"}',{'content-type':'text/html'})),{status:409,error:'unclassified',duration_ms:13});
 assert.deepEqual(await mediaUploadFailureDiagnostic(response('{"error":"stale_media_context"}',{'content-type':'application/json','content-length':'999999'})),{status:409,error:'unclassified',duration_ms:13});
 assert.equal((await mediaUploadFailureDiagnostic(response('{}',{'content-type':'application/json'},-1))).duration_ms,-1);
 assert.deepEqual(await mediaUploadFailureDiagnostic(),{status:0,error:'unclassified',duration_ms:-1});
 const broken=response('{}');broken.finished=async()=>{throw Error('PRIVATE_TOKEN');};assert.deepEqual(await mediaUploadFailureDiagnostic(broken),{status:409,error:'unclassified',duration_ms:-1});
 // APIRequestContext.fetch returns APIResponse: no finished(), request() or timing().
 const apiResponse={status:()=>503,headers:()=>({'content-type':'application/json'}),body:async()=>Buffer.from('{"error":"media_object_unavailable"}')};
 assert.deepEqual(await mediaUploadFailureDiagnostic(apiResponse,37.2),{status:503,error:'media_object_unavailable',duration_ms:38});
 for(const duration of [-1,Infinity,NaN,600001])assert.equal((await mediaUploadFailureDiagnostic(apiResponse,duration)).duration_ms,-1);
 const privateApi={...apiResponse,body:async()=>Buffer.from('{"error":"PRIVATE_TOKEN","url":"https://private.invalid/media","id":"PRIVATE_ID"}')};
 assert.deepEqual(await mediaUploadFailureDiagnostic(privateApi,20),{status:503,error:'unclassified',duration_ms:20});
 const largeApi={...apiResponse,body:async()=>Buffer.from('PRIVATE_MEDIA'.repeat(1024))};
 assert.deepEqual(await mediaUploadFailureDiagnostic(largeApi,20),{status:503,error:'unclassified',duration_ms:20});

});

test('deletion mode requires the exact Owner dispatch, wrapper and separate write approval',()=>{
 const deletion=mediaAcceptanceBinding(deletionEnv);
 assert.equal(deletion.mode,'media-deletion');
 assert.doesNotThrow(()=>assertMediaWriteApproval(deletionEnv));
 for(const patch of [{GITHUB_ACTOR_ID:'1'},{GITHUB_ACTOR:'other'},{GITHUB_RUN_ATTEMPT:'2'},
  {GITHUB_WORKFLOW_REF:'FanMind/FanMind/.github/workflows/chat-admin-manual-flow-staging.yml@refs/heads/main'},
  {FANMIND_CHAT_ADMIN_MANUAL_CONFIRM:'run-chat-admin-media-acceptance'}]){
  assert.throws(()=>mediaAcceptanceBinding({...deletionEnv,...patch}),/BLOCKED/u);
 }
 assert.throws(()=>assertMediaWriteApproval({...deletionEnv,FANMIND_CHAT_ADMIN_MEDIA_WRITE_APPROVAL:'approve-synthetic-media-lifecycle-and-cleanup'}),/write_approval/u);
});

test('deletion mode permits only the known neutral video and its exact matched Model asset',()=>{
 const deletion=mediaAcceptanceBinding(deletionEnv);
 const payload={character_id:ids[0],character_revision:1,data:readFileSync('tests/fixtures/chat-admin-media/neutral.mp4').toString('base64'),
  original_name:`${deletion.marker}.mp4`,media_type:'video',folder_id:null,rights_confirmed:true};
 const upload=`${app}/api/chatadmin/media/catalogue`;
 assert.equal(mediaRequestAllowed(upload,'POST',deletion,payload),true);
 for(const patch of [{data:'Zg=='},{data:payload.data+'\n'},{original_name:'existing.mp4'},
  {folder_id:ids[5]},{media_type:'image'},{rights_confirmed:false},{character_revision:0},{extra:true},{character_id:ids[5]}]){
  assert.equal(mediaRequestAllowed(upload,'POST',deletion,{...payload,...patch}),false);
 }
 assert.equal(mediaRequestAllowed(upload,'PATCH',deletion,payload),false);
 assert.equal(mediaRequestAllowed(`${upload}?unexpected=true`,'POST',deletion,payload),false);
 const remove={character_id:ids[0],character_revision:2,id:ids[5],revision:1};
 const media=`${app}/api/chatadmin/media`;
 assert.equal(mediaRequestAllowed(media,'DELETE',deletion,remove,ids[5]),true);
 assert.equal(mediaRequestAllowed(media,'DELETE',deletion,remove,ids[4]),false);
 assert.equal(mediaRequestAllowed(media,'DELETE',deletion,remove),false);
 assert.equal(mediaRequestAllowed(media,'DELETE',deletion,{...remove,surprise:true},ids[5]),false);
 const asset={id:ids[5],workspace_id:ids[1],character_id:ids[0],media_type:'video',folder_id:null,original_filename:payload.original_name};
 assert.equal(mediaDeletionStorageUrl(deletion,asset),`https://vshyhvgcmrlagvfnvomc.supabase.co/storage/v1/object/authenticated/chat-character-media/${ids[1]}/${ids[0]}/${ids[5]}.mp4`);
 for(const patch of [{original_filename:'existing.mp4'},{workspace_id:ids[2]},{folder_id:ids[4]},{media_type:'image'}]){
  assert.throws(()=>mediaDeletionStorageUrl(deletion,{...asset,...patch}),/deletion_storage_binding/u);
 }
});

test('deletion observation accepts only exact absence after warmed cache hits within the documented propagation window',async()=>{
 const cached=()=>new Response('synthetic', {headers:{'Content-Type':'video/mp4','cf-cache-status':'HIT'}});
 const absent=()=>Response.json({statusCode:'404',error:'not_found',code:'NoSuchKey',message:'Object not found'},{status:400});
 let clock=0,calls=0;
 const timer={now:()=>clock,sleep:async delay=>{clock+=delay;}};
 assert.equal(await observeDeletionCdnAbsence(async signal=>{
  assert.ok(signal instanceof AbortSignal);
  calls++;
  return clock<30_000?cached():absent();
 },timer),true);
 assert.equal(clock,30_000);assert.equal(calls,6);
 clock=0;calls=0;
 assert.equal(await observeDeletionCdnAbsence(async()=>{calls++;return cached();},timer),false);
 assert.equal(clock,59_000);assert.equal(calls,8);
 for(const response of [new Response('live',{headers:{'Content-Type':'video/mp4','cf-cache-status':'MISS'}}),new Response(null,{status:403}),
  Response.json({code:'AccessDenied',message:'Object not found'},{status:404})]){
  clock=0;calls=0;
  assert.equal(await observeDeletionCdnAbsence(async()=>{calls++;return response;},timer),false);
  assert.equal(calls,1);
 }
 clock=0;
 assert.equal(await observeDeletionCdnAbsence(async()=>{clock=60_001;return absent();},timer),false);
});

test('a different cache edge permits bounded warm-up and still requires an observed HIT before DELETE',async()=>{
 const response=(cache,body='synthetic-video')=>new Response(body,{headers:{'content-type':'video/mp4','cf-cache-status':cache}});
 const sequence=['MISS','EXPIRED','HIT'];
 let reads=0;
 assert.equal(await warmDeletionCdn(async()=>response(sequence[reads++])),true);
 assert.equal(reads,3);
 reads=0;
 assert.equal(await warmDeletionCdn(async()=>{reads++;return response('DYNAMIC');}),false);
 assert.equal(reads,3);
 for(const denied of [new Response(null,{status:403}),response('BYPASS'),response('HIT',null),response('HIT',''),response('MISS',''),response('MISS',new Uint8Array(256*1024+1))]){
  reads=0;
  assert.equal(await warmDeletionCdn(async()=>{reads++;return denied;}),false);
  assert.equal(reads,1);
 }
 await assert.rejects(warmDeletionCdn(async()=>response('HIT',new ReadableStream({pull(controller){controller.error(Error('stream_failure'));}}))),/stream_failure/u);
});

test('one marked app video is withdrawn, independently checked and safely recovered only if pending',async()=>{
 const deletion=mediaAcceptanceBinding(deletionEnv);
 const reply=(status,data,type='application/json')=>({status:()=>status,headers:()=>({'content-type':type}),
  json:async()=>structuredClone(data),body:async()=>Buffer.from(JSON.stringify(data))});
 for(const initialStatus of [200,202,400]){
  const dir=mkdtempSync(join(tmpdir(),'fm-media-deletion-test-'));
  try{
   const e={...deletionEnv,RUNNER_TEMP:dir},l=structuredClone(original);
   const stored='1:11111111111111111111111111111111',baseline='0:00000000000000000000000000000000';
   const receipt={baseline:digest(originalState(l,deletion)),storage:baseline,assetIds:[],offerIds:[],folderIds:[]};
   const requests=[];
   let objectPresent=false;
   const db={preflight(){},storage:()=>objectPresent?stored:baseline,
    present(asset){assert.equal(asset.id,ids[5]);assert.ok(objectPresent);}};
   const owner={check(){},readDeletionStorage:async(asset)=>{
    assert.equal(asset.id,ids[5]);requests.push('CDN_READ');
    return objectPresent?new Response('synthetic-video',{headers:{'content-type':'video/mp4','cf-cache-status':'HIT'}}):
     Response.json({code:'NoSuchKey',message:'Object not found'},{status:404});
   },context:{request:{
    get:async url=>{assert.equal(url,`${app}/api/version`);return reply(200,{application:'fanmind',runtimeEnvironment:'staging',releaseCommit:deletion.sha});},
    fetch:async(raw,{method,data})=>{
     const url=new URL(raw);assert.equal(url.origin,app);
     if(method==='POST'){
      assert.equal(url.pathname,'/api/chatadmin/media/catalogue');requests.push('UPLOAD');
      l.assets=[{id:ids[5],workspace_id:ids[1],character_id:ids[0],media_type:'video',folder_id:null,original_filename:data.original_name,available:true,deleted:false,revision:1}];
      l.character.revision++;objectPresent=true;return reply(200,l);
     }
     assert.equal(url.pathname,'/api/chatadmin/media');
     if(method==='DELETE'){
      requests.push('DELETE');assert.equal(data.id,ids[5]);assert.equal(data.character_revision,l.character.revision);
      objectPresent=false;l.character.revision++;
      if(initialStatus!==200){
       l.assets[0].deleted=true;l.assets[0].available=false;l.assets[0].revision++;
       return initialStatus===202?reply(202,{...l,deletion_pending:true}):reply(400,{error:'media_cleanup_unverified'});
      }
      l.assets=[];return reply(200,l);
     }
     if(method==='PATCH'){
      requests.push('VERIFY_DELETE');assert.equal(data.action,'verify_delete');assert.equal(data.id,ids[5]);
      assert.equal(data.character_id,ids[0]);assert.equal(data.character_revision,l.character.revision);
      assert.equal(data.revision,l.assets[0].revision);assert.equal(l.assets[0].deleted,true);
      assert.equal(objectPresent,false);l.assets=[];l.character.revision++;return reply(200,l);
     }
     assert.equal(method,'GET');
     if(!url.searchParams.has('id'))return reply(200,l);
     assert.equal(url.searchParams.get('id'),ids[5]);requests.push('APP_PREVIEW');
     if(objectPresent)return reply(200,{},'video/mp4');
     return l.assets.length?reply(400,{error:'media_deleted'}):reply(403,{error:'resource_forbidden'});
    },
   }}};
   await exerciseDeletion(owner,deletion,e,db,receipt);
   const baseRequests=['UPLOAD','APP_PREVIEW','CDN_READ','DELETE','APP_PREVIEW','CDN_READ'];
   assert.deepEqual(requests,initialStatus===202?[...baseRequests,'VERIFY_DELETE']:baseRequests);
   assert.deepEqual(receipt.assetIds,[ids[5]]);
   await cleanupDeletion(owner,deletion,e,db,receipt);
   assert.equal(receipt.cleaned,true);
   assert.deepEqual(requests,initialStatus===200?baseRequests:[...baseRequests,'VERIFY_DELETE']);
   assert.equal(requests.filter(request=>request==='DELETE').length,1);
  }finally{rmSync(dir,{recursive:true,force:true});}
 }
});

test('the dedicated dispatch does not feed the monthly full-media acceptance discovery',()=>{
 const dispatch=readFileSync('.github/workflows/chat-admin-media-deletion-staging.yml','utf8');
 const workflow=readFileSync('.github/workflows/chat-admin-manual-flow-staging.yml','utf8');
 const monthly=readFileSync('scripts/operations/monthly-release-package.mjs','utf8');
 assert.match(dispatch,/uses: \.\/\.github\/workflows\/chat-admin-manual-flow-staging\.yml\s+with:\s+mode: media-deletion/u);
 assert.match(workflow,/name: Exercise real synthetic media through application paths\s+if: \$\{\{ inputs.mode == 'media-acceptance'/u);
 assert.match(workflow,/name: Withdraw one synthetic preview from the application and CDN\s+if: \$\{\{ inputs.mode == 'media-deletion'/u);
 assert.doesNotMatch(monthly,/chat-admin-media-deletion-staging/u);
});

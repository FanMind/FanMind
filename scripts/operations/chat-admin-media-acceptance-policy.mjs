import {createHash} from 'node:crypto';
import {OPERATOR_USER,OPERATOR_WORKSPACE,OPERATOR_NAME} from '../../src/lib/stagingOperatorIdentity.mjs';
export const MEDIA_ACCEPTANCE_CHARACTER_ID='32d3f909-715d-46c2-a708-a65f745d2afc';
export const MEDIA_ACCEPTANCE_MODEL='FM1425-20261114-1945-A';
export const MEDIA_ACCEPTANCE_ORIGIN='https://staging.fanmind.ch';
export const MEDIA_ACCEPTANCE_REF='vshyhvgcmrlagvfnvomc';
export const MEDIA_DELETION_MODE='media-deletion';
export const MEDIA_DELETION_WORKFLOW_REF='FanMind/FanMind/.github/workflows/chat-admin-media-deletion-staging.yml@refs/heads/main';
export const MEDIA_ACCEPTANCE_VIDEO_SHA256='68cc1c8984f7388ecd79a54ff7c94869ae305ff9f41158b455a7f12b909287f2';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
export const block=code=>{throw Error(`MEDIA_ACCEPTANCE_BLOCKED=${code}`);};
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
export const digest=value=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
export function mediaAcceptanceBinding(e){
 const mode=e.FANMIND_CHAT_ADMIN_MEDIA_MODE;
 if(!['media-probe','media-acceptance',MEDIA_DELETION_MODE].includes(mode)||e.GITHUB_REPOSITORY!=='FanMind/FanMind'||e.GITHUB_REF!=='refs/heads/main'||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||!/^[a-f0-9]{40}$/u.test(e.GITHUB_SHA??'')||e.FANMIND_CHAT_ADMIN_REVIEWED_COMMIT!==e.GITHUB_SHA||e.FANMIND_RUNTIME_ENVIRONMENT!=='staging'||e.NEXT_PUBLIC_APP_URL!==MEDIA_ACCEPTANCE_ORIGIN||e.FANMIND_TARGET_API_ORIGIN!==MEDIA_ACCEPTANCE_ORIGIN||e.FANMIND_PRODUCTION_API_ORIGIN!=='https://fanmind.ch'||e.FANMIND_TARGET_SUPABASE_PROJECT_REF!==MEDIA_ACCEPTANCE_REF||e.FANMIND_PRODUCTION_SUPABASE_PROJECT_REF!=='drqkpdvtbbrrdwmtrodz'||e.NEXT_PUBLIC_SUPABASE_URL!==`https://${MEDIA_ACCEPTANCE_REF}.supabase.co`||e.FANMIND_CHAT_ADMIN_MANUAL_CONFIRM!==`run-chat-admin-${mode}`||!/^\d+$/u.test(e.GITHUB_RUN_ID??'')||!/^\d+$/u.test(e.GITHUB_RUN_ATTEMPT??''))block('target');
 if(mode===MEDIA_DELETION_MODE&&(e.GITHUB_WORKFLOW_REF!==MEDIA_DELETION_WORKFLOW_REF||e.GITHUB_ACTOR!=='Bernds-tech'||e.GITHUB_ACTOR_ID!=='270165082'||e.GITHUB_RUN_ATTEMPT!=='1'))block('deletion_dispatch');
 if(mode==='media-probe'&&(e.FANMIND_ENABLE_NON_PRODUCTION_WRITES!=='false'||e.FANMIND_NON_PRODUCTION_WRITE_ACK!==''))block('probe_write_gate');
 const keys=['MEDIA_CHARACTER_ID','STAGING_WORKSPACE_ID','SECOND_WORKSPACE_ID','OWNER_ID','FOREIGN_OWNER_ID'];
 const ids={...Object.fromEntries(keys.map(k=>[k,e[`FANMIND_CHAT_ADMIN_${k}`]])),STAGING_WORKSPACE_ID:OPERATOR_WORKSPACE,OWNER_ID:OPERATOR_USER};
 if(ids.MEDIA_CHARACTER_ID!==MEDIA_ACCEPTANCE_CHARACTER_ID)block('fixture_binding');
 if(Object.values(ids).some(v=>!uuid.test(v??''))||new Set(Object.values(ids)).size!==keys.length)block('fixture_binding');
 return {version:1,sha:e.GITHUB_SHA,run:e.GITHUB_RUN_ID,attempt:e.GITHUB_RUN_ATTEMPT,mode,ids,marker:`FM1425-E2E-${e.GITHUB_RUN_ID}-${e.GITHUB_RUN_ATTEMPT}`};
}
export function assertMediaWriteApproval(e){
 const approvals={
  'media-acceptance':'approve-synthetic-media-lifecycle-and-cleanup',
  [MEDIA_DELETION_MODE]:'approve-synthetic-media-deletion-and-cleanup',
 };
 const confirmation=approvals[e.FANMIND_CHAT_ADMIN_MEDIA_MODE];
 if(!confirmation||e.FANMIND_CHAT_ADMIN_MEDIA_WRITE_APPROVAL!==confirmation||e.FANMIND_ENABLE_NON_PRODUCTION_WRITES!=='true'||e.FANMIND_NON_PRODUCTION_WRITE_ACK!=='I_UNDERSTAND_NON_PRODUCTION_ONLY')block('write_approval');
}
export function assertMediaFixture(library,binding){
 const c=library?.character;
 if(!c||c.id!==binding.ids.MEDIA_CHARACTER_ID||c.workspace_id!==binding.ids.STAGING_WORKSPACE_ID||c.display_name!==MEDIA_ACCEPTANCE_MODEL||c.status!=='active'||!Number.isSafeInteger(c.revision)||!library.catalogue_enabled||!library.video_enabled||!library.pricing_v2_enabled||!Array.isArray(library.assets)||!Array.isArray(library.folders))block('model_or_flags');
 for(const row of [...library.assets,...library.folders])if(row.workspace_id!==c.workspace_id||row.character_id!==c.id||!uuid.test(row.id)||!Number.isSafeInteger(row.revision))block('resource_binding');
 const evening=library.folders.filter(f=>f.name==='Abendkleidung');
 if(evening.length!==1)block('preserved_category');
 const price=c.sales_playbook?.offers?.find(o=>o.id===evening[0].offer_id);
 if(price?.currency!=='EUR'||price.recommendedPriceMinor!==2500)block('preserved_price');
 return c;
}
export function ownsMediaResource(row,binding,kind){
 if(binding.mode===MEDIA_DELETION_MODE&&(kind!=='asset'||row?.media_type!=='video'||row?.folder_id!==null||row?.original_filename!==`${binding.marker}.mp4`))return false;
 return row?.workspace_id===binding.ids.STAGING_WORKSPACE_ID&&row.character_id===binding.ids.MEDIA_CHARACTER_ID&&uuid.test(row.id??'')&&(kind==='asset'?[`${binding.marker}.png`,`${binding.marker}.mp4`].includes(row.original_filename):[`${binding.marker}-images`,`${binding.marker}-child`,`${binding.marker}-renamed`,`${binding.marker}-videos`].includes(row.name));
}
export function originalState(library,binding){
 const ownAssets=library.assets.filter(a=>ownsMediaResource(a,binding,'asset'));
 const ownFolders=library.folders.filter(f=>ownsMediaResource(f,binding,'folder'));
 const ownOffers=new Set(binding.mode===MEDIA_DELETION_MODE?[]:[...ownAssets,...ownFolders].map(r=>`media_${r.id.replaceAll('-','')}`));
 const {revision,updated_at,...character}=library.character;
 void revision;void updated_at;
 return {character:{...character,sales_playbook:{...character.sales_playbook,offers:character.sales_playbook.offers.filter(o=>!ownOffers.has(o.id))}},assets:library.assets.filter(a=>!ownAssets.includes(a)),folders:library.folders.filter(f=>!ownFolders.includes(f)),policy:library.policy};
}
export function mediaRequestAllowed(raw,method,binding,body,expectedDeletionAsset){
 let u;try{u=new URL(raw);}catch{return false;}
 if(u.username||u.password||u.hash)return false;
 if(u.origin===`https://${MEDIA_ACCEPTANCE_REF}.supabase.co`)return method==='POST'&&['/auth/v1/token','/auth/v1/logout'].includes(u.pathname)||method==='GET'&&u.pathname==='/auth/v1/user';
 if(u.origin!==MEDIA_ACCEPTANCE_ORIGIN)return false;
 if(['GET','HEAD'].includes(method))return true;
 if(method==='POST'&&u.pathname==='/api/auth/session')return true;
 if(!body||body.character_id!==binding.ids.MEDIA_CHARACTER_ID)return false;
 if(['media-acceptance',MEDIA_DELETION_MODE].includes(binding.mode)){
 if(u.pathname==='/api/chatadmin/media'&&method==='PATCH'){
  return !u.search&&Object.keys(body).length===5&&body.action==='verify_delete'
    &&uuid.test(expectedDeletionAsset??'')&&body.id===expectedDeletionAsset
    &&Number.isSafeInteger(body.revision)&&body.revision>0
    &&Number.isSafeInteger(body.character_revision)&&body.character_revision>0;
 }
 }
 if(binding.mode===MEDIA_DELETION_MODE){
  if(!Number.isSafeInteger(body.character_revision)||body.character_revision<1)return false;
  if(u.pathname==='/api/chatadmin/media'&&method==='DELETE')return !u.search&&Object.keys(body).length===4&&uuid.test(expectedDeletionAsset??'')&&body.id===expectedDeletionAsset&&Number.isSafeInteger(body.revision)&&body.revision>0;
  if(u.pathname!=='/api/chatadmin/media/catalogue'||method!=='POST'||u.search||Object.keys(body).length!==7||
   body.original_name!==`${binding.marker}.mp4`||body.media_type!=='video'||body.folder_id!==null||body.rights_confirmed!==true||
   typeof body.data!=='string'||body.data.length>16_384)return false;
  const bytes=Buffer.from(body.data,'base64');
  return bytes.toString('base64')===body.data&&createHash('sha256').update(bytes).digest('hex')===MEDIA_ACCEPTANCE_VIDEO_SHA256;
 }
 if(binding.mode!=='media-acceptance')return false;
 return u.pathname==='/api/chatadmin/media/catalogue'&&(method==='POST'||method==='PATCH'&&['save_folder','delete_folder','move_asset','save_asset_price'].includes(body.action))||u.pathname==='/api/chatadmin/media'&&method==='DELETE';
}

export function mediaDeletionStorageUrl(binding,asset){
 if(binding.mode!==MEDIA_DELETION_MODE||!ownsMediaResource(asset,binding,'asset'))block('deletion_storage_binding');
 return `https://${MEDIA_ACCEPTANCE_REF}.supabase.co/storage/v1/object/authenticated/chat-character-media/${binding.ids.STAGING_WORKSPACE_ID}/${binding.ids.MEDIA_CHARACTER_ID}/${asset.id}.mp4`;
}

// Exact existing Operator binding, not a synthetic-marker exemption for arbitrary owners.
export function mediaOwnerMappingSql(b){
 if(b.ids.MEDIA_CHARACTER_ID!==MEDIA_ACCEPTANCE_CHARACTER_ID||b.ids.STAGING_WORKSPACE_ID!==OPERATOR_WORKSPACE||b.ids.OWNER_ID!==OPERATOR_USER)block('synthetic_owner_model_mapping');
 return `SELECT count(*) FROM public.chat_characters c JOIN public.workspaces w ON w.id=c.workspace_id JOIN public.workspace_chat_admin_capabilities cap ON cap.workspace_id=w.id JOIN auth.users u ON u.id=w.owner_user_id WHERE c.id='${MEDIA_ACCEPTANCE_CHARACTER_ID}' AND c.workspace_id='${OPERATOR_WORKSPACE}' AND c.display_name='${MEDIA_ACCEPTANCE_MODEL}' AND c.status='active' AND w.owner_user_id='${OPERATOR_USER}' AND w.name='${OPERATOR_NAME}' AND w.test_access_flags->>'staging_operator_workspace'='true' AND cap.granted_to_user_id=u.id AND cap.chat_admin_multi_character AND NOT EXISTS(SELECT 1 FROM public.account_deletion_requests d WHERE d.user_id=u.id AND d.status='processing')`;
}
export function assertMediaStoragePresent(query,b,asset){
 const extension=asset.media_type==='video'?'mp4':'webp';
 if(!ownsMediaResource(asset,b,'asset'))block('storage_scope');
 if(query(`SELECT count(*) FROM storage.objects WHERE bucket_id='chat-character-media' AND name='${b.ids.STAGING_WORKSPACE_ID}/${b.ids.MEDIA_CHARACTER_ID}/${asset.id}.${extension}' AND owner_id='${b.ids.OWNER_ID}'`)!=='1')block('storage_presence');
}
export function singleMediaUpload(l,b,ext,kind,folderId){
 const assets=l.assets.filter(a=>a.original_filename===`${b.marker}.${ext}`);
 if(assets.length!==1||!ownsMediaResource(assets[0],b,'asset')||assets[0].media_type!==kind||assets[0].folder_id!==folderId||!assets[0].available||assets[0].deleted)block('upload_binding');
 return assets[0];
}
export async function mediaExerciseWithCleanup(exercise,cleanup){
 let exerciseError,exerciseFailed=false;
 try{await exercise();}catch(error){exerciseFailed=true;exerciseError=error;}
 try{await cleanup();}catch(cleanupError){
  if(exerciseFailed)throw new AggregateError([exerciseError,cleanupError],'MEDIA_ACCEPTANCE_BLOCKED=exercise_and_cleanup');
  throw cleanupError;
 }
 if(exerciseFailed)throw exerciseError;
}


// Verify a pending deletion through the same asset binding, never another DELETE.
export async function confirmPendingMediaDeletion(response,b,assetId,verify,{
 now=()=>performance.now(), sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),
}={}){
 const started=now(),deadline=started+70_000;
 for(const offset of [2_000,6_000,14_000,28_000,44_000,60_000]){
  if(response.status()!==202)return response;
  const data=await response.json().catch(()=>null);
  const fields=data?.assets;
  const matches=Array.isArray(fields)?fields.filter(asset=>asset?.id===assetId):[];
  if(data?.deletion_pending!==true||data.character?.id!==b.ids.MEDIA_CHARACTER_ID
   ||data.character?.workspace_id!==b.ids.STAGING_WORKSPACE_ID
   ||!Number.isSafeInteger(data.character.revision)||data.character.revision<1
   ||matches.length!==1||!ownsMediaResource(matches[0],b,'asset')
   ||matches[0].deleted!==true||!Number.isSafeInteger(matches[0].revision)||matches[0].revision<1)block('media_pending_binding');
  const delay=started+offset-now();
  if(delay>0)await sleep(delay);
  const remaining=Math.floor(deadline-now());
  if(remaining<=0)block('media_cleanup_pending_deadline');
  response=await verify({action:'verify_delete',character_id:b.ids.MEDIA_CHARACTER_ID,character_revision:data.character.revision,id:assetId,revision:matches[0].revision},Math.min(12_000,remaining));
  if(now()>deadline)block('media_cleanup_pending_deadline');
 }
 if(response.status()===202)block('media_cleanup_pending_deadline');
 return response;
}


// Only explicit run-bound recovery may retry an unconfirmed object deletion.
// The exact positively identified origin row must still exist. A 202 with
// a cache hit is never routed back through DELETE.
export async function recoverUnconfirmedMediaDeletion(response,{recovery=false,proveOriginPresent,retry}){
 if(!recovery||response.status()!==400)return response;
 const data=await response.json().catch(()=>null);
 if(data?.error!=='media_cleanup_unverified')return response;
 if(await proveOriginPresent()!==true)return response;
 return retry();
}

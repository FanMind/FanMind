#!/usr/bin/env node
import {readFileSync,writeFileSync,renameSync,rmSync,openSync,closeSync,fstatSync,constants} from 'node:fs';
import {join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {normalizeChatAdminSalesPlaybook} from '../../src/lib/chatAdminSalesPlaybook.mjs';
import {isChatAdminStorageObjectAbsent} from '../../src/lib/chatAdminStorageAbsence.mjs';
import {privatePassfileSnapshot} from './website-chat-retention-staging-runner.mjs';
import {storageGuardStateSql} from './chat-admin-media-storage-control.mjs';
import {MEDIA_ACCEPTANCE_MODEL,MEDIA_ACCEPTANCE_ORIGIN as APP,MEDIA_ACCEPTANCE_REF,MEDIA_ACCEPTANCE_VIDEO_SHA256,MEDIA_DELETION_MODE,mediaDeletionStorageUrl,mediaAcceptanceBinding,assertMediaWriteApproval,assertMediaFixture,ownsMediaResource,originalState,mediaRequestAllowed,block,digest,mediaOwnerMappingSql,assertMediaStoragePresent,singleMediaUpload,mediaExerciseWithCleanup,confirmPendingMediaDeletion,recoverUnconfirmedMediaDeletion} from './chat-admin-media-acceptance-policy.mjs';
const sources=['scripts/operations/chat-admin-media-acceptance.mjs','scripts/operations/chat-admin-media-acceptance-policy.mjs','.github/workflows/chat-admin-manual-flow-staging.yml','src/lib/stagingOperatorIdentity.mjs'];
const deletionSources=['.github/workflows/chat-admin-media-deletion-staging.yml','src/lib/chatAdminStorageAbsence.mjs'];
const sourceHash=b=>createHash('sha256').update(Buffer.concat([...sources,...(b.mode===MEDIA_DELETION_MODE?deletionSources:[])].map(f=>readFileSync(f)))).digest('hex');
const fixtureHashes={png:'9422141015adb7dd3fd44443c1bc03f25d7755f6b3f0049f4fa076f20c8da08f',mp4:MEDIA_ACCEPTANCE_VIDEO_SHA256};
function fixture(ext){const bytes=readFileSync(`tests/fixtures/chat-admin-media/neutral.${ext}`);if(createHash('sha256').update(bytes).digest('hex')!==fixtureHashes[ext])block('fixture_hash');return bytes;}
function receiptPath(e){if(!isAbsolute(e.RUNNER_TEMP??''))block('receipt_path');return join(e.RUNNER_TEMP,'fanmind-chatadmin-media-recovery.json');}
export function saveMediaRecovery(e,value){const p=receiptPath(e),tmp=`${p}.tmp`;writeFileSync(tmp,JSON.stringify(value),{mode:0o600,flag:'wx'});renameSync(tmp,p);}
export function loadMediaRecovery(e,b){
 const p=receiptPath(e);
 let fd;let r;
 try{fd=openSync(p,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);const stat=fstatSync(fd);if(!stat.isFile()||stat.nlink!==1||(stat.mode&0o777)!==0o600||stat.uid!==process.getuid()||stat.size>16384)block('receipt_file');r=JSON.parse(readFileSync(fd,'utf8'));}
 catch(error){if(error?.code==='ENOENT')block('receipt_missing');if(error?.code==='ELOOP')block('receipt_file');throw error;}finally{if(fd!==undefined)closeSync(fd);}
 const deletionOnly=b.mode===MEDIA_DELETION_MODE,folderCount=deletionOnly?0:3;
 if(!r||digest(r.binding)!==digest(b)||r.source!==sourceHash(b)||!Array.isArray(r.offerIds)||r.offerIds.length>(deletionOnly?0:5)||new Set(r.offerIds).size!==r.offerIds.length||r.offerIds.some(id=>!/^media_[a-f0-9]{32}$/u.test(id))||!Array.isArray(r.assetIds)||r.assetIds.length>(deletionOnly?1:2)||r.assetIds.some(id=>!/^[a-f0-9-]{36}$/u.test(id))||!Array.isArray(r.folderIds)||r.folderIds.length!==folderCount||new Set(r.folderIds).size!==folderCount||r.folderIds.some(id=>!/^[a-f0-9-]{36}$/u.test(id))||!/^[a-f0-9]{64}$/u.test(r.baseline??'')||!/^\d+:[a-f0-9]{32}$/u.test(r.storage??''))block('receipt_binding');return r;
}

function database(e,b){
 if(e.FANMIND_PRODUCTION_DB_HOST!=='db.drqkpdvtbbrrdwmtrodz.supabase.co'||!e.PGHOST||e.PGHOST!==e.FANMIND_TARGET_DB_HOST||e.PGHOST===e.FANMIND_PRODUCTION_DB_HOST||e.PGUSER!==`postgres.${MEDIA_ACCEPTANCE_REF}`||e.PGSSLMODE!=='verify-full'||e.PGPORT!=='5432'||e.PGDATABASE!=='postgres'||!e.PGSSLROOTCERT||!e.PGPASSFILE)block('database_binding');
 const frozen=privatePassfileSnapshot(e);
 const query=sql=>{const p=spawnSync('psql',['--no-password','--no-psqlrc','-Atq','-v','ON_ERROR_STOP=1'],{env:{PATH:'/usr/bin:/bin',LANG:'C',PGHOST:e.PGHOST,PGPORT:'5432',PGDATABASE:'postgres',PGUSER:e.PGUSER,PGSSLMODE:'verify-full',PGSSLROOTCERT:e.PGSSLROOTCERT,PGPASSFILE:frozen.snapshotPath,PGCONNECT_TIMEOUT:'10',PGOPTIONS:'-c default_transaction_read_only=on -c statement_timeout=10000'},input:`BEGIN READ ONLY;${sql};ROLLBACK;`,encoding:'utf8',timeout:15000,maxBuffer:65536});if(p.status!==0||p.error)block('database_read');return p.stdout.trim();};
 const c=b.ids.MEDIA_CHARACTER_ID,w=b.ids.STAGING_WORKSPACE_ID;
 return {query,close:()=>rmSync(frozen.directory,{force:true,recursive:true}),
  preflight(){if(query(storageGuardStateSql())!=='ready')block('guard_not_ready');
   if(query(mediaOwnerMappingSql(b))!=='1')block('synthetic_owner_model_mapping');
   if(b.mode!==MEDIA_DELETION_MODE&&query(`SELECT count(*) FROM public.workspaces w JOIN auth.users u ON u.id=w.owner_user_id WHERE w.id='${b.ids.SECOND_WORKSPACE_ID}' AND u.id='${b.ids.FOREIGN_OWNER_ID}' AND w.test_access_flags->>'staging_synthetic_fixture'='true' AND u.raw_user_meta_data->>'fanmind_staging_fixture_version'='1'`)!=='1')block('secondary_fixture_mapping');},
  storage(){return query(`SELECT count(*)::text||':'||md5(coalesce(string_agg(name||':'||coalesce(owner_id,''),',' ORDER BY name),'')) FROM storage.objects WHERE bucket_id='chat-character-media' AND name LIKE '${w}/${c}/%'`);},
  present(asset){assertMediaStoragePresent(query,b,asset);}
 };
}
async function version(request,b){const response=await request.get(`${APP}/api/version`,{maxRedirects:0,timeout:15000});if(response.status()!==200)block('version');const v=await response.json();if(v.application!=='fanmind'||v.runtimeEnvironment!=='staging'||v.releaseCommit!==b.sha)block('release_mismatch');}
async function session(browser,e,b,secondary=false){
 const {expect}=await import('@playwright/test');
 const context=await browser.newContext({baseURL:APP,serviceWorkers:'block',acceptDownloads:false});const page=await context.newPage();page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(30000);let violation=false,auth;
 await context.route('**/*',async route=>{const r=route.request();let body;try{body=r.postDataJSON();}catch{/* non-JSON */}if(!mediaRequestAllowed(r.url(),r.method(),b,body)){violation=true;await route.abort();return;}try{const response=await route.fetch({maxRedirects:0,maxRetries:0,timeout:45000});if(response.status()>=300&&response.status()<400){violation=true;await route.abort();return;}await route.fulfill({response});}catch{violation=true;await route.abort().catch(()=>{});}});
 const prefix=secondary?'FANMIND_STAGING_E2E_SECONDARY':'FANMIND_STAGING_ADMIN_E2E';
 try{for(const suffix of ['EMAIL','PASSWORD'])if(typeof e[`${prefix}_${suffix}`]!=='string'||!e[`${prefix}_${suffix}`]||/[\r\n]/u.test(e[`${prefix}_${suffix}`]))block('credentials_missing');
 await page.goto('/login');await page.getByRole('textbox',{name:'E-Mail',exact:true}).fill(e[`${prefix}_EMAIL`]);await page.locator('input[name="password"]').fill(e[`${prefix}_PASSWORD`]);
 const pending=page.waitForResponse(r=>new URL(r.url()).origin===`https://${MEDIA_ACCEPTANCE_REF}.supabase.co`&&new URL(r.url()).pathname==='/auth/v1/token',{timeout:30000});await page.getByRole('button',{name:/Einloggen/u}).click();const response=await pending;if(response.status()!==200)block('login');auth=await response.json();auth.apikey=response.request().headers().apikey;if(auth.user?.id!==b.ids[secondary?'FOREIGN_OWNER_ID':'OWNER_ID']||typeof auth.access_token!=='string')block('login_identity');await expect(page).toHaveURL(/\/dashboard(?:\?|$)/u,{timeout:30000});
 return {context,page,check(){if(violation)block('network_boundary');},
  readDeletionStorage(asset,signal){
   if(secondary||typeof auth.apikey!=='string'||!auth.apikey)block('deletion_storage_session');
   return fetch(mediaDeletionStorageUrl(b,asset),{headers:{apikey:auth.apikey,Authorization:`Bearer ${auth.access_token}`},cache:'no-store',redirect:'error',signal});
  },
  async close(){try{if(auth?.access_token){const r=await context.request.post(`https://${MEDIA_ACCEPTANCE_REF}.supabase.co/auth/v1/logout?scope=local`,{headers:{apikey:auth.apikey,Authorization:`Bearer ${auth.access_token}`},maxRedirects:0,timeout:15000});if(!r.ok())block('session_cleanup');}}finally{await context.close();}}};
 }catch(error){try{if(auth?.access_token)await context.request.post(`https://${MEDIA_ACCEPTANCE_REF}.supabase.co/auth/v1/logout?scope=local`,{headers:{apikey:auth.apikey,Authorization:`Bearer ${auth.access_token}`},maxRedirects:0,timeout:15000});}finally{await context.close();}throw error;}
}
async function appRequest(actor,b,path,method='GET',body,expectedDeletionAsset,timeout=45000){if(!mediaRequestAllowed(`${APP}${path}`,method,b,body,expectedDeletionAsset))block('request_boundary');const r=await actor.context.request.fetch(`${APP}${path}`,{method,data:body,headers:{Origin:APP},maxRedirects:0,timeout});return r;}
async function library(actor,b){const r=await appRequest(actor,b,`/api/chatadmin/media?character_id=${b.ids.MEDIA_CHARACTER_ID}`);if(r.status()!==200)block('library_unavailable');const value=await r.json();assertMediaFixture(value,b);return value;}
function preserved(l,b,offerIds=[]){const value=originalState(l,b);value.character.sales_playbook.offers=value.character.sales_playbook.offers.filter(o=>!offerIds.includes(o.id));return digest(value);}
async function catalogue(actor,b,body){const l=await library(actor,b);const r=await appRequest(actor,b,'/api/chatadmin/media/catalogue','PATCH',{...body,character_id:b.ids.MEDIA_CHARACTER_ID,character_revision:l.character.revision});if(r.status()!==200)block('catalogue_mutation');return library(actor,b);}
async function denied(actor,b,asset){for(const path of [`/api/chatadmin/media?character_id=${b.ids.MEDIA_CHARACTER_ID}`,...(asset?[`/api/chatadmin/media?character_id=${b.ids.MEDIA_CHARACTER_ID}&id=${asset.id}`]:[])]){const r=await appRequest(actor,b,path);if(![401,403].includes(r.status()))block('foreign_read');}}
const price=name=>({name,currency:'EUR',start_minor:3500,minimum_minor:3500,maximum_minor:3500,requires_confirmation:true,negotiation_allowed:false,special_discounts_allowed:false});
async function cleanup(actor,b,e,db,receipt,{recovery=false}={}){
 const {expect}=await import('@playwright/test');
 await version(actor.context.request,b);db.preflight();let l=await library(actor,b);
 for(const a of l.assets.filter(a=>ownsMediaResource(a,b,'asset'))){if(!receipt.assetIds.includes(a.id))receipt.assetIds.push(a.id);const offer=`media_${a.id.replaceAll('-','')}`;if(!receipt.offerIds.includes(offer))receipt.offerIds.push(offer);}
 for(const id of receipt.folderIds){const offer=`media_${id.replaceAll('-','')}`;if(!receipt.offerIds.includes(offer))receipt.offerIds.push(offer);}saveMediaRecovery(e,receipt);
 if(preserved(l,b,receipt.offerIds)!==receipt.baseline)block('baseline_drift');
 // Remove only newly introduced offers through the normal revision-bound Model API.
 const ours=l.character.sales_playbook.offers.filter(o=>receipt.offerIds.includes(o.id));
 if(ours.some(o=>!o.name.startsWith(b.marker)))block('price_cleanup_binding');
 if(ours.length){assertMediaFixture(l,b);const body={...l.character,sales_playbook:{...l.character.sales_playbook,offers:l.character.sales_playbook.offers.filter(o=>!receipt.offerIds.includes(o.id))}};const r=await actor.context.request.patch(`${APP}/api/chatadmin/characters`,{headers:{Origin:APP},data:body,maxRedirects:0,timeout:30000});if(r.status()!==200)block('price_cleanup');l=await library(actor,b);}
 for(const a of l.assets.filter(a=>ownsMediaResource(a,b,'asset'))){l=await library(actor,b);const current=l.assets.find(x=>x.id===a.id);if(!current)continue;const started=performance.now();const r=await finishFixtureDeletion(actor,b,l,current,db,{recovery});if(r.status()!==200){console.error(`CHATADMIN_MEDIA_CLEANUP_FAILURE=${JSON.stringify(await mediaUploadFailureDiagnostic(r,performance.now()-started))}`);block('media_cleanup');}const gone=await appRequest(actor,b,`/api/chatadmin/media?character_id=${b.ids.MEDIA_CHARACTER_ID}&id=${a.id}`);if(![400,403].includes(gone.status()))block('deleted_preview');}
 // Children first; a nonempty or foreign folder never reaches a delete request.
 for(const id of [...receipt.folderIds].reverse()){l=await library(actor,b);const folder=l.folders.find(f=>f.id===id);if(!folder)continue;if(!ownsMediaResource(folder,b,'folder')||l.assets.some(a=>a.folder_id===id)||l.folders.some(f=>f.parent_id===id))block('folder_cleanup_scope');await catalogue(actor,b,{action:'delete_folder',id,revision:folder.revision});}
 l=await library(actor,b);if(preserved(l,b)!==receipt.baseline||db.storage()!==receipt.storage)block('cleanup_postflight');
 await expect.poll(async()=>preserved(await library(actor,b),b),{timeout:10000}).toBe(receipt.baseline);
 receipt.cleaned=true;saveMediaRecovery(e,receipt);
}
export function assertMediaUploadRevision(loaded,current,b){
 assertMediaFixture(loaded,b);assertMediaFixture(current,b);
 if(loaded.character.revision!==current.character.revision)block('upload_revision');
}
const uploadErrorCodes=new Set(['stale_media_context','unauthenticated','resource_forbidden','untrusted_origin','invalid_media_body','invalid_media_binding','invalid_media_file','invalid_media_kind','media_rights_required','media_library_limit','media_folder_binding_invalid','media_video_not_enabled','media_catalogue_not_enabled','media_not_enabled','invalid_video','invalid_video_size','invalid_image','invalid_image_size','media_processing_busy','rate_limited','media_store_unavailable','media_object_unavailable','media_catalogue_unavailable','media_upload_incomplete','media_cleanup_unverified','media_deleted']);
export async function mediaUploadFailureDiagnostic(response,measuredDuration=-1){
 const result={status:0,error:'unclassified',duration_ms:-1};
 if(!response)return result;
 try{
  const status=response.status();if(Number.isInteger(status)&&status>=100&&status<=599)result.status=status;
  if(typeof response.finished==='function')await response.finished();
  const duration=typeof response.request==='function'?response.request().timing().responseEnd:measuredDuration;
  if(Number.isFinite(duration)&&duration>=0&&duration<=600000)result.duration_ms=Math.ceil(duration);
  const headers=response.headers();if(headers['content-type']?.split(';')[0].trim()!=='application/json')return result;
  if(headers['content-length']!==undefined&&(!/^\d+$/u.test(headers['content-length'])||Number(headers['content-length'])>1024))return result;
  const bytes=await response.body();if(bytes.length>1024)return result;
  const body=JSON.parse(bytes.toString('utf8'));
  if(body&&typeof body==='object'&&!Array.isArray(body)&&uploadErrorCodes.has(body.error))result.error=body.error;
 }catch{/* Never emit raw response, request, header or transport diagnostics. */}
 return result;
}
async function exercise(owner,foreign,b,e,db,receipt){
 const {expect}=await import('@playwright/test');const page=owner.page;
 let l=await library(owner,b);if(preserved(l,b)!==receipt.baseline||db.storage()!==receipt.storage)block('prewrite_drift');assertMediaWriteApproval(e);
 const [parent,videoFolder,child]=receipt.folderIds;
 for(const [id,name,kind,parent_id] of [[parent,`${b.marker}-images`,'image',null],[videoFolder,`${b.marker}-videos`,'video',null],[child,`${b.marker}-child`,'image',parent]])await catalogue(owner,b,{action:'save_folder',folder:{id,name,kind,parent_id,revision:0},price:null});
 l=await library(owner,b);let folder=l.folders.find(f=>f.id===child);await catalogue(owner,b,{action:'save_folder',folder:{...folder,name:`${b.marker}-renamed`,parent_id:null},price:null});l=await library(owner,b);folder=l.folders.find(f=>f.id===child);if(folder.name!==`${b.marker}-renamed`||folder.parent_id!==null)block('rename_move');await catalogue(owner,b,{action:'save_folder',folder:{...folder,parent_id:parent},price:null});
 await page.goto('/chatadmin');await page.getByRole('button',{name:`${MEDIA_ACCEPTANCE_MODEL} Aktiv`,exact:true}).click();await page.getByRole('button',{name:'Model-Einstellungen',exact:true}).click();
 const [loadedResponse]=await Promise.all([
  page.waitForResponse(r=>{const u=new URL(r.url());return u.origin===APP&&u.pathname==='/api/chatadmin/media'&&u.searchParams.get('character_id')===b.ids.MEDIA_CHARACTER_ID&&!u.searchParams.has('id')&&r.request().method()==='GET';},{timeout:15000}),
  page.getByRole('button',{name:'Medien & Preise',exact:true}).click(),
 ]);
 if(loadedResponse.status()!==200)block('upload_library');let uiLibrary=await loadedResponse.json();assertMediaUploadRevision(uiLibrary,await library(owner,b),b);
 await page.getByRole('button',{name:`${b.marker}-images öffnen`,exact:true}).click();await expect(page.getByRole('heading',{name:`Ordnerinhalt: ${b.marker}-images`,exact:true})).toBeVisible();await page.getByRole('navigation',{name:'Unterordner',exact:true}).getByRole('button',{name:`📁 ${b.marker}-renamed öffnen`,exact:true}).click();await expect(page.getByRole('heading',{name:`Ordnerinhalt: ${b.marker}-renamed`,exact:true})).toBeVisible();await page.getByRole('button',{name:'Eine Ebene zurück',exact:true}).click();
 for(const [ext,kind,folderId] of [['png','image',child],['mp4','video',videoFolder]]){
  const upload=page.getByRole('group',{name:'Medien hochladen',exact:true});await upload.getByRole('combobox',{name:'Medientyp',exact:true}).selectOption(kind);await upload.getByRole('combobox',{name:'Zielordner',exact:true}).selectOption(folderId);await upload.locator('input[type="file"]').setInputFiles({name:`${b.marker}.${ext}`,mimeType:kind==='image'?'image/png':'video/mp4',buffer:fixture(ext)});await upload.getByRole('checkbox').check();
  const uploadButton=upload.getByRole('button',{name:'Hochladen',exact:true});await expect(uploadButton).toBeEnabled();assertMediaUploadRevision(uiLibrary,await library(owner,b),b);
  let response;
  try{[response]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).origin===APP&&new URL(r.url()).pathname==='/api/chatadmin/media/catalogue'&&r.request().method()==='POST',{timeout:45000}),uploadButton.click()]);}
  catch{console.error(`CHATADMIN_MEDIA_UPLOAD_FAILURE=${JSON.stringify(await mediaUploadFailureDiagnostic())}`);block('upload');}
  if(response.status()!==200){console.error(`CHATADMIN_MEDIA_UPLOAD_FAILURE=${JSON.stringify(await mediaUploadFailureDiagnostic(response))}`);block('upload');}
  uiLibrary=await response.json();assertMediaFixture(uiLibrary,b);
  l=await library(owner,b);const a=singleMediaUpload(l,b,ext,kind,folderId);receipt.assetIds.push(a.id);saveMediaRecovery(e,receipt);db.present(a);await denied(foreign,b,a);const anonymous=await owner.context.browser().newContext({baseURL:APP,serviceWorkers:'block'});try{const deniedPreview=await anonymous.request.get(`${APP}/api/chatadmin/media?character_id=${b.ids.MEDIA_CHARACTER_ID}&id=${a.id}`,{maxRedirects:0,timeout:15000});if(![401,403].includes(deniedPreview.status()))block('anonymous_preview');}finally{await anonymous.close();}
  const preview=await appRequest(owner,b,`/api/chatadmin/media?character_id=${b.ids.MEDIA_CHARACTER_ID}&id=${a.id}`);if(preview.status()!==200||preview.headers()['content-type']!==(kind==='image'?'image/webp':'video/mp4')||!preview.headers()['cache-control']?.includes('private')||(await preview.body()).length===0)block('private_preview');
 }
 // Show actual decoded media in Chromium, with all browser requests still restricted.
 await page.reload();await page.getByRole('button',{name:`${MEDIA_ACCEPTANCE_MODEL} Aktiv`,exact:true}).click();await page.getByRole('button',{name:'Model-Einstellungen',exact:true}).click();await page.getByRole('button',{name:'Medien & Preise',exact:true}).click();
 const imageCard=page.locator('article').filter({has:page.getByText(`${b.marker}.png`,{exact:true})});await expect(imageCard.locator('img')).toBeVisible();await expect.poll(()=>imageCard.locator('img').evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
 const videoCard=page.locator('article').filter({has:page.getByText(`${b.marker}.mp4`,{exact:true})});const video=videoCard.locator('video');await expect(video).toBeVisible();await video.evaluate(async el=>{el.muted=true;await el.play();});await expect.poll(()=>video.evaluate(el=>el.currentTime>0)).toBe(true);await video.evaluate(el=>el.pause());
 l=await library(owner,b);const a=l.assets.find(x=>x.original_filename===`${b.marker}.png`);const offer=`media_${a.id.replaceAll('-','')}`;receipt.offerIds.push(offer);saveMediaRecovery(e,receipt);await catalogue(owner,b,{action:'save_asset_price',id:a.id,revision:a.revision,price:price(`${b.marker}-file`)});
 l=await library(owner,b);const saved=l.assets.find(x=>x.id===a.id);if(saved.offer_id!==offer||l.character.sales_playbook.offers.find(o=>o.id===offer)?.recommendedPriceMinor!==3500)block('file_price_reload');
 // No other Model is mutated; the existing foreign Owner must be denied.
 const foreignMutation=await appRequest(foreign,b,'/api/chatadmin/media','DELETE',{character_id:b.ids.MEDIA_CHARACTER_ID,character_revision:l.character.revision,id:saved.id,revision:saved.revision});if(![401,403].includes(foreignMutation.status()))block('foreign_write');
 const folderPrice=price(`${b.marker}-category`);l=await library(owner,b);folder=l.folders.find(f=>f.id===child);await catalogue(owner,b,{action:'save_folder',folder,price:folderPrice});assertMediaFixture(await library(owner,b),b);
 owner.check();foreign.check();
}
function videoCacheStatus(response){
 if(response.status!==200||response.headers.get('content-type')?.split(';')[0].trim()!=='video/mp4')return null;
 return response.headers.get('cf-cache-status')?.toUpperCase();
}

export async function warmDeletionCdn(read){
 for(let attempt=0;attempt<3;attempt++){
  const response=await read(AbortSignal.timeout(5_000));
  const status=videoCacheStatus(response);
  if(!response.body)return false;
  if(!['HIT','MISS','EXPIRED','DYNAMIC'].includes(status)){
   await response.body.cancel();
   return false;
  }
  // A hosted runner may be routed to a different cache than the app. Consume
  // the small synthetic response completely to warm that cache without keeping bytes.
  const body=response.body.getReader();
  let length=0;
  try{
   while(true){
    const chunk=await body.read();
    if(chunk.done)break;
    length+=chunk.value.byteLength;
    if(length>256*1024)return false;
   }
  }finally{await body.cancel().catch(()=>{});}
  if(length===0)return false;
  if(status==='HIT')return true;
 }
 return false;
}

export async function observeDeletionCdnAbsence(read,{now=()=>performance.now(),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 // Supabase's documented invalidation window is 60 seconds. This observer is
 // read-only and does not change the application's independent DELETE deadline.
 const start=now(),deadline=start+60_000;
 for(const offset of [0,1_000,3_000,7_000,15_000,30_000,45_000,59_000]){
  const pause=start+offset-now();
  if(pause>0)await sleep(pause);
  const remaining=Math.floor(deadline-now());
  if(remaining<=0)return false;
  const response=await read(AbortSignal.timeout(Math.min(5_000,remaining)));
  if(await isChatAdminStorageObjectAbsent(response))return now()<=deadline;
  if(videoCacheStatus(response)!=='HIT')return false;
 }
 return false;
}

function deletionFixture(l,b,receipt){
 const candidates=l.assets.filter(asset=>asset.original_filename===`${b.marker}.mp4`);
 if(candidates.length>1||candidates.some(asset=>!ownsMediaResource(asset,b,'asset')||
  receipt.assetIds.length>0&&receipt.assetIds[0]!==asset.id))block('deletion_fixture_binding');
 return candidates[0];
}

function deleteFixture(owner,b,l,asset){
 return appRequest(owner,b,'/api/chatadmin/media','DELETE',{
  character_id:b.ids.MEDIA_CHARACTER_ID,character_revision:l.character.revision,id:asset.id,revision:asset.revision,
 },asset.id);
}

async function verifyFixtureDeletion(owner,b,l,asset){
 return appRequest(owner,b,'/api/chatadmin/media','PATCH',{
  action:'verify_delete',character_id:b.ids.MEDIA_CHARACTER_ID,character_revision:l.character.revision,id:asset.id,revision:asset.revision,
 },asset.id,12_000);
}
async function resolveFixtureDeletion(response,owner,b,asset){
 return confirmPendingMediaDeletion(response,b,asset.id,(body,timeout)=>appRequest(owner,b,'/api/chatadmin/media','PATCH',body,asset.id,timeout));
}
async function finishFixtureDeletion(owner,b,l,asset,db,{recovery=false}={}){
 if(!ownsMediaResource(asset,b,'asset'))block('deletion_fixture_binding');
 const initial=asset.deleted?await verifyFixtureDeletion(owner,b,l,asset):await deleteFixture(owner,b,l,asset);
 const response=await recoverUnconfirmedMediaDeletion(initial,{
  recovery:recovery&&asset.deleted,
  proveOriginPresent:()=>{db.present(asset);return true;},
  retry:()=>deleteFixture(owner,b,l,asset),
 });
 return resolveFixtureDeletion(response,owner,b,asset);
}

export async function exerciseDeletion(owner,b,e,db,receipt){
 const before=await library(owner,b);
 if(receipt.assetIds.length||deletionFixture(before,b,receipt)||preserved(before,b)!==receipt.baseline||db.storage()!==receipt.storage)block('prewrite_drift');
 const upload=await appRequest(owner,b,'/api/chatadmin/media/catalogue','POST',{
  character_id:b.ids.MEDIA_CHARACTER_ID,character_revision:before.character.revision,
  data:fixture('mp4').toString('base64'),original_name:`${b.marker}.mp4`,media_type:'video',folder_id:null,rights_confirmed:true,
 });
 if(upload.status()!==200)block('deletion_fixture_upload');
 const current=await library(owner,b);
 const asset=singleMediaUpload(current,b,'mp4','video',null);
 receipt.assetIds.push(asset.id);saveMediaRecovery(e,receipt);db.present(asset);
 if(preserved(current,b)!==receipt.baseline)block('baseline_drift');

 const previewPath=`/api/chatadmin/media?character_id=${b.ids.MEDIA_CHARACTER_ID}&id=${asset.id}&revision=${asset.revision}`;
 const preview=await appRequest(owner,b,previewPath);
 if(preview.status()!==200||preview.headers()['content-type']!=='video/mp4'||(await preview.body()).length===0)block('deletion_app_preview');
 const read=signal=>owner.readDeletionStorage(asset,signal);
 if(!await warmDeletionCdn(read))block('deletion_cdn_not_warmed');

 await version(owner.context.request,b);
 const deletion=await deleteFixture(owner,b,current,asset);
 const immediate=deletion.status()===200,pending=deletion.status()===202;
 if(!immediate&&!pending){
  const failure=await mediaUploadFailureDiagnostic(deletion);
  if(failure.status!==400||failure.error!=='media_cleanup_unverified')block('deletion_app_unconfirmed');
 }
 const withdrawal=await mediaUploadFailureDiagnostic(await appRequest(owner,b,previewPath));
 if(immediate?(withdrawal.status!==403||withdrawal.error!=='resource_forbidden'):
  (withdrawal.status!==400||withdrawal.error!=='media_deleted'))block('deletion_app_withdrawal');
 if(!await observeDeletionCdnAbsence(read))block('deletion_cdn_absence');
 if(db.storage()!==receipt.storage)block('deletion_storage_absence');
 if(pending&&(await resolveFixtureDeletion(deletion,owner,b,asset)).status()!==200)block('deletion_app_unconfirmed');
 owner.check();
 console.log(`CHATADMIN_MEDIA_DELETION_INITIAL=${immediate?'CONFIRMED':pending?'PENDING_CONFIRMED':'UNVERIFIED_TOMBSTONE'}`);
}

export async function cleanupDeletion(owner,b,e,db,receipt){
 await version(owner.context.request,b);db.preflight();
 const current=await library(owner,b);
 const asset=deletionFixture(current,b,receipt);
 if(preserved(current,b)!==receipt.baseline)block('baseline_drift');
 if(asset){
  if(!receipt.assetIds.length){receipt.assetIds.push(asset.id);saveMediaRecovery(e,receipt);}
  const response=await finishFixtureDeletion(owner,b,current,asset,db,{recovery:true});
  if(response.status()!==200)block('deletion_cleanup');
 }
 const after=await library(owner,b);
 if(deletionFixture(after,b,receipt)||preserved(after,b)!==receipt.baseline||db.storage()!==receipt.storage)block('deletion_cleanup_postflight');
 owner.check();receipt.cleaned=true;saveMediaRecovery(e,receipt);
}

export async function runMediaAcceptance(action,e=process.env){
 if(!['--prepare','--run','--cleanup'].includes(action))block('action');
 const b=mediaAcceptanceBinding(e),deletionOnly=b.mode===MEDIA_DELETION_MODE;
 if(!deletionOnly)fixture('png');
 fixture('mp4');
 if(b.mode!=='media-probe'||action!=='--prepare')assertMediaWriteApproval(e);
 const db=database(e,b);
 let browser,owner,foreign,result;
 try{
  db.preflight();
  const {chromium}=await import('@playwright/test');
  browser=await chromium.launch({headless:true});
  owner=await session(browser,e,b);
  if(!deletionOnly)foreign=await session(browser,e,b,true);
  await version(owner.context.request,b);
  const l=await library(owner,b);
  if(foreign){await denied(foreign,b);foreign.check();}
  owner.check();

  if(action==='--prepare'){
   if(l.assets.length>(deletionOnly?99:98)||!deletionOnly&&(l.folders.length>97||l.character.sales_playbook.offers.length>18))block('fixture_capacity');
   if(!deletionOnly&&digest(normalizeChatAdminSalesPlaybook(l.character.sales_playbook))!==digest(l.character.sales_playbook))block('playbook_normalization_required');
   if(l.assets.some(a=>a.original_filename?.startsWith('FM1425-E2E-'))||l.folders.some(f=>f.name.startsWith('FM1425-E2E-'))||l.character.sales_playbook.offers.some(o=>o.name.startsWith('FM1425-E2E-')))block('unfinished_previous_run');
   const receipt={binding:b,source:sourceHash(b),baseline:preserved(l,b),storage:db.storage(),
    folderIds:deletionOnly?[]:[randomUUID(),randomUUID(),randomUUID()],assetIds:[],offerIds:[],cleaned:false};
   saveMediaRecovery(e,receipt);
   result=deletionOnly?'DELETION_PREFLIGHT':'PREFLIGHT';
  }else if(action==='--cleanup'){
   const receipt=loadMediaRecovery(e,b);
   if(deletionOnly){await cleanupDeletion(owner,b,e,db,receipt);result='DELETION_CLEANUP';}
   else{await cleanup(owner,b,e,db,receipt,{recovery:true});result='CLEANUP';}
  }else{
   const receipt=loadMediaRecovery(e,b);
   if(!e.FANMIND_CHAT_ADMIN_MEDIA_RECOVERY_ARTIFACT_ID?.match(/^\d+$/u)||!e.FANMIND_CHAT_ADMIN_MEDIA_RECOVERY_ARTIFACT_DIGEST?.match(/^(?:sha256:)?[a-f0-9]{64}$/u))block('durable_receipt_required');
   if(deletionOnly){await exerciseDeletion(owner,b,e,db,receipt);result='DELETION_WITHDRAWAL';}
   else{
    await mediaExerciseWithCleanup(async()=>{
     try{await exercise(owner,foreign,b,e,db,receipt);console.log('CHATADMIN_MEDIA_EXERCISE=PASS');}
     catch(error){const code=/^MEDIA_ACCEPTANCE_BLOCKED=([a-z_]+)$/u.exec(error?.message??'')?.[1]??'runner_failure';console.error(`CHATADMIN_MEDIA_EXERCISE=BLOCKED:${code}`);throw error;}
    },async()=>{
     try{await cleanup(owner,b,e,db,receipt);}
     catch(error){const code=/^MEDIA_ACCEPTANCE_BLOCKED=([a-z_]+)$/u.exec(error?.message??'')?.[1]??'runner_failure';console.error(`CHATADMIN_MEDIA_INITIAL_CLEANUP=BLOCKED:${code}`);throw error;}
    });
    result='E2E';
   }
  }
 }finally{
  let failed=false;
  for(const s of [foreign,owner])if(s)try{await s.close();}catch{failed=true;}
  try{await browser?.close();}finally{db.close();}
  if(failed)block('session_cleanup');
 }
 console.log(`CHATADMIN_MEDIA_${result}=PASS`);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{await runMediaAcceptance(process.argv[2]);}catch(error){const code=/^MEDIA_ACCEPTANCE_BLOCKED=([a-z_]+)$/u.exec(error?.message??'')?.[1]??'runner_failure';console.error(`CHATADMIN_MEDIA_E2E=BLOCKED:${code}`);process.exitCode=1;}}

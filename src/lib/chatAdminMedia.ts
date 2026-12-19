import { cookies } from "next/headers";
import { isChatAdminStorageObjectAbsent, waitForChatAdminStorageObjectAbsent } from "./chatAdminStorageAbsence.mjs";
import { getSupabaseHeaders, getSupabaseRestUrl, requireSupabasePublicConfig, SUPABASE_ACCESS_TOKEN_COOKIE } from "./supabase/config";
import { getChatCharacter } from "./chatAdmin";
import { WorkspaceAuthorizationError } from "./workspaceAuthorization";
import { attachMediaGrounding, ChatAdminMediaError, MEDIA_BUCKET, MEDIA_MAX_BYTES, MEDIA_MAX_ITEMS, mediaId } from "./chatAdminMediaPolicy.mjs";
import type { ChatCharacter, ChatCharacterFan } from "./chatAdmin";
import { buildCatalogueGrounding, mediaExtension, mediaMime, MEDIA_VIDEO_MAX_BYTES, validateMediaFolders } from "./chatAdminMediaCatalogue.mjs";

export type MediaPriceRules={negotiation_allowed:boolean;special_discounts_allowed:boolean};
export type MediaFolder={id:string;workspace_id:string;character_id:string;parent_id:string|null;name:string;kind:"image"|"video";offer_id:string;price_rules:MediaPriceRules;revision:number};
export type MediaAsset={id:string;workspace_id:string;character_id:string;description:string;tags:string[];folder:string;offer_id:string;reviewed:boolean;available:boolean;deleted:boolean;revision:number;original_filename?:string;uploaded_at?:string|null;media_type?:"image"|"video";folder_id?:string|null;byte_size?:number;duration_ms?:number|null;price_rules?:MediaPriceRules};
export type CustomMediaPolicy={enabled:boolean;offer_id:string;delivery_hours:number|null;motifs:string[];requires_confirmation:boolean;revision:number};
export const emptyCustomMediaPolicy:CustomMediaPolicy={enabled:false,offer_id:"",delivery_hours:null,motifs:[],requires_confirmation:true,revision:0};
export const mediaEnabled=()=>process.env.FANMIND_CHAT_ADMIN_MEDIA_ENABLED==="true";
export const mediaCatalogueEnabled=()=>process.env.FANMIND_CHAT_ADMIN_MEDIA_CATALOGUE_ENABLED==="true";
export const mediaPricingV2Enabled=()=>mediaCatalogueEnabled()&&process.env.FANMIND_CHAT_ADMIN_MEDIA_PRICING_V2_ENABLED==="true";
export const mediaVideoEnabled=()=>mediaCatalogueEnabled()&&process.env.FANMIND_CHAT_ADMIN_MEDIA_VIDEO_ENABLED==="true";
export function requireMediaCatalogue(){requireMediaEnabled();if(!mediaCatalogueEnabled())throw new ChatAdminMediaError("media_catalogue_not_enabled");}
export function requireMediaEnabled(){if(!mediaEnabled())throw new ChatAdminMediaError("media_not_enabled");}
export async function mediaRest<T>(path:string,init:RequestInit={}):Promise<T>{
  const token=(await cookies()).get(SUPABASE_ACCESS_TOKEN_COOKIE)?.value;
  if(!token)throw new WorkspaceAuthorizationError("Keine aktive Session.","unauthenticated");
  const response=await fetch(getSupabaseRestUrl(path),{...init,headers:{...getSupabaseHeaders(token),"Content-Type":"application/json",...init.headers},cache:"no-store",signal:AbortSignal.timeout(10_000)});
  if(!response.ok)throw new ChatAdminMediaError("media_store_unavailable");
  return response.status===204?[] as T:response.json();
}
export const mediaScope=(workspaceId:string,characterId:string)=>`workspace_id=eq.${mediaId(workspaceId)}&character_id=eq.${mediaId(characterId)}`;
export async function loadCharacterMedia(workspaceId:string,characterId:string){
  const scope=mediaScope(workspaceId,characterId);
  const [assets,policies]=await Promise.all([
    mediaRest<MediaAsset[]>(`chat_character_media?${scope}&select=*&order=id.asc&limit=${MEDIA_MAX_ITEMS+1}`),
    mediaRest<CustomMediaPolicy[]>(`chat_character_media_policies?${scope}&select=*&limit=2`),
  ]);
  if(assets.length>MEDIA_MAX_ITEMS||policies.length>1)throw new ChatAdminMediaError("media_library_limit");
  const folders=mediaCatalogueEnabled()?await mediaRest<MediaFolder[]>(`chat_character_media_folders?${scope}&select=*&order=id.asc&limit=101`):[];
  if(folders.length>100)throw new ChatAdminMediaError("media_folder_limit");
  if(mediaCatalogueEnabled())validateMediaFolders({id:characterId,workspace_id:workspaceId},folders);
  return {assets,policy:policies[0]??emptyCustomMediaPolicy,folders,catalogue_enabled:mediaCatalogueEnabled(),video_enabled:mediaVideoEnabled(),pricing_v2_enabled:mediaPricingV2Enabled()};
}
export async function getMediaAsset(workspaceId:string,characterId:string,id:string){
  const rows=await mediaRest<MediaAsset[]>(`chat_character_media?${mediaScope(workspaceId,characterId)}&id=eq.${mediaId(id)}&select=*&limit=2`);
  if(rows.length!==1||rows[0].workspace_id!==workspaceId||rows[0].character_id!==characterId)throw new WorkspaceAuthorizationError("Bild nicht freigegeben.","resource_forbidden");
  return rows[0];
}
export function mediaObjectPath(workspaceId:string,characterId:string,id:string,kind:"image"|"video"="image"){return `${mediaId(workspaceId)}/${mediaId(characterId)}/${mediaId(id)}.${kind==="image"?"webp":mediaExtension(kind)}`;}
export async function mediaObject(workspaceId:string,characterId:string,id:string,method:"GET"|"POST"|"DELETE"|"PROBE"|"VERIFY_DELETE",bytes?:Buffer,kind:"image"|"video"="image"){
  const token=(await cookies()).get(SUPABASE_ACCESS_TOKEN_COOKIE)?.value;
  if(!token)throw new WorkspaceAuthorizationError("Keine aktive Session.","unauthenticated");
  const path=mediaObjectPath(workspaceId,characterId,id,kind),probe=method==="PROBE";
  if(method==="VERIFY_DELETE"){
    const response=await fetch(`${requireSupabasePublicConfig().url}/storage/v1/object/authenticated/${MEDIA_BUCKET}/${path}`,{headers:getSupabaseHeaders(token),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10_000)});
    const cachedPresent=response.status===200&&response.headers.get("cf-cache-status")?.toUpperCase()==="HIT";
    if(await isChatAdminStorageObjectAbsent(response))return Buffer.alloc(0);
    throw new ChatAdminMediaError(cachedPresent?"media_cleanup_pending":"media_cleanup_unverified");
  }
  const objectTimeout=kind==="video"?30_000:15_000,started=performance.now();
  const url=`${requireSupabasePublicConfig().url}/storage/v1/object/${method==="GET"||probe?"authenticated/":""}${MEDIA_BUCKET}${method==="DELETE"?"":`/${path}`}`;
  const response=await fetch(url,{method:probe?"GET":method,headers:{...getSupabaseHeaders(token),...(method==="DELETE"?{"Content-Type":"application/json"}:bytes?{"Content-Type":kind==="image"?"image/webp":mediaMime(kind),"x-upsert":"false"}:{}),...(probe?{Range:"bytes=0-0"}:{})},body:method==="DELETE"?JSON.stringify({prefixes:[path]}):bytes?new Uint8Array(bytes):undefined,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(objectTimeout)});
  if(!response.ok)throw new ChatAdminMediaError("media_object_unavailable");
  if(method==="DELETE"){
    const result=await response.json();
    // Reuse the independently reviewed #1440 correction without merging that PR:
    // both normal acknowledgment and retry require an independent absence probe.
    if(!Array.isArray(result)||result.length>1||result.length===1&&result[0]?.name!==path)throw new ChatAdminMediaError("media_cleanup_unverified");
    // Keep the original combined DELETE + absence upper bound (25s/40s).
    const budgetMs=Math.min(20_000,objectTimeout+10_000-(performance.now()-started));
    const probeClasses:string[]=[];
    let absent=false;
    try {
      absent=await waitForChatAdminStorageObjectAbsent(signal=>fetch(`${requireSupabasePublicConfig().url}/storage/v1/object/authenticated/${MEDIA_BUCKET}/${path}`,{headers:getSupabaseHeaders(token),cache:"no-store",redirect:"error",signal}),{budgetMs,observe:classification=>probeClasses.push(classification)});
    } catch (error) {
      console.warn("CHATADMIN_STORAGE_ABSENCE_UNCONFIRMED",{kind,probeClasses});
      throw error;
    }
    if(!absent){
      console.warn("CHATADMIN_STORAGE_ABSENCE_UNCONFIRMED",{kind,probeClasses});
      throw new ChatAdminMediaError(probeClasses.length>0&&probeClasses.every(value=>value==="cached_present")?"media_cleanup_pending":"media_cleanup_unverified");
    }
    return Buffer.alloc(0);
  }
  if(probe){await response.body?.cancel();if(response.headers.get("content-type")?.split(";")[0]!==mediaMime(kind))throw new ChatAdminMediaError("media_object_unavailable");return Buffer.alloc(0);}
  if(method!=="GET")return Buffer.alloc(0);
  // Bound actual bytes, even if Content-Length is missing or dishonest.
  const reader=response.body?.getReader();if(!reader)throw new ChatAdminMediaError("invalid_image");
  const chunks:Uint8Array[]=[];let length=0;
  try{while(true){const item=await reader.read();if(item.done)break;length+=item.value.length;if(length>(kind==="image"?MEDIA_MAX_BYTES:MEDIA_VIDEO_MAX_BYTES))throw new ChatAdminMediaError("invalid_image_size");chunks.push(item.value);}}
  finally{await reader.cancel().catch(()=>{});}
  return Buffer.concat(chunks);
}
export async function assertMediaCharacter(workspaceId:string,characterId:string,revision?:number,allowInactive=false){
  const character=await getChatCharacter(workspaceId,mediaId(characterId));
  if(!allowInactive&&character.status!=="active"||revision!==undefined&&character.revision!==revision)throw new ChatAdminMediaError("stale_media_context");
  return character;
}
export async function updateMediaAsset(workspaceId:string,characterId:string,asset:MediaAsset,patch:Record<string,unknown>){
  const rows=await mediaRest<MediaAsset[]>(`chat_character_media?${mediaScope(workspaceId,characterId)}&id=eq.${mediaId(asset.id)}&revision=eq.${asset.revision}`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(patch)});
  if(rows.length!==1)throw new ChatAdminMediaError("stale_media_context");return rows[0];
}
// A failed upload may have created bytes before its final DB acknowledgement.
// Keep its tombstone until authenticated deletion AND independent absence pass.
export async function cleanupFailedMediaUpload(workspaceId:string,characterId:string,asset:MediaAsset){
 const tombstone=await updateMediaAsset(workspaceId,characterId,asset,{deleted:true,available:false,reviewed:false});
 await mediaObject(workspaceId,characterId,asset.id,"DELETE",undefined,asset.media_type??"image");
 await assertMediaCharacter(workspaceId,characterId,undefined,true);
 const removed=await mediaRest<MediaAsset[]>(`chat_character_media?${mediaScope(workspaceId,characterId)}&id=eq.${asset.id}&revision=eq.${tombstone.revision}&deleted=eq.true`,{method:"DELETE",headers:{Prefer:"return=representation"}});
 if(removed.length!==1||removed[0].id!==asset.id)throw new ChatAdminMediaError("media_cleanup_unverified");
}
export async function groundChatAdminContext(context:string,character:ChatCharacter,fan:ChatCharacterFan|null,incoming:unknown,now:number,history:import("./chatAdmin").ChatCharacterMessage[]=[]){
  if(!mediaEnabled())return context;
  const {assets,policy,folders}=await loadCharacterMedia(character.workspace_id,character.id);
  if(mediaCatalogueEnabled())validateMediaFolders(character,folders);
  const legacy=attachMediaGrounding(context,character,fan,assets.filter(a=>(a.media_type??"image")==="image"),policy,incoming,now);
  if(!mediaPricingV2Enabled()&&character.sales_playbook?.offers.some(o=>o.mediaTerms))throw new ChatAdminMediaError("media_pricing_v2_not_enabled");
  const grounded=mediaCatalogueEnabled()?buildCatalogueGrounding(legacy,character,fan,assets,folders,incoming,now,history):legacy;
  const matches=JSON.parse(grounded).media_inventory.matches as Array<{id:string}>;
  for(const match of matches){const asset=assets.find(a=>a.id===match.id)!;await mediaObject(character.workspace_id,character.id,match.id,asset.media_type==="video"?"PROBE":"GET",undefined,asset.media_type??"image");}
  return grounded;
}

export async function recordMediaOfferSnapshot(character:ChatCharacter,fanId:string,conversationId:string,generationId:string,binding:Record<string,unknown>|null){
 if(!binding||binding.offered_price_minor===null||!mediaPricingV2Enabled())return;
 const saved=await mediaRest<boolean>("rpc/chat_admin_price_offer_record",{method:"POST",body:JSON.stringify({p_workspace:character.workspace_id,p_character:character.id,p_fan:fanId,p_conversation:conversationId,p_generation:generationId,p_revision:character.revision,p_binding:binding})});
 if(saved!==true)throw new ChatAdminMediaError("media_offer_snapshot_unavailable");
}

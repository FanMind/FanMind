import { isChatAdminStorageObjectAbsent } from "./chatAdminStorageAbsence.mjs";

// Retain the exact old storage key and UUID contract for account erasure,
// independently of the removed media generation/catalogue application.
const MEDIA_BUCKET = "chat-character-media";
const MEDIA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

// Used only inside the existing explicitly gated account-deletion processor,
// after its atomic owned-Workspace inventory. No independent execution path.
export async function deleteOwnedChatAdminMedia({fetchImpl,config,workspaceIds}) {
 const headers={apikey:config.serviceKey,Authorization:`Bearer ${config.serviceKey}`,"Content-Type":"application/json"};
 for(const workspaceId of workspaceIds){
  if(!MEDIA_UUID.test(workspaceId))throw new Error("media_deletion_binding_invalid");
  const base=`${config.supabaseUrl}/rest/v1/chat_character_media?workspace_id=eq.${workspaceId}`;
  const inventory=async columns=>{const response=await fetchImpl(`${base}&select=${columns}&order=id.asc&limit=1001`,{headers,cache:"no-store",signal:AbortSignal.timeout(15000)});return {response,rows:await response.json()};};
  let {response:listed,rows}=await inventory("id,workspace_id,character_id,media_type");
  // Old installations have only images. Do not tie erasure of existing videos
  // to a runtime flag that could have been disabled during recovery.
  if(!listed.ok&&["42703","PGRST204"].includes(rows?.code))({response:listed,rows}=await inventory("id,workspace_id,character_id"));
  if(!listed.ok){if(["42P01","PGRST205"].includes(rows?.code))continue;throw new Error("media_deletion_inventory_failed");}
  if(!Array.isArray(rows)||rows.length>1000||rows.some(row=>row.workspace_id!==workspaceId||!MEDIA_UUID.test(row.id)||!MEDIA_UUID.test(row.character_id)))throw new Error("media_deletion_binding_invalid");
  for(const row of rows){
   if(row.media_type!==undefined&&!["image","video"].includes(row.media_type))throw new Error("media_deletion_binding_invalid");
   const path=`${workspaceId}/${row.character_id}/${row.id}.${row.media_type==="video"?"mp4":"webp"}`,object=`${config.supabaseUrl}/storage/v1/object`;
   const revoked=await fetchImpl(`${base}&id=eq.${row.id}`,{method:"PATCH",headers,body:JSON.stringify({deleted:true,reviewed:false,available:false}),cache:"no-store",signal:AbortSignal.timeout(15000)});
   if(!revoked.ok)throw new Error("media_deletion_revoke_failed");
   const removed=await fetchImpl(`${object}/${MEDIA_BUCKET}`,{method:"DELETE",headers,body:JSON.stringify({prefixes:[path]}),cache:"no-store",signal:AbortSignal.timeout(15000)});
   if(!removed.ok)throw new Error("media_deletion_object_failed");
   const deletion=await removed.json();
   if(!Array.isArray(deletion)||deletion.some(item=>item.name!==path)||deletion.length>1)throw new Error("media_deletion_object_failed");
   const absent=await fetchImpl(`${object}/authenticated/${MEDIA_BUCKET}/${path}`,{headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
   if(!await isChatAdminStorageObjectAbsent(absent))throw new Error("media_deletion_absence_failed");
   const cleaned=await fetchImpl(`${base}&id=eq.${row.id}&deleted=eq.true`,{method:"DELETE",headers,cache:"no-store",signal:AbortSignal.timeout(15000)});
   if(!cleaned.ok)throw new Error("media_deletion_metadata_failed");
  }
 }
}

// Character images carry no reliable inventory: replaced or orphaned uploads
// have no row. Erasure therefore goes by the owned `<workspaceId>/` prefix only.
const IMAGE_BUCKET = "chat-characters";
const IMAGE_PAGE = 100;
const IMAGE_LIMIT = 100_000;

async function imageRequest(fetchImpl, config, path, init = {}) {
  const response = await fetchImpl(`${config.supabaseUrl}/storage/v1/${path}`, {
    ...init,
    headers: { apikey: config.serviceKey, Authorization: `Bearer ${config.serviceKey}`, "Content-Type": "application/json" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!response) throw new Error("character_image_storage_failed");
  return { response, payload: await response.json().catch(() => null) };
}

async function imageBucketExists(fetchImpl, config) {
  const { response, payload } = await imageRequest(fetchImpl, config, `bucket/${IMAGE_BUCKET}`);
  if (response.ok && payload?.id === IMAGE_BUCKET) return true;
  if ([400, 404].includes(response.status) && (payload?.message === "Bucket not found" || payload?.code === "NoSuchBucket")) return false;
  throw new Error("character_image_storage_failed");
}

// Returns every object key below the prefix, folder by folder and page by page.
async function listImageKeys(fetchImpl, config, prefix, keys = [], depth = 0) {
  for (let offset = 0; ; offset += IMAGE_PAGE) {
    const { response, payload } = await imageRequest(fetchImpl, config, `object/list/${IMAGE_BUCKET}`, {
      method: "POST",
      body: JSON.stringify({ prefix, limit: IMAGE_PAGE, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!response.ok || !Array.isArray(payload)) throw new Error("character_image_inventory_failed");
    for (const entry of payload) {
      const name = entry?.name;
      if (typeof name !== "string" || !name || name === "." || name === ".." || name.includes("/")) throw new Error("character_image_inventory_failed");
      if (entry.id === null) {
        if (depth >= 5) throw new Error("character_image_inventory_failed");
        await listImageKeys(fetchImpl, config, `${prefix}${name}/`, keys, depth + 1);
      } else keys.push(`${prefix}${name}`);
      if (keys.length > IMAGE_LIMIT) throw new Error("character_image_inventory_failed");
    }
    if (payload.length < IMAGE_PAGE) return keys;
  }
}

export async function listOwnedCharacterImages({ fetchImpl, config, workspaceIds }) {
  if (workspaceIds.some((workspaceId) => !MEDIA_UUID.test(workspaceId))) throw new Error("character_image_binding_invalid");
  if (workspaceIds.length === 0 || !await imageBucketExists(fetchImpl, config)) return [];
  const keys = [];
  for (const workspaceId of workspaceIds) keys.push(...await listImageKeys(fetchImpl, config, `${workspaceId}/`));
  return keys;
}

// Same gate as above. Deletes, then proves that the owned prefixes are empty.
export async function deleteOwnedCharacterImages({ fetchImpl, config, workspaceIds }) {
  const keys = await listOwnedCharacterImages({ fetchImpl, config, workspaceIds });
  for (let start = 0; start < keys.length; start += IMAGE_PAGE) {
    const { response, payload } = await imageRequest(fetchImpl, config, `object/${IMAGE_BUCKET}`, {
      method: "DELETE",
      body: JSON.stringify({ prefixes: keys.slice(start, start + IMAGE_PAGE) }),
    });
    if (!response.ok || !Array.isArray(payload)) throw new Error("character_image_delete_failed");
  }
  if (keys.length > 0 && (await listOwnedCharacterImages({ fetchImpl, config, workspaceIds })).length > 0) {
    throw new Error("character_image_absence_failed");
  }
  return keys.length;
}

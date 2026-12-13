import type { CurrentInterest } from "@/lib/chatAdminCurrentFactsPolicy.mjs";
import { cookies } from "next/headers";
import { getSupabaseHeaders, getSupabaseRestUrl, SUPABASE_ACCESS_TOKEN_COOKIE } from "@/lib/supabase/config";
import { requireActiveAuthorizedWorkspace, WorkspaceAuthorizationError } from "@/lib/workspaceAuthorization";
import type { CreatorPlaybook } from "@/lib/creatorIntelligencePolicy.mjs";
import { assertChatAdminFanCanGenerateSuggestions, evaluateChatAdminFanBlock } from "@/lib/chatAdminBlockPolicy.mjs";
import { createChatAdminOrder, markOrderPaid, assertOrderBinding } from "@/lib/chatAdminOrdersPolicy.mjs";
import { settleChatAdminOrders } from "@/lib/chatAdminSettlementPolicy.mjs";
import { evaluateMediaDelivery } from "@/lib/chatAdminDeliveryPolicy.mjs";
import { buildChatAdminDueReminders } from "@/lib/chatAdminReminderPolicy.mjs";

export type ChatCharacter = { id:string; workspace_id:string; display_name:string; profile_image_path:string|null; public_age:number; bio:string; location:string|null; languages:string[]; personality:string; writing_style:string; emoji_style:string; sentence_style:string; typical_phrases:string[]; forbidden_phrases:string[]; flirt_style:string; sales_rules:string; sales_playbook?:CreatorPlaybook; example_messages:string[]; status:"active"|"inactive"; revision:number; created_at:string; updated_at:string };
export type ChatCharacterFan = { current_facts_version?:0|1; current_facts?:CurrentInterest[]; id:string; workspace_id:string; character_id:string; display_name:string; handle:string|null; platform:string; language:string|null; status:"active"|"inactive"; customer_tier:"red"|"blue"|"yellow"|"green"; summary:string; notes:string; revision:number; created_at:string; updated_at:string };
export type ChatCharacterConversation = { id:string; workspace_id:string; character_id:string; fan_id:string; fan_reference:string; created_at:string; updated_at:string };
export type ChatCharacterMessage = { id:string; workspace_id:string; character_id:string; fan_id:string; conversation_id:string; generation_id:string|null; direction:"fan_inbound"|"suggested_reply"|"confirmed_reply"; content:string; character_revision:number; sequence:number; created_at:string };

async function token() { return (await cookies()).get(SUPABASE_ACCESS_TOKEN_COOKIE)?.value; }
async function rest<T>(path:string, init:RequestInit = {}):Promise<T> {
  const accessToken = await token();
  if (!accessToken) throw new WorkspaceAuthorizationError("Keine aktive Session.", "unauthenticated");
  const response = await fetch(`${getSupabaseRestUrl(path)}`, { ...init, headers:{...getSupabaseHeaders(accessToken), ...(init.headers ?? {})}, cache:"no-store" });
  if (!response.ok) throw new Error(`chat_admin_store_${response.status}`);
  return response.status === 204 ? ([] as T) : response.json();
}
async function ensureStagingChatAdminCapability(workspaceId:string,userId:string):Promise<boolean> {
  if(process.env.FANMIND_RUNTIME_ENVIRONMENT!=="staging")return false;
  const previewWorkspaceId=process.env.FANMIND_CHAT_ADMIN_PREVIEW_WORKSPACE_ID?.trim();
  const previewUserId=process.env.FANMIND_CHAT_ADMIN_PREVIEW_USER_ID?.trim();
  if(!previewWorkspaceId||!previewUserId||workspaceId!==previewWorkspaceId||userId!==previewUserId)return false;
  const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if(!serviceKey)return false;
  const url=new URL(getSupabaseRestUrl("workspace_chat_admin_capabilities"));
  url.searchParams.set("on_conflict","workspace_id");
  const response=await fetch(url,{
    method:"POST",
    headers:{...getSupabaseHeaders(serviceKey),"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=minimal"},
    body:JSON.stringify({workspace_id:workspaceId,chat_admin_multi_character:true,granted_to_user_id:userId,updated_at:new Date().toISOString()}),
    cache:"no-store",
  });
  return response.ok;
}
export function isChatAdminFanRuntimeEnabled():boolean {
  return process.env.FANMIND_CHAT_ADMIN_CHARACTER_FANS_ENABLED==="true"||process.env.FANMIND_RUNTIME_ENVIRONMENT==="staging";
}
export async function requireChatAdminCapability() {
  const context = await requireActiveAuthorizedWorkspace();
  if (context.workspace.role.toLowerCase() !== "owner") throw new WorkspaceAuthorizationError("Owner erforderlich.", "resource_forbidden");
  let rows:Array<{workspace_id:string;chat_admin_multi_character:boolean}>;
  try { rows = await rest<Array<{workspace_id:string;chat_admin_multi_character:boolean}>>(`workspace_chat_admin_capabilities?workspace_id=eq.${encodeURIComponent(context.workspace.id)}&select=workspace_id,chat_admin_multi_character&limit=2`); }
  catch { throw new WorkspaceAuthorizationError("ChatAdmin-Capability nicht verfügbar.", "resource_forbidden"); }
  if((rows.length!==1||rows[0].workspace_id!==context.workspace.id||rows[0].chat_admin_multi_character!==true)&&await ensureStagingChatAdminCapability(context.workspace.id,context.user.id)){
    rows=await rest<Array<{workspace_id:string;chat_admin_multi_character:boolean}>>(`workspace_chat_admin_capabilities?workspace_id=eq.${encodeURIComponent(context.workspace.id)}&select=workspace_id,chat_admin_multi_character&limit=2`);
  }
  if (rows.length !== 1 || rows[0].workspace_id !== context.workspace.id || rows[0].chat_admin_multi_character !== true) throw new WorkspaceAuthorizationError("ChatAdmin-Capability fehlt.", "resource_forbidden");
  return context;
}
export async function hasChatAdminCapability():Promise<boolean> { try { await requireChatAdminCapability(); return true; } catch { return false; } }
export function requireChatAdminFanRuntime() { if(!isChatAdminFanRuntimeEnabled()) throw new WorkspaceAuthorizationError("ChatAdmin-Fans sind nicht aktiviert.","resource_forbidden"); }
export async function hasChatAdminFanSchema(workspaceId:string):Promise<boolean> {
  if(!isChatAdminFanRuntimeEnabled())return false;
  const workspace=encodeURIComponent(workspaceId);
  try {
    const results=await Promise.all([
      rest(`chat_character_fans?workspace_id=eq.${workspace}&select=id,workspace_id,character_id,display_name,handle,platform,language,status,summary,notes,creation_id,revision,created_at,updated_at&limit=0`),
      rest(`chat_character_conversations?workspace_id=eq.${workspace}&select=id,workspace_id,character_id,fan_id,fan_reference,created_at,updated_at&limit=0`),
      rest(`chat_character_messages?workspace_id=eq.${workspace}&select=id,workspace_id,character_id,fan_id,conversation_id,generation_id,direction,content,character_revision,sequence,created_at&limit=0`),
      rest<boolean>("rpc/chat_admin_fan_schema_ready",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}),
    ]);
    return results[3]===true;
  }
  catch { return false; }
}
export async function hasChatAdminStructuredOffersSchema(workspaceId:string):Promise<boolean> {
  try {
    await rest(`chat_characters?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=sales_playbook&limit=0`);
    return true;
  }
  catch { return false; }
}
export async function listChatCharacters(workspaceId:string) { return rest<ChatCharacter[]>(`chat_characters?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=*&order=display_name.asc`); }
export async function getChatCharacter(workspaceId:string,id:string) { const rows=await rest<ChatCharacter[]>(`chat_characters?workspace_id=eq.${encodeURIComponent(workspaceId)}&id=eq.${encodeURIComponent(id)}&select=*&limit=2`); if(rows.length!==1 || rows[0].workspace_id!==workspaceId) throw new WorkspaceAuthorizationError("Character nicht freigegeben.","resource_forbidden"); return rows[0]; }
export async function createChatCharacter(workspaceId:string,userId:string,data:Record<string,unknown>) { const rows=await rest<ChatCharacter[]>("chat_characters",{method:"POST",headers:{"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify({...data,workspace_id:workspaceId,created_by_user_id:userId})}); if(rows.length!==1) throw new Error("character_create_failed"); return rows[0]; }
export async function updateChatCharacter(workspaceId:string,id:string,revision:number,data:Record<string,unknown>) { const rows=await rest<ChatCharacter[]>(`chat_characters?workspace_id=eq.${encodeURIComponent(workspaceId)}&id=eq.${encodeURIComponent(id)}&revision=eq.${revision}`,{method:"PATCH",headers:{"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify({...data,revision:revision+1,updated_at:new Date().toISOString()})}); if(rows.length!==1) throw new WorkspaceAuthorizationError("Character-Revision ungültig.","resource_forbidden"); return rows[0]; }
export async function deleteChatCharacter(workspaceId:string,id:string,revision:number) { const rows=await rest<Array<{id:string}>>(`chat_characters?workspace_id=eq.${encodeURIComponent(workspaceId)}&id=eq.${encodeURIComponent(id)}&revision=eq.${revision}`,{method:"DELETE",headers:{Prefer:"return=representation"}}); if(rows.length!==1) throw new WorkspaceAuthorizationError("Character nicht freigegeben.","resource_forbidden"); }
export type ChatCharacterFanListItem = Pick<ChatCharacterFan,"id"|"character_id"|"display_name"|"handle"|"platform"|"status"|"customer_tier"|"revision">;
export async function listChatFans(workspaceId:string,characterId:string,offset:number,limit:number) { return rest<ChatCharacterFanListItem[]>(`chat_character_fans?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&select=id,character_id,display_name,handle,platform,status,customer_tier,revision&order=display_name.asc,id.asc&offset=${offset}&limit=${limit}`); }
export async function getChatFan(workspaceId:string,characterId:string,fanId:string) { const rows=await rest<ChatCharacterFan[]>(`chat_character_fans?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&id=eq.${encodeURIComponent(fanId)}&select=*&limit=2`); if(rows.length!==1) throw new WorkspaceAuthorizationError("Fan nicht freigegeben.","resource_forbidden");
 if(rows[0].current_facts_version===1 && !isChatAdminCurrentFactsEnabled())throw new Error("current_facts_cutover_required");
 if(isChatAdminCurrentFactsEnabled()) {
  rows[0].current_facts=await rest<CurrentInterest[]>(`chat_character_current_facts?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_id=eq.${encodeURIComponent(fanId)}&select=*&order=topic.asc&limit=9`);
 }
 return rows[0]; }
export async function createChatFan(workspaceId:string,characterId:string,creationId:string,data:Record<string,unknown>) { await getChatCharacter(workspaceId,characterId); const rows=await rest<ChatCharacterFan[]>("rpc/create_chat_admin_fan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({target_workspace_id:workspaceId,target_character_id:characterId,target_creation_id:creationId,fan_data:data})}); if(rows.length!==1)throw new Error("fan_create_failed"); return rows[0]; }
export async function updateChatFan(workspaceId:string,characterId:string,fanId:string,revision:number,data:Record<string,unknown>) { const rows=await rest<ChatCharacterFan[]>(`chat_character_fans?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&id=eq.${encodeURIComponent(fanId)}&revision=eq.${revision}`,{method:"PATCH",headers:{"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify({...data,revision:revision+1,updated_at:new Date().toISOString()})}); if(rows.length!==1)throw new WorkspaceAuthorizationError("Fan-Revision ungültig.","resource_forbidden"); return rows[0]; }
export async function deleteChatFan(workspaceId:string,characterId:string,fanId:string,revision:number) { const rows=await rest<Array<{id:string}>>(`chat_character_fans?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&id=eq.${encodeURIComponent(fanId)}&revision=eq.${revision}`,{method:"DELETE",headers:{Prefer:"return=representation"}}); if(rows.length!==1)throw new WorkspaceAuthorizationError("Fan nicht freigegeben.","resource_forbidden"); }
export async function getFanConversation(workspaceId:string,characterId:string,fanId:string) { const rows=await rest<ChatCharacterConversation[]>(`chat_character_conversations?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_id=eq.${encodeURIComponent(fanId)}&select=*&order=created_at.asc&limit=2`); if(rows.length!==1)throw new WorkspaceAuthorizationError("Conversation nicht freigegeben.","resource_forbidden"); return rows[0]; }
export async function getChatConversation(workspaceId:string,characterId:string,fanId:string,conversationId:string) { const rows=await rest<ChatCharacterConversation[]>(`chat_character_conversations?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_id=eq.${encodeURIComponent(fanId)}&id=eq.${encodeURIComponent(conversationId)}&select=*&limit=2`); if(rows.length!==1)throw new WorkspaceAuthorizationError("Conversation nicht freigegeben.","resource_forbidden"); return rows[0]; }
export async function listChatMessages(workspaceId:string,characterId:string,fanId:string,conversationId:string) { const rows=await rest<ChatCharacterMessage[]>(`chat_character_messages?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_id=eq.${encodeURIComponent(fanId)}&conversation_id=eq.${encodeURIComponent(conversationId)}&select=*&order=sequence.desc&limit=100`); return rows.reverse(); }
export async function listRecentChatMessages(workspaceId:string,characterId:string,fanId:string,conversationId:string) { const rows=await rest<ChatCharacterMessage[]>(`chat_character_messages?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_id=eq.${encodeURIComponent(fanId)}&conversation_id=eq.${encodeURIComponent(conversationId)}&select=*&order=sequence.desc&limit=20`); return rows.reverse(); }
export async function getChatAdminGeneration(workspaceId:string,characterId:string,fanId:string,conversationId:string,generationId:string) { return rest<ChatCharacterMessage[]>(`chat_character_messages?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_id=eq.${encodeURIComponent(fanId)}&conversation_id=eq.${encodeURIComponent(conversationId)}&generation_id=eq.${encodeURIComponent(generationId)}&select=*&order=sequence.asc&limit=5`); }
export async function persistChatAdminGeneration(workspaceId:string,characterId:string,fanId:string,conversationId:string,characterRevision:number,fanRevision:number,generationId:string,historyIds:string[],incoming:string,replies:string[],mediaBinding:Record<string,unknown>|null|undefined=undefined) { return rest<string[]>(mediaBinding===undefined?"rpc/persist_chat_admin_generation":"rpc/persist_chat_admin_media_generation",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({target_workspace_id:workspaceId,target_character_id:characterId,target_fan_id:fanId,target_conversation_id:conversationId,target_character_revision:characterRevision,target_fan_revision:fanRevision,target_generation_id:generationId,expected_history_ids:historyIds,inbound_content:incoming,suggested_contents:replies,...(mediaBinding===undefined?{}:{media_binding:mediaBinding})})}); }
export async function persistChatAdminConfirmedReply(workspaceId:string,characterId:string,fanId:string,conversationId:string,characterRevision:number,fanRevision:number,confirmationId:string,content:string) { const rows=await rest<ChatCharacterMessage[]>("rpc/persist_chat_admin_confirmed_reply",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({target_workspace_id:workspaceId,target_character_id:characterId,target_fan_id:fanId,target_conversation_id:conversationId,target_character_revision:characterRevision,target_fan_revision:fanRevision,target_confirmation_id:confirmationId,reply_content:content})}); if(rows.length!==1)throw new Error("confirmed_reply_result_invalid"); return rows[0]; }

export async function getLatestChatAdminConfirmedReply(workspaceId:string,characterId:string,fanId:string,conversationId:string) {
 const rows=await rest<ChatCharacterMessage[]>(`chat_character_messages?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_id=eq.${encodeURIComponent(fanId)}&conversation_id=eq.${encodeURIComponent(conversationId)}&direction=eq.confirmed_reply&select=*&order=sequence.desc&limit=1`);
 if(rows.length>1||rows.some(row=>row.workspace_id!==workspaceId||row.character_id!==characterId||row.fan_id!==fanId||row.conversation_id!==conversationId||row.direction!=="confirmed_reply"))throw new WorkspaceAuthorizationError("Antwortkontext nicht freigegeben.","resource_forbidden");
 return rows[0]??null;
}

// Block gate (Aufgabe 14): server-side fan state, never client trust.
export function assertChatAdminFanGeneratable(fan:{status:string}) {
  if (fan.status !== "active") throw new WorkspaceAuthorizationError("Fan ist deaktiviert oder blockiert.", "resource_forbidden");
  assertChatAdminFanCanGenerateSuggestions({ status: "active" });
  return evaluateChatAdminFanBlock({ status: "active" });
}

// Default off: installing this source never installs SQL or activates a reader.
export type ChatAdminOrder = { id:string; workspace_id:string; character_id:string; fan_id:string; offer_id:string; status:"offen"|"bezahlt"; price_minor:number; currency:string; offer_name:string; created_at:string|null; paid_at:string|null };
type ChatAdminOrderRow = Omit<ChatAdminOrder,"fan_id"> & { fan_reference:string };
const orderFromRow = (row:ChatAdminOrderRow):ChatAdminOrder => ({ id:row.id, workspace_id:row.workspace_id, character_id:row.character_id, fan_id:row.fan_reference, offer_id:row.offer_id, status:row.status, price_minor:row.price_minor, currency:row.currency, offer_name:row.offer_name, created_at:row.created_at, paid_at:row.paid_at });
export async function hasChatAdminOrdersSchema(workspaceId:string):Promise<boolean> {
  try { await rest(`chat_admin_orders?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=id&limit=0`); return true; }
  catch { return false; }
}
export async function listChatAdminOrders(workspaceId:string,characterId:string,fanId:string):Promise<ChatAdminOrder[]> {
  const rows = await rest<ChatAdminOrderRow[]>(`chat_admin_orders?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_reference=eq.${encodeURIComponent(fanId)}&select=*&order=created_at.desc&limit=100`);
  return rows.map(orderFromRow);
}
export async function createChatAdminOrderFromOffer(workspaceId:string,characterId:string,fanId:string,offerId:string) {
  const character = await getChatCharacter(workspaceId,characterId);
  const fan = await getChatFan(workspaceId,characterId,fanId);
  assertChatAdminFanGeneratable(fan);
  const offer = (character.sales_playbook?.offers ?? []).find((item) => item.id === offerId && item.active !== false);
  if (!offer || !Number.isSafeInteger(offer.recommendedPriceMinor)) throw new WorkspaceAuthorizationError("Angebot nicht verfügbar.", "resource_forbidden");
  const order = createChatAdminOrder({ id: crypto.randomUUID(), workspace_id: workspaceId, character_id: characterId, fan_id: fan.id, offer: { id: offer.id, name: offer.name, recommendedPriceMinor: offer.recommendedPriceMinor, currency: offer.currency ?? "EUR" }, created_at: new Date().toISOString() });
  assertOrderBinding(order, { workspace_id: workspaceId, character_id: characterId, fan_id: fan.id });
  const rows = await rest<ChatAdminOrderRow[]>("chat_admin_orders", { method:"POST", headers:{"Content-Type":"application/json",Prefer:"return=representation"}, body: JSON.stringify({ id: order.id, workspace_id: order.workspace_id, character_id: order.character_id, fan_reference: order.fan_id, offer_id: order.offer_id, status: order.status, price_minor: order.price_minor, currency: order.currency, offer_name: order.offer_name, created_at: order.created_at }) });
  if (rows.length !== 1) throw new Error("chat_admin_order_create_failed");
  return orderFromRow(rows[0]);
}
export async function markChatAdminOrderPaid(workspaceId:string,characterId:string,fanId:string,orderId:string):Promise<ChatAdminOrder> {
  const orders = await listChatAdminOrders(workspaceId,characterId,fanId);
  const current = orders.find((item) => item.id === orderId);
  if (!current) throw new WorkspaceAuthorizationError("Bestellung nicht freigegeben.", "resource_forbidden");
  assertOrderBinding(current, { workspace_id: workspaceId, character_id: characterId, fan_id: fanId });
  const paid = markOrderPaid(current, new Date().toISOString());
  const rows = await rest<ChatAdminOrderRow[]>(`chat_admin_orders?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_reference=eq.${encodeURIComponent(fanId)}&id=eq.${encodeURIComponent(orderId)}&status=eq.offen`, { method:"PATCH", headers:{"Content-Type":"application/json",Prefer:"return=representation"}, body: JSON.stringify({ status: paid.status, paid_at: paid.paid_at, updated_at: new Date().toISOString() }) });
  if (rows.length !== 1) throw new Error("chat_admin_order_pay_failed");
  return orderFromRow(rows[0]);
}
export function evaluateChatAdminOrderDelivery(order:ChatAdminOrder, access:{workspace_id:string;character_id:string;fan_id:string}, expiresAt:string|null, revoked:boolean) {
  return evaluateMediaDelivery({ order, access, expires_at: expiresAt, revoked });
}
export function summarizeChatAdminOrders(orders:ChatAdminOrder[]) {
  const settlement = settleChatAdminOrders(orders);
  const reminders = buildChatAdminDueReminders(orders.map((order) => ({ id: order.id, kind: "payment" as const, status: order.status, dueAt: order.created_at ? new Date(new Date(order.created_at).getTime() + 86_400_000).toISOString() : null, createdAt: order.created_at })), new Date());
  return { settlement, reminders };
}
export function isChatAdminCurrentFactsEnabled(){return process.env.FANMIND_CHAT_ADMIN_CURRENT_FACTS_ENABLED==="true";}
export async function applyChatAdminCurrentInterests(workspaceId:string,characterId:string,fanId:string,conversationId:string,characterRevision:number,fanRevision:number,generationId:string){
 if(!isChatAdminCurrentFactsEnabled())throw new Error("current_facts_disabled");
 const result=await rest<boolean>("rpc/apply_chat_admin_current_interests",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({target_workspace_id:workspaceId,target_character_id:characterId,target_fan_id:fanId,target_conversation_id:conversationId,target_character_revision:characterRevision,target_fan_revision:fanRevision,target_generation_id:generationId})});
 if(typeof result!=="boolean")throw new Error("current_facts_result_invalid");
 return result;
}

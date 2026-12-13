import { cookies } from "next/headers";
import { getSupabaseHeaders, getSupabaseRestUrl, SUPABASE_ACCESS_TOKEN_COOKIE } from "@/lib/supabase/config";
import { WorkspaceAuthorizationError } from "@/lib/workspaceAuthorization";
import { getChatCharacter, getChatFan } from "@/lib/chatAdmin";
import { assertChatAdminFanCanGenerateSuggestions, evaluateChatAdminFanBlock } from "@/lib/chatAdminBlockPolicy.mjs";
import { createChatAdminOrder, markOrderPaid, assertOrderBinding } from "@/lib/chatAdminOrdersPolicy.mjs";
import { settleChatAdminOrders } from "@/lib/chatAdminSettlementPolicy.mjs";
import { evaluateMediaDelivery } from "@/lib/chatAdminDeliveryPolicy.mjs";
import { buildChatAdminDueReminders } from "@/lib/chatAdminReminderPolicy.mjs";
import { buildChatAdminRevenueStats } from "@/lib/chatAdminStatsPolicy.mjs";
import { evaluateChatAdminChannelContent, normalizeChatAdminContentCategory } from "@/lib/chatAdminChannelRulesPolicy.mjs";
import { evaluateChatAdminCustomerExplicitGate, evaluateChatAdminModelGate } from "@/lib/chatAdminConsentGatePolicy.mjs";

// ChatAdmin orders (Kette 8-11): dormant until the controlled SQL
// (supabase/controlled/20261213000000_chat_admin_orders.sql) is applied
// through the separate Staging control path. Workspace, character and fan
// always come from the authorized server context; a missing table fails
// closed. Marking paid only records the operator's manual payment
// confirmation from outside the system; it never executes a payment.

async function ordersRest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const accessToken = (await cookies()).get(SUPABASE_ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) throw new WorkspaceAuthorizationError("Keine aktive Session.", "unauthenticated");
  const response = await fetch(`${getSupabaseRestUrl(path)}`, { ...init, headers: { ...getSupabaseHeaders(accessToken), ...(init.headers ?? {}) }, cache: "no-store" });
  if (!response.ok) throw new Error(`chat_admin_order_store_${response.status}`);
  return response.status === 204 ? ([] as T) : response.json();
}

// Block gate (Aufgabe 14): server-side fan state, never client trust.
export function assertChatAdminFanGeneratable(fan: { status: string }) {
  if (fan.status !== "active") throw new WorkspaceAuthorizationError("Fan ist deaktiviert oder blockiert.", "resource_forbidden");
  assertChatAdminFanCanGenerateSuggestions({ status: "active" });
  return evaluateChatAdminFanBlock({ status: "active" });
}

export type ChatAdminOrder = { id: string; workspace_id: string; character_id: string; fan_id: string; offer_id: string; status: "offen" | "bezahlt"; price_minor: number; currency: string; offer_name: string; created_at: string | null; paid_at: string | null };
type ChatAdminOrderRow = Omit<ChatAdminOrder, "fan_id"> & { fan_reference: string };
const orderFromRow = (row: ChatAdminOrderRow): ChatAdminOrder => ({ id: row.id, workspace_id: row.workspace_id, character_id: row.character_id, fan_id: row.fan_reference, offer_id: row.offer_id, status: row.status, price_minor: row.price_minor, currency: row.currency, offer_name: row.offer_name, created_at: row.created_at, paid_at: row.paid_at });

export async function hasChatAdminOrdersSchema(workspaceId: string): Promise<boolean> {
  try { await ordersRest(`chat_admin_orders?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=id&limit=0`); return true; }
  catch { return false; }
}

export async function listChatAdminOrders(workspaceId: string, characterId: string, fanId: string): Promise<ChatAdminOrder[]> {
  const rows = await ordersRest<ChatAdminOrderRow[]>(`chat_admin_orders?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_reference=eq.${encodeURIComponent(fanId)}&select=*&order=created_at.desc&limit=100`);
  return rows.map(orderFromRow);
}

export async function createChatAdminOrderFromOffer(workspaceId: string, characterId: string, fanId: string, offerId: string) {
  const character = await getChatCharacter(workspaceId, characterId);
  const fan = await getChatFan(workspaceId, characterId, fanId);
  assertChatAdminFanGeneratable(fan);
  const offer = (character.sales_playbook?.offers ?? []).find((item) => item.id === offerId && item.active !== false);
  if (!offer || !Number.isSafeInteger(offer.recommendedPriceMinor)) throw new WorkspaceAuthorizationError("Angebot nicht verfügbar.", "resource_forbidden");
  // Gates (Aufgaben 2/12/13): explicit offers are channel- and age-gated.
  // Legacy rows without recorded verification fields are not silently
  // upgraded; once a field is recorded, an unverified state blocks.
  let explicitOffer = false;
  try { explicitOffer = normalizeChatAdminContentCategory(offer.category ?? "") === "explicit_adult"; } catch { explicitOffer = false; }
  if (explicitOffer) {
    const channelDecision = evaluateChatAdminChannelContent({ channel: fan.platform, category: "explicit_adult" });
    if (!channelDecision.allowed) throw new WorkspaceAuthorizationError("Dieses Angebot ist auf diesem Kanal nicht erlaubt.", "resource_forbidden");
    const fanRecord = fan as unknown as Record<string, unknown>;
    if (typeof fanRecord.age_verification_status === "string" && !evaluateChatAdminCustomerExplicitGate(fan as { age_verification_status?: string }).allowed) {
      throw new WorkspaceAuthorizationError("Altersprüfung für diesen Fan fehlt.", "resource_forbidden");
    }
  }
  const characterRecord = character as unknown as Record<string, unknown>;
  if (typeof characterRecord.consent_status === "string" || typeof characterRecord.age_verification_status === "string") {
    const modelGate = evaluateChatAdminModelGate(character as { consent_status?: string; age_verification_status?: string });
    if (!modelGate.allowed) throw new WorkspaceAuthorizationError("Einwilligung oder Altersnachweis für dieses Model fehlt.", "resource_forbidden");
  }
  const order = createChatAdminOrder({ id: crypto.randomUUID(), workspace_id: workspaceId, character_id: characterId, fan_id: fan.id, offer: { id: offer.id, name: offer.name, recommendedPriceMinor: offer.recommendedPriceMinor, currency: offer.currency ?? "EUR" }, created_at: new Date().toISOString() });
  assertOrderBinding(order, { workspace_id: workspaceId, character_id: characterId, fan_id: fan.id });
  const rows = await ordersRest<ChatAdminOrderRow[]>("chat_admin_orders", { method: "POST", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify({ id: order.id, workspace_id: order.workspace_id, character_id: order.character_id, fan_reference: order.fan_id, offer_id: order.offer_id, status: order.status, price_minor: order.price_minor, currency: order.currency, offer_name: order.offer_name, created_at: order.created_at }) });
  if (rows.length !== 1) throw new Error("chat_admin_order_create_failed");
  return orderFromRow(rows[0]);
}

export async function markChatAdminOrderPaid(workspaceId: string, characterId: string, fanId: string, orderId: string): Promise<ChatAdminOrder> {
  const orders = await listChatAdminOrders(workspaceId, characterId, fanId);
  const current = orders.find((item) => item.id === orderId);
  if (!current) throw new WorkspaceAuthorizationError("Bestellung nicht freigegeben.", "resource_forbidden");
  assertOrderBinding(current, { workspace_id: workspaceId, character_id: characterId, fan_id: fanId });
  const paid = markOrderPaid(current, new Date().toISOString());
  const rows = await ordersRest<ChatAdminOrderRow[]>(`chat_admin_orders?workspace_id=eq.${encodeURIComponent(workspaceId)}&character_id=eq.${encodeURIComponent(characterId)}&fan_reference=eq.${encodeURIComponent(fanId)}&id=eq.${encodeURIComponent(orderId)}&status=eq.offen`, { method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify({ status: paid.status, paid_at: paid.paid_at, updated_at: new Date().toISOString() }) });
  if (rows.length !== 1) throw new Error("chat_admin_order_pay_failed");
  return orderFromRow(rows[0]);
}

export function summarizeChatAdminOrders(orders: ChatAdminOrder[], channel?: string) {
  const settlement = settleChatAdminOrders(orders);
  const reminders = buildChatAdminDueReminders(orders.map((order) => ({ id: order.id, kind: "payment" as const, status: order.status, dueAt: order.created_at ? new Date(new Date(order.created_at).getTime() + 86_400_000).toISOString() : null, createdAt: order.created_at })), new Date());
  const stats = buildChatAdminRevenueStats(orders.map((order) => ({ ...order, channel: channel ?? "unknown" })));
  return { settlement, reminders, stats };
}

export function evaluateChatAdminOrderDelivery(order: ChatAdminOrder, access: { workspace_id: string; character_id: string; fan_id: string }, expiresAt: string | null, revoked: boolean) {
  return evaluateMediaDelivery({ order, access, expires_at: expiresAt, revoked });
}

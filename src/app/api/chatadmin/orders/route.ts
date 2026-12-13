import { NextRequest, NextResponse } from "next/server";
import { getChatFan, requireChatAdminCapability, requireChatAdminFanRuntime } from "@/lib/chatAdmin";
import { createChatAdminOrderFromOffer, hasChatAdminOrdersSchema, listChatAdminOrders, markChatAdminOrderPaid, summarizeChatAdminOrders } from "@/lib/chatAdminOrders";
import { isTrustedFanMindMutationRequest, readBoundedJsonRequest } from "@/lib/httpMutationPolicy.mjs";
import { WorkspaceAuthorizationError } from "@/lib/workspaceAuthorization";

// ChatAdmin orders (Kette 8-11). Dormant and fail-closed until the
// controlled SQL (supabase/controlled/20261213000000_chat_admin_orders.sql)
// is applied through the separate Staging control path. This route never
// executes a payment and has no DELETE handler: marking paid only records
// the operator's manual payment confirmation from outside the system.
const denied = (error: unknown) => NextResponse.json(
  { error: error instanceof WorkspaceAuthorizationError ? error.code : "chat_admin_orders_unavailable" },
  { status: error instanceof WorkspaceAuthorizationError ? (error.code === "unauthenticated" ? 401 : 403) : 503 },
);

async function ordersContext(request: NextRequest) {
  requireChatAdminFanRuntime();
  const { workspace } = await requireChatAdminCapability();
  const characterId = request.nextUrl.searchParams.get("character_id");
  const fanId = request.nextUrl.searchParams.get("fan_id");
  if (!characterId || !fanId) return { error: NextResponse.json({ error: "invalid_context_binding" }, { status: 400 }) };
  if (!(await hasChatAdminOrdersSchema(workspace.id))) {
    return { error: NextResponse.json({ error: "chat_admin_orders_not_installed" }, { status: 503 }) };
  }
  return { workspace, characterId, fanId };
}

export async function GET(request: NextRequest) {
  try {
    const context = await ordersContext(request);
    if ("error" in context) return context.error;
    const orders = await listChatAdminOrders(context.workspace.id, context.characterId, context.fanId);
    let channel = "unknown";
    try {
      const fan = await getChatFan(context.workspace.id, context.characterId, context.fanId);
      if (typeof fan.platform === "string" && fan.platform) channel = fan.platform;
    } catch { /* stats channel stays unknown; orders still fail closed elsewhere */ }
    const { settlement, reminders, stats } = summarizeChatAdminOrders(orders, channel);
    return NextResponse.json({ orders, settlement, reminders, stats });
  } catch (error) { return denied(error); }
}

export async function POST(request: NextRequest) {
  if (!isTrustedFanMindMutationRequest(request)) return NextResponse.json({ error: "untrusted_origin" }, { status: 403 });
  try {
    requireChatAdminFanRuntime();
    const { workspace } = await requireChatAdminCapability();
    if (!(await hasChatAdminOrdersSchema(workspace.id))) return NextResponse.json({ error: "chat_admin_orders_not_installed" }, { status: 503 });
    const parsed = await readBoundedJsonRequest(request, 4_000);
    if (!parsed.ok || !parsed.value || typeof parsed.value !== "object") return NextResponse.json({ error: "invalid_body" }, { status: 400 });
    const body = parsed.value as Record<string, unknown>;
    if (typeof body.character_id !== "string" || typeof body.fan_id !== "string" || typeof body.offer_id !== "string") {
      return NextResponse.json({ error: "invalid_context_binding" }, { status: 400 });
    }
    // The price is derived server-side from the character's own offer;
    // the client only names the offer, never an amount.
    const order = await createChatAdminOrderFromOffer(workspace.id, body.character_id, body.fan_id, body.offer_id);
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) { return denied(error); }
}

export async function PATCH(request: NextRequest) {
  if (!isTrustedFanMindMutationRequest(request)) return NextResponse.json({ error: "untrusted_origin" }, { status: 403 });
  try {
    requireChatAdminFanRuntime();
    const { workspace } = await requireChatAdminCapability();
    if (!(await hasChatAdminOrdersSchema(workspace.id))) return NextResponse.json({ error: "chat_admin_orders_not_installed" }, { status: 503 });
    const parsed = await readBoundedJsonRequest(request, 4_000);
    if (!parsed.ok || !parsed.value || typeof parsed.value !== "object") return NextResponse.json({ error: "invalid_body" }, { status: 400 });
    const body = parsed.value as Record<string, unknown>;
    if (body.action !== "mark_paid" || typeof body.character_id !== "string" || typeof body.fan_id !== "string" || typeof body.order_id !== "string") {
      return NextResponse.json({ error: "invalid_order_action" }, { status: 400 });
    }
    const order = await markChatAdminOrderPaid(workspace.id, body.character_id, body.fan_id, body.order_id);
    return NextResponse.json({ order });
  } catch (error) { return denied(error); }
}

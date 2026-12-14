import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const lib = await readFile("src/lib/chatAdminOrders.ts", "utf8");
const route = await readFile("src/app/api/chatadmin/orders/route.ts", "utf8");
const client = await readFile("src/app/chatadmin/ChatAdminClient.tsx", "utf8");
const sql = await readFile("supabase/controlled/20261213000000_chat_admin_orders.sql", "utf8");

test("chatAdmin.ts wires the order policies with full session binding", () => {
  for (const needle of [
    "chatAdminOrdersPolicy.mjs",
    "chatAdminSettlementPolicy.mjs",
    "chatAdminDeliveryPolicy.mjs",
    "chatAdminBlockPolicy.mjs",
    "chatAdminReminderPolicy.mjs",
    "hasChatAdminOrdersSchema",
    "listChatAdminOrders",
    "createChatAdminOrderFromOffer",
    "markChatAdminOrderPaid",
    "summarizeChatAdminOrders",
    "evaluateChatAdminChannelContent",
    "evaluateChatAdminModelGate",
    "evaluateChatAdminCustomerExplicitGate",
    "assertOrderBinding(current, { workspace_id: workspaceId, character_id: characterId, fan_id: fanId })",
    "fan_reference: order.fan_id",
  ]) assert.ok(lib.includes(needle), `missing in chatAdmin.ts: ${needle}`);
});

test("orders route is owner-bound, dormant without schema and has no delete or payment execution", () => {
  for (const needle of [
    "requireChatAdminCapability",
    "hasChatAdminOrdersSchema",
    "chat_admin_orders_not_installed",
    "createChatAdminOrderFromOffer",
    "markChatAdminOrderPaid",
    "isTrustedFanMindMutationRequest",
  ]) assert.ok(route.includes(needle), `missing in orders route: ${needle}`);
  assert.doesNotMatch(route, /export async function DELETE/u);
  assert.doesNotMatch(route, /stripe|checkout|payment_intent/iu);
});

test("client renders the orders panel for the selected fan", () => {
  assert.ok(client.includes("function ChatAdminOrdersPanel"));
  assert.ok(client.includes("<ChatAdminOrdersPanel character={character} fanId={selectedFan.id} fanName={selectedFan.display_name}/>"));
  assert.ok(client.includes("/api/chatadmin/orders"));
  assert.ok(client.includes("Agentur 70 %"));
  assert.ok(client.includes("Es wurde keine Zahlung ausgeführt."));
  assert.ok(client.includes("chatAdminReplyIntentCaption(suggestionIndex)"));
  assert.ok(client.includes("Statistik je Kanal"));
  assert.ok(client.includes("Offene Zahlung"));
  assert.ok(client.includes("renderChatAdminTemplate"));
  assert.ok(client.includes("Vorlage kopieren"));
  assert.ok(client.includes("Kein Versand ausgelöst."));
});

test("controlled SQL delete rule stays fail-closed", () => {
  assert.doesNotMatch(sql, /grant[^;]*delete/iu);
  assert.doesNotMatch(sql, /on delete cascade/iu);
  assert.match(sql, /on delete restrict/iu);
  assert.match(sql, /model_minor = \(gross_minor \* 30\) \/ 100/u);
});

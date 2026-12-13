import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  ORDER_STATUS_OPEN,
  ORDER_STATUS_PAID,
  assertDeliveryAllowed,
  assertOrderBinding,
  assertOrderPriceSnapshot,
  canDeliverOrder,
  createChatAdminOrder,
  createModelBrief,
  isOrderPaid,
  markOrderPaid,
  resolveOrderPriceMinor,
} from "../src/lib/chatAdminOrdersPolicy.mjs";

const offer = { id: "offer-strand", name: "Strand-Set", recommendedPriceMinor: 2500, currency: "EUR" };
const base = { id: "order-1", workspace_id: "workspace-a", character_id: "character-a", fan_id: "fan-a", offer };
const openOrder = () => createChatAdminOrder(base);
const paidOrder = () => markOrderPaid(openOrder(), "2026-12-13T10:00:00.000Z");

test("new order starts offen and snapshots the offer price", () => {
  const order = openOrder();
  assert.equal(order.status, ORDER_STATUS_OPEN);
  assert.equal(order.status, "offen");
  assert.equal(order.price_minor, 2500);
  assert.equal(order.currency, "EUR");
  assert.equal(isOrderPaid(order), false);
});

test("price snapshot survives a later live offer price change", () => {
  const order = openOrder();
  const movedOffer = { ...offer, recommendedPriceMinor: 9999 };
  assert.equal(resolveOrderPriceMinor(order), 2500);
  assert.equal(assertOrderPriceSnapshot(order, movedOffer), 2500);
  assert.equal(order.price_minor, 2500);
});

test("invalid price, currency, status and ids fail closed", () => {
  assert.throws(() => createChatAdminOrder({ ...base, offer: { ...offer, recommendedPriceMinor: 0 } }), /order_price_snapshot_invalid/u);
  assert.throws(() => createChatAdminOrder({ ...base, offer: { ...offer, recommendedPriceMinor: 25.5 } }), /order_price_snapshot_invalid/u);
  assert.throws(() => createChatAdminOrder({ ...base, offer: { ...offer, currency: "JPY" } }), /order_currency_invalid/u);
  assert.throws(() => createChatAdminOrder({ ...base, status: "paid" }), /order_status_invalid/u);
  assert.throws(() => createChatAdminOrder({ ...base, fan_id: " " }), /invalid_order_fan/u);
  assert.throws(() => createChatAdminOrder(null), /invalid_order/u);
});

test("foreign workspace, character or fan binding is blocked", () => {
  const order = paidOrder();
  assert.equal(assertOrderBinding(order, { workspace_id: "workspace-a", character_id: "character-a", fan_id: "fan-a" }), order);
  assert.throws(() => assertOrderBinding(order, { workspace_id: "workspace-b" }), /order_workspace_mismatch/u);
  assert.throws(() => assertOrderBinding(order, { workspace_id: "workspace-a", character_id: "character-b", fan_id: "fan-a" }), /order_character_mismatch/u);
  assert.throws(() => assertOrderBinding(order, { workspace_id: "workspace-a", character_id: "character-a", fan_id: "fan-b" }), /order_fan_mismatch/u);
  assert.throws(() => assertOrderBinding(order, { workspace_id: "workspace-a" }), /invalid_order_binding/u);
});

test("only offen becomes bezahlt and double payment fails closed", () => {
  const paid = paidOrder();
  assert.equal(paid.status, ORDER_STATUS_PAID);
  assert.equal(paid.status, "bezahlt");
  assert.equal(paid.paid_at, "2026-12-13T10:00:00.000Z");
  assert.equal(isOrderPaid(paid), true);
  // Original stays open: transition returns a new frozen order.
  assert.equal(openOrder().status, "offen");
  assert.throws(() => markOrderPaid(paid), /order_already_paid/u);
});

test("delivery is blocked while open and allowed once paid", () => {
  assert.equal(canDeliverOrder(openOrder()), false);
  assert.throws(() => assertDeliveryAllowed(openOrder()), /delivery_blocked_unpaid/u);
  assert.equal(canDeliverOrder(paidOrder()), true);
  assert.equal(assertDeliveryAllowed(paidOrder()).status, "bezahlt");
});

test("model brief requires paid order plus wish, snapshot price and delivery window", () => {
  const now = Date.parse("2026-12-13T10:00:00.000Z");
  assert.throws(() => createModelBrief(openOrder(), { wish: "Roten Bikini", delivery_hours: 24 }, now), /delivery_blocked_unpaid/u);
  const brief = createModelBrief(paidOrder(), { wish: "  Roten Bikini am Strand  ", delivery_hours: 24 }, now);
  assert.equal(brief.wish, "Roten Bikini am Strand");
  assert.equal(brief.price_minor, 2500);
  assert.equal(brief.currency, "EUR");
  assert.equal(brief.delivery_hours, 24);
  assert.equal(brief.delivery_deadline, "2026-12-14T10:00:00.000Z");
  assert.equal(brief.order_id, "order-1");
});

test("model brief rejects missing wish and missing or oversized delivery window", () => {
  const paid = paidOrder();
  assert.throws(() => createModelBrief(paid, { wish: "  ", delivery_hours: 24 }), /model_brief_wish_required/u);
  assert.throws(() => createModelBrief(paid, { wish: "Wunsch" }), /model_brief_delivery_required/u);
  assert.throws(() => createModelBrief(paid, { wish: "Wunsch", delivery_hours: 0 }), /model_brief_delivery_required/u);
  assert.throws(() => createModelBrief(paid, { wish: "Wunsch", delivery_hours: 721 }), /model_brief_delivery_required/u);
});

test("controlled SQL snapshots price, binds tenant keys, enforces RLS and stays unapplied", async () => {
  const sql = await readFile("supabase/controlled/20261213000000_chat_admin_orders.sql", "utf8");
  for (const pattern of [
    /CONTROLLED \/ UNAPPLIED/u,
    /status in \('offen','bezahlt'\)/u,
    /price_minor bigint not null check \(price_minor > 0\)/u,
    /model_minor \+ agency_minor = gross_minor/u,
    /foreign key \(workspace_id, character_id\) references public\.chat_characters/u,
    /foreign key \(workspace_id, character_id, order_id\) references public\.chat_admin_orders/u,
    /enable row level security/u,
    /is_current_chat_admin_workspace\(workspace_id\)/u,
  ]) assert.match(sql, pattern);
  const settlementsBlock = sql.slice(sql.indexOf("chat_admin_settlements ("), sql.indexOf("chat_admin_deliveries ("));
  assert.doesNotMatch(settlementsBlock, /character_id/u);
  // Delete rule fail-closed: no DELETE grant, no ON DELETE CASCADE anywhere.
  assert.doesNotMatch(sql, /grant[^;]*delete/iu);
  assert.doesNotMatch(sql, /on delete cascade/iu);
  assert.match(sql, /model_minor = \(gross_minor \* 30\) \/ 100/u);
});

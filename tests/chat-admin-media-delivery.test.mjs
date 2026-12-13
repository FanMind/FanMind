import assert from "node:assert/strict";
import test from "node:test";
import { createChatAdminOrder, markOrderPaid } from "../src/lib/chatAdminOrdersPolicy.mjs";
import {
  DELIVERY_ALLOWED,
  DELIVERY_EXPIRED,
  DELIVERY_FOREIGN_CONTEXT,
  DELIVERY_NOT_PAID,
  DELIVERY_REVOKED,
  assertMediaDeliveryAllowed,
  canDeliverMedia,
  evaluateMediaDelivery,
} from "../src/lib/chatAdminDeliveryPolicy.mjs";

const NOW = Date.parse("2026-12-13T10:00:00.000Z");
const FUTURE = "2026-12-20T10:00:00.000Z";
const PAST = "2026-12-01T10:00:00.000Z";
const orderWith = (status) => {
  const order = createChatAdminOrder({
    id: "order-1", workspace_id: "workspace-a", character_id: "character-a", fan_id: "fan-a",
    offer: { id: "offer-1", recommendedPriceMinor: 2500, currency: "EUR" },
  });
  return status === "bezahlt" ? markOrderPaid(order, "2026-12-13T09:00:00.000Z") : order;
};
const ctx = (order, patch = {}) => ({
  order, workspace_id: "workspace-a", character_id: "character-a", fan_id: "fan-a",
  expires_at: FUTURE, revoked: false, ...patch,
});

test("only a payer may receive media: paid and bound delivery is allowed", () => {
  assert.deepEqual(evaluateMediaDelivery(ctx(orderWith("bezahlt")), NOW), { allowed: true, code: DELIVERY_ALLOWED });
  assert.equal(canDeliverMedia(ctx(orderWith("bezahlt")), NOW), true);
  assert.equal(assertMediaDeliveryAllowed(ctx(orderWith("bezahlt")), NOW).status, "bezahlt");
});

test("unpaid open order blocks delivery as not paid", () => {
  assert.deepEqual(evaluateMediaDelivery(ctx(orderWith("offen")), NOW), { allowed: false, code: DELIVERY_NOT_PAID });
  assert.equal(canDeliverMedia(ctx(orderWith("offen")), NOW), false);
  assert.throws(() => assertMediaDeliveryAllowed(ctx(orderWith("offen")), NOW), /delivery_not_paid/u);
});

test("foreign workspace, character or fan blocks delivery", () => {
  const paid = orderWith("bezahlt");
  for (const patch of [{ workspace_id: "workspace-b" }, { character_id: "character-b" }, { fan_id: "fan-b" }]) {
    assert.deepEqual(evaluateMediaDelivery(ctx(paid, patch), NOW), { allowed: false, code: DELIVERY_FOREIGN_CONTEXT });
    assert.equal(canDeliverMedia(ctx(paid, patch), NOW), false);
  }
  assert.throws(() => assertMediaDeliveryAllowed(ctx(paid, { fan_id: "fan-b" }), NOW), /delivery_foreign_context/u);
});

test("missing expected character or fan never allows delivery", () => {
  const paid = orderWith("bezahlt");
  const noCharacter = ctx(paid); delete noCharacter.character_id;
  const noFan = ctx(paid); delete noFan.fan_id;
  assert.deepEqual(evaluateMediaDelivery(noCharacter, NOW), { allowed: false, code: DELIVERY_FOREIGN_CONTEXT });
  assert.deepEqual(evaluateMediaDelivery(noFan, NOW), { allowed: false, code: DELIVERY_FOREIGN_CONTEXT });
});

test("expired delivery blocks even for a payer, including the exact expiry instant", () => {
  const paid = orderWith("bezahlt");
  assert.deepEqual(evaluateMediaDelivery(ctx(paid, { expires_at: PAST }), NOW), { allowed: false, code: DELIVERY_EXPIRED });
  assert.deepEqual(evaluateMediaDelivery(ctx(paid, { expires_at: NOW }), NOW), { allowed: false, code: DELIVERY_EXPIRED });
  assert.equal(evaluateMediaDelivery(ctx(paid, { expires_at: NOW + 1 }), NOW).allowed, true);
});

test("revoked delivery blocks even for a payer", () => {
  const paid = orderWith("bezahlt");
  assert.deepEqual(evaluateMediaDelivery(ctx(paid, { revoked: true }), NOW), { allowed: false, code: DELIVERY_REVOKED });
  assert.deepEqual(evaluateMediaDelivery({ ...ctx(paid), order: { ...paid, revoked: true } }, NOW), { allowed: false, code: DELIVERY_REVOKED });
  assert.throws(() => assertMediaDeliveryAllowed(ctx(paid, { revoked: true }), NOW), /delivery_revoked/u);
});

test("malformed input never allows delivery", () => {
  assert.equal(evaluateMediaDelivery(null, NOW).allowed, false);
  assert.equal(evaluateMediaDelivery({}, NOW).allowed, false);
  assert.equal(canDeliverMedia({ order: null, workspace_id: "workspace-a" }, NOW), false);
  assert.equal(evaluateMediaDelivery(ctx(orderWith("bezahlt"), { expires_at: "kein-datum" }), NOW).allowed, false);
});

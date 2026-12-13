// ChatAdmin orders (Kette 8-11): pure policy, no storage, payment or send.
// An order snapshots the offer price at creation. Later playbook price
// changes never rewrite an existing order. Delivery and any model brief
// (Model-Auftrag) require status "bezahlt". No auto-send, no real payment.

export const ORDER_STATUS_OPEN = "offen";
export const ORDER_STATUS_PAID = "bezahlt";
export const ORDER_STATUSES = Object.freeze([ORDER_STATUS_OPEN, ORDER_STATUS_PAID]);
export const ORDER_CURRENCIES = Object.freeze(["EUR", "CHF", "USD", "GBP"]);
export const ORDER_MAX_WISH_CHARS = 2000;
export const ORDER_MAX_DELIVERY_HOURS = 720;

export class ChatAdminOrderError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminOrderError";
    this.code = code;
  }
}

function fail(code) {
  throw new ChatAdminOrderError(code);
}

function record(value, code) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(code);
  return value;
}

function boundId(value, code) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 120) fail(code);
  return value.trim();
}

function priceMinor(value) {
  if (!Number.isSafeInteger(value) || value < 1) fail("order_price_snapshot_invalid");
  return value;
}

function currency(value) {
  const normalized = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!ORDER_CURRENCIES.includes(normalized)) fail("order_currency_invalid");
  return normalized;
}

// Create an order with a frozen price snapshot from the server-side offer.
// The client never supplies the price directly; it comes from `offer`.
export function createChatAdminOrder(input) {
  const raw = record(input, "invalid_order");
  const offer = record(raw.offer, "invalid_order_offer");
  const status = raw.status ?? ORDER_STATUS_OPEN;
  if (!ORDER_STATUSES.includes(status)) fail("order_status_invalid");
  const snapshot = priceMinor(offer.recommendedPriceMinor);
  const order = {
    id: boundId(raw.id, "invalid_order_id"),
    workspace_id: boundId(raw.workspace_id, "invalid_order_workspace"),
    character_id: boundId(raw.character_id, "invalid_order_character"),
    fan_id: boundId(raw.fan_id, "invalid_order_fan"),
    offer_id: boundId(offer.id, "invalid_order_offer"),
    status,
    // Price snapshot: copied once, never re-read from the live offer.
    price_minor: snapshot,
    currency: currency(offer.currency),
    offer_name: typeof offer.name === "string" ? offer.name.trim().slice(0, 120) : "",
    created_at: typeof raw.created_at === "string" ? raw.created_at : null,
    paid_at: status === ORDER_STATUS_PAID && typeof raw.paid_at === "string" ? raw.paid_at : null,
  };
  return Object.freeze(order);
}

export function isOrderPaid(order) {
  return !!order && order.status === ORDER_STATUS_PAID;
}

// Tenant binding: a foreign workspace, character or fan always fails closed.
// The server must always supply all three expected ids from its session;
// a missing expectation is itself a failure, never a skipped check.
export function assertOrderBinding(order, expected) {
  const current = record(order, "invalid_order");
  const target = record(expected, "invalid_order_binding");
  if (current.workspace_id !== target.workspace_id) fail("order_workspace_mismatch");
  if (target.character_id == null || target.fan_id == null) fail("invalid_order_binding");
  if (current.character_id !== target.character_id) fail("order_character_mismatch");
  if (current.fan_id !== target.fan_id) fail("order_fan_mismatch");
  return current;
}

// The snapshot is authoritative even when the live offer price has moved.
export function resolveOrderPriceMinor(order) {
  const current = record(order, "invalid_order");
  return priceMinor(current.price_minor);
}

export function assertOrderPriceSnapshot(order, liveOffer = null) {
  const current = record(order, "invalid_order");
  const snapshot = priceMinor(current.price_minor);
  currency(current.currency);
  if (liveOffer != null) {
    // A drifted live price is expected and allowed; only a broken snapshot
    // fails. The snapshot itself is returned unchanged.
    record(liveOffer, "invalid_order_offer");
  }
  return snapshot;
}

// Only "offen" -> "bezahlt" is a legal transition. Returns a new order.
export function markOrderPaid(order, paidAt = null) {
  const current = record(order, "invalid_order");
  assertOrderPriceSnapshot(current);
  if (current.status === ORDER_STATUS_PAID) fail("order_already_paid");
  if (current.status !== ORDER_STATUS_OPEN) fail("order_invalid_transition");
  return Object.freeze({
    ...current,
    status: ORDER_STATUS_PAID,
    paid_at: typeof paidAt === "string" ? paidAt : current.paid_at ?? null,
  });
}

export function canDeliverOrder(order) {
  return isOrderPaid(order);
}

// Delivery is blocked while the order is still open (unpaid).
export function assertDeliveryAllowed(order) {
  const current = record(order, "invalid_order");
  assertOrderPriceSnapshot(current);
  if (current.status === ORDER_STATUS_OPEN) fail("delivery_blocked_unpaid");
  if (current.status !== ORDER_STATUS_PAID) fail("order_status_invalid");
  return current;
}

// Model-Auftrag: only after payment, and only with wish, snapshot price and
// a bounded delivery window. The brief carries the snapshot price, never a
// client-supplied or newly priced amount.
export function createModelBrief(order, briefInput, now = Date.now()) {
  const current = assertDeliveryAllowed(order);
  const raw = record(briefInput, "invalid_model_brief");
  const wish = typeof raw.wish === "string" ? raw.wish.trim() : "";
  if (!wish || wish.length > ORDER_MAX_WISH_CHARS) fail("model_brief_wish_required");
  const hours = raw.delivery_hours;
  if (!Number.isSafeInteger(hours) || hours < 1 || hours > ORDER_MAX_DELIVERY_HOURS) {
    fail("model_brief_delivery_required");
  }
  if (!Number.isFinite(now)) fail("model_brief_time_invalid");
  return Object.freeze({
    order_id: current.id,
    workspace_id: current.workspace_id,
    character_id: current.character_id,
    fan_id: current.fan_id,
    offer_id: current.offer_id,
    wish,
    price_minor: current.price_minor,
    currency: current.currency,
    delivery_hours: hours,
    delivery_deadline: new Date(now + hours * 3_600_000).toISOString(),
  });
}

// ChatAdmin media delivery (Kette 8-11): pure gate, no send, no storage I/O.
// Delivery is allowed only for a payer: the bound order must be "bezahlt"
// and the delivery context must match workspace, character and fan.
// Foreign context, expiry and revocation each block fail-closed.
import { ORDER_STATUS_PAID } from "./chatAdminOrdersPolicy.mjs";

export const DELIVERY_ALLOWED = "allowed";
export const DELIVERY_NOT_PAID = "delivery_not_paid";
export const DELIVERY_FOREIGN_CONTEXT = "delivery_foreign_context";
export const DELIVERY_EXPIRED = "delivery_expired";
export const DELIVERY_REVOKED = "delivery_revoked";
export const DELIVERY_INVALID = "delivery_invalid_input";

export class ChatAdminDeliveryError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminDeliveryError";
    this.code = code;
  }
}

function expiryMs(value) {
  if (value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : Number.NaN;
  if (typeof value === "string") return Date.parse(value);
  return Number.NaN;
}

// Returns a decision object and never throws for a policy block, so callers
// can render the exact blocker. Malformed input is blocked, never allowed.
export function evaluateMediaDelivery(input, now = Date.now()) {
  const blocked = (code) => Object.freeze({ allowed: false, code });
  if (!input || typeof input !== "object" || Array.isArray(input)) return blocked(DELIVERY_INVALID);
  const order = input.order;
  if (!order || typeof order !== "object" || Array.isArray(order)) return blocked(DELIVERY_INVALID);
  if (!Number.isFinite(now)) return blocked(DELIVERY_INVALID);

  // Foreign context first: tenant isolation before any other signal leaks.
  const access = input.access && typeof input.access === "object" ? input.access : input;
  const expectedWorkspace = access.workspace_id ?? input.workspace_id;
  const expectedCharacter = access.character_id ?? input.character_id;
  const expectedFan = access.fan_id ?? input.fan_id;
  if (expectedWorkspace == null || order.workspace_id !== expectedWorkspace) return blocked(DELIVERY_FOREIGN_CONTEXT);
  if (expectedCharacter == null || order.character_id !== expectedCharacter) return blocked(DELIVERY_FOREIGN_CONTEXT);
  if (expectedFan == null || order.fan_id !== expectedFan) return blocked(DELIVERY_FOREIGN_CONTEXT);

  const revoked = input.revoked === true || access.revoked === true || order.revoked === true;
  if (revoked) return blocked(DELIVERY_REVOKED);

  const expiresAt = expiryMs(input.expires_at ?? access.expires_at ?? order.expires_at ?? null);
  if (expiresAt !== null && !Number.isFinite(expiresAt)) return blocked(DELIVERY_EXPIRED);
  if (expiresAt !== null && expiresAt <= now) return blocked(DELIVERY_EXPIRED);

  if (order.status !== ORDER_STATUS_PAID) return blocked(DELIVERY_NOT_PAID);
  if (!Number.isSafeInteger(order.price_minor) || order.price_minor < 1) return blocked(DELIVERY_INVALID);

  return Object.freeze({ allowed: true, code: DELIVERY_ALLOWED });
}

export function canDeliverMedia(input, now = Date.now()) {
  return evaluateMediaDelivery(input, now).allowed;
}

// Throwing variant for server routes that map the code to an HTTP error.
export function assertMediaDeliveryAllowed(input, now = Date.now()) {
  const decision = evaluateMediaDelivery(input, now);
  if (!decision.allowed) throw new ChatAdminDeliveryError(decision.code);
  return input.order;
}

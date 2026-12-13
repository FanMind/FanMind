// ChatAdmin settlement (Kette 8-11): pure 70/30 split in minor units.
// Bernd rule: agency 70%, model 30% (100 EUR -> 70 agency / 30 model).
// The model share is floored; the agency keeps the rounding remainder,
// so model + agency == gross holds and the agency never gets under 70%.
// Only paid orders ("bezahlt") settle; open orders are excluded, never
// counted as revenue. Unknown statuses fail closed. No payout, no
// payment execution, no side effects.
import { ORDER_STATUS_OPEN, ORDER_STATUS_PAID } from "./chatAdminOrdersPolicy.mjs";

export const SETTLEMENT_MODEL_PERCENT = 30;
export const SETTLEMENT_AGENCY_PERCENT = 70;

export class ChatAdminSettlementError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminSettlementError";
    this.code = code;
  }
}

function fail(code) {
  throw new ChatAdminSettlementError(code);
}

function grossMinor(value) {
  if (!Number.isSafeInteger(value) || value < 0) fail("settlement_amount_invalid");
  return value;
}

// Split one amount. BigInt keeps the 70% floor exact for large minor units.
export function splitSettlementAmount(value) {
  const gross = grossMinor(value);
  const model = Number((BigInt(gross) * BigInt(SETTLEMENT_MODEL_PERCENT)) / 100n);
  const agency = gross - model;
  return Object.freeze({ gross_minor: gross, model_minor: model, agency_minor: agency });
}

export function assertSettlementSum(split) {
  if (!split || typeof split !== "object") fail("settlement_amount_invalid");
  const gross = grossMinor(split.gross_minor);
  const model = grossMinor(split.model_minor);
  const agency = grossMinor(split.agency_minor);
  if (model + agency !== gross) fail("settlement_sum_mismatch");
  return split;
}

// Settle a batch of orders. Unpaid orders are excluded and reported via
// excluded_count. All settled orders must share workspace and currency.
export function settleChatAdminOrders(orders) {
  if (!Array.isArray(orders)) fail("settlement_orders_invalid");
  let workspaceId = null;
  let currency = null;
  const lines = [];
  let excluded = 0;
  for (const order of orders) {
    if (!order || typeof order !== "object" || Array.isArray(order)) fail("settlement_orders_invalid");
    if (order.status === ORDER_STATUS_OPEN) {
      excluded += 1;
      continue;
    }
    if (order.status !== ORDER_STATUS_PAID) fail("settlement_order_status_invalid");
    if (!Number.isSafeInteger(order.price_minor) || order.price_minor < 1) fail("settlement_amount_invalid");
    if (typeof order.workspace_id !== "string" || !order.workspace_id.trim()) fail("settlement_workspace_mismatch");
    if (typeof order.currency !== "string" || !order.currency.trim()) fail("settlement_currency_mismatch");
    if (workspaceId === null) {
      workspaceId = order.workspace_id;
      currency = order.currency;
    } else {
      if (order.workspace_id !== workspaceId) fail("settlement_workspace_mismatch");
      if (order.currency !== currency) fail("settlement_currency_mismatch");
    }
    const split = splitSettlementAmount(order.price_minor);
    lines.push(Object.freeze({ order_id: order.id ?? null, ...split }));
  }
  const gross = lines.reduce((sum, line) => sum + line.gross_minor, 0);
  const model = lines.reduce((sum, line) => sum + line.model_minor, 0);
  const agency = gross - model;
  const result = {
    workspace_id: workspaceId,
    currency,
    gross_minor: gross,
    model_minor: model,
    agency_minor: agency,
    settled_count: lines.length,
    excluded_count: excluded,
    lines: Object.freeze(lines),
  };
  assertSettlementSum(result);
  return Object.freeze(result);
}

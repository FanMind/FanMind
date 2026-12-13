// ChatAdmin statistics (Aufgabe 17): pure aggregation over paid orders.
// Only settled ("bezahlt") orders count as revenue. Split is the Bernd
// rule agency 70 / model 30 (model share floored, agency keeps the
// rounding remainder), consistent with chatAdminSettlementPolicy.
// No invented values: empty input gives zeros, unknown statuses fail
// closed instead of being silently dropped.
import { ORDER_STATUS_OPEN, ORDER_STATUS_PAID } from "./chatAdminOrdersPolicy.mjs";
import { splitSettlementAmount } from "./chatAdminSettlementPolicy.mjs";

export class ChatAdminStatsError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminStatsError";
    this.code = code;
  }
}

function fail(code) {
  throw new ChatAdminStatsError(code);
}

function record(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("stats_order_invalid");
  return value;
}

function emptyBucket(keyName, keyValue) {
  return { [keyName]: keyValue, settled_orders: 0, gross_minor: 0, model_minor: 0, agency_minor: 0 };
}

function addOrder(bucket, order) {
  const split = splitSettlementAmount(order.price_minor);
  bucket.settled_orders += 1;
  bucket.gross_minor += split.gross_minor;
  bucket.model_minor += split.model_minor;
  bucket.agency_minor += split.agency_minor;
}

// Revenue per workspace, character (model) and channel (platform) plus
// totals. Open orders are excluded; unknown statuses fail closed.
export function buildChatAdminRevenueStats(orders) {
  if (!Array.isArray(orders)) fail("stats_orders_invalid");
  const total = { settled_orders: 0, open_orders: 0, gross_minor: 0, model_minor: 0, agency_minor: 0 };
  const byCharacter = new Map();
  const byChannel = new Map();
  let currency = null;

  for (const raw of orders) {
    const order = record(raw);
    if (order.status === ORDER_STATUS_OPEN) {
      total.open_orders += 1;
      continue;
    }
    if (order.status !== ORDER_STATUS_PAID) fail("stats_order_status_invalid");
    if (!Number.isSafeInteger(order.price_minor) || order.price_minor <= 0) fail("stats_order_price_invalid");
    if (currency === null) currency = order.currency ?? null;
    else if ((order.currency ?? null) !== currency) fail("stats_currency_mixed");

    total.settled_orders += 1;
    const split = splitSettlementAmount(order.price_minor);
    total.gross_minor += split.gross_minor;
    total.model_minor += split.model_minor;
    total.agency_minor += split.agency_minor;

    const characterKey = typeof order.character_id === "string" && order.character_id ? order.character_id : "unknown";
    if (!byCharacter.has(characterKey)) byCharacter.set(characterKey, emptyBucket("character_id", characterKey));
    addOrder(byCharacter.get(characterKey), order);

    const channelKey = typeof order.channel === "string" && order.channel ? order.channel : "unknown";
    if (!byChannel.has(channelKey)) byChannel.set(channelKey, emptyBucket("channel", channelKey));
    addOrder(byChannel.get(channelKey), order);
  }

  const sortBuckets = (map) => [...map.values()].sort((a, b) => b.gross_minor - a.gross_minor || String(Object.values(a)[0]).localeCompare(String(Object.values(b)[0])));
  return Object.freeze({
    currency,
    total: Object.freeze(total),
    by_character: Object.freeze(sortBuckets(byCharacter).map((bucket) => Object.freeze(bucket))),
    by_channel: Object.freeze(sortBuckets(byChannel).map((bucket) => Object.freeze(bucket))),
  });
}

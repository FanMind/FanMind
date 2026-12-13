import assert from "node:assert/strict";
import test from "node:test";

import { buildChatAdminRevenueStats, ChatAdminStatsError } from "../src/lib/chatAdminStatsPolicy.mjs";

const paid = (id, price, extra = {}) => ({
  id, status: "bezahlt", price_minor: price, currency: "EUR",
  character_id: "character-a", channel: "instagram", ...extra,
});

test("empty input gives honest zeros, never invented revenue", () => {
  const stats = buildChatAdminRevenueStats([]);
  assert.equal(stats.total.gross_minor, 0);
  assert.equal(stats.currency, null);
  assert.deepEqual(stats.by_character, []);
});

test("revenue splits agency 70 / model 30 per model and channel", () => {
  const stats = buildChatAdminRevenueStats([
    paid("o1", 10000),
    paid("o2", 20000, { character_id: "character-b", channel: "facebook" }),
    { ...paid("o3", 5000), status: "offen" },
  ]);
  assert.equal(stats.total.gross_minor, 30000);
  assert.equal(stats.total.model_minor, 9000);
  assert.equal(stats.total.agency_minor, 21000);
  assert.equal(stats.total.settled_orders, 2);
  assert.equal(stats.total.open_orders, 1);
  assert.equal(stats.by_character[0].character_id, "character-b");
  assert.equal(stats.by_channel.find((row) => row.channel === "instagram").gross_minor, 10000);
});

test("unknown status, bad price and mixed currency fail closed", () => {
  assert.throws(() => buildChatAdminRevenueStats([{ ...paid("x", 100), status: "kaputt" }]),
    (error) => error instanceof ChatAdminStatsError && error.code === "stats_order_status_invalid");
  assert.throws(() => buildChatAdminRevenueStats([paid("x", 0)]), /stats_order_price_invalid/u);
  assert.throws(() => buildChatAdminRevenueStats([paid("a", 100), paid("b", 100, { currency: "CHF" })]), /stats_currency_mixed/u);
});

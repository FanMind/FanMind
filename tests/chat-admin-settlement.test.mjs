import assert from "node:assert/strict";
import test from "node:test";
import { createChatAdminOrder, markOrderPaid } from "../src/lib/chatAdminOrdersPolicy.mjs";
import {
  SETTLEMENT_AGENCY_PERCENT,
  SETTLEMENT_MODEL_PERCENT,
  assertSettlementSum,
  settleChatAdminOrders,
  splitSettlementAmount,
} from "../src/lib/chatAdminSettlementPolicy.mjs";

const paid = (id, minor, patch = {}) => markOrderPaid(createChatAdminOrder({
  id, workspace_id: "workspace-a", character_id: "character-a", fan_id: "fan-a",
  offer: { id: "offer-1", recommendedPriceMinor: minor, currency: "EUR" }, ...patch,
}), "2026-12-13T10:00:00.000Z");
const open = (id, minor) => createChatAdminOrder({
  id, workspace_id: "workspace-a", character_id: "character-a", fan_id: "fan-a",
  offer: { id: "offer-1", recommendedPriceMinor: minor, currency: "EUR" },
});

test("split is 70 agency / 30 model and 10000 becomes 3000 model / 7000 agency", () => {
  assert.equal(SETTLEMENT_MODEL_PERCENT, 30);
  assert.equal(SETTLEMENT_AGENCY_PERCENT, 70);
  assert.deepEqual(splitSettlementAmount(10000), { gross_minor: 10000, model_minor: 3000, agency_minor: 7000 });
  assert.equal(assertSettlementSum(splitSettlementAmount(10000)).gross_minor, 10000);
});

test("rounding remainder always goes to the agency and sum still holds", () => {
  assert.deepEqual(splitSettlementAmount(9999), { gross_minor: 9999, model_minor: 2999, agency_minor: 7000 });
  assert.deepEqual(splitSettlementAmount(1), { gross_minor: 1, model_minor: 0, agency_minor: 1 });
  assert.deepEqual(splitSettlementAmount(3), { gross_minor: 3, model_minor: 0, agency_minor: 3 });
  assert.deepEqual(splitSettlementAmount(0), { gross_minor: 0, model_minor: 0, agency_minor: 0 });
  for (const value of [2, 7, 33, 101, 12345]) {
    const split = splitSettlementAmount(value);
    assert.equal(split.model_minor + split.agency_minor, split.gross_minor);
  }
});

test("negative, fractional and unsafe amounts fail closed", () => {
  assert.throws(() => splitSettlementAmount(-1), /settlement_amount_invalid/u);
  assert.throws(() => splitSettlementAmount(10.5), /settlement_amount_invalid/u);
  assert.throws(() => splitSettlementAmount("10000"), /settlement_amount_invalid/u);
  assert.throws(() => assertSettlementSum({ gross_minor: 100, model_minor: 70, agency_minor: 29 }), /settlement_sum_mismatch/u);
});

test("settlement counts only paid orders and excludes unpaid revenue", () => {
  const result = settleChatAdminOrders([paid("o1", 10000), open("o2", 5000), paid("o3", 10000)]);
  assert.equal(result.gross_minor, 20000);
  assert.equal(result.model_minor, 6000);
  assert.equal(result.agency_minor, 14000);
  assert.equal(result.model_minor + result.agency_minor, result.gross_minor);
  assert.equal(result.settled_count, 2);
  assert.equal(result.excluded_count, 1);
  assert.equal(result.workspace_id, "workspace-a");
  assert.equal(result.currency, "EUR");
  assert.deepEqual(result.lines.map((line) => line.order_id), ["o1", "o3"]);
});

test("all-unpaid batch settles to zero instead of inventing revenue", () => {
  const result = settleChatAdminOrders([open("o1", 10000)]);
  assert.deepEqual(
    { gross: result.gross_minor, model: result.model_minor, agency: result.agency_minor, settled: result.settled_count, excluded: result.excluded_count },
    { gross: 0, model: 0, agency: 0, settled: 0, excluded: 1 },
  );
  assert.deepEqual(settleChatAdminOrders([]).gross_minor, 0);
});

test("mixed workspace or currency batches fail closed", () => {
  const foreign = markOrderPaid(createChatAdminOrder({
    id: "o9", workspace_id: "workspace-b", character_id: "character-a", fan_id: "fan-a",
    offer: { id: "offer-1", recommendedPriceMinor: 10000, currency: "EUR" },
  }), "2026-12-13T10:00:00.000Z");
  assert.throws(() => settleChatAdminOrders([paid("o1", 10000), foreign]), /settlement_workspace_mismatch/u);
  const chf = markOrderPaid(createChatAdminOrder({
    id: "o8", workspace_id: "workspace-a", character_id: "character-a", fan_id: "fan-a",
    offer: { id: "offer-1", recommendedPriceMinor: 10000, currency: "CHF" },
  }), "2026-12-13T10:00:00.000Z");
  assert.throws(() => settleChatAdminOrders([paid("o1", 10000), chf]), /settlement_currency_mismatch/u);
  assert.throws(() => settleChatAdminOrders("nope"), /settlement_orders_invalid/u);
});

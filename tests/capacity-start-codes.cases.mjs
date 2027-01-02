import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CAPACITY_START_PRICE } from "../src/config/aiCapacityPackages.mjs";
import { createStartCode, hasOnlyCapacityStartPriceDiscount, hasOnlyStartCodes, listStartCodes, revokeStartCode } from "../src/lib/capacityStartCodes.mjs";

const requestId = "11111111-1111-4111-8111-111111111111";
const input = { requestId, priceId: "price_99", livemode: true };

function provider() {
  const codes = [];
  const replies = new Map();
  const coupon = { object: "coupon", id: "FanMindStartpreis", livemode: true, valid: true, currency: "eur", percent_off: null,
    amount_off: 4910, duration: "repeating", duration_in_months: 12, max_redemptions: 20, applies_to: { products: ["prod_99"] } };
  const price = { livemode: true, unit_amount: 9900, product: "prod_99" };
  const add = (patch = {}) => {
    const code = { id: `promo_${codes.length}`, code: `CODE${codes.length}`, created: 1, active: true, times_redeemed: 0, livemode: true,
      max_redemptions: 1, promotion: { type: "coupon", coupon: "FanMindStartpreis" }, ...patch };
    codes.push(code);
    return code;
  };
  const stripe = {
    coupons: { retrieve: async (id) => { assert.equal(id, coupon.id); return coupon; } },
    prices: { retrieve: async () => price },
    promotionCodes: {
      list: (params) => {
        assert.ok(params.active === true || params.coupon === "FanMindStartpreis");
        return { autoPagingToArray: async () => params.active ? codes.filter((code) => code.active) : codes };
      },
      retrieve: async (id) => codes.find((code) => code.id === id),
      update: async (id, params) => Object.assign(codes.find((code) => code.id === id), params),
      create: async (params, { idempotencyKey }) => {
        assert.deepEqual(params, { promotion: { type: "coupon", coupon: "FanMindStartpreis" }, max_redemptions: 1 });
        if (!replies.has(idempotencyKey)) replies.set(idempotencyKey, add());
        return replies.get(idempotencyKey);
      },
    },
  };
  return { stripe, codes, coupon, price, add };
}

test("a repeated click creates one single-use code, and never more than 20 places are given away", async () => {
  const p = provider();
  await createStartCode(p.stripe, input);
  await createStartCode(p.stripe, input);
  assert.equal(p.codes.length, 1);
  p.codes[0].times_redeemed = 1;
  p.codes[0].active = false;
  for (let i = 0; i < 18; i++) p.add();
  assert.deepEqual((({ open, used, free }) => ({ open, used, free }))(await listStartCodes(p.stripe)), { open: 18, used: 1, free: 1 });
  p.add();
  await assert.rejects(createStartCode(p.stripe, { ...input, requestId: requestId.replaceAll("1", "2") }), /^Error: limit$/u);
  await revokeStartCode(p.stripe, "promo_3");
  assert.equal((await listStartCodes(p.stripe)).free, 1);
});

test("no code is created unless the discount in Stripe is exactly the agreed one", async () => {
  for (const [target, patch] of [
    ["coupon", { amount_off: 4900 }], ["coupon", { duration: "forever" }], ["coupon", { duration_in_months: 13 }], ["coupon", { max_redemptions: null }],
    ["coupon", { valid: false }], ["coupon", { currency: "usd" }], ["coupon", { livemode: false }], ["coupon", { applies_to: undefined }],
    ["coupon", { applies_to: { products: ["prod_199"] } }], ["price", { unit_amount: 19900 }], ["price", { livemode: false }],
  ]) {
    const p = provider();
    Object.assign(p[target], patch);
    await assert.rejects(createStartCode(p.stripe, input), /^Error: coupon$/u, JSON.stringify(patch));
    assert.equal(p.codes.length, 0);
  }
  const p = provider();
  await assert.rejects(createStartCode(p.stripe, { ...input, priceId: undefined }), /^Error: coupon$/u);
  await assert.rejects(createStartCode(p.stripe, { ...input, requestId: "" }), /^Error: invalid$/u);
});

test("any other active code in the account keeps the code field closed", async () => {
  const p = provider();
  assert.equal(await hasOnlyStartCodes(p.stripe), true);
  p.add();
  assert.equal(await hasOnlyStartCodes(p.stripe), true);
  const foreign = p.add({ promotion: { type: "coupon", coupon: "Other" } });
  assert.equal(await hasOnlyStartCodes(p.stripe), false);
  foreign.active = false;
  assert.equal(await hasOnlyStartCodes(p.stripe), true);
});

test("only an unused code of this offer can be revoked", async () => {
  const p = provider();
  p.add({ times_redeemed: 1 });
  p.add({ promotion: { type: "coupon", coupon: "Other" } });
  p.add();
  await assert.rejects(revokeStartCode(p.stripe, "promo_0"), /^Error: used$/u);
  await assert.rejects(revokeStartCode(p.stripe, "promo_1"), /^Error: invalid$/u);
  await assert.rejects(revokeStartCode(p.stripe, "../x"), /^Error: invalid$/u);
  await revokeStartCode(p.stripe, "promo_2");
  assert.deepEqual(p.codes.map((code) => code.active), [true, true, false]);
  assert.deepEqual((await listStartCodes(p.stripe)).codes.map((code) => code.state), ["used", "revoked"]);
});

test("the offer stays switched off and both admin actions check the admin first", () => {
  assert.equal(CAPACITY_START_PRICE.enabled, false);
  assert.equal(hasOnlyCapacityStartPriceDiscount([], null), true);
  const actions = readFileSync("src/app/admin/gutscheine/actions.ts", "utf8");
  assert.match(actions, /async function run\([^)]*\)[^{]*\{\n {2}await requirePlatformAdmin\(\);/u);
  assert.equal(actions.match(/export async function/gu).length, actions.match(/FormData\) \{\n {2}(?:await run(?:Free)?\(|const admin = await requirePlatformAdmin\(\);)/gu).length);
  assert.match(readFileSync("src/app/admin/gutscheine/page.tsx", "utf8"), /const user = await requirePlatformAdmin\(\);/u);
});

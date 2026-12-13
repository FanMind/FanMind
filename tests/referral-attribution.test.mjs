import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluateReferralAttribution,
  normalizeReferralCode,
  REFERRAL_ATTRIBUTION_WINDOW_DAYS,
} from "../src/lib/referralAttributionPolicy.mjs";

const base = {
  referralCode: "geri-2026",
  referrerUserId: "user-referrer",
  newUserId: "user-new",
  registeredAt: "2026-12-01T00:00:00.000Z",
  firstPaidAt: "2026-12-10T00:00:00.000Z",
  alreadyAttributed: false,
};

test("first paid purchase inside the window attributes to the referrer", () => {
  const result = evaluateReferralAttribution(base);
  assert.equal(result.attributed, true);
  assert.equal(result.referral_code, "GERI-2026");
  assert.equal(result.window_days, REFERRAL_ATTRIBUTION_WINDOW_DAYS);
});

test("self referral, duplicate and expired window fail closed", () => {
  assert.throws(() => evaluateReferralAttribution({ ...base, newUserId: "user-referrer" }), /referral_self_blocked/u);
  assert.throws(() => evaluateReferralAttribution({ ...base, alreadyAttributed: true }), /referral_already_attributed/u);
  assert.throws(() => evaluateReferralAttribution({ ...base, firstPaidAt: "2027-02-01T00:00:00.000Z" }), /referral_window_expired/u);
  assert.throws(() => evaluateReferralAttribution({ ...base, firstPaidAt: "2026-11-01T00:00:00.000Z" }), /referral_paid_before_registration/u);
});

test("invalid codes and missing users fail closed", () => {
  assert.throws(() => normalizeReferralCode("ab"), /referral_code_invalid/u);
  assert.throws(() => normalizeReferralCode("code with spaces"), /referral_code_invalid/u);
  assert.throws(() => evaluateReferralAttribution({ ...base, referrerUserId: "" }), /referral_user_missing/u);
});

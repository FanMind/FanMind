import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { formatFreeAccessCode, freeAccessAiMonth, freeAccessCodeState, isFreeAccessCodesEnabled, normalizeFreeAccessCode, parseFreeAccessDuration } from "../src/lib/freeAccessCodePolicy.mjs";

test("free access codes are off by default, readable and forgiving when typed", () => {
  for (const value of [undefined, "", "1", "TRUE"]) assert.equal(isFreeAccessCodesEnabled({ FANMIND_FREE_ACCESS_CODES_ENABLED: value }), false);
  assert.equal(isFreeAccessCodesEnabled({ FANMIND_FREE_ACCESS_CODES_ENABLED: "true" }), true);
  const code = formatFreeAccessCode(randomBytes(16));
  assert.match(code, /^FM(-[A-HJ-NP-Z2-9]{4}){4}$/u);
  assert.equal(normalizeFreeAccessCode(` ${code.toLowerCase().replaceAll("-", " ")} `), code);
  for (const value of [null, "", code.slice(0, -1), `${code}A`, "FM-0000-0000-0000-0000", "x".repeat(65)]) assert.equal(normalizeFreeAccessCode(value), null);
  assert.throws(() => formatFreeAccessCode(randomBytes(8)));
});

test("the duration is free to choose, permanent, or refused", () => {
  assert.deepEqual(parseFreeAccessDuration("permanent", "30"), { accessDays: null });
  assert.deepEqual(parseFreeAccessDuration("temporary", "1"), { accessDays: 1 });
  assert.deepEqual(parseFreeAccessDuration("temporary", "730"), { accessDays: 730 });
  for (const days of ["0", "731", "-1", "1.5", "", null]) assert.equal(parseFreeAccessDuration("temporary", days), null);
  assert.equal(parseFreeAccessDuration(null, "30"), null);
  assert.equal(freeAccessCodeState({ redeemed_at: "x", revoked_at: null }), "used");
  assert.equal(freeAccessCodeState({ redeemed_at: null, revoked_at: "x" }), "revoked");
  assert.deepEqual(freeAccessAiMonth(Date.parse("2027-12-31T23:59:59Z")), { start: "2027-12-01T00:00:00.000Z", end: "2028-01-01T00:00:00.000Z" });
});

test("only platform admins manage codes and every redemption attempt is limited", () => {
  const actions = readFileSync("src/app/admin/gutscheine/actions.ts", "utf8");
  assert.match(actions, /async function runFree[^]*?await requirePlatformAdmin\(\);[^]*?isFreeAccessCodesEnabled\(\)[^]*?await change\(/u);
  const redeem = readFileSync("src/app/billing/start/page.tsx", "utf8").match(/async function redeemVoucher[^]*?\n\}/u)?.[0] ?? "";
  assert.match(redeem, /getSupabaseServerUser\(\)[^]*?isFreeAccessCodesEnabled\(\)[^]*?consumeSharedRateLimit\([^]*?!limit\.allowed \? "wait"[^]*?redeemFreeAccessCode\(data\.user\.id, code\)/u);
});

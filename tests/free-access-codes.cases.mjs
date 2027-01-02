import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as policy from "../src/lib/freeAccessCodePolicy.mjs";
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

test("an admin limit accepts only whole dollars in range, anything else keeps the default", () => {
  assert.deepEqual(["0", "15", "100", "101", "-1", "1.5", "", null].map(policy.parseFreeAccessMonthlyAiUsd), [0, 15, 100, null, null, null, null, null]);
  for (const usd of [undefined, "15", -1, 101, 1.5]) assert.equal(policy.freeAccessMonthlyAiCents({ free_ai_monthly_usd: usd }), 500);
  assert.equal(policy.freeAccessMonthlyAiCents({ free_ai_monthly_usd: 0 }), 0);
});

test("only a confirmed platform admin owner lifts the AI limit, and any doubt does not", async () => {
  const check = async (owner, { rows = [{ owner_user_id: "u1" }], ok = true } = {}) => {
    const exports = {};
    const deps = { "server-only": {}, "@/lib/admin": { isPlatformAdminEmail: (email) => email === "admin@example.invalid" },
      "@/lib/supabase/config": { getSupabaseAuthUrl: (path) => `auth${path}`, getSupabaseRestUrl: (path) => `rest/${path}`, getSupabaseHeaders: () => ({}) } };
    runInNewContext(ts.transpileModule(readFileSync("src/lib/workspacePlatformOwner.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
      exports, AbortSignal, process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic" } }, require: (name) => deps[name],
      fetch: async (url) => url.startsWith("auth") ? Response.json(owner, { status: ok ? 200 : 500 }) : Response.json(rows),
    });
    return exports.isOwnedByPlatformAdmin("w1");
  };
  const admin = { id: "u1", email: "admin@example.invalid", email_confirmed_at: "2026-01-01" };
  assert.equal(await check(admin), true);
  for (const owner of [{ ...admin, email: "fan@example.invalid" }, { ...admin, email_confirmed_at: null }, { ...admin, id: "u2" }, null]) assert.equal(await check(owner), false);
  assert.equal(await check(admin, { rows: [] }), false);
  assert.equal(await check(admin, { ok: false }), false);
});

test("recording a payment ends the free AI limit of an internal test access only", () => {
  const internal = { internal: true, test: true, billing_disabled: true, free_ai_monthly_usd: 20 };
  for (const source of ["bank_transfer", "stripe_confirmed", "cash_or_other"]) {
    const flags = policy.flagsAfterRecordedPayment(internal, source);
    assert.deepEqual(flags, { ...internal, billing_disabled: false });
    assert.equal(policy.isFreeAiWorkspace(flags), false);
  }
  assert.equal(internal.billing_disabled, true);
  for (const source of ["credit_note", "correction", "other"]) assert.equal(policy.flagsAfterRecordedPayment(internal, source), null);
  assert.equal(policy.flagsAfterRecordedPayment({ admin_crm_access: true, billing_disabled: true }, "bank_transfer"), null);
  assert.equal(policy.flagsAfterRecordedPayment({ internal: true }, "bank_transfer"), null);
  assert.equal(policy.flagsAfterRecordedPayment(null, "bank_transfer"), null);
  const route = readFileSync(new URL("../src/app/api/admin/billing/workspaces/[workspaceId]/mark-paid/route.ts", import.meta.url), "utf8");
  assert.match(route, /flagsAfterRecordedPayment\(workspace\?\.test_access_flags, paymentSource\)/u);
  assert.match(route, /values\.test_access_flags = paidFlags/u);
});

test("creating a start-price voucher says that it only works once sales open", () => {
  const page = readFileSync("src/app/admin/gutscheine/page.tsx", "utf8");
  const actions = readFileSync("src/app/admin/gutscheine/actions.ts", "utf8");
  assert.match(actions, /run\("start-created", \(stripe\) => createStartCode/u);
  assert.match(page, /"start-created": \{\s*text: CAPACITY_START_PRICE\.enabled/u);
  assert.match(page, /Er gilt erst, wenn der Verkauf geöffnet ist/u);
  assert.match(page, /Ein neuer Gutschein gilt erst, wenn der Verkauf geöffnet ist/u);
});

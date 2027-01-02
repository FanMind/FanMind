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
  assert.match(actions, /\?result=\$\{saved \? "ai-limit-saved" : changed \? "changed" : "ai-limit-failed"\}/u);
  const workspacePage = readFileSync("src/app/admin/billing/workspaces/[workspaceId]/page.tsx", "utf8");
  for (const result of ["ai-limit-saved", "ai-limit-failed"]) assert.ok(workspacePage.includes(`result === "${result}"`));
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

function loadAccessLock() {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync("src/lib/adminAccessLock.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: (name) => name.endsWith("freeAccessCodePolicy.mjs") ? policy : { isCapacityCheckoutWorkspace: () => false } });
  return exports;
}

test("a payment is recorded only when the Workspace can be read, and the admin sees a failure", async () => {
  const source = readFileSync("src/app/api/admin/billing/workspaces/[workspaceId]/mark-paid/route.ts", "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const access = loadAccessLock();
  const post = async (read, saved = { ok: true, status: 200 }, { shown, later, lift } = {}) => {
    let reads = 0;
    const exported = {}, updates = [], redirects = [], seen = [];
    const form = new FormData();
    form.set("payment_source", "bank_transfer");
    form.set("paid_at", "2027-01-02");
    if (lift) form.set("lift_payment_suspension", "true");
    if (shown !== undefined) form.set("seen_access", access.accessState(shown));
    const dependencies = {
      "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
      "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin" }) },
      "@/lib/adminBilling": { getAdminBillingWorkspace: async () => (reads += 1) > 1 && later ? { workspace: later, error: null } : read, updateAdminBillingWorkspace: async (...args) => { updates.push(args[2]); seen.push(args[3]); return saved; } },
      "@/lib/adminAccessLock": access,
      "@/lib/adminRedirects": { redirectAdminHtml: (_, path) => { redirects.push(path); return null; } },
      "@/lib/freeAccessCodePolicy.mjs": policy,
      "@/lib/httpMutationPolicy.mjs": { isTrustedFanMindMutationRequest: () => true, readBoundedFormDataRequest: async () => ({ ok: true, value: form }) },
    };
    runInNewContext(code, { exports: exported, require: (name) => dependencies[name], Date, Object, encodeURIComponent });
    const response = await exported.POST({}, { params: Promise.resolve({ workspaceId: "w1" }) });
    if (updates.length) assert.deepEqual(seen, [access.accessState(read.workspace)], "compared with the access that was read");
    return { status: response.status, updates, path: redirects[0] };
  };
  const failed = "/admin/billing/workspaces/w1?result=payment-failed";
  assert.deepEqual(await post({ workspace: null, error: "unreachable" }), { status: 503, updates: [], path: failed });
  assert.deepEqual(await post({ workspace: null, error: null }), { status: 404, updates: [], path: failed });
  const paid = await post({ workspace: { test_access_flags: { test: true, billing_disabled: true } }, error: null });
  assert.equal(paid.updates[0].test_access_flags.billing_disabled, false);
  assert.deepEqual([paid.status, paid.path], [200, "/admin/billing/workspaces/w1?result=payment-saved"]);
  assert.equal(paid.updates[0].billing_status, "active");
  const locked = await post({ workspace: { billing_status: "manual_suspended" }, error: null });
  assert.ok(!("billing_status" in locked.updates[0]) && !("billing_suspended_at" in locked.updates[0]), "a payment does not lift a lock set by hand");
  assert.equal(locked.path, "/admin/billing/workspaces/w1?result=payment-saved-locked");
  const owing = { billing_status: "past_due", billing_suspended_at: null };
  const known = { billing_status: "manual_suspended", billing_suspended_reason: access.manualLockReason(owing) };
  const counted = (await post({ workspace: known, error: null })).updates[0];
  assert.equal(access.accessBeforeLock({ ...known, ...counted }).billing_status, "active", "the payment counts after the lock");
  assert.equal((await post({ workspace: { billing_status: "suspended", billing_suspended_at: "2027-01-01" }, error: null })).path, "/admin/billing/workspaces/w1?result=payment-saved-locked", "the box for lifting was not ticked");
  assert.equal((await post({ workspace: { test_access_flags: null }, error: null }, { ok: false, status: 502 })).path, failed);
  for (const reason of ["stripe_reconciliation_required", "stripe_canonical_canceled"]) {
    const purchase = { billing_status: "suspended", billing_suspended_at: "2027-01-01", billing_suspended_reason: reason };
    const byHand = { ...purchase, billing_status: "manual_suspended", billing_suspended_reason: access.manualLockReason(purchase) };
    for (const workspace of [purchase, { ...purchase, stripe_subscription_id: "sub_1" }, byHand]) for (const lift of [true, false]) {
      const kept = await post({ workspace, error: null }, undefined, { lift });
      assert.equal(kept.path, "/admin/billing/workspaces/w1?result=payment-saved-purchase");
      assert.ok(kept.updates[0].billing_last_payment_at);
      assert.deepEqual(Object.keys(kept.updates[0]).filter((key) => ["billing_status", "billing_suspended_at", "billing_suspended_reason", "billing_manual_override"].includes(key)), [], "the open purchase stays as it is");
    }
  }
  const lifted = await post({ workspace: { billing_status: "suspended", billing_suspended_at: "2027-01-01", billing_suspended_reason: "payment" }, error: null }, undefined, { lift: true });
  assert.deepEqual([lifted.path, lifted.updates[0].billing_suspended_at], ["/admin/billing/workspaces/w1?result=payment-saved", null], "a lock for another open payment can still be lifted");
  const before = { billing_status: "active", billing_suspended_at: null, test_access_flags: {} };
  const internal = { ...before, billing_status: "demo_free", test_access_flags: { internal: true, test: true, billing_disabled: true } };
  const changedPath = "/admin/billing/workspaces/w1?result=changed";
  const savedPath = "/admin/billing/workspaces/w1?result=payment-saved";
  assert.deepEqual(await post({ workspace: internal, error: null }, undefined, { shown: before }), { status: 409, updates: [], path: changedPath }, "a new internal test access does not end unnoticed");
  const ended = await post({ workspace: internal, error: null }, undefined, { shown: internal });
  assert.equal(ended.path, savedPath);
  // Sent twice: the first request already recorded this payment.
  const after = { ...internal, ...ended.updates[0] };
  assert.deepEqual(await post({ workspace: after, error: null }, undefined, { shown: internal }), { status: 200, updates: [], path: savedPath });
  for (const other of [{ ...after, billing_admin_note: "Zahlung verbucht: andere" }, { ...internal, billing_admin_note: after.billing_admin_note }]) {
    assert.equal((await post({ workspace: other, error: null }, undefined, { shown: before })).path, changedPath, "only the same payment with its access counts as sent twice");
  }
  const raced = { ok: false, status: 409, error: "access_changed" };
  assert.equal((await post({ workspace: internal, error: null }, raced, { shown: internal, later: after })).path, savedPath);
  assert.equal((await post({ workspace: internal, error: null }, raced, { shown: internal, later: { ...internal, billing_status: "manual_suspended" } })).path, changedPath);
  const page = readFileSync("src/app/admin/billing/workspaces/[workspaceId]/page.tsx", "utf8");
  assert.match(page, /\{seenAccess\}<h3>Zahlung verbuchen/u);
  assert.match(page, /=== "payment-failed"/u);
  assert.match(page, /Die Zahlung wurde nicht verbucht/u);
});

test("the admin page names the reason next to a closed Daily button", () => {
  const page = readFileSync("src/app/admin/billing/workspaces/[workspaceId]/page.tsx", "utf8");
  assert.match(page, /isLegacyCheckoutClosed\(process\.env, INTERNAL_DAILY_TEST_OPTION\)\s*\? "Daily ist bis zum Verkaufsstart gesperrt\."/u);
  assert.match(page, /disabled=\{dailyBlockedReason !== null\}>1-€-Live-Testabo starten/u);
  assert.match(page, /1-€-Live-Testabo: \{dailyBlockedReason\}/u);
});

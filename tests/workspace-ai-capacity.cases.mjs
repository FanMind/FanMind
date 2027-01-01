import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as accounting from "../src/lib/aiCapacityAccounting.mjs";
import * as billingTarget from "../src/lib/capacityBillingTarget.mjs";
import * as capacityPolicy from "../src/lib/aiCapacityPolicy.mjs";
import * as gatePolicy from "../src/lib/workspaceAiCapacityPolicy.mjs";
import * as packages from "../src/config/aiCapacityPackages.mjs";
import * as catalog from "../src/config/openAiPriceCatalog.mjs";
import * as registration from "../src/lib/capacityRegistrationPolicy.mjs";

const workspaceId = "11111111-1111-4111-8111-111111111111";
const now = Date.now();
const iso = (offset) => new Date(now + offset).toISOString();
const DAY = 86_400_000;
const entitlement = { workspace_id: workspaceId, billing_contract_version: "capacity_v2", package_id: "capacity_99",
  billing_period_key: "synthetic-period", period_start: iso(-DAY), period_end: iso(20 * DAY), revision: 3, active: true };
const fx = { eurPerUsdNanos: 900_000_000, version: "synthetic-fx", validFrom: iso(-DAY), validUntil: iso(DAY) };
const request = { model: "legacy-model", store: false, max_output_tokens: 2_048, input: [{ role: "user", content: "Grüß dich 😊" }] };
const usage = { input_tokens: 1_000, output_tokens: 100, total_tokens: 1_100 };

// The real gate, runtime and accounting run; only database and network are synthetic.
function harness({ rows = [entitlement], snapshot = JSON.stringify(fx), reserveError = null, settleError = null, enabled = true } = {}) {
  const calls = { queries: [], reserve: [], settle: [], release: [], hold: [], log: [] };
  const load = (path, deps) => {
    const exports = {};
    const code = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    runInNewContext(code, { exports, Error, Buffer, URLSearchParams, AbortSignal,
      console: { error: (...args) => calls.log.push(args) },
      process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic", FANMIND_AI_CAPACITY_FX_SNAPSHOT: snapshot } },
      fetch: async (url) => { calls.queries.push(String(url)); return Response.json(rows); },
      require(name) { assert.ok(Object.hasOwn(deps, name), `Unexpected dependency ${name}`); return deps[name]; } });
    return exports;
  };
  const runtime = load("src/lib/aiCapacityRuntime.ts", {
    "server-only": {},
    "@/config/openAiPriceCatalog.mjs": catalog,
    "@/lib/aiCapacityAccounting.mjs": accounting,
    "@/lib/aiCapacityPolicy.mjs": capacityPolicy,
    "@/lib/aiCapacityAdmin": { getAiCapacityAdminState: async () => ({ installed: true, revision: 2, policy: {
      ...capacityPolicy.DEFAULT_AI_CAPACITY_ADMIN_POLICY, globalCapacityEnabled: enabled, emergencySpendFreeze: false,
      qualityModeEnabled: { fast: true, balanced: true, premium: true },
      packageSalesEnabled: { capacity_99: true, capacity_199: true, capacity_312: true },
    } }) },
    "@/lib/aiCapacityLedger": {
      reserveAiCapacity: async (input) => { calls.reserve.push(input); if (reserveError) throw Error(reserveError);
        return { reservationId: "r1", reservedEurMicrocents: input.reservedEurMicrocents, created: true, state: "reserved" }; },
      settleAiCapacity: async (input) => { calls.settle.push(input); if (settleError) throw Error(settleError); return {}; },
      releaseAiCapacity: async (...args) => { calls.release.push(args); },
      markAiCapacityIndeterminate: async (...args) => { calls.hold.push(args); },
    },
  });
  const gate = load("src/lib/workspaceAiCapacity.ts", {
    "server-only": {}, "node:crypto": { randomUUID },
    "@/lib/capacityBillingTarget.mjs": billingTarget,
    "@/lib/aiCapacityRuntime": runtime,
    "@/lib/workspaceAiCapacityPolicy.mjs": gatePolicy,
    "@/lib/supabase/config": { getSupabaseRestUrl: (path) => `https://database.invalid/${path}`, getSupabaseApiKeyHeaders: () => ({}) },
  });
  const begin = (flags = { capacity_checkout: "public" }) =>
    gate.beginWorkspaceAiAttempt({ workspace: { id: workspaceId, test_access_flags: flags }, feature: "reply_suggestions", request });
  return { begin, calls };
}

test("workspaces without a capacity package keep their request and trigger no lookup", async () => {
  for (const flags of [null, undefined, {}, { admin_crm_access: true }, { capacity_checkout: "unknown" }]) {
    const { begin, calls } = harness({ rows: [] });
    const attempt = await begin(flags ?? null);
    assert.equal(attempt.request, request);
    await attempt.answered({ ok: true, status: 200, usage });
    await attempt.unanswered();
    assert.deepEqual(calls, { queries: [], reserve: [], settle: [], release: [], hold: [], log: [] });
  }
});

test("capacity customers reserve first and pay the real usage afterwards", async () => {
  const { begin, calls } = harness();
  const attempt = await begin();
  assert.equal(calls.reserve.length, 1);
  const reserved = calls.reserve[0];
  assert.equal(reserved.packageId, "capacity_99");
  assert.equal(reserved.expectedEntitlementRevision, 3);
  assert.equal(reserved.billingPeriodKey, "synthetic-period");
  assert.ok(reserved.metadata.estimatedInputTokens >= Buffer.byteLength(JSON.stringify(request)));
  // What is reserved must cover what the provider is allowed to produce.
  assert.equal(attempt.request.max_output_tokens, reserved.metadata.maxOutputTokens);
  assert.equal(attempt.request.model, catalog.FANMIND_AI_QUALITY_PROFILES.balanced.model);
  assert.equal(attempt.request.reasoning.effort, "medium");
  assert.equal(attempt.request.service_tier, "default");
  assert.equal(attempt.request.input, request.input);
  await attempt.answered({ ok: true, status: 200, usage });
  assert.equal(calls.settle.length, 1);
  assert.ok(calls.settle[0].actualEurMicrocents > 0 && calls.settle[0].actualEurMicrocents < reserved.reservedEurMicrocents);
  assert.deepEqual([calls.release.length, calls.hold.length], [0, 0]);
  await begin();
  assert.notEqual(calls.reserve[1].generationKey, reserved.generationKey);
});

test("only a proven rejection frees the amount, every unknown outcome keeps it held", async () => {
  for (const [status, released] of [[400, true], [429, true], [500, false], [503, false], [408, false]]) {
    const { begin, calls } = harness();
    await (await begin()).answered({ ok: false, status, usage: undefined });
    assert.deepEqual([calls.release.length, calls.hold.length, calls.settle.length], released ? [1, 0, 0] : [0, 1, 0], String(status));
  }
  const timeout = harness();
  await (await timeout.begin()).unanswered();
  assert.equal(timeout.calls.hold.length, 1);
  const withoutUsage = harness();
  await (await withoutUsage.begin()).answered({ ok: true, status: 200, usage: undefined });
  assert.deepEqual([withoutUsage.calls.hold.length, withoutUsage.calls.release.length, withoutUsage.calls.settle.length], [1, 0, 0]);
  const failedBooking = harness({ settleError: "ai_capacity_rpc_failed" });
  await (await failedBooking.begin()).answered({ ok: true, status: 200, usage });
  assert.equal(failedBooking.calls.release.length, 0);
  assert.deepEqual(failedBooking.calls.log, [["Workspace AI capacity", "answered", "ai_capacity_rpc_failed"]]);
});

test("empty credit stops the call with the renewal date, everything unclear stops it too", async () => {
  await assert.rejects(harness({ reserveError: "ai_capacity_insufficient_balance" }).begin(), (error) => {
    assert.ok(error instanceof gatePolicy.AiCapacityUnavailableError);
    assert.equal(error.reason, "exhausted");
    assert.equal(error.publicStatus, 402);
    assert.equal(error.periodEnd, entitlement.period_end);
    return true;
  });
  for (const options of [
    { rows: [] }, { rows: [entitlement, entitlement] },
    ...[{ active: false }, { workspace_id: "foreign" }, { period_end: iso(-1) }, { period_start: iso(DAY) },
      { period_end: null }, { package_id: "starter" }, { revision: 0 }, { billing_contract_version: "legacy" }]
      .map((patch) => ({ rows: [{ ...entitlement, ...patch }] })),
    { snapshot: undefined }, { snapshot: "{" }, { snapshot: JSON.stringify({ ...fx, validUntil: iso(-1) }) },
    { snapshot: JSON.stringify({ ...fx, eurPerUsdNanos: 0.9 }) },
    { enabled: false }, { reserveError: "ai_capacity_policy_revision_conflict" },
  ]) {
    const { begin } = harness("snapshot" in options && options.snapshot === undefined ? { snapshot: "" } : options);
    await assert.rejects(begin(), (error) => error.reason === "unavailable" && error.publicStatus === 503, JSON.stringify(options));
  }
});

test("the empty-credit message is plain, dated and promises nothing", () => {
  const error = new gatePolicy.AiCapacityUnavailableError("exhausted", "2027-02-01T08:00:00Z");
  assert.equal(gatePolicy.aiCapacityMessage(error), "Dein KI-Guthaben für diesen Monat reicht für diese Anfrage nicht mehr. Neues Guthaben gibt es, wenn sich dein Paket am 1. Februar 2027 verlängert. Antworten kannst du weiter selbst schreiben, und alles andere in FanMind funktioniert weiter.");
  assert.match(gatePolicy.aiCapacityMessage(error, "en"), /renews on 1 February 2027/u);
  assert.doesNotMatch(gatePolicy.aiCapacityMessage(new gatePolicy.AiCapacityUnavailableError("exhausted")), /null|Invalid/u);
  assert.match(gatePolicy.aiCapacityMessage(new gatePolicy.AiCapacityUnavailableError("unavailable")), /gerade nicht geprüft/u);
});

test("every workspace AI route asks the gate before it contacts the provider", () => {
  for (const path of ["src/app/api/ai/reply-suggestions/route.ts", "src/app/fans/[id]/analysisActions.ts", "src/app/api/website-chat/reply/route.ts"]) {
    const source = readFileSync(path, "utf8");
    assert.equal(source.match(/fetch\(OPENAI_RESPONSES_URL/gu)?.length, 1, path);
    assert.ok(source.indexOf("await beginWorkspaceAiAttempt(") < source.indexOf("fetch(OPENAI_RESPONSES_URL"), path);
    assert.match(source, /body: JSON\.stringify\(attempt\.request\)/u, path);
    assert.match(source, /await attempt\.unanswered\(\)/u, path);
    assert.match(source, /await attempt\.answered\(/u, path);
  }
});

test("the start price stays switched off and never hides the later price", () => {
  // Switching this on also needs the Stripe coupon, its limit and the payment terms.
  assert.deepEqual({ ...packages.CAPACITY_START_PRICE },
    { enabled: false, packageId: "capacity_99", monthlyPriceCents: 4_990, months: 12, maximumCustomers: 20 });
  assert.equal(registration.capacityStartPriceNotice("capacity_99"), null);
  const offer = { ...packages.CAPACITY_START_PRICE, enabled: true };
  assert.equal(registration.capacityStartPriceNotice("capacity_99", "de", offer).replaceAll("\u00a0", " "),
    "Startpreis für die ersten 20 Kunden: 49,90 € im Monat für 12 Monate, danach 99 € im Monat. Nettopreise, gleicher Inhalt, monatlich kündbar.");
  assert.match(registration.capacityStartPriceNotice("capacity_99", "en", offer), /€49\.90 per month for 12 months, then €99 per month/u);
  assert.equal(registration.capacityStartPriceNotice("capacity_199", "de", offer), null);
  assert.doesNotMatch(JSON.stringify(registration.capacityLandingPlans("de")), /49,90/u);
});

test("unfinished packages are announced, not sold", () => {
  assert.deepEqual(packages.AI_CAPACITY_PACKAGE_IDS.map(packages.isCapacityPackageReadyForSale), [true, false, false]);
  for (const unknown of ["starter", "toString", "", undefined]) assert.equal(packages.isCapacityPackageReadyForSale(unknown), false);
  const plans = registration.capacityLandingPlans("de");
  assert.deepEqual(plans.map((plan) => plan.featured), [true, false, false]);
  assert.deepEqual(plans.map((plan) => plan.features.some((feature) => /Auswertungen und Kampagnen/u.test(feature))), [false, true, false]);

  const load = (livemode) => {
    const exports = {};
    runInNewContext(ts.transpileModule(readFileSync("src/lib/stripeCapacityCheckout.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
      exports, process: { env: {} },
      require: (name) => name === "@/config/aiCapacityPackages.mjs" ? packages
        : name === "@/lib/capacityBillingTarget.mjs" ? { resolveCapacityBillingTarget: () => ({ livemode }) } : {},
    });
    return packages.AI_CAPACITY_PACKAGE_IDS.map(exports.canSellCapacityPackage);
  };
  assert.deepEqual(load(true), [true, false, false]);
  assert.deepEqual(load(false), [true, true, true]);
  for (const path of ["src/lib/stripeCapacityCheckout.ts", "src/lib/capacitySandboxWorkspace.ts", "src/lib/capacityPackageManagement.ts"]) {
    assert.match(readFileSync(path, "utf8"), /!canSellCapacityPackage\(/u, path);
  }
});

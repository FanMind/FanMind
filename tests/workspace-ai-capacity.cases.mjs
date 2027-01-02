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
import * as freeAccess from "../src/lib/freeAccessCodePolicy.mjs";
import * as packages from "../src/config/aiCapacityPackages.mjs";
import * as catalog from "../src/config/openAiPriceCatalog.mjs";
import * as registration from "../src/lib/capacityRegistrationPolicy.mjs";
import * as supportPolicy from "../src/lib/publicSupportPolicy.mjs";
import * as mutationPolicy from "../src/lib/httpMutationPolicy.mjs";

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
function harness({ platformOwner = false, slowReserve = null, slowSettle = null, rows = [entitlement], snapshot = JSON.stringify(fx), reserveError = null, settleError = null, enabled = true, paused = false } = {}) {
  const calls = { queries: [], reserve: [], settle: [], release: [], hold: [], log: [] };
  const load = (path, deps) => {
    const exports = {};
    const code = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    runInNewContext(code, { exports, clearTimeout, setTimeout: (run) => setTimeout(run, 20), Error, Buffer, URLSearchParams, AbortSignal,
      console: { error: (...args) => calls.log.push(args) },
      process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic", FANMIND_AI_CAPACITY_FX_SNAPSHOT: snapshot } },
      fetch: async (url) => { calls.queries.push(String(url)); return typeof rows === "function" ? rows(String(url)) : Response.json(rows); },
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
      reserveAiCapacity: async (input) => { calls.reserve.push(input); await slowReserve; if (reserveError) throw Error(reserveError);
        return { reservationId: "r1", reservedEurMicrocents: input.reservedEurMicrocents, created: true, state: "reserved" }; },
      settleAiCapacity: async (input) => { calls.settle.push(input); await slowSettle; if (settleError) throw Error(settleError); return {}; },
      releaseAiCapacity: async (...args) => { calls.release.push(args); },
      markAiCapacityIndeterminate: async (...args) => { calls.hold.push(args); },
    },
  });
  const gate = load("src/lib/workspaceAiCapacity.ts", {
    "server-only": {}, "node:crypto": { randomUUID },
    "@/lib/capacityBillingTarget.mjs": billingTarget,
    "@/lib/freeAccessCodePolicy.mjs": freeAccess,
    "@/lib/featureSwitches": { isFeatureOn: (key) => { assert.equal(key, "aiReplies"); return !paused; } },
    "@/lib/workspacePlatformOwner": { isOwnedByPlatformAdmin: async (id) => { assert.equal(id, workspaceId); return platformOwner; } },
    "@/lib/aiCapacityRuntime": runtime,
    "@/lib/aiCapacityFx": { currentAiCapacityFx: async () => gatePolicy.parseAiCapacityFxSnapshot(snapshot, Date.now()) },
    "@/lib/workspaceAiCapacityPolicy.mjs": gatePolicy,
    "@/lib/supabase/config": { getSupabaseRestUrl: (path) => `https://database.invalid/${path}`, getSupabaseApiKeyHeaders: () => ({}) },
  });
  const begin = (flags = { capacity_checkout: "public" }, extra = {}) =>
    gate.beginWorkspaceAiAttempt({ workspace: { id: workspaceId, test_access_flags: flags }, feature: "reply_suggestions", request, ...extra });
  return { begin, calls, gate };
}

test("workspaces without a capacity package keep their request and trigger no lookup", async () => {
  for (const flags of [null, undefined, {}, { capacity_checkout: "unknown" }]) {
    const { begin, calls } = harness({ rows: [] });
    const attempt = await begin(flags ?? null);
    assert.equal(attempt.request, request);
    await attempt.answered({ ok: true, status: 200, usage });
    await attempt.unanswered();
    assert.deepEqual(calls, { queries: [], reserve: [], settle: [], release: [], hold: [], log: [] });
  }
});

test("the admin stop ends every workspace AI call before any lookup or hold", async () => {
  for (const flags of [null, { admin_crm_access: true }, { billing_disabled: true }, { capacity_checkout: "public" }]) {
    const { begin, calls } = harness({ paused: true, platformOwner: true });
    await assert.rejects(begin(flags), (error) => error.reason === "paused" && error.publicStatus === 503 &&
      /angehalten/u.test(gatePolicy.aiCapacityMessage(error)) && /paused/u.test(gatePolicy.aiCapacityMessage(error, "en")));
    assert.deepEqual(calls, { queries: [], reserve: [], settle: [], release: [], hold: [], log: [] });
  }
});

test("free customers keep their request until the monthly amount is used up", async () => {
  const free = { admin_crm_access: true };
  const rows = (count, cost, tokens = 100) => Array.from({ length: count }, () => ({ estimated_cost_cents: cost, estimated_total_tokens: tokens }));
  const open = harness({ rows: rows(3, 100) });
  assert.equal((await open.begin(free)).request, request);
  assert.equal(open.calls.reserve.length, 0);
  const query = new URL(open.calls.queries[0]).searchParams;
  assert.equal(query.get("workspace_id"), `eq.${workspaceId}`);
  assert.equal(query.get("created_at"), `gte.${freeAccess.freeAccessAiMonth(Date.now()).start}`);

  // The second page counts too, and tokens without a configured price still cost.
  const paged = harness({ rows: (url) => Response.json(new URL(url).searchParams.get("offset") === "0" ? rows(500, 0.9) : rows(60, 0.9)) });
  const unpriced = harness({ rows: rows(1, 0, 500_000) });
  for (const { begin, calls } of [paged, unpriced]) {
    await assert.rejects(begin(free), (error) => error.reason === "exhausted" && error.freeAccess && error.publicStatus === 402);
    assert.deepEqual(calls.log, []);
  }
  const internal = { internal: true, test: true, billing_disabled: true };
  await assert.rejects(harness({ rows: rows(1, 500) }).begin(internal), (error) => error.reason === "exhausted", "internal test access is free as well");
  assert.equal((await harness({ rows: rows(1, 500), platformOwner: true }).begin(internal)).request, request);
  assert.equal((await harness({ rows: rows(1, 500) }).begin({ ...internal, billing_disabled: false })).request, request, "a paid Daily has no free limit");
  const raised = { ...free, free_ai_monthly_usd: 15 };
  assert.equal((await harness({ rows: rows(1, 900) }).begin(raised)).request, request, "an admin can raise one customer's limit");
  await assert.rejects(harness({ rows: rows(1, 1500) }).begin(raised), (error) => error.reason === "exhausted");
  assert.equal((await harness({ rows: rows(1, 900), platformOwner: true }).begin(free)).request, request, "our own Workspaces keep working");
  for (const broken of [() => new Response(null, { status: 500 }), () => Response.json([{}]), () => Response.json(null)]) {
    await assert.rejects(harness({ rows: broken }).begin(free), { reason: "unavailable", publicStatus: 503 });
  }
  const message = gatePolicy.aiCapacityMessage(new gatePolicy.AiCapacityUnavailableError("exhausted", "2027-02-01T00:00:00.000Z", true));
  assert.match(message, /kostenlosen Zugang.*Ab 1\. Februar 2027/u);
  assert.doesNotMatch(message, /Paket/u);
});

test("a slow ledger stops waiting, and a reservation that arrives late is freed", async () => {
  let arrive;
  const late = harness({ slowReserve: new Promise((resolve) => { arrive = resolve; }) });
  await assert.rejects(late.begin(), { reason: "unavailable" });
  assert.equal(late.calls.release.length, 0);
  arrive();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(late.calls.release.length, 1);

  const slow = harness({ slowSettle: new Promise(() => {}) });
  const attempt = await slow.begin();
  await attempt.answered({ ok: true, status: 200, usage });
  assert.match(JSON.stringify(slow.calls.log), /ai_capacity_ledger_timeout/u);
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
  const unsent = await begin(undefined, { attemptKey: "actor:request" });
  assert.equal(calls.reserve[2].generationKey, "reply_suggestions:actor:request");
  await unsent.cancelled();
  assert.deepEqual([calls.release.length, calls.hold.length, calls.settle.length], [1, 0, 1]);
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
    { enabled: false, couponId: "FanMindStartpreis", packageId: "capacity_99", monthlyPriceCents: 4_990, months: 12, maximumCustomers: 20 });
  assert.equal(registration.capacityStartPriceNotice("capacity_99"), null);
  const offer = { ...packages.CAPACITY_START_PRICE, enabled: true };
  assert.equal(registration.capacityStartPriceNotice("capacity_99", "de", offer).replaceAll("\u00a0", " "),
    "Mit Gutschein: 49,90 € im Monat für 12 Monate, danach 99 € im Monat. Nettopreise, gleicher Inhalt, monatlich kündbar.");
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

const ecbXml = (date, rate = "1.0662") => `<?xml version="1.0"?><Cube><Cube time='${date}'><Cube currency='USD' rate='${rate}'/><Cube currency='JPY' rate='160.1'/></Cube></Cube>`;

test("the ECB rate is read exactly and bridges long holidays, never a broken file", () => {
  const published = "2026-12-24";
  const at = (day) => Date.parse(`${day}T12:00:00Z`);
  const parsed = gatePolicy.parseEcbUsdRate(ecbXml(published), at(published));
  assert.equal(parsed.eurPerUsdNanos, 937_910_336);
  assert.equal(parsed.version, "ecb-usd-eur-2026-12-24-1.0662");
  assert.doesNotThrow(() => gatePolicy.parseEcbUsdRate(ecbXml(published), at("2026-12-29")));
  for (const [xml, day] of [
    [ecbXml(published), "2026-12-31"], [ecbXml(published), "2026-12-23"], ["", published], [undefined, published],
    [ecbXml(published, "0.0000"), published], [ecbXml(published, "106.62"), published], [ecbXml(published, "1"), published],
    [ecbXml(published) + ecbXml(published), published], [ecbXml("2026-13-40"), published], [ecbXml(published) + " ".repeat(16_384), published],
  ]) assert.throws(() => gatePolicy.parseEcbUsdRate(xml, at(day)), /ai_capacity_fx_unavailable/u);
});

test("the exchange rate renews itself, survives an outage and stops when it is too old", async () => {
  let clock = Date.parse("2026-12-24T16:00:00Z"), xml = ecbXml("2026-12-24"), calls = 0, online = true, snapshot = "";
  const exports = {};
  class FakeDate extends Date { static now() { return clock; } }
  runInNewContext(ts.transpileModule(readFileSync("src/lib/aiCapacityFx.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, Date: FakeDate, AbortSignal, Error, console: { error() {} },
    process: { env: { get FANMIND_AI_CAPACITY_FX_SNAPSHOT() { return snapshot; } } },
    fetch: async (url, options) => { calls++; assert.match(url, /^https:\/\/www\.ecb\.europa\.eu\//u); assert.equal(options.body, undefined);
      if (!online) throw Error("offline"); return new Response(xml); },
    require: (name) => name === "server-only" ? {} : gatePolicy,
  });
  const rate = async () => (await exports.currentAiCapacityFx()).version;
  const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(await Promise.all([rate(), rate()]), Array(2).fill("ecb-usd-eur-2026-12-24-1.0662"));
  assert.equal(calls, 1);
  clock += 3_600_000; await rate(); assert.equal(calls, 1);
  // A due refresh never delays the customer: the valid rate is used meanwhile.
  clock = Date.parse("2026-12-28T16:00:00Z"); xml = ecbXml("2026-12-28", "1.0700");
  assert.equal(await rate(), "ecb-usd-eur-2026-12-24-1.0662"); await settled();
  assert.equal(await rate(), "ecb-usd-eur-2026-12-28-1.0700"); assert.equal(calls, 2);
  online = false; clock += 2 * DAY;
  assert.equal(await rate(), "ecb-usd-eur-2026-12-28-1.0700"); await settled(); await rate(); assert.equal(calls, 3);
  clock += 6 * DAY;
  await assert.rejects(rate(), /ai_capacity_fx_unavailable/u);
  snapshot = JSON.stringify({ eurPerUsdNanos: 900_000_000, version: "manual", validFrom: "2026-12-01T00:00:00Z", validUntil: "2027-02-01T00:00:00Z" });
  assert.equal(await rate(), "manual");
});

function supportHarness(options = {}) {
  const { calls, gate } = harness(options);
  const state = { provider: 0, usage: [], stored: [], publicCalls: 0, turns: [], granted: true, body: null,
    respond: () => Response.json({ output_text: "Synthetische Antwort", usage }), ...options.state };
  const identity = { actor: "actor", workspace: workspaceId, scope: "own", ...(options.legacy ? {} : { capacityFlags: { capacity_checkout: "public" } }) };
  const load = (path, deps) => {
    const exports = {};
    runInNewContext(ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
      exports, Date, Headers, URL, AbortSignal, Error, Promise, process: { env: { OPENAI_API_KEY: "synthetic" } },
      fetch: async (url, init) => { assert.equal(url, "https://api.openai.com/v1/responses"); state.provider++; state.body = JSON.parse(init.body); return state.respond(); },
      require(name) { assert.ok(Object.hasOwn(deps, name), `Unexpected dependency ${name}`); return deps[name]; },
    });
    return exports;
  };
  const creator = load("src/lib/creatorSupportReply.ts", {
    "server-only": {}, "@/lib/publicSupportPolicy.mjs": supportPolicy, "@/lib/workspaceAiCapacity": gate,
    "@/lib/workspaceAiCapacityPolicy.mjs": gatePolicy, "@/lib/aiUsage": { recordAiUsageEvent: async (event) => { state.usage.push(event); } },
  });
  const route = load("src/app/api/support/conversation/route.ts", {
    "next/server": { NextRequest: Request, NextResponse: { json: (body, init = {}) => ({ body, status: init.status ?? 200 }) } },
    "@/lib/supportAIConsentPolicy": { persistentSupportConsentEnabled: () => true },
    // Consent is withdrawn while credit is being reserved when `revoke` is set.
    "@/lib/supportAIConsentServer": { readSupportAIConsent: async () => ({ granted: state.granted && !(state.revoke && calls.reserve.length > 0), revision: 1 }) },
    "@/lib/httpMutationPolicy.mjs": { ...mutationPolicy, isTrustedFanMindMutationRequest: () => true },
    "@/lib/supportContinuityServer": { supportCustomer: async () => identity, readSupportConversation: async () => state.turns },
    "@/lib/supportCentreServer": { supportCentreEnabled: () => true, supportCentreDatabase: async (_, body) => {
      if (state.storageFails) throw Error("storage"); state.turns = [...state.turns, { request_id: body.p_request, question: body.p_question, answer: body.p_answer }]; } },
    "@/lib/supportCentreRequest": { readSupportRequest: async (request) => request.json() },
    "@/lib/supportCentrePolicy": { isSupportUuid: () => true },
    "@/lib/sharedRateLimit": { consumeSharedRateLimit: async () => ({ allowed: true }) },
    "@/lib/supportHistoryPolicy": { isRetiredCreatorSupportTurn: () => false },
    "@/lib/supportKnowledge": { supportAnswer: () => ({ answer: "Gespeicherte Hilfe", unanswered: false }) },
    "@/lib/publicSupportPolicy.mjs": supportPolicy,
    "@/lib/creatorSupportReply": creator,
    "@/lib/customerHelp": { isAiHelpOn: () => !state.paused, markCustomerHelp: (request) => { state.marked = request; return request; } },
    "../../public-support/route": { POST: async (request) => { assert.equal(request, state.marked); state.publicCalls++; return Response.json({ reply: "Öffentlicher Weg" }); } },
  });
  const ask = (extra = {}) => route.POST(new Request("https://example.test/api/support/conversation", { method: "POST",
    body: JSON.stringify({ requestId: "request", scope: "own", question: "Wie prüfe ich eine Antwort?", context: "support", aiConsent: true, ...extra }) }));
  return { ask, calls, state };
}

test("support AI of a capacity customer spends that customer's credit, others keep today's path", async () => {
  const { ask, calls, state } = supportHarness();
  const result = await ask();
  assert.deepEqual([result.status, result.body.answerMode, state.turns[0].answer], [200, "ai", "Synthetische Antwort"]);
  assert.equal(calls.reserve[0].generationKey, "support:actor:request");
  assert.deepEqual([calls.settle.length, state.provider, state.publicCalls], [1, 1, 0]);
  assert.deepEqual([state.usage[0].workspaceId, state.usage[0].userId, state.usage[0].status], [workspaceId, "actor", "ok"]);
  assert.doesNotMatch(JSON.stringify(state.body), /actor|11111111|capacity/u);
  await ask();
  assert.equal(state.provider, 1);

  const legacy = supportHarness({ legacy: true });
  assert.equal((await legacy.ask()).body.answerMode, "ai");
  assert.deepEqual([legacy.state.publicCalls, legacy.state.provider, legacy.calls.reserve.length], [1, 0, 0]);

  // With the AI switched off, a customer without a package gets the stored help, not an error.
  const paused = supportHarness({ legacy: true, state: { paused: true } });
  const stored = await paused.ask();
  assert.deepEqual([stored.status, stored.body.answerMode, paused.state.turns[0].answer], [200, "credit_unavailable", "Gespeicherte Hilfe"]);
  assert.equal(paused.state.publicCalls, 0);
});

test("support without credit still answers from the local help and says why", async () => {
  for (const [options, mode] of [
    [{ reserveError: "ai_capacity_insufficient_balance" }, "credit_exhausted"],
    // Also the outcome of a repeated request whose first call was already paid.
    [{ reserveError: "ai_capacity_generation_already_reserved" }, "credit_unavailable"],
    [{ rows: [] }, "credit_unavailable"],
  ]) {
    const { ask, state } = supportHarness(options);
    const result = await ask();
    assert.deepEqual([result.status, result.body.answerMode, state.turns[0].answer], [200, mode, "Gespeicherte Hilfe"]);
    assert.deepEqual([state.provider, state.publicCalls], [0, 0]);
  }
  const copy = readFileSync("src/components/SupportConversation.tsx", "utf8");
  for (const mode of ["credit_exhausted", "credit_unavailable"]) assert.ok(copy.includes(`answerMode==="${mode}"`));
});

test("support never charges for an unsent call and never shows an unusable answer", async () => {
  const revoked = supportHarness({ state: { revoke: true } });
  assert.equal((await revoked.ask()).status, 409);
  assert.deepEqual([revoked.state.provider, revoked.calls.release.length, revoked.calls.hold.length, revoked.state.turns.length], [0, 1, 0, 0]);
  const empty = supportHarness({ state: { respond: () => Response.json({ output_text: "", usage }) } });
  assert.equal((await empty.ask()).status, 503);
  assert.deepEqual([empty.calls.settle.length, empty.state.usage[0].status, empty.state.turns.length], [1, "error", 0]);
  const timeout = supportHarness({ state: { respond: () => { throw Error("private"); } } });
  assert.equal((await timeout.ask()).status, 503);
  assert.deepEqual([timeout.calls.hold.length, timeout.calls.settle.length], [1, 0]);
  const rejected = supportHarness({ state: { respond: () => new Response("", { status: 429 }) } });
  assert.equal((await rejected.ask()).status, 503);
  assert.equal(rejected.calls.release.length, 1);
});

test("only capacity customers are marked for credit-paid support", async () => {
  const run = async (flags) => {
    const exports = {};
    runInNewContext(ts.transpileModule(readFileSync("src/lib/supportContinuityServer.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: (name) => ({
      "server-only": {}, "./supportCentrePolicy": {}, "node:crypto": { createHash: () => ({ update: () => ({ digest: () => "scope" }) }) },
      "./capacityBillingTarget.mjs": billingTarget, "./supportCentreServer": { supportCentreEnabled: () => true },
      "@/lib/supabase/server": { getSupabaseServerUser: async () => ({ data: { user: { id: "actor" } } }), getUserWorkspaceDashboard: async () => ({ workspace: { id: workspaceId, test_access_flags: flags } }) },
    })[name] });
    return (await exports.supportCustomer()).capacityFlags;
  };
  assert.deepEqual(await run({ capacity_checkout: "public" }), { capacity_checkout: "public" });
  for (const flags of [null, undefined, {}, { capacity_checkout: "unknown" }]) assert.equal(await run(flags), undefined);
});

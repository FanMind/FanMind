import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as policy from "../src/lib/dailyAccessPolicy.mjs";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replace(/\r\n/gu, "\n");
const compile = (code) => ts.transpileModule(code, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

// Every import a tested path may touch must be named; anything else is inert.
function load(code, dependencies, globals = {}) {
  const exports = {};
  runInNewContext(compile(code), {
    exports, URL, Response,
    process: { env: {} },
    fetch() { throw new Error("Unexpected network access"); },
    require: (name) => dependencies[name] ?? {},
    ...globals,
  });
  return exports;
}

const confirmed = "2026-12-01T00:00:00.000Z";
const env = { FANMIND_DAILY_TEST_EMAILS: " Tester@Example.invalid , second@example.invalid,," };
const admin = { id: "a", email: "admin@example.invalid", email_confirmed_at: confirmed };
const unconfirmedAdmin = { id: "ua", email: "admin@example.invalid" };
const tester = { id: "t", email: "tester@example.invalid", email_confirmed_at: confirmed };
const stranger = { id: "s", email: "stranger@example.invalid", email_confirmed_at: confirmed };
const unconfirmed = { id: "u", email: "tester@example.invalid" };
const spoofed = { ...stranger, user_metadata: { email: "tester@example.invalid", email_confirmed_at: confirmed } };
const denied = [null, undefined, {}, stranger, unconfirmed, unconfirmedAdmin, spoofed];

const access = load(source("src/lib/dailyAccess.ts"), {
  "@/lib/admin": { isPlatformAdminEmail: (email) => email === admin.email },
  "@/lib/dailyAccessPolicy.mjs": policy,
}, { process: { env } });

test("only confirmed platform admins and confirmed listed addresses may book Daily", () => {
  for (const user of [admin, tester]) assert.equal(access.canBookDaily(user), true);
  for (const user of denied) assert.equal(access.canBookDaily(user), false, JSON.stringify(user));
});

test("an empty or missing list admits admins only", () => {
  for (const allowedEmails of [undefined, "", " , ", "*", "@example.invalid"]) {
    assert.equal(policy.isDailyAccessAllowed({ user: tester, allowedEmails }), false);
    assert.equal(policy.isDailyAccessAllowed({ user: admin, isPlatformAdmin: true, allowedEmails }), true);
  }
});

function billing() {
  let providerReads = 0;
  const billingModule = load(source("src/lib/stripeBilling.ts"), {
    "@/lib/dailyAccess": access,
    "@/lib/runtimeProductSettings": { getPublicDailyTestPlanEnabled: async () => true },
    "@/lib/billingOpenPolicy.mjs": { isBillingOpen: () => true },
    "@/lib/internalDailyTestReadinessPolicy.mjs": { isInternalDailyTestBillingRuntimeReady: () => true },
    "@/lib/stripeBillingWriteFreeze.mjs": { isStripeBillingWriteFrozen: () => false },
    "@/lib/stripeClient": { getStripeClient: () => { providerReads++; return null; } },
    "@/lib/stripeTaxPolicy.mjs": { evaluateStripeTaxConfiguration: () => ({ ready: false }) },
  });
  return { module: billingModule, providerReads: () => providerReads };
}

test("the shared Checkout boundary stops other accounts before Stripe is touched", async () => {
  const h = billing();
  const input = { plan: { commercialOption: "internal_daily_test" }, userId: "s", workspaceId: "w" };
  for (const actor of denied) {
    const result = await h.module.createStripeCheckoutSession({ ...input, actor });
    assert.equal(result.code, "daily_access_denied");
    assert.equal(result.url, undefined);
  }
  assert.equal(h.providerReads(), 0);
  for (const actor of [admin, tester]) {
    assert.notEqual((await h.module.createStripeCheckoutSession({ ...input, actor })).code, "daily_access_denied");
  }
  assert.equal(h.providerReads(), 2);
});

function checkoutDependencies(user, workspace, sessions) {
  const json = (body, init) => Response.json(body, init);
  return {
    "next/server": { NextResponse: { json, redirect: (url, init) => new Response(null, { ...init, headers: { location: String(url) } }) } },
    "@/lib/dailyAccess": access,
    "@/lib/admin": { isPlatformAdminEmail: () => false },
    "@/lib/billingOpenPolicy.mjs": { isBillingOpen: () => true },
    "@/lib/demoMode": { isDemoWorkspace: () => false, isTemporaryDemoUser: () => false },
    "@/lib/adminCrmAccessPolicy.mjs": { isAdminCrmAccessWorkspace: () => false },
    "@/lib/billing": { isWorkspaceBillingSuspended: () => false, shouldShowBillingCheckoutAction: () => true },
    "@/lib/preActivation": { getPreActivationRedirect: () => "/billing/start" },
    "@/lib/httpMutationPolicy.mjs": {
      isTrustedMutationRequest: () => true,
      readBoundedJsonRequest: async (request) => ({ ok: true, value: await request.json() }),
    },
    "@/lib/paymentTermsServerEvidence": { hasCurrentWorkspacePaymentTermsEvidence: async () => true },
    "@/lib/runtimeProductSettings": { getPublicDailyTestPlanEnabled: async () => true },
    "@/lib/internalDailyTestReadinessPolicy.mjs": { isInternalDailyTestBillingRuntimeReady: () => true, isInternalDailyTestStripeReady: () => true },
    "@/lib/stripeBillingWriteFreeze.mjs": { isStripeBillingWriteFrozen: () => false, STRIPE_BILLING_WRITE_FREEZE_CODE: "billing_write_frozen" },
    "@/lib/stripeBilling": {
      getAppUrl: () => "https://fanmind.invalid",
      getStripeConfigStatus: () => ({}),
      resolveWorkspaceCheckoutPlan: async () => ({ planId: "pilot", commercialOption: "internal_daily_test" }),
      createStripeCheckoutSession: async (input) => { sessions.push(input); return { url: "https://checkout.invalid/x", id: "cs" }; },
    },
    "@/lib/supabase/server": {
      getSupabaseServerUser: async () => ({ data: { user } }),
      getUserWorkspaceDashboard: async () => ({ workspace }),
    },
  };
}

const dailyWorkspace = { id: "w", owner_user_id: "x", plan_id: "pilot", commercial_option: "internal_daily_test" };

test("both checkout routes refuse Daily for other accounts", async () => {
  for (const [user, allowed] of [[stranger, false], [unconfirmed, false], [tester, true]]) {
    const sessions = [];
    const deps = checkoutDependencies(user, dailyWorkspace, sessions);
    const api = load(source("src/app/api/billing/checkout/route.ts"), deps);
    const apiResponse = await api.POST(new Request("https://fanmind.invalid/api/billing/checkout", {
      method: "POST", body: JSON.stringify({ planId: "pilot", commercialOption: "internal_daily_test" }),
    }));
    assert.equal(apiResponse.status, allowed ? 200 : 403);

    const page = load(source("src/app/billing/checkout/route.ts"), deps);
    for (const method of ["GET", "POST"]) {
      const response = await page[method](new Request("https://fanmind.invalid/billing/checkout", { method }));
      assert.equal(response.headers.get("location"), allowed
        ? "https://checkout.invalid/x"
        : "https://fanmind.invalid/billing/start?error=daily-unavailable");
    }
    assert.equal(sessions.length, allowed ? 3 : 0);
    for (const session of sessions) assert.equal(session.actor, user);
  }
});

test("new Daily workspaces are only provisioned for released accounts", async () => {
  const server = source("src/lib/supabase/server.ts");
  const start = server.indexOf("export async function ensureUserWorkspace(");
  const code = server.slice(start, server.indexOf("\nexport async function ", start + 1));
  const run = async (user, existing) => {
    const calls = [];
    const { ensureUserWorkspace } = load(code, {}, {
      getAccessToken: async () => "synthetic",
      stringMetadataValue: () => null,
      resolveWorkspaceTerms: () => ({ commercialOption: "internal_daily_test" }),
      postgrestRequest: async (path) => { calls.push(path); return { data: null, error: null }; },
      postgrestSelect: async (table) => ({ data: table === "workspaces" ? existing : { id: "m" }, error: null }),
      isServerBoundTemporaryDemoWorkspace: () => false,
      isTemporaryDemoUser: () => false,
      workspaceBackfillError: (message) => ({ workspace: null, error: new Error(message) }),
      canBookDaily: access.canBookDaily,
      DAILY_ACCESS_DENIED_ERROR: "daily_access_denied",
      PUBLIC_DAILY_TEST_PROVISIONING_UNAVAILABLE_ERROR: "provisioning",
      isInternalDailyTestWorkspaceProvisioningReady: async () => false,
      DEFAULT_WORKSPACE_NAME: "x", DEMO_EMAIL: "demo@example.invalid", WORKSPACE_COLUMNS: "id",
    });
    return { result: await ensureUserWorkspace(user), calls };
  };
  for (const user of [stranger, unconfirmed, spoofed]) {
    const { result, calls } = await run(user, null);
    assert.equal(result.error.message, "daily_access_denied");
    assert.deepEqual(calls, ["profiles"], "no provisioning RPC");
  }
  assert.equal((await run(tester, null)).result.error.message, "provisioning");
  // Existing Daily contracts stay loadable for accounts that are not listed.
  assert.equal((await run(stranger, { id: "existing" })).result.workspace.id, "existing");
});

test("the registration page shows the Daily card only to released accounts", async () => {
  for (const [user, visible] of [[null, false], [stranger, false], [tester, true], [admin, true]]) {
    const page = load(source("src/app/register/page.tsx"), {
      "react/jsx-runtime": { jsx: (type, props) => ({ type, props }) },
      "@/lib/dailyAccess": access,
      "@/lib/paymentTermsActivationPolicy.mjs": { isPaymentTermsActivationEnabled: () => true },
      "@/lib/runtimeProductSettings": { getPublicDailyTestPlanEnabled: async () => true },
      "@/lib/supabase/server": { getSupabaseServerUser: async () => ({ data: { user } }) },
    });
    const tree = await page.default({ searchParams: Promise.resolve({ plan: "daily" }) });
    assert.equal(tree.props.enablePublicDailyTestPlan, visible);
  }
});

test("admin start passes the admin as actor", () => {
  assert.match(source("src/lib/adminBilling.ts"), /userEmail: workspace\.owner_email, actor: admin/u);
});

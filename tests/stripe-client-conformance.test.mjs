import ts from "typescript";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
const stripeClientSource = readFileSync("src/lib/stripeClient.ts", "utf8");
const stripeBillingSource = readFileSync("src/lib/stripeBilling.ts", "utf8");
const identifierPolicySource = readFileSync(
  "src/lib/stripeIntegrationIdentifierPolicy.mjs",
  "utf8",
);
const stagingWebhookSource = readFileSync(
  "src/lib/stagingStripeWebhookPolicy.mjs",
  "utf8",
);
const { createStripeIntegrationIdentifier } = await import(
  "../src/lib/stripeIntegrationIdentifierPolicy.mjs"
);

test("Stripe runtime uses the reviewed SDK and outbound API version", () => {
  assert.equal(packageJson.dependencies.stripe, "22.4.0");
  assert.match(
    readFileSync("src/lib/stripeKeyPolicy.mjs", "utf8"),
    /STRIPE_OUTBOUND_API_VERSION = "2026-07-29\.dahlia"/u,
  );
  assert.match(stripeClientSource, /import \{ STRIPE_OUTBOUND_API_VERSION \} from "@\/lib\/stripeKeyPolicy.mjs"/u);
  assert.match(stripeClientSource, /STRIPE_SDK_VERSION = "22\.4\.0"/u);
  assert.match(stripeClientSource, /new Stripe\(secretKey/u);
  assert.match(stripeClientSource, /apiVersion: STRIPE_OUTBOUND_API_VERSION/u);
  assert.match(stripeClientSource, /maxNetworkRetries: 2/u);
  assert.match(stripeClientSource, /timeout: 12_000/u);
});

test("every Checkout Session creator takes card-only methods from one place", async () => {
  const { stripeCheckoutPaymentMethodParams } = await import("../src/lib/stripePaymentMethodPolicy.mjs");
  assert.deepEqual(stripeCheckoutPaymentMethodParams(), {
    payment_method_types: ["card"],
    wallet_options: { link: { display: "never" } },
  });
  const sources = readdirSync("src", { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll("\\", "/"))
    .filter((path) => /\.(?:ts|tsx|js|mjs)$/u.test(path))
    .map((path) => [path, readFileSync(path, "utf8")]);
  const creators = sources.filter(([, source]) => /checkout\.sessions\.create\(/u.test(source));
  assert.deepEqual(creators.map(([path]) => path).sort(), [
    "src/lib/stripeAiTopupLifecycle.mjs",
    "src/lib/stripeBilling.ts",
  ]);
  for (const [path, source] of creators) {
    assert.match(source, /\.\.\.stripeCheckoutPaymentMethodParams\(\)/u, path);
  }
  assert.deepEqual(
    sources.filter(([, source]) => /payment_method_types\s*:/u.test(source)).map(([path]) => path),
    ["src/lib/stripePaymentMethodPolicy.mjs"],
  );
});

test("Checkout uses a random eight-letter identifier suffix", () => {
  assert.match(
    stripeBillingSource,
    /stripe\.checkout\.sessions\.create\(params\)/u,
  );
  assert.match(
    stripeBillingSource,
    /integration_identifier:[^,]*: createStripeIntegrationIdentifier\(\)/u,
  );
  assert.match(identifierPolicySource, /fanmind_checkout_/u);
  assert.match(identifierPolicySource, /\{ length: 8 \}/u);
  assert.match(
    identifierPolicySource,
    /randomInt\(STRIPE_INTEGRATION_IDENTIFIER_ALPHABET\.length\)/u,
  );
  assert.match(
    identifierPolicySource,
    /ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz/u,
  );
});

test("integration identifiers satisfy the runtime format and vary per Session", () => {
  const identifiers = Array.from(
    { length: 64 },
    createStripeIntegrationIdentifier,
  );
  assert.ok(
    identifiers.every((identifier) =>
      /^fanmind_checkout_[A-Za-z]{8}$/u.test(identifier),
    ),
  );
  assert.equal(new Set(identifiers).size, identifiers.length);
});

test("production server modules do not bypass the shared Stripe client", () => {
  const forbiddenStripeRestRoutes = [
    "/v1/checkout/sessions",
    "/v1/coupons",
    "/v1/customers",
    "/v1/invoices",
    "/v1/prices",
    "/v1/products",
    "/v1/subscriptions",
  ];
  for (const path of [
    "src/lib/adminBilling.ts",
    "src/lib/customerBilling.ts",
    "src/lib/referralAutomation.ts",
    "src/lib/stripeBilling.ts",
  ]) {
    const source = readFileSync(path, "utf8");
    assert.match(source, /getStripeClient/u, `${path} must use getStripeClient`);
    for (const route of forbiddenStripeRestRoutes) {
      assert.equal(
        source.includes(route),
        false,
        `${path} must not call raw Stripe REST route ${route}`,
      );
    }
    assert.doesNotMatch(source, /Authorization: `Bearer \$\{secret/u);
  }
});

test("verified inbound Staging webhook pin remains an explicit external migration gate", () => {
  assert.match(
    stagingWebhookSource,
    /STRIPE_API_VERSION = "2026-06-24\.dahlia"/u,
  );
  assert.notEqual("2026-06-24.dahlia", "2026-07-29.dahlia");
  const runbook = readFileSync(
    "docs/operations/STRIPE_RUNTIME_CONFORMANCE.md",
    "utf8",
  );
  assert.match(runbook, /2026-07-29\.dahlia/u);
  assert.match(runbook, /2026-06-24\.dahlia/u);
  assert.match(runbook, /provider-side migration/iu);
  assert.match(runbook, /no provider mutation/iu);
  assert.match(runbook, /internal_daily_test[\s\S]*no[\s\S]*card-only exception/iu);
});

test("a referral discount never replaces the start price or another discount", async () => {
  const run = async (discounts) => {
    const updates = []; const snapshots = []; const exports = {};
    const stripe = {
      prices: { retrieve: async () => ({ product: "prod_1" }) },
      coupons: { retrieve: async (id) => ({ id }) },
      subscriptions: { retrieve: async (id, options) => { assert.deepEqual([...options.expand], ["discounts"]); return { id, discounts }; }, update: async (id, values) => { updates.push(values); } },
    };
    const deps = {
      "@/lib/supabase/config": { getSupabaseHeaders: () => ({}), getSupabaseRestUrl: (path) => `https://database.invalid/${path}` },
      "@/lib/referralStripeCouponPolicy.mjs": { referralCouponMatchesContract: () => true },
      "@/lib/stripeClient": { getStripeClient: () => stripe, getStripeErrorDetails: (error) => ({ message: error.message }) },
    };
    runInNewContext(ts.transpileModule(readFileSync("src/lib/referralAutomation.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
      exports, URL, require: (name) => deps[name],
      process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic", FANMIND_ENABLE_REFERRAL_BILLING: "true", STRIPE_PRICE_STARTER_MONTHLY: "price_1" } },
      fetch: async (url, init) => {
        if (init.method === "PATCH") { snapshots.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); }
        return Response.json([{ snapshot_id: "s1", referrer_workspace_id: "w1", discount_percent: 5, monthly_fee_cents_before_discount: 9900, stripe_subscription_id: "sub_1" }]);
      },
    });
    const result = await exports.syncReferralAutomationForWorkspace({ workspaceId: "w2", billingStatus: "active" });
    return { result, updates, snapshots };
  };
  const discount = (coupon) => ({ object: "discount", source: { type: "coupon", coupon } });
  for (const foreign of [[discount("FanMindStartpreis")], [discount({ id: "other" })], [discount("fanmind-referral-5"), discount("FanMindStartpreis")], ["di_unexpanded"]]) {
    const { result, updates, snapshots } = await run(foreign);
    assert.equal(result.stripeStatus, "not_applicable");
    assert.equal(updates.length, 0);
    assert.equal(snapshots[0].stripe_sync_status, "not_applicable");
  }
  for (const own of [[], null, [discount("fanmind-referral-10")]]) {
    const { result, updates } = await run(own);
    assert.equal(result.stripeStatus, "applied");
    assert.equal(updates[0].discounts[0].coupon, "fanmind-referral-5");
  }
});

import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as billingOpenPolicy from "../src/lib/billingOpenPolicy.mjs";
import * as termsPolicy from "../src/lib/paymentTermsActivationPolicy.mjs";

const revision = termsPolicy.CURRENT_PAYMENT_TERMS_VERSION;
const read = (path) => fs.readFileSync(path, "utf8");

function load(path, dependencies, globals = {}, suffix = "") {
  const exports = {};
  runInNewContext(ts.transpileModule(read(path) + suffix, {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, {
    exports, Date, URLSearchParams, AbortSignal, ...globals,
    require: (name) => dependencies[name] ?? {},
  });
  return exports;
}

test("payment terms revision is 2026-12-v1 and shown publicly", () => {
  assert.equal(revision, "2026-12-v1");
  assert.match(read("src/app/zahlungsbedingungen/page.tsx"), /Version \{CURRENT_PAYMENT_TERMS_VERSION\}/u);
  assert.match(read("src/components/PaidOrderConsent.tsx"), /\{CURRENT_PAYMENT_TERMS_VERSION\}/u);
});

test("every order entry point uses the one consent with both wordings", () => {
  const consent = read("src/components/PaidOrderConsent.tsx");
  assert.match(consent, /und bestelle als Unternehmer, nicht als Verbraucher\./u);
  assert.match(consent, /and I am ordering as a business, not as a consumer\./u);
  for (const path of ["src/app/register/RegisterClient.tsx", "src/app/workspace/setup/page.tsx", "src/app/billing/start/page.tsx"]) {
    assert.match(read(path), /<PaidOrderConsent /u, path);
  }
  assert.doesNotMatch(read("src/app/login/page.tsx"), /PaidOrderConsent|paymentTermsAccepted/u);
});

test("acceptance is written only for the owned workspace and fails closed", async () => {
  const requests = [];
  let response = () => Response.json([{ id: "w" }]);
  const { recordWorkspacePaymentTermsAcceptance: record } = load(
    "src/lib/paymentTermsAcceptanceRecord.ts",
    {
      "@/lib/paymentTermsActivationPolicy.mjs": termsPolicy,
      "@/lib/supabase/config": { getSupabaseApiKeyHeaders: () => ({}) },
    },
    {
      process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://db.invalid", SUPABASE_SERVICE_ROLE_KEY: "synthetic" } },
      fetch: async (url, init) => { requests.push({ url, init }); return response(); },
    },
  );
  assert.equal(await record("w", "u", new Date("2026-12-29T10:00:00.000Z")), true);
  const url = new URL(requests[0].url);
  assert.equal(url.searchParams.get("id"), "eq.w");
  assert.equal(url.searchParams.get("owner_user_id"), "eq.u");
  assert.equal(requests[0].init.method, "PATCH");
  assert.deepEqual(JSON.parse(requests[0].init.body), {
    payment_terms_version: revision,
    payment_terms_accepted_at: "2026-12-29T10:00:00.000Z",
    payment_terms_accepted_by_user_id: "u",
  });
  response = () => Response.json([]);
  assert.equal(await record("w", "someone-else"), false);
  response = () => new Response("", { status: 403 });
  assert.equal(await record("w", "u"), false);
});

test("checkout start saves consent only after the box and the current revision", async () => {
  const written = [];
  let owner = "u";
  const { acceptPaymentTerms } = load("src/app/billing/start/page.tsx", {
    "next/navigation": { redirect: (path) => { throw Error(path); } },
    "@/lib/supabase/server": {
      getSupabaseServerUser: async () => ({ data: { user: { id: "u" } } }),
      getUserWorkspaceDashboard: async () => ({ workspace: { id: "w", owner_user_id: owner } }),
    },
    "@/lib/demoMode": { isTemporaryDemoUser: () => false, isDemoWorkspace: () => false },
    "@/lib/adminCrmAccessPolicy.mjs": { isAdminCrmAccessWorkspace: () => false },
    "@/lib/paymentTermsActivationPolicy.mjs": termsPolicy,
    "@/lib/paymentTermsAcceptanceRecord": {
      recordWorkspacePaymentTermsAcceptance: async (...args) => { written.push(args); return true; },
    },
  }, {}, "\nexport { acceptPaymentTerms };\n");
  const form = (accepted, version) => {
    const body = new FormData();
    if (accepted) body.set("paymentTermsAccepted", "on");
    body.set("paymentTermsVersion", version);
    return body;
  };
  await assert.rejects(acceptPaymentTerms(form(false, revision)), /error=terms-not_accepted/u);
  await assert.rejects(acceptPaymentTerms(form(true, "2026-06-v1")), /error=terms-version_mismatch/u);
  owner = "someone-else";
  await assert.rejects(acceptPaymentTerms(form(true, revision)), /^Error: \/billing\/start$/u);
  assert.equal(written.length, 0);
  owner = "u";
  await assert.rejects(acceptPaymentTerms(form(true, revision)), /^Error: \/billing\/start$/u);
  assert.deepEqual(written, [["w", "u"]]);
});

test("inactive referral programme is not linked in the legal navigation", () => {
  assert.doesNotMatch(read("src/components/LegalTopHeader.tsx"), /referral-bedingungen/u);
  assert.match(read("src/app/referral-bedingungen/page.tsx"), /Das Programm ist derzeit nicht aktiv\. Es entstehen keine Ansprüche\./u);
});

test("checkout start survives repeated address parameters and shows known texts only", async () => {
  const element = (type, props) => typeof type === "function" ? type(props) : { type, props };
  const text = (node) => Array.isArray(node) ? node.map(text).join(" ")
    : typeof node === "string" ? node : node?.props ? text(node.props.children) : "";
  const render = async ({ error, status, language, terms, open = true }) => {
    const page = load("src/app/billing/start/page.tsx", {
      "react/jsx-runtime": { jsx: element, jsxs: element, Fragment: "fragment" },
      "next/navigation": { redirect: (path) => { throw Error(path); } },
      "next/link": { default: "a" },
      "./billingStart.module.css": { default: {} },
      "@/components/BillingCheckoutButton.module.css": { default: {} },
      "@/lib/supabase/server": {
        getSupabaseServerUser: async () => ({ data: { user: { id: "u", email: "owner@example.invalid" } } }),
        getUserWorkspaceDashboard: async () => ({ workspace: { id: "w", name: "W", owner_user_id: "u", plan_id: "capacity_99", billing_status: status } }),
      },
      "@/components/DocumentLanguage": { DocumentLanguage: "document-language" },
      "@/lib/billingOpenPolicy.mjs": { ...billingOpenPolicy, isBillingOpen: () => open },
      "@/lib/accountWorkspace": { isUnpaidAccountWorkspace: () => false },
      "@/lib/stripeCapacityCheckout": { capacityChainLivemode: () => false },
      "@/lib/admin": { isPlatformAdminEmail: () => false },
      "@/lib/billing": { shouldShowBillingCheckoutAction: () => false },
      "@/lib/demoMode": { isTemporaryDemoUser: () => false, isDemoWorkspace: () => false },
      "@/lib/adminCrmAccessPolicy.mjs": { isAdminCrmAccessWorkspace: () => false },
      "@/lib/preActivation": { getPreActivationRedirect: () => null },
      "@/lib/paymentTermsActivationPolicy.mjs": termsPolicy,
      "@/lib/paymentTermsServerEvidence": { hasCurrentWorkspacePaymentTermsEvidence: async () => terms },
      "@/lib/stripeBilling": {
        getStripeConfigStatus: () => ({ readyForCheckout: true }),
        resolveWorkspaceCheckoutPlan: async () => ({ commercialOption: "synthetic" }),
      },
      "@/lib/stripeBillingWriteFreeze.mjs": { isStripeBillingWriteFrozen: () => false },
      "@/lib/workspaceLocale": { resolveWorkspaceLocale: async () => language },
    }, { Intl });
    return text(await page.default({ searchParams: Promise.resolve({ error }) }));
  };
  const messages = {
    de: { box: /Bitte bestätige das Häkchen/u, save: /Bestätigung konnte nicht gespeichert werden/u },
    en: { box: /Please tick the box/u, save: /confirmation could not be saved/u },
  };
  for (const language of ["de", "en"]) {
    for (const status of ["active", "pending"]) {
      const view = (error) => render({ error, status, language, terms: false });
      const { box, save } = messages[language];
      for (const code of ["terms-not_accepted", "terms-version_mismatch", "terms-version_unresolved"]) {
        assert.match(await view(code), box);
        assert.match(await view([code, "terms-save"]), box);
      }
      assert.match(await view("terms-save"), save);
      assert.match(await view(["terms-save", "x"]), save);
      const plain = await view(undefined);
      for (const error of ["", "a", ["a", "b"], ["x", "terms-save"], [], "terms-", "terms-Fremder Text", ["terms-Fremder Text", "terms-save"]]) {
        assert.equal(await view(error), plain, JSON.stringify(error));
      }
    }
  }
  const pay = (error) => render({ error, status: "pending", language: "de", terms: true });
  for (const [code, message] of [["payment-option", /Zahlungsoption konnte nicht eindeutig/u], ["payment-start", /Zahlung konnte aktuell nicht vorbereitet/u]]) {
    assert.match(await pay(code), message);
    assert.match(await pay([code, "x"]), message);
    assert.doesNotMatch(await pay(["x", code]), message);
  }
  // Closed payments: the owner reads that access is waiting, never a payment step.
  for (const [language, waiting] of [["de", /wartet auf die Freischaltung/u], ["en", /waiting for activation/u]]) {
    for (const terms of [true, false]) {
      const closed = await render({ error: "payment-start", status: "pending", language, terms, open: false });
      assert.match(closed, waiting);
      assert.ok(closed.includes(billingOpenPolicy.billingClosedMessage(language)));
      assert.doesNotMatch(closed, /€|Stripe|Kreditkarte|Zahlungsbedingungen|Payment Terms|Weiter zur Zahlung|Schließe deine Zahlung/u);
    }
  }
});

test("active owner without the current revision is not sent to the dashboard", async () => {
  let current = false;
  let email = "owner@example.invalid";
  let sessions = 0;
  const element = (type, props) => ({ type, props });
  const page = load("src/app/billing/start/page.tsx", {
    "react/jsx-runtime": { jsx: element, jsxs: element, Fragment: "fragment" },
    "next/navigation": { redirect: (path) => { throw Error(path); } },
    "next/link": { default: "a" },
    "./billingStart.module.css": { default: {} },
    "@/components/BillingCheckoutButton.module.css": { default: {} },
    "@/lib/supabase/server": {
      getSupabaseServerUser: async () => ({ data: { user: { id: "u", email } } }),
      getUserWorkspaceDashboard: async () => ({ workspace: { id: "w", owner_user_id: "u", billing_status: "active" } }),
    },
    "@/lib/admin": { isPlatformAdminEmail: (value) => value === "admin@example.invalid" },
    "@/lib/demoMode": { isTemporaryDemoUser: () => false, isDemoWorkspace: () => false },
    "@/lib/adminCrmAccessPolicy.mjs": { isAdminCrmAccessWorkspace: () => false },
    "@/lib/preActivation": { getPreActivationRedirect: () => null },
    "@/lib/paymentTermsActivationPolicy.mjs": termsPolicy,
    "@/lib/paymentTermsServerEvidence": { hasCurrentWorkspacePaymentTermsEvidence: async () => current },
    "@/lib/stripeBilling": { getStripeConfigStatus: () => ({}), createStripeCheckoutSession: async () => { sessions++; } },
    "@/lib/workspaceLocale": { resolveWorkspaceLocale: async () => "de" },
  });
  for (email of ["owner@example.invalid", "admin@example.invalid"]) {
    current = false;
    assert.ok(await page.default({}));
    current = true;
    await assert.rejects(page.default({}), /^Error: \/dashboard$/u);
  }
  assert.equal(sessions, 0);
});

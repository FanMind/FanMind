import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { createRequire } from "node:module";
import * as chatPolicy from "../src/lib/websiteChatPolicy.mjs";
import * as codes from "../src/lib/freeAccessCodePolicy.mjs";
import * as authorizationPolicy from "../src/lib/workspaceAuthorizationPolicy.mjs";
import * as processing from "../src/lib/workspaceProcessingPolicy.mjs";

async function load(path, deps, globals = {}) {
  const { outputText } = ts.transpileModule(await readFile(path, "utf8"), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), outputText)(exports, (name) => deps[name] ?? {}, ...Object.values(globals));
  return exports;
}

const require = createRequire(import.meta.url);
const id = "11111111-1111-4111-8111-111111111111";
const open = { id, role: "owner", workspace_access_mode: "active", billing_status: "active", billing_manual_override: false, billing_suspended_at: null, billing_suspended_reason: null, billing_grace_until: null, subscription_effective_end_at: null, test_access_flags: {} };

/** What the normal "Sperren" button really stores. */
async function lockValues() {
  let stored = null;
  const lock = await load("src/lib/adminAccessLock.ts", { "@/lib/freeAccessCodePolicy.mjs": codes });
  const billing = await load("src/lib/adminBilling.ts", {
    "@/lib/adminAccessLock": lock,
    "@/lib/operations": { accessSnapshot: () => ({}), recordAccessLock: async () => true },
    "@/lib/adminCrmAccessPolicy.mjs": { isAdminCrmAccessWorkspace: () => false },
    "@/lib/supabase/config": { getSupabaseHeaders: () => ({}), getSupabaseAuthUrl: (path) => `https://database.invalid${path}`, getSupabaseRestUrl: (path) => `https://database.invalid/${path}` },
  }, { process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic" } }, fetch: async (_url, { method, body } = {}) => {
    if (method === "PATCH") stored = JSON.parse(body);
    return Response.json([open]);
  } });
  const { POST } = await load("src/app/api/admin/billing/workspaces/[workspaceId]/suspend/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin" }) },
    "@/lib/adminBilling": billing,
    "@/lib/adminRedirects": { redirectAdminHtml: () => null, withAdminResult: () => "" },
    "@/lib/httpMutationPolicy.mjs": { isTrustedFanMindMutationRequest: () => true },
  });
  assert.equal((await POST(new Request("https://admin.invalid/", { method: "POST" }), { params: Promise.resolve({ workspaceId: id }) })).status, 200);
  return stored;
}

async function chatAnswers(workspace) {
  const row = (value) => Response.json(value);
  const chat = await load("src/lib/websiteChat.ts", {
    "@/lib/websiteChatPolicy.mjs": chatPolicy,
    "@/lib/workspaceProcessingPolicy.mjs": processing,
    "@/lib/supabase/config": { getSupabaseHeaders: () => ({}), getSupabaseRestUrl: (path) => `https://database.invalid/${path}` },
  }, {
    process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic", FANMIND_WEBSITE_CHAT_ENABLED: "true", FANMIND_WEBSITE_CHAT_SESSION_SECRET: "x".repeat(64) } },
    fetch: async (url) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith("installations")) return row([{ id: "installation", workspace_id: id, enabled: true, consent_version: "1", session_ttl_minutes: 30 }]);
      if (path.endsWith("workspaces")) return row([workspace]);
      return row([{ origin: "https://kunde.invalid", verified_at: "2026-12-01T00:00:00Z" }]);
    },
  });
  return chat.resolveWebsiteChatInstallation({ origin: "https://kunde.invalid", publicInstallationId: id }).then(() => "open", (error) => error.code ?? String(error));
}

async function writeAccess(workspace) {
  const authorization = await load("src/lib/workspaceAuthorization.ts", {
    "@/lib/supabase/server": { ADMIN_CRM_ACCESS_INACTIVE: "admin_crm_access_inactive", getSupabaseServerUser: async () => ({ data: { user: { id: "owner" } }, error: null }), getUserWorkspaceDashboard: async () => ({ workspace, error: null }) },
    "@/lib/workspaceAuthorizationPolicy.mjs": authorizationPolicy,
    "@/lib/workspaceProcessingPolicy.mjs": processing,
    "@/lib/adminCrmAccessPolicy.mjs": { isAdminCrmAccessWorkspace: () => false },
  });
  return Promise.all([authorization.requireActiveAuthorizedWorkspace, authorization.requireActiveAuthorizedWorkspaceMember].map((check) => check().then(() => "open", (error) => error.code ?? String(error))));
}

test("a locked Workspace has no website chat, no AI and no writing", async () => {
  assert.equal(await chatAnswers(open), "open");
  assert.deepEqual(await writeAccess(open), ["open", "open"]);

  const fresh = { ...open, ...(await lockValues()) };
  const older = { ...fresh, billing_manual_override: true };
  const temporary = { ...older, test_access_flags: { temporary_processing_access: true, temporary_processing_access_expires_at: "2099-01-01T00:00:00Z" } };
  for (const [name, locked] of Object.entries({ fresh, older, temporary, grace: { ...older, billing_grace_until: "2099-01-01T00:00:00Z" } })) {
    assert.equal(await chatAnswers(locked), "installation_unavailable", name);
    assert.deepEqual(await writeAccess(locked), ["workspace_inactive", "workspace_inactive"], name);
    assert.deepEqual(processing.evaluateWorkspaceProcessingEntitlement(locked), { allowed: false, reason: "manually_suspended" }, name);
  }
});

test("the button stores a lock that the database rules also recognise", async () => {
  const stored = await lockValues();
  assert.equal(stored.billing_status, "manual_suspended");
  assert.ok(stored.billing_suspended_at);
  // The shared database rule lets a manual override through before it looks at the lock.
  assert.equal(stored.billing_manual_override, false);
});

test("the AI replies and the message sending ask for an active Workspace", async () => {
  for (const path of ["ai/reply-suggestions", "integrations/meta/send", "integrations/whatsapp/send", "integrations/telegram/send-message"]) {
    assert.match(await readFile(`src/app/api/${path}/route.ts`, "utf8"), /await require(?:Contact)?(?:In)?Active\w*\(/u, path);
  }
});

test("a locked customer cannot save master data or start a purchase", async () => {
  const gone = (path) => { throw new Error(`redirect ${path}`); };
  const locked = { ...open, billing_status: "manual_suspended" };
  const isWorkspaceManuallyLocked = (workspace) => workspace?.billing_status === "manual_suspended";
  const session = (workspace) => ({ getSupabaseServerUser: async () => ({ data: { user: { id: "owner", email: "a@beispiel.invalid" } } }), getUserWorkspaceDashboard: async () => ({ workspace }) });
  const saved = [];
  const save = (name) => async () => { saved.push(name); return { error: null }; };
  const settings = (workspace) => load("src/app/settings/actions.ts", {
    "@/lib/billing": { isWorkspaceManuallyLocked },
    "@/lib/preActivation": { getPreActivationRedirect: () => "/billing/suspended" },
    "next/navigation": { redirect: gone },
    "@/lib/supabase/server": { ...session(workspace), updatePersonalProfileSettings: save("person"), updateWorkspaceMasterDataSettings: save("workspace"), updateTaxMasterDataSettings: save("tax") },
  });
  const form = new FormData();
  form.set("workspaceName", "Studio");
  for (const name of ["savePersonalProfileData", "saveWorkspaceMasterData", "saveTaxMasterData"]) {
    await assert.rejects((await settings(locked))[name](form), /redirect \/billing\/suspended/u, name);
    assert.deepEqual(saved, [], name);
    await assert.rejects((await settings({ ...open, billing_status: "pending_payment_setup" }))[name](form), /redirect \/settings\/profile\?\w+_saved=1/u, name);
    assert.equal(saved.splice(0).length, 1, "an unpaid customer still completes the master data");
  }

  let plans = 0;
  const checkout = (workspace) => load("src/app/api/billing/checkout/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/billing": { isWorkspaceManuallyLocked },
    "@/lib/demoMode": { isDemoWorkspace: () => false, isTemporaryDemoUser: () => false },
    "@/lib/adminCrmAccessPolicy.mjs": { isAdminCrmAccessWorkspace: () => false },
    "@/lib/httpMutationPolicy.mjs": { isTrustedMutationRequest: () => true, readBoundedJsonRequest: async () => ({ ok: true, value: { planId: "starter", commercialOption: "x" } }) },
    "@/lib/stripeBillingWriteFreeze.mjs": { isStripeBillingWriteFrozen: () => false },
    "@/lib/stripeBilling": { getStripeConfigStatus: () => ({}), resolveWorkspaceCheckoutPlan: async () => { plans += 1; return null; } },
    "@/lib/supabase/server": session(workspace),
  }, { process: { env: {} } }).then(({ POST }) => POST(new Request("https://fanmind.invalid/", { method: "POST" })));
  const refused = await checkout(locked);
  assert.deepEqual([refused.status, (await refused.json()).code, plans], [403, "workspace_locked", 0]);
  assert.equal((await checkout({ ...open, billing_status: "suspended" })).status, 503);
  assert.equal(plans, 1, "an unpaid customer can still pay");
  assert.match(await readFile("src/app/api/billing/topup/route.ts", "utf8"), /isWorkspaceManuallyLocked\(workspace\)/u);
  assert.match(await readFile("src/app/onboarding/page.tsx", "utf8"), /isWorkspaceManuallyLocked\(workspaceResult\.workspace\)\) \{\s*redirect\(/u);
});

test("a locked customer reads the real reason and sees no payment button", async () => {
  const { createElement } = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const page = async (billing_status) => {
    const { default: Page } = await load("src/app/billing/suspended/page.tsx", {
      "react/jsx-runtime": require("react/jsx-runtime"),
      "next/link": { __esModule: true, default: ({ prefetch, ...props }) => createElement("a", { ...props, "data-prefetch": prefetch }) },
      "next/navigation": { redirect: (path) => { throw new Error(path); } },
      "@/components/BillingCheckoutButton": { BillingCheckoutButton: () => createElement("button", null, "Bezahlen") },
      "@/lib/billing": { isWorkspaceBillingSuspended: () => true, isWorkspaceManuallyLocked: (workspace) => workspace.billing_status === "manual_suspended" },
      "@/lib/adminCrmAccessPolicy.mjs": { isAdminCrmAccessWorkspace: () => false },
      "@/lib/supabase/server": { getSupabaseServerUser: async () => ({ data: { user: { id: "owner" } } }), getUserWorkspaceDashboard: async () => ({ workspace: { ...open, billing_status } }) },
    });
    return renderToStaticMarkup(await Page());
  };
  const locked = await page("manual_suspended");
  assert.match(locked, /vom FanMind-Team gesperrt/u);
  assert.match(locked, /href="mailto:fanmind@fanmind\.ch[^]*href="\/support"/u);
  assert.doesNotMatch(locked, /<button|Zahlung|automatisch/u);
  const unpaid = await page("suspended");
  assert.match(unpaid, /<button>Bezahlen[^]*/u);
  assert.match(unpaid, /Zahlung nicht abgeschlossen/u);
});

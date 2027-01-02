// Behind the reverse proxy `request.url` carries the internal address, so no
// redirect may derive its Location from it (CSP `form-action 'self'` blocks it).
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { NextRequest, NextResponse } from "next/server.js";
import ts from "typescript";

import * as selection from "../src/lib/facebookPageSelectionPolicy.mjs";
import { readBoundedFormDataRequest, readBoundedJsonRequest } from "../src/lib/httpMutationPolicy.mjs";

const internal = "https://localhost:3001";
const publicOrigin = "https://staging.fanmind.ch";

function load(path, dependencies, env = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, {
    exports,
    URL,
    Error,
    process: { env },
    require(name) {
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
  });
  return exports;
}

function request(path) {
  const url = new URL(path, internal);
  return {
    url: url.href,
    nextUrl: url,
    headers: new Headers({ accept: "text/html" }),
    cookies: { get: () => ({ value: "encrypted" }) },
    formData: async () => new Map([["page_id", "22"]]),
  };
}

function selectRoute({
  user = { id: "user-1" },
  inactive = false,
  contextUser = "user-1",
  manage = true,
  demo = false,
  pending = { userId: "user-1", workspaceId: "workspace-1", connectionType: "facebook_messages" },
  pageId = "22",
  result = { ok: true, connectedType: "facebook_messages", initialImport: "complete" },
  throws = false,
  body = new URLSearchParams({ page_id: pageId }).toString(),
  contentType = "application/x-www-form-urlencoded",
  declaredLength,
  onComplete = () => {},
} = {}) {
  const route = load("src/app/api/integrations/facebook/select/route.ts", {
    "next/cache": { revalidatePath() {} },
    "next/server": { NextResponse },
    "@/lib/channelAvailability.mjs": { isMetaChannelEnabled: () => true },
    "@/lib/demoMode": { areDemoConnectionsDisabled: () => demo },
    "@/lib/facebookConnectionFlow": {
      completeFacebookOAuthConnection: async () => {
        onComplete();
        if (throws) throw new Error("provider");
        return result;
      },
    },
    "@/lib/facebookIntegration": { verifyPendingFacebookPageSelection: () => pending },
    "@/lib/facebookPageSelectionPolicy.mjs": selection,
    "@/lib/httpMutationPolicy.mjs": { isTrustedFanMindMutationRequest: () => true, readBoundedFormDataRequest },
    "@/lib/metaIntegrationPolicy.mjs": { canManageMetaConnections: () => manage },
    "@/lib/supabase/server": { getSupabaseServerUser: async () => ({ data: { user } }) },
    "@/lib/workspaceAuthorization": {
      requireActiveAuthorizedWorkspace: async () => {
        if (inactive) throw new Error("inactive");
        return { user: { id: contextUser }, workspace: { id: "workspace-1", role: "owner" } };
      },
    },
  });
  const incoming = request("/api/integrations/facebook/select");
  incoming.headers = new Headers({ "content-type": contentType });
  if (declaredLength !== undefined) incoming.headers.set("content-length", declaredLength);
  incoming.body = new Response(body).body;
  incoming.formData = () => new Response(body, { headers: { "content-type": contentType } }).formData();
  return route.POST(incoming);
}

test("Facebook Page selection reads only a bounded form body", async () => {
  let completed = 0;
  const onComplete = () => completed++;
  const oversized = `page_id=22&padding=${"x".repeat(8_000)}`;

  // Without Content-Length the limit has to hold while streaming.
  for (const options of [{ body: oversized }, { declaredLength: "8001" }]) {
    const response = await selectRoute({ ...options, onComplete });
    assert.equal(response.status, 413);
  }
  for (const options of [
    { contentType: "text/plain" },
    { contentType: "multipart/form-data; boundary=missing" },
    { declaredLength: "abc" },
  ]) {
    const response = await selectRoute({ ...options, onComplete });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/channels/facebook/select?error=invalid");
  }
  assert.equal(completed, 0);

  const accepted = await selectRoute({ onComplete });
  assert.equal(accepted.status, 303);
  assert.equal(completed, 1);
});

test("Admin redirects ignore request headers when no public URL is configured", () => {
  const unconfigured = load("src/lib/adminRedirects.ts", { "next/server": { NextResponse } });
  const incoming = request("/api/admin/inquiries/1/status");
  incoming.headers = new Headers({
    accept: "text/html",
    host: "attacker.example",
    "x-forwarded-host": "attacker.example",
    "x-forwarded-proto": "https",
    referer: "https://attacker.example/admin/billing",
  });

  assert.equal(unconfigured.getSafeAdminRedirectUrl(incoming, "/admin/inquiries").href, `${internal}/admin/inquiries`);
  assert.equal(unconfigured.redirectAdminHtml(incoming, "/admin/billing").headers.get("location"), `${internal}/admin/billing`);
  assert.equal(unconfigured.getSafeAdminRefererPath(incoming), null);
});

test("Facebook Page selection never redirects to the internal proxy origin", async () => {
  const channels = "/channels?facebook_error=";
  const invalid = "/channels/facebook/select?error=invalid";
  const expired = `${channels}page_selection_expired`;
  for (const [options, location, clearsCookie] of [
    [{}, "/channels?connected=facebook_messages&meta_import=complete", true],
    [{ user: null }, "/login", false],
    [{ inactive: true }, `${channels}workspace_inactive`, true],
    [{ contextUser: "foreign" }, `${channels}workspace`, true],
    [{ manage: false }, `${channels}role`, true],
    [{ demo: true }, `${channels}demo_disabled`, true],
    [{ pending: null }, expired, true],
    [{ pageId: "not a page!" }, invalid, false],
    [{ result: { ok: false, errorCode: "page_selection_invalid" } }, invalid, false],
    [{ result: { ok: false, errorCode: "callback_failed" } }, `${channels}callback_failed&type=facebook_messages`, true],
    [{ throws: true }, `${channels}callback`, true],
  ]) {
    const response = await selectRoute(options);
    assert.equal(response.status, 303, location);
    assert.equal(response.headers.get("location"), location);
    const cookie = response.headers.get("set-cookie");
    if (!clearsCookie) {
      assert.equal(cookie, null, location);
      continue;
    }
    assert.ok(cookie.startsWith(`${selection.FACEBOOK_PAGE_SELECTION_COOKIE}=;`), cookie);
    for (const attribute of [/Max-Age=0/i, /HttpOnly/i, /Secure/i, /SameSite=lax/i, /Path=\//i]) {
      assert.match(cookie, attribute);
    }
  }
});

test("signed-out data export keeps a relative login redirect and its cache header", async () => {
  const unused = {};
  const route = load("src/app/settings/profile/data-export/route.ts", {
    "next/server": { NextResponse },
    "@/lib/dashboardFeatures": unused,
    "@/lib/dataDisclosureExport": unused,
    "@/lib/dataDisclosureMetaExport": unused,
    "@/lib/dataDisclosurePrivateExport": unused,
    "@/lib/dataDisclosurePdf": unused,
    "@/lib/dataDisclosureAuthProjection": unused,
    "@/lib/supabase/server": { getSupabaseServerUser: async () => ({ data: { user: null } }) },
  });
  const response = await route.GET(request("/settings/profile/data-export"));
  assert.equal(response.status, 307);
  assert.equal(response.headers.get("location"), "/login");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

const adminRedirects = load(
  "src/lib/adminRedirects.ts",
  { "next/server": { NextResponse } },
  { NEXT_PUBLIC_APP_URL: publicOrigin },
);

function assertAdminRedirect(response, query) {
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), `${publicOrigin}/admin/settings?${query}`);
}

test("Admin referer paths never start with two slashes", () => {
  const refererPath = (referer) =>
    adminRedirects.getSafeAdminRefererPath({ nextUrl: new URL(internal), headers: new Headers({ referer }) });
  for (const referer of [
    `${publicOrigin}//attacker.example/x`,
    `${publicOrigin}/.//attacker.example/x`,
    `${publicOrigin}/\\attacker.example/x`,
    "//attacker.example/x",
    "/\\attacker.example/x",
    "/\t/attacker.example/x",
    "/.//attacker.example/x",
    "/a/..//attacker.example/x",
    "//",
    "///",
    "//[",
    "//a b",
    "//:80",
    "//%",
    "/\\",
    `blob:${publicOrigin}//attacker.example/x`,
    `blob:${publicOrigin}/admin/billing`,
  ]) {
    assert.equal(refererPath(referer), null, referer);
  }
  for (const referer of [`${publicOrigin}/admin/billing?tab=customers#top`, "/admin/billing?tab=customers#top"]) {
    assert.equal(refererPath(referer), "/admin/billing?tab=customers#top", referer);
  }
});

test("Admin CRM access never redirects to a host taken from the referer", async () => {
  const route = load("src/app/api/admin/billing/users/[userId]/crm-access/route.ts", {
    "next/server": { NextResponse },
    "@/lib/adminAccessLock": { ACCESS_LOCK_CHANGED: "access_lock_changed", SEEN_LOCK_FIELD: "seen_lock" },
    "@/lib/adminRedirects": adminRedirects,
    "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin" }) },
    "@/lib/adminBilling": { setAdminRegisteredUserCrmAccess: async () => ({ ok: true, status: 200 }) },
    "@/lib/httpMutationPolicy.mjs": {
      isTrustedFanMindMutationRequest: () => true,
      readBoundedFormDataRequest,
      readBoundedJsonRequest,
    },
  });
  const location = async (referer) => {
    const incoming = new NextRequest(`${internal}/api/admin/billing/users/u/crm-access`, {
      method: "POST",
      headers: { accept: "text/html", referer, "content-type": "application/x-www-form-urlencoded" },
      body: "mode=permanent",
    });
    const response = await route.POST(incoming, { params: Promise.resolve({ userId: "u" }) });
    assert.equal(response.status, 303, referer);
    return response.headers.get("location");
  };
  const fallback = `${publicOrigin}/admin/billing?tab=customers&crm_access=updated`;
  for (const referer of [
    `blob:${publicOrigin}//attacker.example/x`,
    `${publicOrigin}//attacker.example/x`,
    "//",
    "///",
    "//[",
    "/\\",
  ]) {
    assert.equal(await location(referer), fallback, referer);
  }
  assert.equal(
    await location(`${publicOrigin}/admin/billing/users/u`),
    `${publicOrigin}/admin/billing/users/u?crm_access=updated`,
  );
});

test("Admin daily test plan redirects use the public origin", async () => {
  for (const [enabled, options, code, changes = []] of [
    ["true", { ready: false }, "not_ready"],
    ["true", { saveError: "daily_beta_cleanup_required" }, "disabled_cleanup_required"],
    ["true", { saveError: "daily_beta_update_in_progress" }, "busy"],
    ["false", { saveError: "EACCES" }, "failed"],
    ["false", { before: true }, "disabled", [[true, false]]],
    ["true", { before: false }, "enabled", [[false, true]]],
    ["false", { before: true, historyWorks: false }, "disabled&history=failed", [[true, false]]],
    ["false", { before: true, expired: false }, "disabled_cleanup_required", [[true, false]]],
    ["false", { before: true, saveError: "EACCES" }, "failed"],
    ["false", { markFails: true }, "disabled_cleanup_required"],
    ["false", { expired: false }, "disabled_cleanup_required"],
    ["true", {}, "enabled"],
    ["false", {}, "disabled"],
  ]) {
    const { ready = true, saveError, markFails = false, expired = true, before = enabled === "true", historyWorks = true } = options;
    const history = [];
    const route = load("src/app/api/admin/settings/daily-test-plan/route.ts", {
      "next/server": { NextResponse },
      "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin" }) },
      "@/lib/adminRedirects": adminRedirects,
      "@/lib/httpMutationPolicy.mjs": {
        isTrustedFanMindMutationRequest: () => true,
        readBoundedFormDataRequest: async () => ({ ok: true, value: new Map([["enabled", enabled]]) }),
      },
      "@/lib/runtimeProductSettings": {
        getPublicDailyTestPlanEnabled: async () => before,
        setPublicDailyTestPlanEnabled: async () => {
          if (saveError) throw new Error(saveError);
          return { revision: "r1" };
        },
        markPublicDailyTestPlanCleanupComplete: async () => {
          if (markFails) throw new Error("write");
        },
      },
      "@/lib/operations": { DAILY_SETTING: "dailyBeta", recordSwitchChange: async ({ setting, from, to }) => { assert.equal(setting, "dailyBeta"); history.push([from, to]); return historyWorks; } },
      "@/lib/supabase/server": { isInternalDailyTestWorkspaceProvisioningReady: async () => ready },
      "@/lib/stripeBilling": {
        expireOpenInternalDailyTestCheckoutSessions: async () => expired,
        getStripeConfigStatus: () => ({}),
      },
      "@/lib/internalDailyTestReadinessPolicy.mjs": {
        isInternalDailyTestBillingRuntimeReady: () => true,
        isInternalDailyTestStripeReady: () => true,
      },
      "@/lib/paymentTermsActivationPolicy.mjs": { isPaymentTermsActivationEnabled: () => true },
    });
    assertAdminRedirect(await route.POST(request("/api/admin/settings/daily-test-plan")), `daily_test_plan=${code}`);
    assert.deepEqual(history, changes, code);
  }
});

test("Admin AI capacity redirects use the public origin", async () => {
  for (const [revision, code] of [["0", "invalid"], ["1", "updated"]]) {
    const route = load("src/app/api/admin/settings/ai-capacity/route.ts", {
      "next/server": { NextResponse },
      "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin" }) },
      "@/lib/adminRedirects": adminRedirects,
      "@/lib/aiCapacityAdmin": {
        parseEurBudgetToMicrocents: () => null,
        updateAiCapacityAdminPolicy: async () => ({ ok: true }),
      },
      "@/lib/httpMutationPolicy.mjs": {
        isTrustedFanMindMutationRequest: () => true,
        readBoundedFormDataRequest: async () => ({ ok: true, value: new Map([["revision", revision]]) }),
      },
    });
    assertAdminRedirect(await route.POST(request("/api/admin/settings/ai-capacity")), `ai_capacity=${code}`);
  }
});

function redirectsFromRequestUrl(source) {
  const fromRequest = String.raw`new URL\([^;]*?,\s*request\.(?:url|nextUrl)\b`;
  if (new RegExp(String.raw`redirect\(\s*${fromRequest}`, "u").test(source)) return true;
  const assigned = source.matchAll(new RegExp(String.raw`(?:const|let)\s+(\w+)\s*=\s*${fromRequest}`, "gu"));
  return [...assigned].some(([, name]) => new RegExp(String.raw`redirect\(\s*${name}\b`, "u").test(source));
}

test("no route in src/app builds a redirect from request.url", () => {
  assert.equal(redirectsFromRequestUrl('NextResponse.redirect(new URL("/a", request.url), 303)'), true);
  assert.equal(redirectsFromRequestUrl('const to = new URL("/a", request.url);\nreturn NextResponse.redirect(to);'), true);
  assert.equal(redirectsFromRequestUrl('new NextRequest(new URL("/api/a", request.url), {})'), false);

  const offenders = readdirSync("src/app", { recursive: true })
    .filter((file) => /\.tsx?$/u.test(file))
    .map((file) => join("src/app", file))
    .filter((file) => redirectsFromRequestUrl(readFileSync(file, "utf8")));
  assert.deepEqual(offenders, []);
});

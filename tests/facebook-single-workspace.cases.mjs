// Facebook in Production belongs to exactly one workspace. Test systems keep
// their behaviour. Synthetic values only; no network, database or host access.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { runInNewContext } from "node:vm";
import ts from "typescript";

import * as syncScope from "../src/lib/metaSyncScopePolicy.mjs";
import * as paging from "../src/lib/metaConversationPaginationPolicy.mjs";
import { commentPostIds } from "../src/lib/facebookPostTextPolicy.mjs";
import * as availability from "../src/lib/channelAvailability.mjs";
import * as dataPolicy from "../src/lib/metaDataHandlingPolicy.mjs";
import { facebookCommentTarget } from "../src/lib/facebookCommentTarget.mjs";
import * as instagramLinks from "../src/lib/instagramCommentTarget.mjs";
import {
  CHANNEL_ACTIONS, FACEBOOK_SWITCH_ACTIONS, channelInput, channelPlan,
  facebookChannelReadiness, renderChannelConfiguration,
} from "../scripts/operations/channel-runtime-policy.mjs";
import { FACEBOOK_LIMIT_MARKERS, assertProductionFacebookLimit } from "../scripts/operations/production-meta-runtime.mjs";

const OWN = "aaaaaaaa-1111-4111-8111-111111111111";
const FOREIGN = "bbbbbbbb-2222-4222-8222-222222222222";
const PRODUCTION = { FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_FACEBOOK_ENABLED: "true" };
const LIMITED = { ...PRODUCTION, FANMIND_FACEBOOK_WORKSPACE_ID: OWN };
const UNUSABLE = [undefined, "", " ", "all", "*", "true", `${OWN},${FOREIGN}`, OWN.slice(1), `"${OWN}"`];
// Everything Production must refuse, each with the workspace that asks.
const CLOSED = [
  [LIMITED, FOREIGN],
  [LIMITED, undefined],
  [{ ...LIMITED, FANMIND_FACEBOOK_ENABLED: "false" }, OWN],
  [{ ...LIMITED, FANMIND_FACEBOOK_ENABLED: undefined }, OWN],
  [{ ...LIMITED, FANMIND_RUNTIME_ENVIRONMENT: undefined }, FOREIGN],
  ...UNUSABLE.map((value) => [{ ...PRODUCTION, FANMIND_FACEBOOK_WORKSPACE_ID: value }, OWN]),
];

const source = (path) => readFileSync(path, "utf8").replace(/\r\n/gu, "\n");
const compile = (path) => ts.transpileModule(source(path), {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function load(path, dependencies, environment) {
  const exports = {};
  runInNewContext(compile(path), {
    exports, URL, Date, Response, Buffer,
    console: { info() {}, warn() {}, error() {} }, process: { env: environment },
    require: (name) => dependencies[name] ?? {},
  });
  return exports;
}

test("Production admits exactly the configured workspace, test systems stay as before", () => {
  for (const check of [availability.isFacebookDataAccessAllowed, (env, id) => availability.isMetaChannelEnabledForWorkspace(env, "facebook", id)]) {
    assert.equal(check(LIMITED, OWN), true);
    assert.equal(check({ ...LIMITED, FANMIND_FACEBOOK_WORKSPACE_ID: ` ${OWN.toUpperCase()} ` }, OWN), true);
    for (const [environment, id] of CLOSED) assert.equal(check(environment, id), false, JSON.stringify([environment, id]));
    // No review access and no "all": other settings open nothing.
    assert.equal(check({
      ...LIMITED, FANMIND_INSTAGRAM_WORKSPACE_ID: "all",
      FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID: FOREIGN, FANMIND_INSTAGRAM_REVIEW_UNTIL: "2099-01-01",
    }, FOREIGN), false);
  }
  for (const runtime of ["staging", "test", "development"]) {
    const environment = { FANMIND_RUNTIME_ENVIRONMENT: runtime };
    assert.equal(availability.isMetaChannelEnabledForWorkspace(environment, "facebook", FOREIGN), true);
    assert.equal(availability.isFacebookDataAccessAllowed(environment, FOREIGN), true);
    // Switched off there: no new connection, but reading and receiving as before.
    const off = { ...environment, FANMIND_FACEBOOK_ENABLED: "false" };
    assert.equal(availability.isMetaChannelEnabledForWorkspace(off, "facebook", FOREIGN), false);
    assert.equal(availability.isFacebookDataAccessAllowed(off, FOREIGN), true);
    assert.equal(availability.isFacebookReceptionConfigured(off), true);
  }
  assert.equal(availability.isFacebookReceptionConfigured(LIMITED), true);
  for (const value of UNUSABLE) {
    assert.equal(availability.isFacebookReceptionConfigured({ ...PRODUCTION, FANMIND_FACEBOOK_WORKSPACE_ID: value }), false);
  }
});

async function receive(environment, workspaceId, payloadKind) {
  const calls = [];
  const note = (name, value) => async () => { calls.push(name); return value; };
  const webhook = load("src/lib/metaWebhook.ts", {
    "@/lib/channelAvailability.mjs": availability,
    "@/lib/metaDataHandlingPolicy.mjs": dataPolicy,
    "@/lib/metaCatchupQueuePolicy.mjs": { isMetaCatchupQueueEnabled: () => false },
    "@/lib/facebookCommentTarget.mjs": { facebookCommentTarget },
    "@/lib/instagramCommentTarget.mjs": instagramLinks,
    "@/lib/webhookSecurityPolicy.mjs": { buildMetaWebhookDiagnosticPayload: () => ({}) },
    "@/lib/messageAttachments": {
      buildAttachmentFallbackText: () => null, getMessageKindFromAttachments: () => "text",
      normalizeAttachmentType: () => "unknown", normalizeMessageAttachments: () => [],
    },
    "@/lib/supabase/server": {
      findMetaSocialConnectionByPageId: note("lookup", { connection: { id: "c", workspace_id: workspaceId }, error: null }),
      createMetaWebhookConversationMessage: note("message", { error: null }),
      createMetaWebhookDebugEvent: note("diagnostic", { error: null }),
    },
  }, environment);
  const entry = payloadKind === "comment"
    ? { id: "101", changes: [{ field: "feed", value: { item: "comment", verb: "add", comment_id: "1_2", post_id: "101_1", from: { id: "202" }, message: "synthetic" } }] }
    : { id: "101", messaging: [{ sender: { id: "202" }, recipient: { id: "101" }, message: { mid: "m_1", text: "synthetic" } }] };
  const result = await webhook.processMetaWebhookPayload({ object: "page", entry: [entry] });
  return { calls, result };
}

test("the webhook stores nothing outside the limit and reports no error, so Meta gets 200", async () => {
  for (const kind of ["message", "comment"]) {
    for (const [environment, workspaceId] of CLOSED) {
      const { calls, result } = await receive(environment, workspaceId, kind);
      assert.deepEqual(calls.filter((call) => call !== "lookup"), [], JSON.stringify(environment));
      assert.equal(result.errorCode, undefined);
      assert.equal(result.skipped, true);
    }
    // Comments are never taken over in Production, also not for the own workspace.
    if (kind === "comment") assert.deepEqual((await receive(LIMITED, OWN, kind)).calls, []);
    else assert.ok((await receive(LIMITED, OWN, kind)).calls.includes("message"));
    const staging = { FANMIND_RUNTIME_ENVIRONMENT: "staging", FANMIND_FACEBOOK_ENABLED: "false" };
    assert.ok((await receive(staging, FOREIGN, kind)).calls.includes("message"));
  }
  assert.deepEqual((await receive(PRODUCTION, OWN, "message")).calls, [], "without a workspace nothing is looked up");
});

/** The real actions; every provider or token access is recorded. */
function actions(environment, workspaceId) {
  const calls = [];
  const connection = { id: "c", workspace_id: workspaceId, platform: "facebook", status: "connected", page_id: "101", page_access_token_encrypted: "encrypted", scopes: [] };
  const recorder = (overrides) => new Proxy(overrides, {
    get: (target, name) => target[name] ?? (typeof name === "string" && /^[a-z]/u.test(name) && name !== "then"
      ? async () => { calls.push(name); return {}; } : undefined),
  });
  const api = load("src/app/channels/facebookWebhookActions.ts", {
    "@/lib/channelAvailability.mjs": availability,
    "@/lib/metaSyncScopePolicy.mjs": syncScope,
    "@/lib/metaConversationPaginationPolicy.mjs": paging,
    "@/lib/socialSync": { createEmptySocialSyncResult: () => ({}) },
    "next/cache": { revalidatePath() {} },
    "@/lib/demoMode": { areDemoConnectionsDisabled: () => false },
    "@/lib/metaIntegrationPolicy.mjs": { canManageMetaConnections: () => true },
    "@/lib/supabase/server": recorder({
      getSupabaseServerUser: async () => ({ data: { user: { id: "user" } } }),
      getUserWorkspaceDashboard: async () => ({ workspace: { id: workspaceId, role: "owner" } }),
      getWorkspaceProcessingEntitlement: async () => ({ allowed: true }),
      getWorkspaceSocialConnectionsServer: async () => ({ connections: [connection] }),
    }),
    "@/lib/facebookIntegration": recorder({ decryptToken: () => { calls.push("decryptToken"); return "token"; } }),
  }, environment);
  const run = [
    () => api.fetchFacebookCommentsNow(),
    () => api.syncFacebookMessengerHistory(),
    () => api.syncFacebookMessengerConversationForContact({ connection }),
    () => api.diagnoseFacebookDirectLinkSource({ connection }),
    () => api.diagnoseMetaPermissions(),
    () => api.checkFacebookPageWebhooks(),
    () => api.activateFacebookPageWebhooks(),
  ];
  return { run, calls };
}

test("fetching, diagnosing and subscribing touch no token or provider outside the limit", async () => {
  for (const [environment, workspaceId] of CLOSED) {
    const { run, calls } = actions(environment, workspaceId);
    for (const action of run) await action();
    assert.deepEqual(calls, [], JSON.stringify([environment, workspaceId]));
  }
  for (const [environment, workspaceId] of [[LIMITED, OWN], [{ FANMIND_RUNTIME_ENVIRONMENT: "staging" }, FOREIGN]]) {
    // Action 0 fetches comments, which Production does not offer at all.
    for (let index = environment === LIMITED ? 1 : 0; index < 7; index += 1) {
      const { run, calls } = actions(environment, workspaceId);
      await run[index]().catch(() => {});
      assert.ok(calls.includes("decryptToken"), `action ${index}`);
    }
  }
});

/** Runs the real start, callback, selection route or selection page. */
async function visit(path, environment, workspaceId, search = "?code=code&state=state") {
  const calls = [];
  const response = (location) => ({ location, cookies: { set: () => calls.push("cookie") } });
  function NextResponse(_body, init) { return response(init.headers.Location); }
  NextResponse.redirect = (url) => response(String(url));
  const user = { id: "user" };
  const note = (name, value) => async () => { calls.push(name); return value; };
  const api = load(path, {
    "next/navigation": { redirect: (location) => { throw new Error(`redirect:${location}`); } },
    "next/cache": { revalidatePath() {} },
    "next/headers": { cookies: async () => ({ get: () => ({ value: "encrypted" }) }) },
    "next/server": { NextResponse },
    "@/lib/channelAvailability.mjs": availability,
    "@/lib/demoMode": { areDemoConnectionsDisabled: () => false },
    "@/lib/metaIntegrationPolicy.mjs": { canManageMetaConnections: () => true },
    "@/lib/unfinishedFeatures": { showUnfinished: {} },
    "@/lib/facebookStagingIngressPolicy.mjs": { stagingFacebookOAuthContinuation: () => null },
    "@/lib/facebookScopes": { FACEBOOK_MESSAGES_OAUTH_SCOPES: [] },
    "@/lib/facebookPageSelectionPolicy.mjs": { normalizeFacebookPageSelectionId: (value) => value },
    "@/lib/httpMutationPolicy.mjs": {
      isTrustedFanMindMutationRequest: () => true,
      readBoundedFormDataRequest: async () => ({ ok: true, value: new Map([["page_id", "101"]]) }),
    },
    "@/lib/facebookIntegration": {
      isFacebookOAuthRuntimeReady: () => true,
      createFacebookOAuthState: () => { calls.push("state"); return "state"; },
      getFacebookOAuthUrl: () => "https://www.facebook.com/dialog",
      verifyFacebookOAuthState: () => ({ userId: "user", workspaceId }),
      exchangeFacebookCode: note("exchange", "token"),
      verifyPendingFacebookPageSelection: () => ({ userId: "user", workspaceId, userAccessToken: "token" }),
      fetchFacebookPages: async () => { calls.push("pages"); throw new Error("synthetic"); },
      getFacebookRuntimeConfigurationStatus: () => ({}),
    },
    "@/lib/facebookConnectionFlow": { completeFacebookOAuthConnection: note("save", { ok: true }) },
    "@/lib/supabase/server": { getSupabaseServerUser: async () => ({ data: { user } }) },
    "@/lib/workspaceAuthorization": {
      requireActiveAuthorizedWorkspace: async () => ({ user, workspace: { id: workspaceId, role: "owner" } }),
    },
  }, environment);
  const handler = api.GET ?? api.POST ?? api.default;
  const url = `https://fanmind.ch/api${search}`;
  const request = { url, nextUrl: { protocol: "https:" }, cookies: { get: () => ({ value: "encrypted" }) } };
  try {
    const result = await handler(api.default ? {} : request);
    return { calls, location: result.location ?? result.headers.get("location") };
  } catch (error) {
    return { calls, location: error.message.replace(/^redirect:/u, "") };
  }
}

test("connect start, callback and Page selection refuse other workspaces before Meta is asked", async () => {
  for (const path of [
    "src/app/api/integrations/facebook/start/route.ts",
    "src/app/api/integrations/facebook/callback/route.ts",
    "src/app/api/integrations/facebook/select/route.ts",
    "src/app/channels/facebook/select/page.tsx",
  ]) {
    for (const [environment, workspaceId] of CLOSED.filter(([, id]) => id)) {
      const { calls, location } = await visit(path, environment, workspaceId);
      assert.match(location, /facebook_error=channel_unavailable/u, path);
      assert.deepEqual(calls.filter((call) => call !== "cookie"), [], path);
    }
    const own = await visit(path, LIMITED, OWN);
    assert.doesNotMatch(own.location, /channel_unavailable/u, path);
    assert.ok(own.calls.length > 0, path);
  }
});

test("comments are offered, fetched and approved on test systems only", async () => {
  assert.equal(availability.isFacebookCommentsOffered(LIMITED), false);
  assert.equal(availability.isFacebookCommentsOffered({}), false);
  assert.equal(availability.isFacebookCommentsOffered({ FANMIND_RUNTIME_ENVIRONMENT: "staging" }), true);
  const own = actions(LIMITED, OWN);
  assert.equal((await own.run[0]()).ok, false);
  assert.deepEqual(own.calls, []);
  const start = "src/app/api/integrations/facebook/start/route.ts";
  const url = "?type=facebook_comments";
  assert.equal((await visit(start, LIMITED, OWN, url)).location, "/channels");
  assert.deepEqual((await visit(start, LIMITED, OWN, url)).calls, []);
  assert.ok((await visit(start, { FANMIND_RUNTIME_ENVIRONMENT: "staging" }, OWN, url)).calls.includes("state"));
  assert.match(source("src/app/channels/ChannelsGrid.tsx"), /facebookCommentsAuthorized \|\| !facebookCommentsOffered \? null/u);
  assert.match(source("src/app/channels/ChannelsGrid.tsx"), /\{facebookCommentsOffered \? \(\s+<FacebookCommentSyncForm/u);
  assert.match(source("src/app/channels/page.tsx"), /facebookCommentsOffered=\{isFacebookCommentsOffered\(process\.env\)\}/u);
});

test("every workspace ID of the Production workflow can be kept as a masked secret", () => {
  const workflow = source(".github/workflows/production-meta-runtime.yml");
  const lines = workflow.split("\n").filter((line) => /^\s*CHANNEL_[A-Z_]*WORKSPACE_ID: /u.test(line));
  assert.equal(lines.length, 6);
  for (const line of lines) {
    assert.match(line, /\$\{\{ secrets\.(FANMIND_PRODUCTION_[A-Z_]+) \|\| vars\.\1 \}\}$/u, line);
  }
});

/** Runs the post text block of the contact page as it stands there. */
async function postTexts(environment, workspaceId) {
  const page = source("src/app/fans/[id]/page.tsx");
  const block = page.slice(page.indexOf("  const facebookPostIds ="), page.indexOf("  return (\n    <main", page.indexOf("  const facebookPostIds =")));
  const { outputText } = ts.transpileModule(`async function run() {\n${block}\nreturn facebookPostTexts;\n}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
  const calls = [];
  const context = {
    process: { env: environment }, isFacebookDataAccessAllowed: availability.isFacebookDataAccessAllowed, commentPostIds,
    workspaceOwner: true, workspaceProcessingAllowed: true, user: {}, workspace: { id: workspaceId },
    areDemoConnectionsDisabled: () => false, fetch: () => {},
    facebookConnection: { id: "c", page_id: "101", scopes: ["pages_read_engagement"] },
    messagesResult: { messages: [{ source_platform: "facebook", message_type: "comment", external_post_id: "101_1" }] },
    getFacebookPageTokenEncrypted: async () => { calls.push("token"); return "encrypted"; },
    decryptToken: () => { calls.push("decrypt"); return "token"; },
    loadFacebookPostTexts: async () => { calls.push("meta"); return { "101_1": "synthetic" }; },
  };
  const result = await runInNewContext(`${outputText}\nrun();`, context);
  return { calls, result };
}

test("post texts read no token and ask Meta nothing outside the limit", async () => {
  for (const [environment, workspaceId] of CLOSED) {
    const { calls, result } = await postTexts(environment, workspaceId);
    assert.deepEqual(calls, [], JSON.stringify([environment, workspaceId]));
    assert.equal(Object.keys(result).length, 0);
  }
  assert.deepEqual((await postTexts(LIMITED, OWN)).calls, ["token", "decrypt", "meta"]);
});

/** Runs the real catch-up worker route for one claimed Facebook job. */
async function catchup(environment, workspaceId, platform = "facebook") {
  const calls = [];
  const sync = async () => { calls.push("fetch"); return { ok: true }; };
  const route = load("src/app/api/internal/meta-catchup/route.ts", {
    "@/lib/channelAvailability.mjs": availability,
    "@/app/channels/facebookWebhookActions": { syncFacebookMessengerConversationForContact: sync },
    "@/app/channels/instagramWebhookActions": { syncInstagramMessengerConversationForContact: sync },
    "@/lib/httpMutationPolicy.mjs": { readBoundedJsonRequest: async () => ({ ok: true, value: {} }) },
    "@/lib/instagramRateLimitPolicy.mjs": { instagramRateLimiter: { pausedUntil: () => null } },
    "@/lib/webhookSecurityPolicy.mjs": { timingSafeTextEqual: () => true },
    "@/lib/metaCatchupQueuePolicy.mjs": {
      isMetaCatchupQueueEnabled: () => true, META_CATCHUP_WORKER_SECRET_MIN_LENGTH: 1,
      validateMetaCatchupWorkerRequestBody: () => ({ ok: true, value: {} }),
    },
    "@/lib/supabase/server": {
      getClaimedMetaConversationCatchupJob: async () => ({ job: { workspace_id: workspaceId, social_connection_id: "c", platform } }),
      getWorkspaceProcessingEntitlement: async () => ({ allowed: true }),
      getWorkspaceSocialConnectionsServer: async () => {
        calls.push("connections");
        return { connections: [{ id: "c", workspace_id: workspaceId, platform, status: "connected" }] };
      },
    },
  }, { ...environment, FANMIND_META_CATCHUP_WORKER_SECRET: "synthetic" });
  const response = await route.POST(new Request("https://fanmind.invalid/api", { method: "POST", headers: { authorization: "Bearer synthetic" } }));
  return { calls, body: await response.json() };
}

test("a catch-up job for closed Facebook is cancelled before any fetch, not repeated", async () => {
  for (const [environment, workspaceId] of CLOSED) {
    const { calls, body } = await catchup(environment, workspaceId);
    assert.deepEqual(calls, [], JSON.stringify([environment, workspaceId]));
    assert.equal(body.disposition, "cancelled");
  }
  assert.equal((await catchup(LIMITED, OWN)).body.disposition, "success");
  assert.equal((await catchup(PRODUCTION, OWN, "instagram")).body.disposition, "success");
});

const login = {
  FACEBOOK_APP_ID: "2214477125984114", FACEBOOK_APP_SECRET: "a".repeat(32),
  FACEBOOK_REDIRECT_URI: "https://fanmind.ch/api/integrations/facebook/callback",
  FACEBOOK_WEBHOOK_VERIFY_TOKEN: "synthetic".repeat(8), SUPABASE_SERVICE_ROLE_KEY: "synthetic",
};
const plan = (action, values = login, workspace = OWN, encryptionValid = true) => channelPlan(
  action, values, channelInput({ CHANNEL_FACEBOOK_WORKSPACE_ID: workspace }),
  { origin: "https://fanmind.ch", encryptionValid });

test("enable-facebook writes exactly one workspace the application accepts; disable removes both", () => {
  const after = renderChannelConfiguration("KEEP=1\nFANMIND_FACEBOOK_ENABLED=false\n", [], plan("enable-facebook"));
  const values = parseEnv(after);
  assert.deepEqual(facebookChannelReadiness(values), { enabled: true, workspace: true });
  assert.equal(availability.isMetaChannelEnabledForWorkspace({ ...values, FANMIND_RUNTIME_ENVIRONMENT: "production" }, "facebook", OWN), true);
  assert.equal(renderChannelConfiguration(after, [], plan("enable-facebook", { ...login, ...values })), after);
  // Switching off needs no key, login or workspace.
  assert.equal(renderChannelConfiguration(after, [], plan("disable-facebook", {}, undefined, false)), "KEEP=1\n");
  for (const value of ["", undefined, "all", `${OWN},${FOREIGN}`]) {
    assert.throws(() => plan("enable-facebook", login, value ?? null), /channel_input_invalid/u);
  }
  assert.throws(() => plan("enable-facebook", { ...login, FANMIND_FACEBOOK_WORKSPACE_ID: FOREIGN }), /facebook_channel_configuration_conflict/u);
  for (const name of ["FACEBOOK_APP_ID", "FACEBOOK_APP_SECRET", "FACEBOOK_REDIRECT_URI", "FACEBOOK_WEBHOOK_VERIFY_TOKEN"]) {
    assert.throws(() => plan("enable-facebook", { ...login, [name]: "" }), /facebook_login_incomplete/u, name);
  }
  assert.throws(() => plan("enable-facebook", login, OWN, false), /encryption_key_missing/u);
  assert.throws(() => plan("enable-facebook", { ...login, SUPABASE_SERVICE_ROLE_KEY: "" }), /service_key_missing/u);
  assert.ok(!FACEBOOK_SWITCH_ACTIONS.some((action) => CHANNEL_ACTIONS.includes(action)), "Staging does not offer the switch");
});

test("the Production controller checks the live release before writing and reports no values", () => {
  const current = (path) => source(path);
  assert.doesNotThrow(() => assertProductionFacebookLimit(current));
  for (const path of Object.keys(FACEBOOK_LIMIT_MARKERS)) {
    for (const old of ["", "export function isMetaChannelEnabled() {}", undefined]) {
      assert.throws(() => assertProductionFacebookLimit((file) => (file === path ? old : current(file))), /^Error: facebook_limit_missing_in_release$/u);
    }
  }
  const controller = source("scripts/operations/production-meta-runtime.mjs");
  const check = controller.indexOf("assertProductionFacebookLimit(path=>readFileSync(CURRENT+'/'+path,'utf8'));");
  assert.ok(check > 0 && check < controller.indexOf("await productionMetaTransaction("));
  assert.match(controller, /PRODUCTION_FACEBOOK_CHANNEL=\$\{JSON\.stringify\(\{\.\.\.facebookChannelReadiness\(values\)/u);
  assert.match(controller, /'facebook_limit_missing_in_release'/u);
  const workflow = source(".github/workflows/production-meta-runtime.yml");
  assert.ok(workflow.includes("CHANNEL_FACEBOOK_WORKSPACE_ID: ${{ secrets.FANMIND_PRODUCTION_FACEBOOK_WORKSPACE_ID || vars.FANMIND_PRODUCTION_FACEBOOK_WORKSPACE_ID }}"));
  assert.ok(/--preserve-env=\S*CHANNEL_FACEBOOK_WORKSPACE_ID/u.test(workflow));
  for (const action of FACEBOOK_SWITCH_ACTIONS) {
    assert.equal(workflow.split(action).length, 3, action);
    assert.ok(!source(".github/workflows/staging-meta-runtime.yml").includes(action));
  }
});

// Git Bash on Windows; plain "bash" there may be the WSL launcher.
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";

test("the deployment gate refuses Facebook without one workspace or without the limit",
  { skip: process.platform === "win32" && !existsSync(bash) }, async () => {
    const script = source("scripts/operations/deploy-isolated-release.sh");
    const gate = script.match(/\nverify_one_workspace_limit\(\) \{\n[\s\S]*?\n\}\n/u)[0];
    const markers = Object.entries(FACEBOOK_LIMIT_MARKERS).map(([path, marker]) => `'${path}' '${marker}'`);
    const call = script.indexOf('verify_one_workspace_limit "$RELEASE_DIR" FACEBOOK');
    assert.ok(call > 0 && call < script.indexOf('if ! switch_current_link "$RELEASE_DIR"'));
    for (const marker of markers) assert.ok(script.slice(call, call + 500).includes(marker), marker);
    const release = await mkdtemp(join(tmpdir(), "fanmind-facebook-gate-"));
    const run = async (settings, directory = release.replace(/\\/gu, "/")) => {
      await writeFile(join(release, ".env.production"), settings);
      const input = `pm2() { return 0; }\n${gate}\nverify_one_workspace_limit "${directory}" FACEBOOK ${markers.join(" ")}\n`;
      return spawnSync(bash, ["-s"], { input, encoding: "utf8" });
    };
    const on = "FANMIND_FACEBOOK_ENABLED=true\n";
    const limit = `FANMIND_FACEBOOK_WORKSPACE_ID="${OWN}"\n`;
    try {
      for (const settings of ["", "FANMIND_FACEBOOK_ENABLED=false\n", limit]) {
        assert.equal((await run(settings)).status, 0, settings);
      }
      for (const settings of [on, `${on}FANMIND_FACEBOOK_WORKSPACE_ID=all\n`, `${on}FANMIND_FACEBOOK_WORKSPACE_ID=\n`,
        `${on}${limit}FANMIND_FACEBOOK_WORKSPACE_ID=${FOREIGN}\n`, `export FANMIND_FACEBOOK_ENABLED="true"\n`]) {
        assert.equal((await run(settings)).status, 11, settings);
      }
      // A valid setting, but the release has none of the enforcing files.
      const missing = await run(`${on}${limit}`);
      assert.equal(missing.status, 10);
      assert.equal(`${missing.stdout}${missing.stderr}`.includes(OWN), false);
      // With this checkout's files the same setting passes.
      const { cp } = await import("node:fs/promises");
      for (const path of Object.keys(FACEBOOK_LIMIT_MARKERS)) await cp(path, join(release, path), { recursive: true });
      assert.equal((await run(`${on}${limit}`)).status, 0);
    } finally {
      await rm(release, { recursive: true, force: true });
    }
  });

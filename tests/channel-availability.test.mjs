import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

import {
  isInstagramCommentsOffered,
  isInstagramWorkspaceAllowed,
  isMetaChannelEnabled,
  isMetaChannelEnabledForWorkspace,
  isFacebookCommentsOffered,
  isFacebookDataAccessAllowed,
} from "../src/lib/channelAvailability.mjs";
import { selectMetaReplyBoxes } from "../src/lib/metaReplyPolicy.mjs";
import { instagramReviewState } from "../scripts/operations/channel-runtime-policy.mjs";
import { isSocialPilotEnabled } from "../src/lib/socialProviderPolicy.mjs";
import { isWhatsAppEnabledForWorkspace } from "../src/lib/whatsappCloudSendPolicy.mjs";

const channels = { facebook: "FANMIND_FACEBOOK_ENABLED", instagram: "FANMIND_INSTAGRAM_ENABLED" };
const source = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

for (const [channel, name] of Object.entries(channels)) {
  test(`${channel} is off in Production until its own switch is on`, () => {
    for (const environment of [{}, { FANMIND_RUNTIME_ENVIRONMENT: "production" }, { NODE_ENV: "development" }]) {
      assert.equal(isMetaChannelEnabled(environment, channel), false);
      assert.equal(isMetaChannelEnabled({ ...environment, [name]: "true" }, channel), true);
      assert.equal(isMetaChannelEnabled({ ...environment, [name]: "1" }, channel), false);
    }
    const other = Object.values(channels).find((entry) => entry !== name);
    assert.equal(isMetaChannelEnabled({ FANMIND_RUNTIME_ENVIRONMENT: "production", [other]: "true" }, channel), false);
  });

  test(`${channel} stays on for test systems without a new setting`, () => {
    for (const runtime of ["staging", "test", "development"]) {
      assert.equal(isMetaChannelEnabled({ FANMIND_RUNTIME_ENVIRONMENT: runtime }, channel), true);
      assert.equal(isMetaChannelEnabled({ FANMIND_RUNTIME_ENVIRONMENT: runtime, [name]: "false" }, channel), false);
    }
  });
}

test("WhatsApp keeps its own switch, off without it", () => {
  assert.equal(isWhatsAppEnabledForWorkspace({ FANMIND_RUNTIME_ENVIRONMENT: "production" }, "w"), false);
  assert.equal(isWhatsAppEnabledForWorkspace({ FANMIND_RUNTIME_ENVIRONMENT: "staging", FANMIND_WHATSAPP_ENABLED: "true" }, "w"), true);
  assert.equal(isWhatsAppEnabledForWorkspace({ FANMIND_WHATSAPP_ENABLED: "true" }, "w"), false, "Production needs a workspace");
  assert.equal(isMetaChannelEnabled({ FANMIND_RUNTIME_ENVIRONMENT: "staging" }, "whatsapp"), false);
});

test("every route that connects or sends checks the switch, receiving and removing do not", async () => {
  const guarded = [
    ["src/app/api/integrations/facebook/start/route.ts", "facebook"],
    ["src/app/api/integrations/facebook/callback/route.ts", "facebook"],
    ["src/app/api/integrations/facebook/select/route.ts", "facebook"],
    ["src/app/channels/facebook/select/page.tsx", "facebook"],
    ["src/app/api/integrations/instagram/start/route.ts", "instagram"],
    ["src/app/api/integrations/instagram/callback/route.ts", "instagram"],
  ];
  for (const [path, channel] of guarded) {
    assert.ok((await source(path)).includes(`if (!isMetaChannelEnabled(process.env, "${channel}"))`), path);
  }
  assert.match(await source("src/app/api/integrations/meta/send/route.ts"), /isChannelEnabled: \(platform\) =>\s+isMetaChannelEnabledForWorkspace\(process\.env, platform, workspace\.id\)/u);
  for (const path of [
    "src/app/api/webhooks/meta/route.ts",
    "src/app/api/integrations/facebook/disconnect/route.ts",
    "src/app/api/integrations/instagram/disconnect/route.ts",
    "src/app/api/integrations/whatsapp/disconnect/route.ts",
  ]) {
    assert.doesNotMatch(await source(path), /isMetaChannelEnabled|isWhatsAppEnabledForWorkspace/u, path);
  }
});

/** Transpiles a real route or page; every import it needs has to be given or is inert. */
async function load(path, imports) {
  const { outputText } = ts.transpileModule(await source(path), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, (name) => imports[name] ?? {});
  return exports;
}

async function withEnvironment(values, run) {
  const names = ["FANMIND_RUNTIME_ENVIRONMENT", "FANMIND_WHATSAPP_ENABLED", "FANMIND_WHATSAPP_WORKSPACE_ID", "FANMIND_FACEBOOK_WORKSPACE_ID", "FANMIND_INSTAGRAM_WORKSPACE_ID", "FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID", "FANMIND_INSTAGRAM_REVIEW_UNTIL", ...Object.values(channels)];
  const before = names.map((name) => [name, process.env[name]]);
  for (const name of names) delete process.env[name];
  Object.assign(process.env, values);
  try {
    return await run();
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

const AUTHORIZED_WORKSPACE = "33333333-3333-4333-8333-333333333333";
const authorized = { user: { id: "user-1" }, workspace: { id: AUTHORIZED_WORKSPACE, role: "owner" } };

for (const [route, action] of [["connect", "connectWhatsAppNumber"], ["send", "sendWhatsAppReply"]]) {
  test(`the WhatsApp ${route} route does nothing while the switch is off`, async () => {
    const calls = [];
    const api = await load(`src/app/api/integrations/whatsapp/${route}/route.ts`, {
      "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
      "next/navigation": { redirect: (location) => { throw new Error(`redirect:${location}`); } },
      "next/cache": { revalidatePath() {} },
      "@/lib/demoMode": { areDemoConnectionsDisabled: () => false, isTemporaryDemoUser: () => false },
      "@/lib/httpMutationPolicy.mjs": {
        isTrustedFanMindMutationRequest: () => true,
        readBoundedFormDataRequest: async () => ({ ok: true, value: new Map() }),
        readBoundedJsonRequest: async () => ({ ok: true, value: {} }),
      },
      "@/lib/whatsappCloudSendPolicy.mjs": {
        isWhatsAppEnabledForWorkspace,
        [action]: async () => { calls.push(action); return { ok: true, status: "accepted", errorCode: null }; },
      },
      "@/lib/workspaceAuthorization": { requireActiveAuthorizedWorkspaceMember: async () => authorized },
    });
    const call = () => api.POST(new Request("https://fanmind.invalid/api", { method: "POST" }));
    await withEnvironment({ FANMIND_RUNTIME_ENVIRONMENT: "staging" }, async () => {
      assert.equal((await call()).status, 404);
      assert.deepEqual(calls, []);
    });
    // Production without a workspace setting stays closed.
    await withEnvironment({ FANMIND_WHATSAPP_ENABLED: "true" }, async () => {
      await call().catch((error) => assert.match(error.message, /^redirect:/u));
      assert.deepEqual(calls, []);
    });
    await withEnvironment({ FANMIND_WHATSAPP_ENABLED: "true", FANMIND_WHATSAPP_WORKSPACE_ID: AUTHORIZED_WORKSPACE }, async () => {
      await call().catch((error) => assert.match(error.message, /^redirect:/u));
      assert.deepEqual(calls, [action]);
    });
  });
}

/** Runs the real channels page and returns the switches it hands to the view. */
async function pageProps() {
  const element = (type, props) => ({ type, props });
  const empty = async () => ({ connections: [], contacts: [], events: [], messages: [], error: null });
  const page = await load("src/app/channels/page.tsx", {
    "react/jsx-runtime": { jsx: element, jsxs: element, Fragment: "fragment" },
    "@/lib/channelAvailability.mjs": { isFacebookCommentsOffered, isFacebookDataAccessAllowed, isInstagramCommentsOffered, isMetaChannelEnabled, isMetaChannelEnabledForWorkspace },
    "@/lib/whatsappCloudSendPolicy.mjs": { isWhatsAppEnabledForWorkspace },
    "@/lib/socialProviderPolicy.mjs": { isSocialPilotEnabled },
    "@/lib/facebookStagingIngressPolicy.mjs": { stagingFacebookIngressEnabled: () => false },
    "@/lib/instagramUnifiedPolicy.mjs": { stagingInstagramIngressEnabled: () => false },
    "@/lib/preActivation": { getPreActivationRedirect: () => null },
    "@/lib/supabase/server": {
      getSupabaseServerUser: async () => ({ data: { user: { id: "user-1" } }, error: null }),
      getUserWorkspaceDashboard: async () => ({ workspace: authorized.workspace, error: null }),
      getWorkspaceContacts: empty,
      getWorkspaceSocialConnections: empty,
      getWorkspaceMetaWebhookEvents: empty,
      checkMetaWebhookStorageHealth: empty,
      getWorkspaceTelegramMessages: empty,
    },
    "@/lib/workspaceLocale": { resolveWorkspaceLocale: async () => "de" },
    "@/lib/workspaceKpiStats": { getWorkspaceFollowupKpis: async () => null, getWorkspaceKpiStatsFromContacts: () => ({ totalFans: 0 }) },
    "./connectedSocialChannels": { getConnectedSocialChannels: async () => [] },
    "./channelNotices": { knownChannelError: () => null },
    "@/lib/telegramStatus": { getTelegramWebhookStatus: async () => null },
    "@/lib/demoMode": { areDemoConnectionsDisabled: () => false },
    "@/lib/instagramIntegration": { isInstagramOAuthConfigured: () => true },
    "@/lib/facebookIntegration": { getFacebookRuntimeConfigurationStatus: () => ({}), isTokenEncryptionConfigured: () => true },
    "../dashboard/dashboard.module.css": { default: {} },
  });
  const find = (node) => {
    if (!node || typeof node !== "object") return null;
    if (node.props?.metaChannelsEnabled) return node.props;
    return [node.props?.children].flat().map(find).find(Boolean) ?? null;
  };
  return find(await page.default({}));
}

test("the channels page hands each switch to the view as the server reads it", async () => {
  for (const [environment, facebook, instagram, whatsapp] of [
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production" }, false, false, false],
    // Facebook and WhatsApp on without their one workspace stay closed.
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_FACEBOOK_ENABLED: "true" }, false, false, false],
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_FACEBOOK_ENABLED: "true", FANMIND_FACEBOOK_WORKSPACE_ID: AUTHORIZED_WORKSPACE }, true, false, false],
    // On without a stated scope is blocked; "all" switches it on.
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_INSTAGRAM_ENABLED: "true" }, false, false, false],
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_INSTAGRAM_ENABLED: "true", FANMIND_INSTAGRAM_WORKSPACE_ID: "all" }, false, true, false],
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_WHATSAPP_ENABLED: "true" }, false, false, false],
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_WHATSAPP_ENABLED: "true", FANMIND_WHATSAPP_WORKSPACE_ID: AUTHORIZED_WORKSPACE }, false, false, true],
  ]) {
    await withEnvironment(environment, async () => {
      const props = await pageProps();
      assert.deepEqual(props.metaChannelsEnabled, { facebook, facebookAccess: facebook, instagram });
      assert.equal(props.whatsappEnabled, whatsapp);
      assert.equal(props.threadsEnabled, false);
    });
  }
});

test("the contact page offers a reply box only for a switched on channel", async () => {
  const messages = ["facebook", "instagram"].map((platform) => ({
    direction: "inbound", source_platform: platform, message_type: "dm", source_type: `${platform}_messages`,
    external_message_id: `m-${platform}`, conversation_id: `c-${platform}`,
  }));
  const boxes = (environment) => selectMetaReplyBoxes(
    { FANMIND_RUNTIME_ENVIRONMENT: "production", ...environment }, AUTHORIZED_WORKSPACE, messages,
  ).map(({ platform }) => platform);
  assert.deepEqual(boxes({ FANMIND_META_REPLY_ENABLED: "true", FANMIND_FACEBOOK_ENABLED: "true",
    FANMIND_FACEBOOK_WORKSPACE_ID: AUTHORIZED_WORKSPACE }), [], "Production replying needs its workspace");
  const reply = { FANMIND_META_REPLY_ENABLED: "true", FANMIND_META_REPLY_WORKSPACE_ID: AUTHORIZED_WORKSPACE };
  assert.deepEqual(boxes(reply), []);
  assert.deepEqual(boxes({ ...reply, FANMIND_FACEBOOK_ENABLED: "true" }), [], "Facebook needs its workspace");
  const facebookOwn = "44444444-4444-4444-8444-444444444444";
  assert.deepEqual(selectMetaReplyBoxes(
    { ...reply, FANMIND_META_REPLY_WORKSPACE_ID: facebookOwn, FANMIND_FACEBOOK_ENABLED: "true", FANMIND_FACEBOOK_WORKSPACE_ID: facebookOwn }, facebookOwn, messages,
  ).map(({ platform }) => platform), ["facebook"]);
  const instagram = { ...reply, FANMIND_INSTAGRAM_ENABLED: "true" };
  assert.deepEqual(boxes(instagram), [], "Production without a stated scope admits nobody");
  assert.deepEqual(boxes({ ...instagram, FANMIND_INSTAGRAM_WORKSPACE_ID: "all" }), ["instagram"]);
  const own = "11111111-1111-4111-8111-111111111111";
  assert.deepEqual(selectMetaReplyBoxes(
    { FANMIND_RUNTIME_ENVIRONMENT: "production", ...instagram, FANMIND_META_REPLY_WORKSPACE_ID: own, FANMIND_INSTAGRAM_WORKSPACE_ID: own }, own, messages,
  ).map(({ platform }) => platform), ["instagram"]);
  assert.deepEqual(boxes({ FANMIND_FACEBOOK_ENABLED: "true", FANMIND_INSTAGRAM_ENABLED: "true" }), [], "replying itself stays off");
  const contact = await source("src/app/fans/[id]/page.tsx");
  assert.match(contact, /\? selectMetaReplyBoxes\(process\.env, workspace\.id, messagesResult\?\.messages \?\? \[\]\)\s*: \[\];/u);
  assert.equal(contact.match(/metaReplies\.map\(|<MetaReplyBox\b/gu)?.length, 2, "boxes come only from this list");
});

const OWN = "11111111-1111-4111-8111-111111111111";
const FOREIGN = "22222222-2222-4222-8222-222222222222";
const ON = { FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_INSTAGRAM_ENABLED: "true" };
const LIMITED = { ...ON, FANMIND_INSTAGRAM_WORKSPACE_ID: OWN };
const availability = { isInstagramWorkspaceAllowed, isMetaChannelEnabled, isMetaChannelEnabledForWorkspace };

test("the Instagram workspace limit admits exactly one workspace and fails closed", () => {
  for (const id of [OWN, FOREIGN]) {
    // Production, also without a runtime name: a missing setting admits nobody.
    assert.equal(isMetaChannelEnabledForWorkspace(ON, "instagram", id), false);
    assert.equal(isMetaChannelEnabledForWorkspace({ FANMIND_INSTAGRAM_ENABLED: "true" }, "instagram", id), false);
    assert.equal(isInstagramWorkspaceAllowed({}, id), false);
    assert.equal(isMetaChannelEnabledForWorkspace({ ...ON, FANMIND_INSTAGRAM_WORKSPACE_ID: "all" }, "instagram", id), true);
    for (const runtime of ["staging", "test", "development"]) {
      assert.equal(isMetaChannelEnabledForWorkspace({ FANMIND_RUNTIME_ENVIRONMENT: runtime }, "instagram", id), true, runtime);
    }
  }
  assert.equal(isMetaChannelEnabledForWorkspace(LIMITED, "instagram", OWN), true);
  assert.equal(isMetaChannelEnabledForWorkspace(LIMITED, "instagram", FOREIGN), false);
  assert.equal(isMetaChannelEnabledForWorkspace(LIMITED, "instagram", undefined), false);
  for (const value of ["", " ", "*", "All", "ALL", " all", "all ", "all,all", `all,${OWN}`, "\"all\"", "true", `${OWN},${FOREIGN}`, OWN.slice(1)]) {
    for (const id of [OWN, FOREIGN, value, undefined]) {
      assert.equal(isMetaChannelEnabledForWorkspace({ ...ON, FANMIND_INSTAGRAM_WORKSPACE_ID: value }, "instagram", id), false, value);
    }
  }
  assert.equal(isMetaChannelEnabledForWorkspace({ ...LIMITED, FANMIND_INSTAGRAM_ENABLED: "false" }, "instagram", OWN), false);
  // The Instagram limit does not decide about Facebook.
  assert.equal(isMetaChannelEnabledForWorkspace({ ...LIMITED, FANMIND_FACEBOOK_ENABLED: "true", FANMIND_FACEBOOK_WORKSPACE_ID: FOREIGN }, "facebook", FOREIGN), true);
});

/** Runs the real Instagram start, callback or send route for one workspace. */
async function instagramRoute(path, workspaceId, environment, subscribe = async () => true, search = "") {
  const calls = [];
  const note = (name, value) => async () => { calls.push(name); return value; };
  const workspace = { id: workspaceId, role: "owner" };
  const api = await load(path, {
    "next/navigation": { redirect: (location) => { throw new Error(`redirect:${location}`); } },
    "next/cache": { revalidatePath() {} },
    "@/lib/channelAvailability.mjs": { ...availability, isInstagramCommentsOffered },
    "@/lib/demoMode": { areDemoConnectionsDisabled: () => false },
    "@/lib/metaIntegrationPolicy.mjs": { canManageMetaConnections: () => true },
    "@/lib/supabase/server": {
      getSupabaseServerUser: async () => ({ data: { user: { id: "user-1" } } }),
      upsertInstagramSocialConnection: note("save", { connection: { id: "connection-1" }, error: null }),
      updateInstagramWebhookSubscribed: async (_id, value) => { calls.push(`status:${value}`); return { error: null }; },
      loadMetaReplyContext: note("load", null),
    },
    "@/lib/workspaceAuthorization": {
      requireActiveAuthorizedWorkspace: async () => ({ user: { id: "user-1" }, workspace }),
      requireActiveAuthorizedWorkspaceMember: async () => ({ user: { id: "user-1" }, workspace }),
    },
    "@/lib/instagramIntegration": {
      verifyInstagramOAuthState: () => ({ userId: "user-1", workspaceId, connectionType: "instagram_messages" }),
      createInstagramOAuthState: () => { calls.push("state"); return "state"; },
      getInstagramOAuthScopes: () => [],
      getInstagramOAuthUrl: () => "https://www.instagram.com/oauth/authorize",
      exchangeInstagramCode: note("exchange", {}),
      exchangeInstagramLongLivedToken: note("long", { accessToken: "synthetic", scopes: [], expiresIn: null }),
      fetchInstagramProfile: note("profile", { userId: "17840000000000001", username: "synthetic" }),
      instagramStoredToken: () => "synthetic",
      subscribeInstagramAccount: subscribe,
    },
    "@/lib/facebookIntegration": { encryptToken: () => "encrypted", isTokenEncryptionConfigured: () => true, tokenLastFour: () => "test" },
    "@/lib/metaInitialImport": { runMetaInitialImport: note("import", "complete") },
    "@/lib/instagramUnifiedPolicy.mjs": { instagramUnifiedEnabled: () => false, stagingInstagramOAuthContinuation: () => null },
    "@/lib/httpMutationPolicy.mjs": {
      isTrustedFanMindMutationRequest: () => true,
      readBoundedJsonRequest: async () => ({ ok: true, value: {} }),
    },
    "@/lib/metaReplyPolicy.mjs": {
      isMetaReplyEnabledForWorkspace: () => true,
      sendMetaReply: async (_input, deps) => (deps.isChannelEnabled("instagram")
        ? { status: "accepted", errorCode: null } : { status: "failed", errorCode: "not_available" }),
    },
  });
  const previous = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = "https://fanmind.ch";
  const consoleError = console.error;
  console.error = () => {};
  try {
    return await withEnvironment(environment, async () => {
      const handler = api.GET ?? api.POST;
      try {
        const response = await handler(new Request(`https://fanmind.ch/api${search || "?code=code&state=state"}`));
        return { calls, location: response.headers.get("location"), body: api.POST ? await response.json() : null };
      } catch (error) {
        return { calls, location: error.message.replace(/^redirect:/u, "") };
      }
    });
  } finally {
    console.error = consoleError;
    if (previous === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = previous;
  }
}
const START = "src/app/api/integrations/instagram/start/route.ts";
const CALLBACK = "src/app/api/integrations/instagram/callback/route.ts";

test("start, callback and reply refuse a foreign workspace before anything happens", async () => {
  const start = await instagramRoute(START, FOREIGN, LIMITED);
  assert.deepEqual(start.calls, []);
  assert.match(start.location, /instagram_error=channel_unavailable/u);
  assert.match((await instagramRoute(START, OWN, LIMITED)).location, /^https:\/\/www\.instagram\.com\//u);

  const callback = await instagramRoute(CALLBACK, FOREIGN, LIMITED);
  assert.deepEqual(callback.calls, []);
  assert.match(callback.location, /instagram_error=channel_unavailable/u);
  const own = await instagramRoute(CALLBACK, OWN, LIMITED);
  assert.ok(own.calls.includes("save"));
  assert.match(own.location, /connected=instagram_messages&meta_import=complete$/u);

  const send = "src/app/api/integrations/meta/send/route.ts";
  assert.equal((await instagramRoute(send, FOREIGN, LIMITED)).body.errorCode, "not_available");
  assert.equal((await instagramRoute(send, OWN, LIMITED)).body.status, "accepted");
});

test("a failed subscription after connecting reaches the channel page", async () => {
  for (const [subscribe, stored] of [
    [async () => false, ["status:false"]],
    // A call that broke off leaves a previously stored subscription untouched.
    [async () => { throw new Error("synthetic"); }, []],
    [async () => true, ["status:true"]],
  ]) {
    const result = await instagramRoute(CALLBACK, OWN, LIMITED, subscribe);
    assert.equal(result.location.endsWith("&meta_import=complete&instagram_webhook=failed"), stored[0] !== "status:true");
    assert.match(result.location, /connected=instagram_messages&meta_import=complete/u);
    assert.deepEqual(result.calls.filter((call) => call.startsWith("status")), stored);
  }
  assert.match(
    await source("src/app/channels/page.tsx"),
    /instagramConnection && singleSearchParam\(params\.instagram_webhook\) === "failed"[\s\S]{0,300}Instagram ist verbunden, aber der automatische Empfang konnte nicht eingeschaltet werden\. Bitte verbinde Instagram noch einmal\./u,
  );
});

test("the channels page shows a foreign workspace Instagram as not yet available", async () => {
  for (const [environment, instagram] of [
    [LIMITED, false],
    [{ ...ON, FANMIND_INSTAGRAM_WORKSPACE_ID: "invalid" }, false],
    [ON, false],
    [{ ...ON, FANMIND_INSTAGRAM_WORKSPACE_ID: "all" }, true],
  ]) {
    await withEnvironment(environment, async () => {
      assert.equal((await pageProps()).metaChannelsEnabled.instagram, instagram);
    });
  }
});

test("the reply box follows the Instagram workspace limit", () => {
  const messages = [{ direction: "inbound", source_platform: "instagram", message_type: "dm", source_type: "instagram_messages", external_message_id: "m", conversation_id: "c" }];
  const environment = { ...LIMITED, FANMIND_META_REPLY_ENABLED: "true", FANMIND_META_REPLY_WORKSPACE_ID: OWN };
  assert.equal(selectMetaReplyBoxes(environment, OWN, messages).length, 1);
  assert.equal(selectMetaReplyBoxes(environment, FOREIGN, messages).length, 0);
});

test("incoming Instagram messages and comments are stored only for an enabled, permitted workspace", async () => {
  const dm = { object: "instagram", entry: [{ id: "17840", messaging: [{ sender: { id: "900001" }, recipient: { id: "17840" }, timestamp: Date.now(), message: { mid: "mid-1", text: "synthetic private text" } }] }] };
  const comment = { object: "instagram", entry: [{ id: "17840", changes: [{ field: "comments", value: { id: "77", text: "synthetic private comment", from: { id: "900001" }, media: { id: "55" } } }] }] };
  const run = async (environment, workspaceId, payload) => {
    const calls = { lookup: 0, writes: [] };
    const write = (result) => async (input) => { calls.writes.push(input); return result; };
    const webhook = await load("src/lib/metaWebhook.ts", {
      "@/lib/channelAvailability.mjs": availability,
      "@/lib/messageAttachments": { buildAttachmentFallbackText: () => null, getMessageKindFromAttachments: () => "text", normalizeMessageAttachments: () => null, normalizeAttachmentType: () => "file" },
      "@/lib/supabase/server": {
        findMetaSocialConnectionByPageId: async () => { calls.lookup += 1; return { connection: { id: "c", workspace_id: workspaceId }, error: null }; },
        createMetaWebhookConversationMessage: write({ conversation: {}, message: {}, error: null }),
        createMetaWebhookDebugEvent: write({ error: null }),
        enqueueMetaConversationCatchup: write({ job: {}, error: null }),
      },
      "@/lib/webhookSecurityPolicy.mjs": { buildMetaWebhookDiagnosticPayload: () => ({}) },
      "@/lib/metaDataHandlingPolicy.mjs": { evaluateMetaDataUse: () => ({ allowed: true }) },
      "@/lib/metaCatchupQueuePolicy.mjs": { isMetaCatchupQueueEnabled: () => true },
      "@/lib/instagramCommentTarget.mjs": { instagramCommentTarget: () => null, normalizeInstagramPostPermalink: () => null },
    });
    const result = await withEnvironment(environment, () => webhook.processMetaWebhookPayload(payload));
    return { ...calls, result };
  };
  for (const payload of [dm, comment]) {
    for (const environment of [{ FANMIND_RUNTIME_ENVIRONMENT: "production" }, { ...LIMITED, FANMIND_INSTAGRAM_ENABLED: "false" }]) {
      const off = await run(environment, OWN, payload);
      assert.deepEqual([off.lookup, off.writes.length, off.result.errorCode], [0, 0, undefined]);
    }
    const foreign = await run(LIMITED, FOREIGN, payload);
    assert.deepEqual([foreign.writes.length, foreign.result.skipped, foreign.result.errorCode], [0, true, undefined]);
    const unstated = await run(ON, OWN, payload);
    assert.deepEqual([unstated.writes.length, unstated.result.skipped, unstated.result.errorCode], [0, true, undefined]);
    for (const environment of [LIMITED, { ...ON, FANMIND_INSTAGRAM_WORKSPACE_ID: "all" }, { FANMIND_RUNTIME_ENVIRONMENT: "staging" }]) {
      assert.equal((await run(environment, OWN, payload)).result.saved, true);
    }
  }
});

test("a switched off channel is not synchronised, Staging stays on without a setting", async () => {
  for (const [environment, reads] of [
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production" }, 0],
    [{ ...LIMITED, FANMIND_INSTAGRAM_ENABLED: "false" }, 0],
    [{ FANMIND_RUNTIME_ENVIRONMENT: "staging" }, 2],
    [LIMITED, 2],
  ]) {
    const calls = [];
    const actions = await load("src/app/channels/instagramWebhookActions.ts", {
      "@/lib/channelAvailability.mjs": availability,
      "@/lib/demoMode": { areDemoConnectionsDisabled: () => false },
      "@/lib/metaIntegrationPolicy.mjs": { canManageMetaConnections: () => true },
      "@/lib/metaDataHandlingPolicy.mjs": { META_INITIAL_CHAT_BACKFILL_LIMIT: 20, META_INCREMENTAL_CHAT_FETCH_LIMIT: 10 },
      "@/lib/metaConversationPaginationPolicy.mjs": { META_CONVERSATION_SYNC_EXECUTION_BUDGET_MS: 1000 },
      "@/lib/socialSync": { createEmptySocialSyncResult: (value) => value },
      "@/lib/facebookIntegration": { decryptToken: () => { calls.push("token"); return null; } },
      "@/lib/metaSyncScopePolicy.mjs": { shouldPersistMetaConnectionSyncStatus: () => false },
      "@/lib/supabase/server": {
        getSupabaseServerUser: async () => ({ data: { user: { id: "user-1" } } }),
        getUserWorkspaceDashboard: async () => ({ workspace: { id: OWN, role: "owner" } }),
        getWorkspaceProcessingEntitlement: async () => ({ allowed: true }),
        getWorkspaceSocialConnectionsServer: async () => ({ connections: [{ id: "c", workspace_id: OWN, platform: "instagram", status: "connected", page_id: "17840", page_access_token_encrypted: "x" }] }),
      },
    });
    await withEnvironment(environment, async () => {
      await actions.syncInstagramMessengerHistory({ revalidate: false });
      await actions.syncInstagramMessengerConversationForContact({
        connection: { id: "c", workspace_id: OWN, page_id: "17840", page_access_token_encrypted: "x" }, revalidate: false,
      });
    });
    assert.equal(calls.length, reads, JSON.stringify(environment));
  }
  assert.match(
    await source("src/app/channels/ChannelsGrid.tsx"),
    /<button type="submit" disabled=\{demoConnectionsDisabled \|\| !metaChannelsEnabled\.instagram\}>\{wt\(locale, "Instagram-DMs jetzt synchronisieren"\)\}/u,
  );
});

test("fetching and synchronising Instagram refuses a foreign workspace", async () => {
  const calls = [];
  const note = (name, value) => async () => { calls.push(name); return value; };
  const actions = await load("src/app/channels/instagramWebhookActions.ts", {
    "@/lib/channelAvailability.mjs": availability,
    "@/lib/demoMode": { areDemoConnectionsDisabled: () => false },
    "@/lib/metaIntegrationPolicy.mjs": { canManageMetaConnections: () => true },
    "@/lib/metaDataHandlingPolicy.mjs": { META_INITIAL_CHAT_BACKFILL_LIMIT: 20, META_INCREMENTAL_CHAT_FETCH_LIMIT: 10 },
    "@/lib/socialSync": { createEmptySocialSyncResult: (value) => value },
    "@/lib/facebookIntegration": { decryptToken: () => { calls.push("token"); return null; } },
    "@/lib/metaSyncScopePolicy.mjs": { shouldPersistMetaConnectionSyncStatus: () => false },
    "@/lib/supabase/server": {
      getSupabaseServerUser: async () => ({ data: { user: { id: "user-1" } } }),
      getUserWorkspaceDashboard: async () => ({ workspace: { id: FOREIGN, role: "owner" } }),
      getWorkspaceProcessingEntitlement: note("entitlement", { allowed: true }),
      getWorkspaceSocialConnectionsServer: note("connections", { connections: [] }),
    },
  });
  await withEnvironment(LIMITED, async () => {
    const page = await actions.syncInstagramMessengerHistory({ revalidate: false });
    assert.equal(page.error, "Instagram ist noch nicht verfügbar.");
    // The internal worker and the first import hand in the connection directly.
    const worker = await actions.syncInstagramMessengerConversationForContact({
      connection: { id: "c", workspace_id: FOREIGN, page_id: "17840", page_access_token_encrypted: "x" }, revalidate: false,
    });
    assert.equal(worker.ok, false);
    assert.equal(worker.error, "Instagram ist noch nicht verfügbar.");
  });
  assert.deepEqual(calls, []);
});

test("the comment approval is offered on test systems only, never on Production", async () => {
  for (const [environment, offered] of [
    [{ FANMIND_RUNTIME_ENVIRONMENT: "staging" }, true],
    [{ FANMIND_RUNTIME_ENVIRONMENT: "test" }, true],
    [LIMITED, false],
    [{ FANMIND_INSTAGRAM_ENABLED: "true" }, false],
  ]) {
    await withEnvironment(environment, async () => {
      assert.equal((await pageProps()).instagramCommentsOffered, offered);
    });
  }
  const page = await source("src/app/channels/page.tsx");
  assert.match(page, /instagramCommentsOffered=\{instagramCommentsOffered\}/u);
  assert.match(
    await source("src/app/channels/ChannelsGrid.tsx"),
    /\{instagramCommentsAuthorized \|\| !instagramCommentsOffered \? null : \(\s*<button[^\n]*beginMetaAuthorization\("instagram", "comments"\)/u,
  );
});

const OPEN = { ...ON, FANMIND_INSTAGRAM_WORKSPACE_ID: "all" };

test("only the exact value all opens Instagram to every workspace, and only while switched on", async () => {
  for (const id of [OWN, FOREIGN]) assert.equal(isMetaChannelEnabledForWorkspace(OPEN, "instagram", id), true);
  assert.equal(isMetaChannelEnabledForWorkspace(OPEN, "instagram", undefined), false);
  assert.equal(isMetaChannelEnabledForWorkspace({ ...OPEN, FANMIND_INSTAGRAM_ENABLED: "false" }, "instagram", OWN), false);
  assert.match((await instagramRoute(START, FOREIGN, OPEN)).location, /^https:\/\/www\.instagram\.com\//u);
  assert.ok((await instagramRoute(CALLBACK, FOREIGN, OPEN)).calls.includes("save"));
});

test("the comment login is refused by address too where comments are not subscribed", async () => {
  const comments = "?type=instagram_comments";
  const production = await instagramRoute(START, OWN, OPEN, undefined, comments);
  assert.equal(production.location, "/channels");
  assert.deepEqual(production.calls, []);
  const staging = await instagramRoute(START, OWN, { FANMIND_RUNTIME_ENVIRONMENT: "staging" }, undefined, comments);
  assert.match(staging.location, /^https:\/\/www\.instagram\.com\//u);
});

test("the contact page offers no Instagram refresh and says not available while blocked", async () => {
  const page = await source("src/app/fans/[id]/page.tsx");
  assert.match(page, /\{instagramAvailable \? \(\s*<form\s+action=\{syncInstagramChatForContact\.bind\(null, contact\.id\)\}/u);
  assert.equal(page.match(/syncInstagramChatForContact\.bind/gu)?.length, 1);
  assert.match(page, /notice === "instagram_sync_failed" && !instagramAvailable\s*\? instagramUnavailableText\(locale\)/u);
  assert.match(page, /instagramAvailable=\{isMetaChannelEnabledForWorkspace\(\s*process\.env,\s*"instagram",\s*workspace\.id,\s*\)\}/u);
  assert.match(page, /"Instagram ist noch nicht verfügbar\."/u);
});

const REVIEW = "33333333-3333-4333-8333-333333333333";
const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test("one review workspace joins only a limit to one other workspace, until its date", async () => {
  const review = { ...LIMITED, FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID: REVIEW, FANMIND_INSTAGRAM_REVIEW_UNTIL: "2027-02-10" };
  const now = Date.parse("2027-01-10T15:00:00Z");
  const allowed = (environment, id = REVIEW, at = now) => isInstagramWorkspaceAllowed(environment, id, at);
  assert.equal(allowed(review), true);
  assert.equal(allowed(review, OWN), true);
  assert.equal(allowed(review, FOREIGN), false);
  assert.equal(allowed(review, REVIEW, Date.parse("2027-02-10T23:59:59Z")), true);
  assert.equal(allowed(review, REVIEW, Date.parse("2027-02-11T00:00:00Z")), false);
  for (const patch of [
    { FANMIND_INSTAGRAM_REVIEW_UNTIL: undefined }, { FANMIND_INSTAGRAM_REVIEW_UNTIL: "" },
    { FANMIND_INSTAGRAM_REVIEW_UNTIL: "2027-01-09" }, { FANMIND_INSTAGRAM_REVIEW_UNTIL: "2027-03-12" },
    { FANMIND_INSTAGRAM_REVIEW_UNTIL: "2027-02-30" }, { FANMIND_INSTAGRAM_REVIEW_UNTIL: "10.02.2027" },
    { FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID: undefined }, { FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID: "all" },
    { FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID: `${REVIEW},${FOREIGN}` },
    { FANMIND_INSTAGRAM_ENABLED: "false" }, { FANMIND_INSTAGRAM_ENABLED: undefined },
    { FANMIND_INSTAGRAM_WORKSPACE_ID: undefined }, { FANMIND_INSTAGRAM_WORKSPACE_ID: "" },
    { FANMIND_INSTAGRAM_WORKSPACE_ID: "invalid" },
  ]) {
    assert.equal(allowed({ ...review, ...patch }), false, JSON.stringify(patch));
    // A broken review entry never takes away the own access.
    if (!Object.keys(patch).some((name) => !name.includes("REVIEW"))) assert.equal(allowed({ ...review, ...patch }, OWN), true);
  }
  // "all" already admits everyone; the entry changes nothing there.
  assert.equal(allowed({ ...review, FANMIND_INSTAGRAM_WORKSPACE_ID: "all", FANMIND_INSTAGRAM_REVIEW_UNTIL: "2020-01-01" }, FOREIGN), true);

  // The same rule reaches connecting, callback, the page and receiving through the shared check.
  const live = { ...review, FANMIND_INSTAGRAM_REVIEW_UNTIL: day(5) };
  assert.match((await instagramRoute(START, REVIEW, live)).location, /^https:\/\/www\.instagram\.com\//u);
  assert.ok((await instagramRoute(CALLBACK, REVIEW, live)).calls.includes("save"));
  assert.match((await instagramRoute(START, REVIEW, { ...live, FANMIND_INSTAGRAM_REVIEW_UNTIL: day(-1) })).location, /channel_unavailable/u);

  // Controller and settings check judge a date the same way as the app.
  for (const offset of [-1, 0, 1, 60, 61]) {
    const values = { ...live, FANMIND_INSTAGRAM_REVIEW_UNTIL: day(offset) };
    assert.equal(instagramReviewState(values) === "active", isInstagramWorkspaceAllowed(values, REVIEW), String(offset));
  }
});

test("replying stays bound to its own workspace setting during the review", () => {
  const messages = [{ direction: "inbound", source_platform: "instagram", message_type: "dm", source_type: "instagram_messages", external_message_id: "m", conversation_id: "c" }];
  const environment = { ...LIMITED, FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID: REVIEW, FANMIND_INSTAGRAM_REVIEW_UNTIL: day(5), FANMIND_META_REPLY_ENABLED: "true", FANMIND_META_REPLY_WORKSPACE_ID: OWN };
  assert.equal(selectMetaReplyBoxes(environment, REVIEW, messages).length, 0);
  assert.equal(selectMetaReplyBoxes(environment, OWN, messages).length, 1);
});

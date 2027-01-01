import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

import { isMetaChannelEnabled } from "../src/lib/channelAvailability.mjs";
import { selectMetaReplyBoxes } from "../src/lib/metaReplyPolicy.mjs";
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
  assert.equal(isWhatsAppEnabledForWorkspace({ FANMIND_WHATSAPP_ENABLED: "true" }, "w"), true);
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
  assert.match(await source("src/app/api/integrations/meta/send/route.ts"), /isChannelEnabled: \(platform\) => isMetaChannelEnabled\(process\.env, platform\)/u);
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
  const names = ["FANMIND_RUNTIME_ENVIRONMENT", "FANMIND_WHATSAPP_ENABLED", "FANMIND_WHATSAPP_WORKSPACE_ID", ...Object.values(channels)];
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

const authorized = { user: { id: "user-1" }, workspace: { id: "workspace-1", role: "owner" } };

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
    await withEnvironment({ FANMIND_WHATSAPP_ENABLED: "true" }, async () => {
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
    "next/server": { after() {} },
    "@/lib/channelAvailability.mjs": { isMetaChannelEnabled },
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
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_FACEBOOK_ENABLED: "true" }, true, false, false],
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_INSTAGRAM_ENABLED: "true" }, false, true, false],
    [{ FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_WHATSAPP_ENABLED: "true" }, false, false, true],
  ]) {
    await withEnvironment(environment, async () => {
      const props = await pageProps();
      assert.deepEqual(props.metaChannelsEnabled, { facebook, instagram });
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
    { FANMIND_RUNTIME_ENVIRONMENT: "production", ...environment }, "workspace-1", messages,
  ).map(({ platform }) => platform);
  const reply = { FANMIND_META_REPLY_ENABLED: "true" };
  assert.deepEqual(boxes(reply), []);
  assert.deepEqual(boxes({ ...reply, FANMIND_FACEBOOK_ENABLED: "true" }), ["facebook"]);
  assert.deepEqual(boxes({ ...reply, FANMIND_INSTAGRAM_ENABLED: "true" }), ["instagram"]);
  assert.deepEqual(boxes({ FANMIND_FACEBOOK_ENABLED: "true", FANMIND_INSTAGRAM_ENABLED: "true" }), [], "replying itself stays off");
  const contact = await source("src/app/fans/[id]/page.tsx");
  assert.match(contact, /\? selectMetaReplyBoxes\(process\.env, workspace\.id, messagesResult\?\.messages \?\? \[\]\)\s*: \[\];/u);
  assert.equal(contact.match(/metaReplies\.map\(|<MetaReplyBox\b/gu)?.length, 2, "boxes come only from this list");
});

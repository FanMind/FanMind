// What a workspace outside the Facebook limit gets to see: no token is read,
// Meta is not asked and no fetch is offered. Synthetic values only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

import * as availability from "../src/lib/channelAvailability.mjs";
import { commentPostIds } from "../src/lib/facebookPostTextPolicy.mjs";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const OWN = "aaaaaaaa-1111-4111-8111-111111111111";
const FOREIGN = "bbbbbbbb-2222-4222-8222-222222222222";
const LIMITED = {
  FANMIND_RUNTIME_ENVIRONMENT: "production",
  FANMIND_FACEBOOK_ENABLED: "true",
  FANMIND_FACEBOOK_WORKSPACE_ID: OWN,
};
const NAMES = ["FANMIND_RUNTIME_ENVIRONMENT", "FANMIND_FACEBOOK_ENABLED", "FANMIND_FACEBOOK_WORKSPACE_ID"];

const source = (path) => readFileSync(path, "utf8");
function run(path, imports) {
  const { outputText } = ts.transpileModule(source(path), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, imports);
  return exports;
}
const inert = (overrides = {}) => new Proxy(overrides, {
  get: (target, key) => (key in target ? target[key]
    : typeof key !== "string" || key === "then" ? undefined
      : key === "__esModule" ? false
        : /^[A-Z]/u.test(key) ? key : () => undefined),
});

/** Renders the real contact page with its own components, as one Facebook fan. */
async function contactPage(environment, workspaceId) {
  const calls = [];
  const element = (type, props) => ({ type, props: props ?? {} });
  const empty = async () => ({});
  const workspace = { id: workspaceId, role: "owner", name: "Synthetic", plan_id: "plan" };
  const contact = { id: "contact", display_name: "Synthetic fan", source_platform: "facebook", handle: "202", status: "active", tags: [] };
  const message = {
    id: "m", direction: "inbound", source_platform: "facebook", message_type: "comment", source_type: "facebook_comments",
    external_post_id: "101_1", content: "synthetic", created_at: "2027-01-01T10:00:00Z",
  };
  // A direct message brings up the chat box, the comment brings up the post texts.
  const chat = { ...message, id: "dm", message_type: "dm", source_type: "facebook_messages", external_post_id: null };
  const messages = [message, chat];
  const modules = {
    "react/jsx-runtime": { jsx: element, jsxs: element, Fragment: "fragment" },
    "@/lib/channelAvailability.mjs": availability,
    "@/lib/facebookPostTextPolicy.mjs": {
      commentPostIds,
      loadFacebookPostTexts: async () => { calls.push("meta"); return {}; },
    },
    "@/lib/facebookIntegration": { decryptToken: () => { calls.push("decrypt"); return "token"; } },
    "@/lib/supabase/server": inert(new Proxy({
      getSupabaseServerUser: async () => ({ data: { user: { id: "user", email: "synthetic@example.invalid" } } }),
      getWorkspaceContacts: async () => ({ contacts: [contact] }),
      getWorkspaceContact: async () => ({ contact }),
      getWorkspaceSocialConnections: async () => ({ connections: [
        { id: "c", platform: "facebook", status: "connected", page_id: "101", scopes: ["pages_read_engagement"] },
      ] }),
      getContactConversationMessages: async () => ({ messages }),
      getRecentContactConversationMessages: async () => ({ messages }),
      getWorkspaceConversations: async () => ({ conversations: [] }),
      getFacebookPageTokenEncrypted: async () => { calls.push("token"); return "encrypted"; },
    }, { get: (target, key) => target[key] ?? (typeof key === "string" && key !== "then" ? empty : undefined) })),
    "@/lib/workspaceAuthorization": inert({
      requireAuthorizedWorkspaceMember: async () => ({ user: { id: "user", email: "synthetic@example.invalid" }, workspace }),
      requireContactInActiveAuthorizedWorkspace: empty,
    }),
    "@/lib/preActivation": { getPreActivationRedirect: () => null },
    "@/lib/workspaceProcessingPolicy.mjs": { evaluateWorkspaceProcessingEntitlement: () => ({ allowed: true }) },
    "@/lib/demoMode": { areDemoConnectionsDisabled: () => false },
    "@/lib/workspaceLocale": { resolveWorkspaceLocale: async () => "de" },
    "@/lib/workspaceCopy": { wt: (_locale, text) => text, wtSourceLabel: (_locale, text) => text },
    "@/lib/workspaceKpiStats": { getWorkspaceKpiStatsFromContacts: () => ({ totalFans: 1 }) },
    "@/lib/workspaceNavigation": { getWorkspaceNavigationForUser: () => ({ mainNavigation: [], settingsNavigation: [], savedViews: [] }), localizedWorkspaceHref: (href) => href },
    "@/lib/fanIdentity": { getFanGroupKey: () => "group", indexContacts: () => new Map() },
    "@/lib/channelSources": { getChannelSourceLabel: () => "Facebook" },
    "@/lib/contactPlatform": { formatPlatformLabel: () => "Facebook" },
    "@/lib/followupStatus": { isOpenFollowupStatus: () => false },
    "@/lib/admin": { isPlatformAdminEmail: () => false },
    "@/lib/instagramRateLimitPolicy.mjs": { instagramRateLimiter: { workspacePausedUntil: () => null } },
    "@/lib/metaReplyPolicy.mjs": { selectMetaReplyBoxes: () => [] },
    "@/lib/whatsappCloudSendPolicy.mjs": { isWhatsAppEnabledForWorkspace: () => false },
    "@/lib/manualEntry.mjs": inert({ allowsManualMessages: () => false }),
    "@/lib/sourceContext": inert({
      getMessageSourceContext: (item) => ({
        value: "facebook", label: "Facebook", contextType: item.message_type === "dm" ? "general_chat" : "post",
      }),
      buildReplyTargetAction: () => ({ href: null, label: "synthetic", quality: "unavailable", reason: "synthetic", platform: "facebook" }),
    }),
    "@/lib/unfinishedFeatures": { showUnfinished: {} },
  };
  const page = run("src/app/fans/[id]/page.tsx", (name) => modules[name] ?? inert({ default: inert() }));
  const text = [];
  // Components of the page itself are functions and are rendered; imported ones stay names.
  const walk = (node) => {
    if (typeof node === "string") text.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      if (typeof node.type === "function") walk(node.type(node.props));
      else Object.values(node.props ?? {}).forEach(walk);
    }
  };
  const before = NAMES.map((name) => [name, process.env[name]]);
  for (const name of NAMES) delete process.env[name];
  Object.assign(process.env, environment);
  try {
    walk(await page.default({
      params: Promise.resolve({ id: "contact" }),
      searchParams: Promise.resolve({ channel: "facebook" }),
    }));
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
  return { calls, text: text.join("\n") };
}

const CLOSED = [
  [LIMITED, FOREIGN],
  [{ ...LIMITED, FANMIND_FACEBOOK_ENABLED: "false" }, OWN],
  [{ ...LIMITED, FANMIND_FACEBOOK_WORKSPACE_ID: "all" }, OWN],
];

test("contact page: outside the limit no token, no Meta call, a notice instead of the button", async () => {
  for (const [environment, workspaceId] of CLOSED) {
    const { calls, text } = await contactPage(environment, workspaceId);
    assert.deepEqual(calls, [], JSON.stringify([environment, workspaceId]));
    assert.match(text, /^Facebook ist derzeit nicht verfügbar$/mu);
    assert.doesNotMatch(text, /Facebook-Chat aktualisieren/u);
  }
  const own = await contactPage(LIMITED, OWN);
  assert.deepEqual(own.calls, ["token", "decrypt", "meta"]);
  assert.match(own.text, /^Facebook-Chat aktualisieren$/mu);
  assert.doesNotMatch(own.text, /^Facebook ist derzeit nicht verfügbar$/mu);
});

/** The Facebook dialog of the channel page with a stored connection. */
function facebookDialog(metaChannelsEnabled) {
  let call = 0;
  let groups;
  const useState = (initial) => {
    const index = call++ % 4;
    const value = typeof initial === "function" ? initial() : initial;
    // activeGroupId, activeChannel, notice, socialConnected
    if (index === 1) return [groups, () => {}];
    return [value, () => {}];
  };
  const code = `${source("src/app/channels/ChannelsGrid.tsx")}\nexport { channelGroups };`;
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  const modules = {
    react: { ...React, useState, useEffect() {} },
    "react/jsx-runtime": require("react/jsx-runtime"),
    "react-dom": { createPortal: (children) => children },
    "next/link": { default: "a" },
    "@/lib/workspaceCopy": { wt: (_locale, text) => text, wtSourceLabel: (_locale, text) => text },
    "@/lib/unfinishedFeatures": { showUnfinished: {} },
    "@/components/PlatformLogo": { PlatformLogo: () => null, getPlatformLogoLabel: () => "" },
    "@/components/ComingSoonMark": { ComingSoonMark: () => null },
    "./ChannelConnectionSteps": { ChannelConnectionSteps: () => null },
    "./SocialProviderConnection": { SocialProviderConnection: () => null },
    "./MetaConnectionSummary": { MetaConnectionSummary: () => null },
    "./FacebookCommentSyncForm": { FacebookCommentSyncForm: () => null },
  };
  new Function("exports", "require", outputText)(exports, (name) => modules[name]
    ?? { default: new Proxy({}, { get: (_, key) => String(key) }) });
  groups = exports.channelGroups.flatMap((group) => group.channels).find((channel) => channel.key === "facebook");
  const previous = globalThis.document;
  globalThis.document = { body: {} };
  try {
    return renderToStaticMarkup(React.createElement(exports.ChannelsGrid, {
      facebookLiveSetupStatus: {}, instagramConnection: null, locale: "de", metaChannelsEnabled,
      facebookConnection: { page_id: "101", page_name: "Synthetic", scopes: [], has_page_access_token: true },
    }));
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

test("channel page: the fetch button is locked while Facebook is closed for the workspace", () => {
  const button = (markup) => markup.match(/<button[^>]*>Facebook-DMs jetzt synchronisieren<\/button>/u)[0];
  assert.match(button(facebookDialog({ facebook: false, instagram: false, facebookAccess: false })), /disabled=""/u);
  for (const enabled of [{ facebook: true, facebookAccess: true }, { facebook: false, facebookAccess: true }]) {
    assert.doesNotMatch(button(facebookDialog({ instagram: false, ...enabled })), /disabled/u);
  }
});

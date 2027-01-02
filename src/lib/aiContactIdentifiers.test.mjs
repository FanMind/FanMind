import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as executionPolicy from "./aiExecutionPolicy.mjs";
import * as clientIpPolicy from "./clientIpPolicy.mjs";
import * as capacityPolicy from "./workspaceAiCapacityPolicy.mjs";
import * as freeAccessCodePolicy from "./freeAccessCodePolicy.mjs";
import * as replyQualityPolicy from "./replyQualityPolicy.mjs";

// The real AI paths and the real context policy run here. Identity, storage
// and the provider are synthetic; the captured provider body is what counts.
const HANDLE = "10000000-0000-4000-8000-000000000001:436601234567";
const ALIAS = "alias.kontakt@example.test";
const SECOND_NUMBER = "+436607654321";
const contact = {
  id: "contact-1",
  display_name: "Test Kontakt",
  handle: HANDLE,
  source_platform: "whatsapp",
  language: "de",
  status: "active",
  tags: ["Stammkunde"],
  summary: "Fragt nach Terminen.",
  internal_notes: [
    "Eigene Notiz bleibt.",
    "",
    "Kontakt contact-2 (Zweitkontakt) wurde in diesen Kontakt zusammengeführt.",
    `Weitere WhatsApp-Nummer aus der Quelle: ${SECOND_NUMBER}`,
    `Alias aus zusammengeführtem Kontakt: ${ALIAS}`,
    "Zusätzlicher Quellkanal aus Merge: email",
    "Notizen aus Quelle: Mag kurze Antworten.",
  ].join("\n"),
};
const message = {
  conversation_id: "conversation-1",
  direction: "inbound",
  content: "Hallo, wann habt ihr offen?",
  source_platform: "whatsapp",
  author_label: "Test Kontakt",
  created_at: "2026-11-13T09:00:00.000Z",
};

function load(path, dependencies, env = {}, provider = async () => Response.json({}, { status: 500 })) {
  const calls = [];
  const exports = {};
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const shared = {
    "@/lib/aiExecutionPolicy.mjs": executionPolicy,
    "@/config/aiTiers.mjs": { getAiTierConfig: () => ({ contextMessageLimit: 50 }) },
    "@/lib/workspaceAiCapacity": { beginWorkspaceAiAttempt: async ({ request }) => ({ request, answered: async () => {}, unanswered: async () => {} }) },
    "@/lib/workspaceAiCapacityPolicy.mjs": { AiCapacityUnavailableError: class extends Error {}, aiCapacityMessage: () => "" },
    "@/lib/aiUsage": { getFanMindAiModel: () => "synthetic", recordAiUsageEvent: async () => {} },
    "@/lib/sharedRateLimit": { consumeSharedRateLimit: async () => ({ allowed: true }) },
    "@/lib/subscriptionCancellation": { isWorkspaceArchivedAfterSubscriptionEnd: () => false },
    "@/lib/workspaceAiTierEntitlements": {
      getResolvedWorkspaceAiTier: async () => ({ entitlement: { effectiveTierId: "standard" } }),
    },
    "@/lib/workspaceAuthorization": {
      WorkspaceAuthorizationError: class extends Error {},
      requireContactInActiveAuthorizedWorkspace: async () => ({
        workspace: { id: "workspace-1" }, user: { id: "user-1" }, contact,
      }),
    },
    ...dependencies,
  };
  runInNewContext(code, {
    exports, URL, Date, AbortSignal, console,
    process: { env: { OPENAI_API_KEY: "synthetic-no-provider", ...env } },
    fetch: async (url, options) => {
      calls.push(options.body);
      return provider(url);
    },
    require(name) {
      assert.ok(Object.hasOwn(shared, name), `Unexpected dependency ${name}`);
      return shared[name];
    },
  });
  return { exports, calls };
}

function sentContext(calls) {
  assert.equal(calls.length, 1, "exactly one synthetic provider request");
  assert.ok(!calls[0].includes("436601234567"), "contact handle must not reach the provider");
  return JSON.parse(JSON.parse(calls[0]).input[1].content);
}

const replyRoute = () => ({
  "@/lib/replyQualityPolicy.mjs": replyQualityPolicy,
  "@/lib/creatorIntelligence": { loadCreatorReplyContext: async () => null },
  "@/lib/creatorIntelligencePolicy.mjs": {},
  "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
  "@/lib/workspaceAiPrompts": { getWorkspaceAiPromptContext: async () => ({}) },
  "@/lib/httpMutationPolicy.mjs": {
    isTrustedFanMindMutationRequest: () => true,
    readBoundedJsonRequest: async () => ({ ok: true, value: { contactId: contact.id } }),
  },
  "@/lib/rateLimit": { getClientIp: () => "192.0.2.1" },
  "@/lib/requestAccessToken": {
    BearerAccessTokenError: class extends Error {},
    getOptionalBearerAccessToken: () => undefined,
  },
  "@/lib/supabase/server": {
    getRecentContactConversationMessages: async () => ({ messages: [message], error: null }),
    getFanAnalysisReport: async () => ({ report: null }),
    getContactAiProfile: async () => ({ profile: null }),
    getWorkspaceVoiceProfile: async () => ({ profile: null }),
  },
});

test("reply suggestions send name and platform but never the contact handle", async () => {
  const { exports, calls } = load("src/app/api/ai/reply-suggestions/route.ts", replyRoute());
  await exports.POST({ signal: new AbortController().signal });

  const sent = sentContext(calls);
  assert.equal(sent.displayName, "Test Kontakt");
  assert.equal(sent.sourcePlatform, "whatsapp");
  assert.equal(sent.handle ?? null, null);
});

const emptyCredit = () => ({
  "@/lib/workspaceAiCapacity": { beginWorkspaceAiAttempt: async () => { throw new capacityPolicy.AiCapacityUnavailableError("exhausted", "2027-02-01T08:00:00Z"); } },
  "@/lib/workspaceAiCapacityPolicy.mjs": capacityPolicy,
});

test("reply suggestions without credit answer 402 in German and English", async () => {
  const { exports, calls } = load("src/app/api/ai/reply-suggestions/route.ts", { ...replyRoute(), ...emptyCredit() });
  const response = await exports.POST({ signal: new AbortController().signal });
  assert.equal(response.status, 402);
  const body = await response.json();
  assert.match(body.error, /KI-Guthaben.*1\. Februar 2027/u);
  assert.match(body.errorEn, /AI credit.*1 February 2027/u);
  assert.equal(calls.length, 0);
});

test("leaving while the credit is being reserved frees it and sends nothing", async () => {
  const controller = new AbortController();
  const ended = [];
  const { exports, calls } = load("src/app/api/ai/reply-suggestions/route.ts", {
    ...replyRoute(),
    "@/lib/workspaceAiCapacity": { beginWorkspaceAiAttempt: async ({ request }) => {
      controller.abort();
      return { request, answered: async () => ended.push("answered"), unanswered: async () => ended.push("unanswered"), cancelled: async () => ended.push("cancelled") };
    } },
  });
  await exports.POST({ signal: controller.signal });
  assert.deepEqual([ended, calls.length], [["cancelled"], 0]);
});

test("the website chat hands the package marker to the credit gate", async () => {
  const flags = { capacity_checkout: "public" };
  const database = load("src/lib/websiteChat.ts", {
    "server-only": {},
    "@/lib/websiteChatPolicy.mjs": { requirePublicInstallationId: (id) => id, requireAllowedWebsiteChatOrigin: (origin) => origin },
    "@/lib/supabase/config": { getSupabaseHeaders: () => ({}), getSupabaseRestUrl: (path) => path },
    "@/lib/workspaceProcessingPolicy.mjs": { evaluateWorkspaceProcessingEntitlement: () => ({ allowed: true }) },
    "@/lib/websiteChatAiPolicy.mjs": {},
  }, { SUPABASE_SERVICE_ROLE_KEY: "synthetic", FANMIND_WEBSITE_CHAT_SESSION_SECRET: "synthetic-session-secret-with-32-characters" }, async (url) => Response.json(
    url.startsWith("workspaces?") ? [url.includes("test_access_flags") ? { id: "workspace-1", test_access_flags: flags } : { id: "workspace-1" }]
      : url.startsWith("website_chat_installations?") ? [{ id: "installation-1", workspace_id: "workspace-1", enabled: true }] : []));
  const seen = [];
  const { exports } = load("src/app/api/website-chat/reply/route.ts", {
    ...websiteChat(),
    "@/lib/websiteChat": { ...websiteChat()["@/lib/websiteChat"], resolveWebsiteChatInstallation: database.exports.resolveWebsiteChatInstallation },
    "@/lib/workspaceAiCapacity": { beginWorkspaceAiAttempt: async ({ workspace }) => { seen.push(workspace); throw new capacityPolicy.AiCapacityUnavailableError("exhausted", null); } },
    "@/lib/workspaceAiCapacityPolicy.mjs": capacityPolicy,
  }, { FANMIND_WEBSITE_CHAT_AI_ENABLED: "true" });
  await exports.POST({ headers: new Headers({ "content-type": "application/json", authorization: "Bearer token", origin: "https://creator.invalid", "x-installation": "public-1" }) });
  assert.deepEqual(JSON.parse(JSON.stringify(seen)), [{ id: "workspace-1", test_access_flags: flags }]);
});

test("fan analysis without credit names the reason and sends nothing", async () => {
  const { exports, calls } = load("src/app/fans/[id]/analysisActions.ts", {
    "next/cache": { revalidatePath() {} },
    "@/lib/supabase/server": {
      getWorkspaceAnalysisCapabilityStatus: async () => ({ enabled: true, error: null }),
      getRecentContactConversationMessages: async () => ({ messages: [message], error: null }),
      getRecentContactMemories: async () => ({ memories: [], error: null }),
    },
    ...emptyCredit(),
  });
  const form = new FormData();
  form.set("contact_id", contact.id);
  const result = await exports.analyzeFanCommunication({ ok: false, message: "" }, form);
  assert.deepEqual([result.ok, result.failure_reason, calls.length], [false, "ai_credit_exhausted", 0]);
  assert.match(result.message, /KI-Guthaben.*1\. Februar 2027/u);
});

function websiteChat() {
  const installation = { installation: { id: "installation-1" }, origin: "https://creator.invalid", workspace: { id: "workspace-1" } };
  return {
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
    "@/lib/freeAccessCodePolicy.mjs": freeAccessCodePolicy, "@/lib/websiteChatUnanswered.mjs": {}, "@/lib/websiteChatOpenQuestions": {},
    "@/lib/clientIpPolicy.mjs": clientIpPolicy, "@/lib/rateLimit": { getClientIp: () => "2001:db8:1:2::9" },
    "@/lib/httpMutationPolicy.mjs": { readBoundedJsonRequest: async () => ({ ok: true, value: { clientMessageId: "m1" } }) },
    "@/lib/workspaceAiPrompts": { getWorkspaceAiPromptContext: async () => ({}) },
    "@/lib/websiteChatAiPolicy.mjs": { buildWebsiteChatAiIdentity: () => ({ claimSubject: "m1" }), selectWebsiteChatAiAction: () => ({ action: "generate" }) },
    "@/lib/websiteChatPolicy.mjs": { hashWebsiteChatSessionToken: () => "hash", MAX_BODY_BYTES: 1_000, WEBSITE_CHAT_INSTALLATION_HEADER: "x-installation" },
    "@/lib/websiteChat": {
      resolveWebsiteChatInstallation: async () => installation, findExistingWebsiteChatAssistantReply: async () => null,
      resolveWebsiteChatAssistantContext: async () => ({ workspaceId: "workspace-1", contactId: contact.id, messages: [message] }),
      WebsiteChatServiceError: class extends Error {},
    },
  };
}

test("the website chat without credit sends nothing and tells visitors no reason", async () => {
  const { exports, calls } = load("src/app/api/website-chat/reply/route.ts", {
    ...websiteChat(),
    ...emptyCredit(),
  }, { FANMIND_WEBSITE_CHAT_AI_ENABLED: "true" });
  const response = await exports.POST({ headers: new Headers({ "content-type": "application/json", authorization: "Bearer token" }) });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ok: false, code: "AI_UNAVAILABLE" });
  assert.equal(calls.length, 0);
});

test("the website chat stops per visitor and per Workspace before any AI call", async () => {
  for (const blocked of ["website_chat_ai_visitor_day", "website_chat_ai_site_day", "website_chat_ai_workspace_day"]) {
    const scopes = [];
    const { exports, calls } = load("src/app/api/website-chat/reply/route.ts", {
      ...websiteChat(),
      "@/lib/sharedRateLimit": { consumeSharedRateLimit: async (input) => { scopes.push(input); return { allowed: input.scope !== blocked }; } },
    }, { FANMIND_WEBSITE_CHAT_AI_ENABLED: "true" });
    const response = await exports.POST({ headers: new Headers({ "content-type": "application/json", authorization: "Bearer token" }) });
    assert.equal(response.status, 429);
    assert.equal(scopes.at(-1).scope, blocked);
    assert.ok(scopes.at(-1).subject.startsWith("workspace-1"));
    assert.equal(calls.length, 0);
  }
});

test("visitors may use only a small daily share of a free customer's AI", async () => {
  for (const [flags, visitor, site, workspace] of [[null, 40, 80, 200], [{ capacity_checkout: "public" }, 40, 80, 200], [{ admin_crm_access: true }, 10, 15, 30], [{ billing_disabled: true }, 10, 15, 30]]) {
    const scopes = [];
    const chat = websiteChat();
    const installation = { ...(await chat["@/lib/websiteChat"].resolveWebsiteChatInstallation()), workspace: { id: "workspace-1", test_access_flags: flags } };
    const { exports } = load("src/app/api/website-chat/reply/route.ts", {
      ...chat,
      "@/lib/websiteChat": { ...chat["@/lib/websiteChat"], resolveWebsiteChatInstallation: async () => installation },
      "@/lib/sharedRateLimit": { consumeSharedRateLimit: async (input) => { scopes.push(input); return { allowed: input.scope !== "website_chat_ai_workspace_day" }; } },
    }, { FANMIND_WEBSITE_CHAT_AI_ENABLED: "true" });
    await exports.POST({ headers: new Headers({ "content-type": "application/json", authorization: "Bearer token" }) });
    assert.deepEqual(scopes.slice(-3).map(({ scope, subject, maxRequests, windowMs }) => [scope, subject, maxRequests, windowMs]), [
      ["website_chat_ai_visitor_day", "workspace-1:2001:db8:1:2::/64", visitor, 86_400_000],
      ["website_chat_ai_site_day", "workspace-1:2001:db8:1:0::/56", site, 86_400_000],
      ["website_chat_ai_workspace_day", "workspace-1", workspace, 86_400_000],
    ], JSON.stringify(flags));
  }
});

test("fan analysis sends neither the handle nor identifiers kept in merge notes", async () => {
  const { exports, calls } = load("src/app/fans/[id]/analysisActions.ts", {
    "next/cache": { revalidatePath() {} },
    "@/lib/supabase/server": {
      getWorkspaceAnalysisCapabilityStatus: async () => ({ enabled: true, error: null }),
      getRecentContactConversationMessages: async () => ({ messages: [message], error: null }),
      getRecentContactMemories: async () => ({ memories: [], error: null }),
    },
  });
  const form = new FormData();
  form.set("contact_id", contact.id);
  await exports.analyzeFanCommunication({ ok: false, message: "" }, form);

  const sent = sentContext(calls);
  assert.equal(sent.contact.displayName, "Test Kontakt");
  assert.equal(sent.contact.sourcePlatform, "whatsapp");
  assert.equal(sent.contact.handle ?? null, null);
  assert.ok(!calls[0].includes(ALIAS), "merged alias must not reach the provider");
  assert.ok(!calls[0].includes(SECOND_NUMBER), "second WhatsApp number must not reach the provider");
  for (const kept of ["Eigene Notiz bleibt.", "Zusätzlicher Quellkanal aus Merge: email", "Mag kurze Antworten."]) {
    assert.ok(sent.contact.internalNotes.includes(kept), kept);
  }
});

test("merge identifiers are removed with CRLF, inside nested notes and before truncation", () => {
  const notes = (internalNotes) =>
    executionPolicy.buildBoundedFanAnalysisPayload({ contact: { internalNotes } }).payload.contact.internalNotes;
  assert.equal(
    notes(`A\r\nNotizen aus Quelle: Alias aus zusammengeführtem Kontakt: ${ALIAS}\r\nB`),
    "A\r\nNotizen aus Quelle: \r\nB",
  );
  const label = "Weitere WhatsApp-Nummer aus der Quelle: ";
  const cut = notes("x".repeat(4_000 - label.length - 6) + "\n" + label + SECOND_NUMBER);
  assert.doesNotMatch(cut, /WhatsApp-Nummer|\+43/u);
});

test("channel entry lines with contact ids do not reach the provider", () => {
  const notes = (internalNotes) =>
    executionPolicy.buildBoundedFanAnalysisPayload({ contact: { internalNotes } }).payload.contact.internalNotes;
  const link = "[Kanaleintrag] Weiterer Kanal von Kontakt 30000000-0000-4000-8000-000000000001.";
  assert.equal(notes(`${link}\r\nMag kurze Antworten.`), "Mag kurze Antworten.");
  assert.equal(
    notes(`A\nNotizen aus Quelle: [Kanaleintrag] Aus dem Zusammenführen in Kontakt 30000000-0000-4000-8000-000000000001.\nB`),
    "A\n\nB",
  );
});

test("the filter still matches the note labels written by the contact merge", () => {
  const merge = readFileSync("supabase/controlled/20261231160000_merge_workspace_contacts.sql", "utf8");
  assert.ok(merge.includes("'Alias aus zusammengeführtem Kontakt: ' || v_source.handle"));
  assert.ok(merge.includes("'Weitere WhatsApp-Nummer aus der Quelle: ' || v_source_phone"));
});

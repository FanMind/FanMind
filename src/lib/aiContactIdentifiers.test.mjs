import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as executionPolicy from "./aiExecutionPolicy.mjs";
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

function load(path, dependencies) {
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
    process: { env: { OPENAI_API_KEY: "synthetic-no-provider" } },
    fetch: async (_url, options) => {
      calls.push(options.body);
      return Response.json({}, { status: 500 });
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

test("reply suggestions send name and platform but never the contact handle", async () => {
  const { exports, calls } = load("src/app/api/ai/reply-suggestions/route.ts", {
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
  await exports.POST({ signal: new AbortController().signal });

  const sent = sentContext(calls);
  assert.equal(sent.displayName, "Test Kontakt");
  assert.equal(sent.sourcePlatform, "whatsapp");
  assert.equal(sent.handle ?? null, null);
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

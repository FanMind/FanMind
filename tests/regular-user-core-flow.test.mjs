import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

import * as manualEntry from "../src/lib/manualEntry.mjs";
import { WorkspaceAuthorizationError } from "../src/lib/workspaceAuthorizationPolicy.mjs";

const {
  allowsManualMessages,
  isErrorNoticeCode,
  manualMessageContentError,
  manualSaveFailureCode,
  manualSaveNotice,
  normalizeManualMessage,
} = manualEntry;

const source = async (path) =>
  readFile(new URL(`../${path}`, import.meta.url), "utf8");

function requiresAll(text, fragments, context) {
  for (const fragment of fragments) {
    assert.match(
      text,
      fragment instanceof RegExp ? fragment : new RegExp(fragment, "u"),
      `${context}: ${String(fragment)}`,
    );
  }
}

test("regular registration continues to authenticated setup before entering the CRM", async () => {
  const [registration, workspaceRoute] = await Promise.all([
    source("src/app/register/RegisterClient.tsx"),
    source("src/app/api/register/workspace/route.ts"),
  ]);

  requiresAll(
    registration,
    [
      /supabase\.auth\.signUp\(/u,
      /syncSupabaseSessionForServer\(data\.session\)/u,
      /buildRegistrationAccountMetadata/u,
      /router\.push\(setupHref\)/u,
    ],
    "registration journey",
  );
  requiresAll(
    workspaceRoute,
    [
      /isTrustedFanMindMutationRequest\(request\)/u,
      /getSupabaseServerUser\(/u,
      /ensureUserWorkspace\(/u,
    ],
    "workspace provisioning boundary",
  );
});

test("login synchronizes the Supabase session and reaches the protected dashboard", async () => {
  const login = await source("src/app/login/page.tsx");

  requiresAll(
    login,
    [
      /supabase\.auth\.signInWithPassword\(/u,
      /syncSupabaseSessionForServer\(data\.session\)/u,
      /const LOGIN_TARGET = "\/dashboard"/u,
      /window\.location\.assign\(target\)/u,
    ],
    "login journey",
  );
});

test("dashboard, contacts, follow-ups and inbox stay workspace-scoped", async () => {
  const [dashboard, fans, fanDetail, followups, inbox] = await Promise.all([
    source("src/app/dashboard/page.tsx"),
    source("src/app/fans/page.tsx"),
    source("src/app/fans/[id]/page.tsx"),
    source("src/app/followups/page.tsx"),
    source("src/app/inbox/page.tsx"),
  ]);

  requiresAll(dashboard, [/getUserAuthorizedWorkspaceDashboard\(/u, /getWorkspaceContacts\(/u], "dashboard");
  requiresAll(fans, [/getUserAuthorizedWorkspaceDashboard\(/u, /getWorkspaceContacts\(/u], "contacts");
  requiresAll(
    fanDetail,
    [/requireAuthorizedWorkspaceMember\(/u, /getContactConversationMessages\(/u],
    "contact detail",
  );
  requiresAll(
    followups,
    [/getUserAuthorizedWorkspaceDashboard\(/u, /getWorkspaceFollowups\(/u, /FollowupStatusForm/u],
    "follow-ups",
  );
  requiresAll(
    inbox,
    [/requireAuthorizedWorkspaceMember\(/u, /getWorkspaceConversations\(/u, /getWorkspaceOpenFollowups\(/u],
    "inbox",
  );
});

test("conversation, memory and follow-up mutations authorize the contact and refresh downstream surfaces", async () => {
  const actions = await source("src/app/fans/actions.ts");

  for (const action of [
    "saveManualFanMessage",
    "saveManualMemory",
    "saveManualFollowup",
  ]) {
    const start = actions.indexOf(`export async function ${action}`);
    const next = actions.indexOf("\nexport async function ", start + 1);
    assert.notEqual(start, -1, `${action} must remain implemented`);
    const body = actions.slice(start, next === -1 ? undefined : next);
    assert.match(body, /requireActiveAuthorizedWorkspace\(\)/u, `${action} requires a workspace`);
    assert.doesNotMatch(
      body,
      /getCurrentWorkspaceOrThrow/u,
      `${action} must not redirect to the login and drop the text`,
    );
    assert.match(
      body,
      /ensureContactInWorkspace\(workspace\.id, contactId\)/u,
      `${action} rejects cross-workspace contacts`,
    );
  }

  const memoryStart = actions.indexOf("export async function saveManualMemory");
  const followupStart = actions.indexOf("export async function saveManualFollowup");
  const inboundStart = actions.indexOf("export async function saveInboundMessage");
  assert.match(actions.slice(memoryStart, followupStart), /revalidatePath\("\/dashboard"\)/u);
  requiresAll(
    actions.slice(followupStart, inboundStart),
    [/revalidatePath\("\/followups"\)/u, /revalidatePath\("\/dashboard"\)/u],
    "follow-up downstream refresh",
  );
});

test("contact detail offers a collapsed manual message form with the made-up data notice", async () => {
  const [detail, saveForm] = await Promise.all([
    source("src/app/fans/[id]/page.tsx"),
    source("src/app/fans/[id]/ManualSaveForm.tsx"),
  ]);
  const start = detail.indexOf("function ManualMessageForm(");
  const end = detail.indexOf("\nfunction ", start + 1);
  assert.notEqual(start, -1, "the manual message form must remain implemented");
  const form = detail.slice(start, end);

  requiresAll(
    form,
    [
      /<ManualSaveForm/u,
      /save=\{saveManualFanMessage\}/u,
      /"Add message" : "Nachricht eintragen"/u,
      /Nur erfundene Daten eintragen\. Keine echten Namen oder Nachrichten\./u,
      /Enter made-up data only\. No real names or messages\./u,
      /Keine automatische Sendefunktion\./u,
      /No automatic sending\./u,
      /<textarea[\s\S]*maxLength=\{MANUAL_MESSAGE_MAX_LENGTH\}[\s\S]*name="content"[\s\S]*required/u,
    ],
    "manual message form",
  );
  assert.doesNotMatch(form, /name="(?:direction|source_platform)"/u);
  assert.match(
    detail,
    /\{readOnly \|\| !manualMessagesAllowed \? null : \(\s*<ManualMessageForm /u,
    "read-only members and connected contacts must not see the form",
  );
  assert.match(
    detail,
    /conversationChannelsResult\?\.error === null &&\s*allowsManualMessages\(contact, conversationChannelsResult\.conversations\)/u,
    "the form stays hidden when the channel check fails",
  );
  assert.match(saveForm, /<details className=[\s\S]*<summary>\{label\}<\/summary>\s*<form/u);
  assert.doesNotMatch(saveForm, /<details[^>]*\sopen/u, "the form starts collapsed");
});

test("manual save forms keep the text on errors and block double submits", async () => {
  const [saveForm, panel] = await Promise.all([
    source("src/app/fans/[id]/ManualSaveForm.tsx"),
    source("src/app/fans/[id]/FanContextPanel.tsx"),
  ]);

  requiresAll(
    saveForm,
    [
      /event\.preventDefault\(\);\s*if \(savingRef\.current\) return;\s*savingRef\.current = true;/u,
      /if \(!state\?\.ok \|\| !detailsRef\.current\) return;\s*formRef\.current\?\.reset\(\)/u,
      /notice && !state\?\.ok \?[\s\S]*dashboardStyles\.error\} role="alert"/u,
      /<div role="status">/u,
    ],
    "manual save form",
  );
  requiresAll(
    panel,
    [/save=\{saveManualMemory\}/u, /save=\{saveManualFollowup\}/u],
    "contact knowledge and follow-ups use the same form",
  );
});

test("manual messages are inbound, manual-channel only and checked on the server", async () => {
  const actions = await source("src/app/fans/actions.ts");
  const start = actions.indexOf("export async function saveManualFanMessage");
  const action = actions.slice(
    start,
    actions.indexOf("\nexport async function ", start + 1),
  );

  requiresAll(
    action,
    [
      /if \(channels\.error\) return \{ ok: false/u,
      /!allowsManualMessages\(contact, channels\.conversations\)[\s\S]*message_not_allowed[\s\S]*createManualConversationMessage\(/u,
      /direction: "inbound",\s*sourcePlatform: "manual",/u,
      /authorLabel: "Fan"/u,
      /if \(result\.error && !result\.message\)/u,
    ],
    "manual message action",
  );
  assert.doesNotMatch(action, /formValue\(formData, "(?:direction|source_platform)"\)/u);

  const conversation = (source_platform, external_thread_id = null) => ({
    source_platform,
    external_thread_id,
  });
  for (const platform of [null, "", "manual", " Manual "]) {
    assert.equal(allowsManualMessages({ source_platform: platform }, []), true);
  }
  assert.equal(
    allowsManualMessages({ source_platform: "manual" }, [
      conversation("manual"),
      conversation(null),
    ]),
    true,
  );
  for (const platform of ["instagram", "webform", "unknown"]) {
    assert.equal(allowsManualMessages({ source_platform: platform }, []), false);
    assert.equal(
      allowsManualMessages({ source_platform: "manual" }, [
        conversation("manual"),
        conversation(platform),
      ]),
      false,
    );
  }
  assert.equal(
    allowsManualMessages({ source_platform: "manual" }, [
      conversation("manual", "thread-1"),
    ]),
    false,
  );
  assert.equal(allowsManualMessages(null, []), false);

  assert.equal(manualMessageContentError(" \n "), "message_empty");
  assert.equal(manualMessageContentError("x".repeat(4000)), null);
  assert.equal(manualMessageContentError("x".repeat(4001)), "message_too_long");
  assert.equal(normalizeManualMessage(" a\r\nb\r\n"), "a\nb");
});

test("manual save codes are shown as text and completed follow-ups as done", async () => {
  const [actions, detail, panel] = await Promise.all([
    source("src/app/fans/actions.ts"),
    source("src/app/fans/[id]/page.tsx"),
    source("src/app/fans/[id]/FanContextPanel.tsx"),
  ]);
  const saves = actions.slice(
    actions.indexOf("export async function saveManualFanMessage"),
    actions.indexOf("export async function saveInboundMessage"),
  );
  const codes = new Set(
    [...saves.matchAll(/"((?:message|memory|followup)_[a-z_]+)"/gu)].map(
      (match) => match[1],
    ),
  );
  for (const code of [
    "message_saved",
    "message_save_failed",
    "memory_saved",
    "memory_empty",
    "memory_save_failed",
    "followup_saved",
    "followup_save_failed",
  ]) {
    assert.ok(codes.has(code), `${code} must still be returned`);
  }
  for (const code of [...codes, "message_empty", "message_too_long", "save_unconfirmed"]) {
    const de = manualSaveNotice(code, "de");
    const en = manualSaveNotice(code, "en");
    assert.ok(de && en && de !== en && !de.includes(code), code);
  }
  assert.equal(manualSaveNotice("constructor", "de"), null);
  assert.match(detail, /const saveNotice = manualSaveNotice\(value, locale\);/u);
  assert.match(
    panel,
    /isCompletedFollowupStatus\(value\)\) return locale === "en" \? "Done" : "Erledigt"/u,
  );
});

/** Runs a TypeScript module with stubs instead of its imports. */
function loadModule(code, imports, globals = {}) {
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), outputText)(
    exports,
    (name) => imports[name] ?? {},
    ...Object.values(globals),
  );
  return exports;
}

class RedirectError extends Error {}

/** Real save actions with a fake session and a fake database. */
async function saveActionsFixture() {
  const state = { failAtCheck: 0, error: null, checks: 0, writes: [], writeError: null };
  const authorize = async () => {
    state.checks += 1;
    if (state.error && state.checks >= state.failAtCheck) throw state.error;
    return { user: { id: "user-1" }, workspace: { id: "workspace-1" } };
  };
  const write = (name, result) => async (input) => {
    if (state.writeError) return { error: state.writeError };
    state.writes.push([name, input]);
    return { error: null, ...result?.(input) };
  };
  const navigation = {
    redirect: (target) => {
      throw new RedirectError(target);
    },
    unstable_rethrow: (error) => {
      if (error instanceof RedirectError) throw error;
    },
  };
  const quietConsole = { error() {} };
  const manualSave = loadModule(
    await source("src/app/fans/manualSave.ts"),
    { "next/navigation": navigation, "@/lib/manualEntry.mjs": manualEntry },
    { console: quietConsole },
  );
  const imports = {
    "next/navigation": navigation,
    "@/lib/freshAddress": loadModule(await source("src/lib/freshAddress.ts"), {}),
    "next/cache": { refresh() {}, revalidatePath() {} },
    "@/lib/manualEntry.mjs": manualEntry,
    "@/lib/contactDeletionScope.mjs": await import("../src/lib/contactDeletionScope.mjs"),
    "@/lib/workspaceAuthorization": {
      requireActiveAuthorizedWorkspace: authorize,
      requireContactInActiveAuthorizedWorkspace: async (id) => ({
        ...(await authorize()),
        contact: { id, workspace_id: "workspace-1", source_platform: "manual" },
      }),
    },
    "@/lib/supabase/server": {
      getContactConversationChannels: async () => ({ conversations: [], error: null }),
      createManualConversationMessage: write("message", () => ({ message: {} })),
      createContactMemory: write("memory"),
      createContactFollowup: write("followup"),
      updateContactInternalNotesServer: write("notes", (input) => ({
        contact: { internal_notes: input.internalNotes },
      })),
    },
    "@/lib/supabase/config": {
      getSupabaseHeaders: () => ({}),
      getSupabaseRestUrl: (path) => `https://database.invalid/${path}`,
    },
    "./manualSave": manualSave,
    "../manualSave": manualSave,
  };
  const globals = {
    console: quietConsole,
    process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic" } },
    fetch: async (url, init) => {
      if (state.writeError) return new Response("{}", { status: 500 });
      state.writes.push(["knowledge", JSON.parse(init.body)]);
      return Response.json([{ id: new URL(url).searchParams.get("id").slice(3) }]);
    },
  };
  return {
    state,
    reset(values = {}) {
      Object.assign(
        state,
        { failAtCheck: 0, error: null, checks: 0, writes: [], writeError: null },
        values,
      );
    },
    actions: {
      ...loadModule(await source("src/app/fans/actions.ts"), imports, globals),
      ...loadModule(await source("src/app/fans/[id]/contextActions.ts"), imports, globals),
    },
  };
}

function form(values) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ contact_id: "contact-1", ...values })) {
    data.set(key, value);
  }
  return data;
}

const SAVE_CASES = [
  // action, fields, number of session checks, success, failure, blank field, blank code
  ["saveManualFanMessage", { content: "Text" }, 2, "message_saved", "message_save_failed", "content", "message_empty"],
  ["saveManualMemory", { content: "Text" }, 2, "memory_saved", "memory_save_failed", "content", "memory_empty"],
  ["saveManualFollowup", { reason: "Text" }, 2, "followup_saved", "followup_save_failed", "reason", "followup_empty"],
  ["saveContactInternalNotes", { internal_notes: "Text" }, 2, "notes_saved", "notes_save_failed", "internal_notes", "notes_empty"],
  ["updateManualMemory", { memory_id: "memory-1", content: "Text", type: "promise", importance: "high" }, 1, "knowledge_updated", "knowledge_update_failed", "content", "knowledge_update_invalid"],
];

test("authorization failures map to their own code and everything else keeps the given code", () => {
  const authorizationError = (code) => new WorkspaceAuthorizationError("x", code);
  assert.equal(manualSaveFailureCode(authorizationError("unauthenticated"), "f"), "auth_unconfirmed");
  assert.equal(manualSaveFailureCode(authorizationError("workspace_inactive"), "f"), "workspace_read_only");
  for (const error of [
    authorizationError("workspace_missing"),
    authorizationError("resource_forbidden"),
    new Error("Keine aktive User-Session gefunden."),
    null,
    undefined,
    "unauthenticated",
  ]) {
    assert.equal(manualSaveFailureCode(error, "f"), "f");
  }
});

test("saving without a confirmed sign-in stores nothing and works once after signing in", async () => {
  const { actions, reset, state } = await saveActionsFixture();

  for (const [name, fields, checks, success, failure, blankField, blankCode] of SAVE_CASES) {
    for (let failAtCheck = 1; failAtCheck <= checks; failAtCheck += 1) {
      for (const [code, expected] of [
        ["unauthenticated", "auth_unconfirmed"],
        ["workspace_inactive", "workspace_read_only"],
        ["workspace_missing", failure],
      ]) {
        reset({ failAtCheck, error: new WorkspaceAuthorizationError("x", code) });
        assert.deepEqual(
          await actions[name](null, form(fields)),
          { ok: false, code: expected },
          `${name}: ${code} at check ${failAtCheck}`,
        );
        assert.deepEqual(state.writes, [], `${name} must not store anything`);
      }
    }

    reset({ writeError: new Error("database") });
    assert.deepEqual(await actions[name](null, form(fields)), { ok: false, code: failure });

    reset();
    assert.deepEqual(
      await actions[name](null, form({ ...fields, [blankField]: " \n " })),
      { ok: false, code: blankCode },
    );
    assert.deepEqual(state.writes, [], `${name} must reject blank text`);

    reset();
    assert.deepEqual(await actions[name](null, form(fields)), { ok: true, code: success });
    assert.equal(state.writes.length, 1, `${name} stores exactly one entry`);
    if (name === "updateManualMemory") {
      assert.deepEqual(state.writes[0][1].values ?? state.writes[0][1], {
        content: "Text",
        importance: "high",
        type: "promise",
      });
    }
  }
});

test("all other callers still redirect to the login without a session", async () => {
  const { actions, reset, state } = await saveActionsFixture();
  const unauthenticated = new WorkspaceAuthorizationError(
    "Keine aktive User-Session gefunden.",
    "unauthenticated",
  );
  for (const run of [
    () => actions.saveSuggestedMemory({ contactId: "contact-1", content: "Text" }),
    () => actions.saveSuggestedFollowup({ contactId: "contact-1", reason: "Text" }),
    () => actions.saveInboundMessage(form({ content: "Text" })),
    () => actions.saveReplyDraft(form({ content: "Text" })),
    () => actions.markConversationDone(form({})),
    () => actions.setConversationPriority(form({ priority: "high" })),
    () => actions.createFan(form({})),
    () => actions.updateFan(form({})),
    () => actions.archiveFan(form({})),
  ]) {
    reset({ failAtCheck: 1, error: unauthenticated });
    await assert.rejects(
      run,
      (error) => error instanceof RedirectError && error.message === "/login",
    );
    assert.deepEqual(state.writes, []);
  }
});

test("the shared save helper is no public server action", async () => {
  const [helper, actions, contextActions] = await Promise.all([
    source("src/app/fans/manualSave.ts"),
    source("src/app/fans/actions.ts"),
    source("src/app/fans/[id]/contextActions.ts"),
  ]);
  assert.match(helper, /^import "server-only";/u);
  assert.doesNotMatch(helper, /^\s*"use server"/mu);
  for (const text of [actions, contextActions]) {
    assert.doesNotMatch(text, /export\s*\*|export\s*\{[^}]*runManualSave|export\s+(?:async\s+)?(?:function|const)\s+runManualSave/u);
  }
});

test("notes and knowledge edits use the save form and keep their values", async () => {
  const [saveForm, panel] = await Promise.all([
    source("src/app/fans/[id]/ManualSaveForm.tsx"),
    source("src/app/fans/[id]/FanContextPanel.tsx"),
  ]);
  const forms = panel.match(/<ManualSaveForm[\s\S]*?<\/ManualSaveForm>/gu);
  const notes = forms.find((text) => text.includes("save={saveContactInternalNotes}"));
  const edit = forms.find((text) => text.includes("save={updateManualMemory}"));

  requiresAll(
    notes,
    [/formClassName=\{styles\.notesForm\}/u, /buttonClassName=\{dashboardStyles\.primaryButton\}/u, /name="internal_notes"/u],
    "notes form",
  );
  assert.doesNotMatch(notes, /\slabel=/u, "the notes form is always open");
  requiresAll(
    edit,
    [/\skeepValues\s/u, /\slabel=\{locale === "en" \? "Edit" : "Bearbeiten"\}/u, /name="memory_id"/u],
    "knowledge edit form",
  );
  for (const text of forms.filter((text) => text !== edit)) {
    assert.doesNotMatch(text, /keepValues/u);
  }
  assert.doesNotMatch(panel, /action=\{(?:saveContactInternalNotes|updateManualMemory)\}/u);
  assert.match(saveForm, /ref=\{keepValues \? undefined : formRef\}/u);
  assert.equal(saveForm.match(/\.reset\(\)/gu).length, 1);
});

test("the contact knowledge intro says when knowledge reaches AI suggestions", async () => {
  const panel = await source("src/app/fans/[id]/FanContextPanel.tsx");
  const start = panel.indexOf("function ContactKnowledgeCard(");
  assert.notEqual(start, -1, "the contact knowledge card must remain implemented");
  const card = panel.slice(start, panel.indexOf("\nfunction ", start + 1));

  for (const text of [
    "Geprüfte Fakten, Vorlieben und Zusagen. In KI-Vorschläge fließen sie nur über eine Fan-Analyse oder mit Creator-Profil ein.",
    "Verified facts, preferences and commitments. They only inform AI suggestions through a fan analysis or with a creator profile.",
  ]) {
    assert.ok(card.includes(`"${text}"`), `Missing intro: ${text}`);
  }
  for (const oldText of [
    "die FanMind bei künftigen Vorschlägen berücksichtigen darf",
    "that may be used for future suggestions",
  ]) {
    assert.ok(!panel.includes(oldText), `Obsolete intro: ${oldText}`);
  }
});

test("an unconfirmed sign-in offers the login in a new tab", async () => {
  const saveForm = await source("src/app/fans/[id]/ManualSaveForm.tsx");
  requiresAll(
    saveForm,
    [
      /role="alert">[\s\S]*state\?\.code === "auth_unconfirmed" \? \(\s*<a\s[\s\S]*<\/a>[\s\S]*<\/p>/u,
      /href=\{localizedPath\("\/login", locale\)\}\s*rel="noopener"\s*target="_blank"/u,
      /"Sign in \(opens in a new tab\)"\s*: "Anmelden \(öffnet in neuem Tab\)"/u,
    ],
    "login link",
  );
  assert.equal(
    manualSaveNotice("auth_unconfirmed", "de"),
    "Deine Anmeldung konnte nicht bestätigt werden. Es wurde nichts gespeichert. Melde dich in einem neuen Tab an und speichere dann erneut.",
  );
  assert.match(manualSaveNotice("auth_unconfirmed", "en"), /Nothing was saved\..*new tab/u);
  assert.match(manualSaveNotice("workspace_read_only", "de"), /nur lesbar.*nichts gespeichert/u);
  assert.match(manualSaveNotice("workspace_read_only", "en"), /read-only.*Nothing was saved/u);
  assert.doesNotMatch(manualSaveNotice("workspace_read_only", "de"), /erneut/u);
  assert.doesNotMatch(manualSaveNotice("workspace_read_only", "en"), /again/u);
});

/** Runs formatNotice and isErrorNotice of a page. */
async function pageNotices(path, globals) {
  const page = await source(path);
  const start = page.indexOf("function formatNotice(");
  const end = page.indexOf("\nfunction ", page.indexOf("function isErrorNotice("));
  assert.ok(start !== -1 && end > start, path);
  return loadModule(
    `${page.slice(start, end)}\nexport { formatNotice, isErrorNotice };`,
    {},
    { isErrorNoticeCode, ...globals },
  );
}

test("every code of the contact page is readable text in both languages and errors are red", async () => {
  const [actions, contextActions, detail] = await Promise.all([
    source("src/app/fans/actions.ts"),
    source("src/app/fans/[id]/contextActions.ts"),
    source("src/app/fans/[id]/page.tsx"),
  ]);
  const { formatNotice, isErrorNotice } = await pageNotices(
    "src/app/fans/[id]/page.tsx",
    { manualSaveNotice },
  );
  // Codes that only the contact list shows.
  const listOnly = /^(?:fan_|contact_archived|contact_deleted|contact_delete_invalid|contact_delete_verification_failed)/u;
  const found = [
    ...actions.matchAll(/notice=([a-z_]+)/gu),
    ...actions.matchAll(/"(top_fan_(?:marked|removed))"/gu),
    ...contextActions.matchAll(
      /"((?:knowledge|followup|contact)_[a-z_]*(?:updated|deleted|completed|reopened|failed|invalid))"/gu,
    ),
  ].map((match) => match[1]);
  const codes = new Set(
    [...found, "done", "waiting", "open", "analysis_saved", "notes_saved", "notes_empty", "notes_save_failed"].filter(
      (code) => !listOnly.test(code),
    ),
  );
  const success = new Set([
    "top_fan_marked", "top_fan_removed", "reply_target_saved", "manual_sent_saved",
    "draft_saved", "priority_saved", "contacts_merged", "knowledge_updated",
    "knowledge_deleted", "followup_completed", "followup_reopened",
    "followup_deleted", "done", "waiting", "open", "analysis_saved", "notes_saved",
    "facebook_sync_completed", "instagram_sync_completed",
  ]);
  for (const code of [...success, "top_fan_unknown_contact", "top_fan_forbidden",
    "reply_target_storage_unavailable", "demo_external_actions_disabled",
    "contacts_merge_failed", "contacts_merge_not_allowed", "contacts_merge_retry_failed", "knowledge_update_failed", "knowledge_delete_failed",
    "knowledge_update_invalid", "knowledge_delete_invalid", "contact_delete_failed",
    "followup_status_invalid", "facebook_sync_failed", "instagram_sync_failed"]) {
    assert.ok(codes.has(code), `${code} must be covered`);
  }
  for (const code of codes) {
    const de = formatNotice(code, "de");
    const en = formatNotice(code, "en");
    assert.ok(de !== en && ![de, en].includes(code), `${code}: ${de} / ${en}`);
    assert.equal(isErrorNotice(code), !success.has(code), `color of ${code}`);
  }

  assert.match(
    detail,
    /isErrorNotice\(notice\) \? dashboardStyles\.error : styles\.safeNotice/u,
  );
});

test("the Facebook and Instagram sync report codes that are shown in both languages", async () => {
  const actions = await source("src/app/fans/actions.ts");
  const { formatNotice, isErrorNotice } = await pageNotices(
    "src/app/fans/[id]/page.tsx",
    { manualSaveNotice },
  );
  const counts = { inbound: "12", outbound: "0" };
  for (const [code, de, en, failed] of [
    [
      "facebook_sync_completed",
      "Facebook-Chat synchronisiert: 12 inbound, 0 outbound neu.",
      "Facebook chat synced: 12 new inbound, 0 new outbound.",
      false,
    ],
    [
      "facebook_sync_failed",
      "Facebook-Verlauf konnte nicht abgerufen werden. Prüfe Page Access Token und Messenger-Berechtigungen.",
      "Facebook history could not be retrieved. Check the page access token and Messenger permissions.",
      true,
    ],
    [
      "instagram_sync_completed",
      "Instagram-Chat synchronisiert: 12 inbound, 0 outbound neu.",
      "Instagram chat synced: 12 new inbound, 0 new outbound.",
      false,
    ],
    [
      "instagram_sync_failed",
      "Instagram-Verlauf konnte nicht abgerufen werden. Prüfe DM-Berechtigung und Professional-Konto.",
      "Instagram history could not be retrieved. Check the DM permission and professional account.",
      true,
    ],
  ]) {
    assert.equal(formatNotice(code, "de", counts), de);
    assert.equal(formatNotice(code, "en", counts), en);
    assert.equal(isErrorNotice(code), failed, code);
  }

  for (const invalid of ["", "-1", "1.5", "1e3", " 1", "01", "NaN", "zwei", "<b>1</b>", "9999999999", "٣"]) {
    for (const wrong of [
      { inbound: invalid, outbound: "1" },
      { inbound: "1", outbound: invalid },
    ]) {
      assert.equal(formatNotice("facebook_sync_completed", "de", wrong), "Facebook-Chat synchronisiert.", invalid);
      assert.equal(formatNotice("instagram_sync_completed", "en", wrong), "Instagram chat synced.", invalid);
    }
  }
  assert.equal(formatNotice("facebook_sync_completed", "en"), "Facebook chat synced.");

  // Each action runs for real: every outcome must lead to its own code.
  const loadActions = (result) => {
    const start = actions.indexOf("export async function syncFacebookChatForContact(");
    assert.notEqual(start, -1);
    const seen = [];
    const loaded = loadModule(
      actions.slice(start),
      {
        "@/app/channels/facebookWebhookActions": {
          syncFacebookMessengerHistory: async (input) => (seen.push(input), result),
        },
        "@/app/channels/instagramWebhookActions": {
          syncInstagramMessengerHistory: async (input) => (seen.push(input), result),
        },
      },
      {
        requireContactInActiveAuthorizedWorkspace: async () => ({ user: {}, workspace: {} }),
        areDemoConnectionsDisabled: () => false,
        revalidatePath: () => {},
        redirect: (target) => {
          throw new Error(target);
        },
      },
    );
    return { module: loaded, seen };
  };
  for (const [name, platform] of [
    ["syncFacebookChatForContact", "facebook"],
    ["syncInstagramChatForContact", "instagram"],
  ]) {
    for (const [result, target] of [
      [
        { ok: true, importedInbound: 3, importedOutbound: 14 },
        `/fans/c1?notice=${platform}_sync_completed&inbound=3&outbound=14`,
      ],
      [
        { ok: false, importedInbound: 0, importedOutbound: 0, error: "Bitte neu verbinden" },
        `/fans/c1?notice=${platform}_sync_failed`,
      ],
    ]) {
      const { module, seen } = loadActions(result);
      await assert.rejects(module[name]("c1"), { message: target });
      assert.equal(seen.length, 1);
      assert.equal(seen[0].contactId, "c1");
      assert.equal(seen[0].markInboundSeen, true);
    }
  }
});

test("the contact list reports contact deletion in both languages", async () => {
  const { formatNotice, isErrorNotice } = await pageNotices(
    "src/app/fans/page.tsx",
    { formatPlatformLabel: String, parseNoticePlatforms: () => [] },
  );
  assert.equal(formatNotice("contact_deleted", "de"), "Kontakt wurde gelöscht.");
  assert.equal(formatNotice("contact_deleted", "en"), "Contact was deleted.");
  assert.equal(formatNotice("contact_delete_invalid", "de"), "Kontakt wurde nicht erkannt.");
  assert.equal(formatNotice("contact_delete_invalid", "en"), "Contact could not be identified.");
  assert.match(formatNotice("contact_delete_verification_failed", "en"), /was deleted, but.*do not delete it again/u);
  assert.match(formatNotice("contact_delete_verification_failed", "de"), /Bitte nicht erneut löschen/u);
  for (const code of ["contact_delete_invalid", "contact_delete_verification_failed", "top_fan_forbidden", "top_fan_unknown_contact", "fan_update_failed"]) {
    assert.equal(isErrorNotice(code), true, code);
  }
  for (const code of ["contact_deleted", "contact_archived", "fan_created", "contacts_merged"]) {
    assert.equal(isErrorNotice(code), false, code);
  }
  assert.doesNotMatch(formatNotice("knowledge_delete_invalid", "de"), /gespeichert/u);
});

test("AI uses the authorized contact, bounded structured output and human-controlled saves", async () => {
  const [route, client] = await Promise.all([
    source("src/app/api/ai/reply-suggestions/route.ts"),
    source("src/app/fans/[id]/AiReplySuggestions.tsx"),
  ]);

  requiresAll(
    route,
    [
      /requireContactInActiveAuthorizedWorkspace\(/u,
      /readBoundedJsonRequest\(/u,
      /consumeSharedRateLimit\(/u,
      /store: false/u,
      /type: "json_schema"/u,
      /Mensch prüft und sendet final selbst/u,
    ],
    "AI server boundary",
  );
  assert.doesNotMatch(
    route,
    /payload\.workspaceId|payload\.workspace_id/u,
    "the browser must not select an AI workspace",
  );
  requiresAll(
    client,
    [
      /fetch\("\/api\/ai\/reply-suggestions"/u,
      /saveSuggestedMemory\(/u,
      /saveSuggestedFollowup\(/u,
      /navigator\.clipboard\.writeText/u,
    ],
    "human-controlled AI journey",
  );
});

test("completed follow-ups remain visible as a canonical CRM transition", async () => {
  const [statusForm, contextActions] = await Promise.all([
    source("src/app/followups/FollowupStatusForm.tsx"),
    source("src/app/fans/[id]/contextActions.ts"),
  ]);

  requiresAll(
    statusForm,
    [/followup\.status === "completed" \|\| followup\.status === "done"/u, /value=\{nextStatus\}/u],
    "follow-up status UI",
  );
  requiresAll(
    contextActions,
    [
      /values: \{ status: nextStatus \}/u,
      /workspace_id/u,
      /contact_id/u,
      /revalidatePath\("\/followups"\)/u,
    ],
    "follow-up status mutation",
  );
});

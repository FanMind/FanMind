import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import * as contactDeletionScope from "../src/lib/contactDeletionScope.mjs";

function loadModule(path, modules = {}) {
  const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: path,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, { exports, URLSearchParams, require(id) {
    assert.ok(Object.hasOwn(modules, id), "Unexpected import " + id);
    return modules[id];
  } });
  return exports;
}

const error = { message: "synthetic-private-diagnostic" };
const contact = { id: "fan-a", display_name: "Fixture A" };
const followup = { contact_id: contact.id, status: "open", reason: "Fixture task" };
const message = { id: "msg-b", contact_id: "fan-b", content: "Fixture message", source_platform: "instagram" };

async function render(lang, { contacts = { contacts: [] }, tasks = { followups: [] }, messages = { messages: [] } } = {}) {
  const { default: page } = loadModule("src/app/dashboard/page.tsx", {
    "react/jsx-runtime": jsx, "next/link": { default: "a" }, "next/navigation": {},
    "next/cache": {}, "@/components/FirstSteps": {}, "@/lib/firstSteps": loadModule("src/lib/firstSteps.ts", { "@/lib/manualEntry.mjs": {} }),
    "@/components/AnalysisDisabledNotice": { AnalysisDisabledNotice: () => null },
    "./dashboard.module.css": { default: {} },
    "../settings/accountMetadata": {},
    "@/components/WorkspaceShell": { WorkspaceShell: ({ children }) => children },
    "@/components/FanMindFunctionIcon": { FanMindFunctionIcon: () => null },
    "@/components/PlatformLogo": { PlatformLogo: () => null, getPlatformLogoLabel: () => "Fixture" },
    "@/lib/supabase/server": {
      getSupabaseServerUser: () => ({ data: { user: {} } }),
      getWorkspaceContacts: () => contacts, getWorkspaceOpenFollowups: () => tasks,
      getWorkspaceUnseenInboundMessages: () => messages,
      getWorkspaceAnalysisDisabledNotice: () => false,
    },
    "@/lib/workspaceAuthorization": { getUserAuthorizedWorkspaceDashboard: () => ({ workspace: { id: "fixture", member_safe_projection: true } }) },
    "@/lib/preActivation": { getPreActivationRedirect: () => null },
    "@/lib/dashboardFeatures": { getWorkspacePlanStatus: () => "Aktiv" },
    "@/lib/workspaceLocale": { resolveWorkspaceLocale: ({ lang }) => lang },
    "@/lib/workspaceNavigation": { getWorkspaceNavigation: () => ({}) },
    "@/lib/workspaceCopy": loadModule("src/lib/workspaceCopy.ts"),
    "@/lib/workspaceKpiStats": { getWorkspaceKpiStatsFromContacts: () => ({}), getWorkspaceFollowupKpis: () => null },
    "@/lib/fanIdentity": loadModule("src/lib/fanIdentity.ts", { "@/lib/contactDeletionScope.mjs": contactDeletionScope }),
    "@/lib/sourceContext": { getMessageSourceContext: () => ({ contextKey: "all", contextLabel: "Chat" }) },
    "@/lib/admin": { isPlatformAdminEmail: () => false },
    "@/lib/adminCrmAccessPolicy.mjs": {}, "@/lib/publicDailyPlanPolicy.mjs": {},
  });
  return renderToStaticMarkup(await page({ searchParams: Promise.resolve({ lang }) }));
}

for (const lang of ["de", "en"]) {
  const empty = lang === "de" ? "Keine offenen Nachrichten oder Aufgaben." : "No open messages or tasks.";
  const notices = lang === "de" ? ["Kontakte konnten nicht geladen werden.", "Follow-ups konnten nicht geladen werden.", "Neue Nachrichten konnten nicht geladen werden."]
    : ["Contacts could not be loaded.", "Follow-ups could not be loaded.", "New messages could not be loaded."];
  test(lang + " loaded empty", async () => {
    const html = await render(lang);
    assert.ok(html.includes(empty));
    assert.ok(html.includes('href="/fans#fans-list"'));
  });
  test(lang + " failed loads", async () => {
    const html = await render(lang, { contacts: { error }, tasks: { error }, messages: { error } });
    assert.ok(notices.every(notice => html.includes(notice)));
    assert.ok(!html.includes(error.message) && !html.includes(empty));
  });
  for (const [index, failure] of ["contacts", "tasks", "messages"].entries()) {
    test(lang + " partial failure: " + failure, async () => {
      const html = await render(lang, { contacts: { contacts: [contact] }, tasks: { followups: [followup] }, messages: { messages: [message] }, [failure]: { error } });
      assert.ok(html.includes(notices[index]));
      assert.ok(!html.includes(error.message) && !html.includes(empty));
      if (failure !== "tasks") assert.ok(html.includes("Fixture task") && html.includes('href="/fans/fan-a"'));
      if (failure !== "messages") assert.ok(html.includes("Fixture message") && html.includes('href="/fans/fan-b?seen_message=msg-b&amp;from=dashboard&amp;channel=instagram"'));
    });
  }
}

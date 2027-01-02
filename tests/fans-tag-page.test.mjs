import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);

function loadPage(bindings) {
  const source = readFileSync("src/app/fans/page.tsx", "utf8");
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const exports = {};
  runInNewContext(code, { exports, URLSearchParams, require(name) {
    if (name === "react/jsx-runtime") return require(name);
    if (name.endsWith(".css")) return { default: {} };
    if (name === "./filtering.mjs") return require("../src/app/fans/filtering.mjs");
    return bindings[name] ?? {};
  } });
  return exports.default;
}

function* elements(node) {
  if (Array.isArray(node)) {
    for (const child of node) yield* elements(child);
  } else if (node?.props) {
    yield node;
    yield* elements(node.props.children);
  }
}

test("FansPage applies tag, text and channel within the authorized member workspace", async () => {
  const workspace = { id: "allowed", role: "member", name: "Demo" };
  const user = { id: "member", email: "member@example.test" };
  const contacts = [
    ["exact", "Anna", " VIP ", "instagram", "active"],
    ["substring", "Anna", "VIP-plus", "instagram", "active"],
    ["channel", "Anna", "vip", "facebook", "active"],
    ["text", "Bert", "vip", "instagram", "active"],
    ["archived", "Anna", "Archived only", "instagram", " archived "],
  ].map(([id, display_name, tag, source_platform, status]) => ({
    id, display_name, tags: [tag], source_platform, status,
  }));
  const reads = [];
  const kpiReads = [];
  const empty = async () => ({});
  const page = loadPage({
    "@/lib/workspaceAuthorization": { getUserAuthorizedWorkspaceDashboard: async (actor) => {
      assert.equal(actor, user);
      return { workspace };
    } },
    "@/lib/supabase/server": {
      getSupabaseServerUser: async () => ({ data: { user } }),
      getWorkspaceContacts: async (id) => { reads.push(id); return { contacts }; },
      getWorkspaceOpenFollowups: empty,
      getWorkspaceConversationMessages: empty, getWorkspaceUnseenInboundMessages: empty,
    },
    "@/lib/workspaceLocale": { resolveWorkspaceLocale: async () => "en" },
    "@/components/FirstSteps": { FirstStepsCard: () => null },
    "@/lib/firstSteps": { mayShowFirstSteps: () => false },
    "@/lib/preActivation": { getPreActivationRedirect: () => null },
    "@/lib/workspaceNavigation": { getWorkspaceNavigationForUser: () => ({}) },
    "@/lib/workspaceCopy": { wt: (_, label) => label },
    "@/lib/workspaceKpiStats": {
      getWorkspaceKpiStatsFromContacts: () => ({ totalFans: 4 }),
      getWorkspaceFollowupKpis: async (id) => { kpiReads.push(id); return { openFollowupCount: 1, followupCompletionRate: null }; },
    },
    "@/lib/fanIdentity": { getFanGroupKey: (contact) => contact.id, indexContacts: () => new Map() },
    "@/lib/contactDeletionScope.mjs": { pickPrimaryContact: (contacts) => contacts[0] },
    "@/lib/contactPlatform": { PLATFORM_OPTIONS: [], normalizePlatform: (v) => v, formatPlatformLabel: (v) => v },
  });
  const root = await page({ searchParams: Promise.resolve({
    workspace: "foreign", tag: " ViP ", channel: "instagram", q: "Ann", lang: "en",
  }) });
  const view = root.props.children;
  const shell = view.type(view.props);
  const children = [...elements(shell)];
  const table = children.find((child) => child.type?.name === "FansTable");
  assert.deepEqual(Array.from(table.props.fanGroups, (group) => group.key), ["exact"]);
  assert.equal(table.props.readOnly, true);
  assert.deepEqual(reads, ["allowed"]);
  assert.deepEqual(kpiReads, ["allowed"]);
  assert.equal(shell.props.header.hiddenSearchParams.tag, "ViP");
  const filter = children.find((child) => child.type?.name === "TagFilter");
  const controls = [...elements(filter.type(filter.props))];
  assert.deepEqual(controls.filter((x) => x.type === "option").map((x) => x.props.value), ["", "VIP", "VIP-plus"]);
  assert.equal(controls.find((x) => x.type === "select").props.defaultValue, "VIP");
  assert.deepEqual(controls.filter((x) => x.props.href).map((x) => x.props.href), [
    "/fans?channel=instagram&q=Ann&lang=en#fans-list", "/fans?lang=en#fans-list",
  ]);
});

test("the Fans list opens the entry with the data after a merge, not the newer channel entry", async () => {
  const contacts = [
    { id: "channel", created_at: "2026-12-02T00:00:00Z", source_platform: "facebook",
      internal_notes: "[Kanaleintrag] Aus dem Zusammenführen in Kontakt target." },
    { id: "target", created_at: "2026-12-01T00:00:00Z", source_platform: "instagram",
      internal_notes: "Kontakt source (Anna) wurde in diesen Kontakt zusammengeführt." },
  ].map((row) => ({ ...row, display_name: "Anna", handle: "@anna", status: "new", tags: [] }));
  const user = { id: "owner", email: "owner@example.test" };
  const empty = async () => ({});
  const page = loadPage({
    "@/lib/workspaceAuthorization": { getUserAuthorizedWorkspaceDashboard: async () => ({ workspace: { id: "allowed", role: "owner", name: "Demo" } }) },
    "@/lib/supabase/server": {
      getSupabaseServerUser: async () => ({ data: { user } }),
      getWorkspaceContacts: async () => ({ contacts }),
      getWorkspaceOpenFollowups: empty, isContactMergeAvailable: async () => false,
      getWorkspaceConversationMessages: empty, getWorkspaceUnseenInboundMessages: empty,
    },
    "@/lib/workspaceLocale": { resolveWorkspaceLocale: async () => "de" },
    "@/components/FirstSteps": { FirstStepsCard: () => null },
    "@/lib/firstSteps": { mayShowFirstSteps: () => false },
    "@/lib/preActivation": { getPreActivationRedirect: () => null },
    "@/lib/workspaceNavigation": { getWorkspaceNavigationForUser: () => ({}) },
    "@/lib/workspaceCopy": { wt: (_, label) => label },
    "@/lib/workspaceKpiStats": { getWorkspaceKpiStatsFromContacts: () => ({ totalFans: 1 }), getWorkspaceFollowupKpis: empty },
    "@/lib/fanIdentity": { getFanGroupKey: () => "anna", indexContacts: () => new Map() },
    "@/lib/contactDeletionScope.mjs": await import("../src/lib/contactDeletionScope.mjs"),
    "@/lib/contactPlatform": { PLATFORM_OPTIONS: [], normalizePlatform: (v) => v, formatPlatformLabel: (v) => v },
  });
  const root = await page({ searchParams: Promise.resolve({}) });
  const view = root.props.children;
  const table = [...elements(view.type(view.props).props.children)].find((child) => child.type?.name === "FansTable");
  assert.equal(table.props.fanGroups[0].primaryContact.id, "target");
});

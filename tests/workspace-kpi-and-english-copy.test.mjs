import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");

/** Runs a TypeScript module with stubs instead of its imports. */
function run(code, imports = {}) {
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, (name) => {
    if (name === "react/jsx-runtime") return require(name);
    return imports[name] ?? { default: new Proxy({}, { get: (_, key) => String(key) }) };
  });
  return exports;
}

const functionSource = (source, name) => {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, name);
  return source.slice(start, source.indexOf("\n}\n", start) + 3);
};

const pagesWithStrip = [
  "channels",
  "dashboard",
  "fans",
  "followups",
  "inbox",
  "onboarding",
  "reach",
  "reactivation",
  "settings/ai-usage",
  "top-fans",
];

test("both follow-up cards come from one count of the given workspace", async () => {
  const rows = [
    ["own", "open"],
    ["own", "completed"],
    ["own", "done"],
    ...Array.from({ length: 9 }, () => ["foreign", "completed"]),
    ...Array.from({ length: 4 }, () => ["foreign", "open"]),
  ];
  const reads = [];
  let error = null;
  const { getWorkspaceFollowupKpis } = run(await read("src/lib/workspaceKpiStats.ts"), {
    "@/lib/supabase/server": {
      getFollowupCompletionCounts: async (id) => {
        reads.push(id);
        const count = (...statuses) =>
          rows.filter(([owner, status]) => owner === id && statuses.includes(status)).length;
        return error
          ? { open: 5, completed: 5, error }
          : { open: count("open"), completed: count("completed", "done"), error: null };
      },
    },
  });

  const own = await getWorkspaceFollowupKpis("own");
  assert.equal(own.openFollowupCount, 1);
  assert.equal(own.followupCompletionRate.percentage, 67);
  assert.equal((await getWorkspaceFollowupKpis("foreign")).followupCompletionRate.percentage, 69);
  assert.equal((await getWorkspaceFollowupKpis("empty")).followupCompletionRate, null);
  assert.deepEqual(reads, ["own", "foreign", "empty"], "one count per page");

  error = new Error("offline");
  assert.deepEqual(await getWorkspaceFollowupKpis("own"), {
    openFollowupCount: 0,
    followupCompletionRate: null,
  });
});

test("every page with the KPI strip passes on that shared rate", async () => {
  for (const page of pagesWithStrip) {
    const source = await read(`src/app/${page}/page.tsx`);
    assert.match(source, /getWorkspaceFollowupKpis\(workspace\.id\)/u, page);
    assert.match(source, /<WorkspaceShell[\s\S]*?followupCompletionRate=\{/u, page);
    assert.doesNotMatch(source, /getOpenFollowupCount|getFollowupCompletionCounts/u, page);
  }
});

test("KPI texts are never cut and the badge has its own place", async () => {
  const css = await read("src/app/dashboard/dashboard.module.css");
  const rules = [...css.matchAll(/(\.kpi(?:Label|Value|ValueText|Meta|TextBlock)) \{([^}]*)\}/gu)];
  assert.ok(rules.length >= 5);
  for (const [, selector, body] of rules) {
    assert.doesNotMatch(body, /overflow: hidden|text-overflow|nowrap|line-clamp/u, selector);
  }
  assert.match(
    css,
    /\n\.dashboardScrollArea \{[^}]*grid-template-columns: minmax\(0, 1fr\);/u,
    "a wide table must not push the cards off the screen",
  );
  assert.match(css, /\n\.kpiCardComingSoon \{\n {2}padding-bottom: 30px;/u);
  assert.match(
    css,
    /@media \(max-width: 479px\) \{\n {2}\.kpiGrid \{\n {4}grid-template-columns: minmax\(0, 1fr\);/u,
  );
});

test("the saved views heading may wrap without moving the rows below", async () => {
  const css = await read("src/components/WorkspaceSidebar.module.css");
  const [, open] = css.match(/\n\.navSectionLabel \{([^}]*)\}/u);
  assert.match(open, /\n {2}height: 22px;/u);
  assert.doesNotMatch(open, /nowrap|overflow: hidden/u);
  assert.match(css, /\.sidebarCollapsed \.navSectionLabel \{[^}]*white-space: nowrap;/u);
});

test("the contact tabs give the longer label more room on phones", async () => {
  const css = await read("src/app/fans/[id]/fan-detail.module.css");
  assert.match(
    css,
    /\.contextTabs \{\n {4}grid-template-columns: auto auto;\n {2}\}\n\n {2}\.contextTab,\n {2}\.contextTabActive \{[^}]*white-space: normal;/u,
  );
});

test("the confirmation of a deleted profile stays without the profile", async () => {
  const source = await read("src/app/fans/[id]/FanAnalysisReport.tsx");
  const report = {
    report_json: {},
    summary: "Altes Profil",
    source_message_count: 4,
    source_from_at: null,
    source_to_at: null,
    confidence_score: null,
    review_status: null,
    generated_at: null,
  };
  const render = (analysis, deletion, initialReport) => {
    // React may render more than once, the states stay the same.
    let call = 0;
    const { FanAnalysisReport } = run(source, {
      react: { ...React, useActionState: () => [[analysis, deletion][call++ % 2], "", false], useEffect() {} },
      "next/navigation": { useRouter: () => ({ refresh() {} }) },
    });
    return renderToStaticMarkup(
      React.createElement(FanAnalysisReport, { contactId: "c", generationEnabled: true, initialReport }),
    );
  };
  const none = { ok: false, message: "" };
  const analysed = { ok: true, message: "Analyse gespeichert.", report };
  const deleted = { ok: true, message: "Profil geloescht." };

  const after = render(analysed, deleted, null);
  assert.match(after, /<div aria-live="polite"><p class="safeNotice">Profil geloescht\.<\/p><\/div>/u);
  assert.doesNotMatch(after, /Altes Profil|Analyse gespeichert/u);
  assert.match(
    render(none, { ok: false, message: "Nicht moeglich." }, null),
    /<p class="error">Nicht moeglich\.<\/p>/u,
  );
  // A newer profile replaces the confirmation.
  assert.doesNotMatch(render(analysed, deleted, report), /Profil geloescht/u);
});

test("changing the contact tab keeps the language and drops only the shown notice", async () => {
  const panel = await read("src/app/fans/[id]/FanContextPanel.tsx");
  const { searchWithoutNotice } = run(
    `export ${functionSource(panel, "searchWithoutNotice")}`,
  );
  assert.equal(searchWithoutNotice("?lang=en"), "?lang=en");
  assert.equal(
    searchWithoutNotice("?lang=en&notice=facebook_sync_completed&inbound=1&outbound=2&channel=email"),
    "?lang=en&channel=email",
  );
  assert.equal(searchWithoutNotice("?notice=done"), "");
  assert.equal(searchWithoutNotice(""), "");
  assert.match(panel, /`\$\{pathname\}\$\{searchWithoutNotice\(search\)\}\$\{anchor\}`/u);
});

test("top fan changes return to an internal page with a notice the server can read", async () => {
  const actions = await read("src/app/fans/actions.ts");
  class Redirect extends Error {}
  const targetOf = async (returnTo, isTopFan = "true", error = null) => {
    const names = ["sanitizeFanReturnTo", "withQuery", "formValue"];
    const { updateTopFanMark } = run(
      `const { redirect, revalidatePath, requireContactInActiveAuthorizedWorkspace, updateContactTopFanMarkServer, freshAddress } = require("stubs");
      ${names.map((name) => functionSource(actions, name)).join("\n")}
      export async ${functionSource(actions, "updateTopFanMark")}`,
      {
        stubs: {
          redirect: (target) => {
            throw new Redirect(target);
          },
          revalidatePath() {},
          // The marker on the address is covered by tests/address-notices.test.mjs.
          freshAddress: (href) => href,
          requireContactInActiveAuthorizedWorkspace: async () => ({
            workspace: { id: "w" },
            contact: { workspace_id: "w" },
          }),
          updateContactTopFanMarkServer: async () => ({ error }),
        },
      },
    );
    const form = new FormData();
    form.set("contact_id", "c1");
    form.set("is_top_fan", isTopFan);
    form.set("return_to", returnTo);
    try {
      await updateTopFanMark(form);
    } catch (thrown) {
      if (thrown instanceof Redirect) return thrown.message;
      throw thrown;
    }
  };

  assert.equal(
    await targetOf("/top-fans?lang=en#top-fans-list", "false"),
    "/top-fans?lang=en&notice=top_fan_removed#top-fans-list",
  );
  assert.equal(
    await targetOf("/fans#fans-list", "true", new Error("x")),
    "/fans?notice=top_fan_save_failed#fans-list",
  );
  assert.equal(await targetOf("/fans/c1"), "/fans/c1?notice=top_fan_marked");
  for (const outside of ["https://example.test/fans", "//example.test", "/top-fansx", "/fans/../admin", "/fans/c1/../../admin", "/admin"]) {
    assert.equal(await targetOf(outside), "/fans?notice=top_fan_marked", outside);
  }

  const list = await read("src/app/top-fans/page.tsx");
  for (const code of ["marked", "removed", "save_failed", "forbidden", "unknown_contact"]) {
    assert.match(list, new RegExp(`\\["top_fan_${code}", "[^"]+"\\]`, "u"), code);
  }
  assert.match(list, /isErrorNoticeCode\(notice\) \? dashboardStyles\.error : styles\.successNotice/u);
});

const copy = run(await read("src/lib/workspaceCopy.ts"));

test("every text of the workspace views has an English version", async () => {
  // Words that are the same in both languages or used as a name.
  const same = new Set(["Dashboard", "Fans", "Navigation", "Follow-ups", "Inbox", "Workspace", "Name", "Status", "Owner", "Tag", "Tags", "Social Media", "Creator Studio"]);
  const files = ["src/components"];
  for (const page of ["dashboard", "fans", "followups", "inbox", "top-fans", "settings/ai-usage"]) {
    files.push(`src/app/${page}`);
  }
  const missing = new Set();
  let checked = 0;
  for (const directory of files) {
    const entries = await readdir(new URL(`../${directory}/`, import.meta.url), {
      recursive: true,
      withFileTypes: true,
    });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".tsx")) continue;
      const source = (await readFile(`${entry.parentPath}/${entry.name}`, "utf8")).replace(/\r\n/gu, "\n");
      for (const [, text] of source.matchAll(/\bwt\(\s*locale,\s*"((?:[^"\\]|\\.)*)"/gu)) {
        checked += 1;
        if (copy.wt("en", text) === text && !same.has(text)) missing.add(text);
      }
    }
  }
  assert.ok(checked > 200);
  assert.deepEqual([...missing], []);
});

test("labels and server messages are translated, stored text is not", () => {
  assert.equal(copy.wt("en", "Sidebar einklappen"), "Collapse sidebar");
  assert.equal(copy.wt("en", "Hauptnavigation"), "Main navigation");
  assert.equal(copy.wt("de", "Sidebar einklappen"), "Sidebar einklappen");
  assert.equal(copy.wtSourceLabel("en", "Kampagne: Neu im Shop"), "Campaign: Neu im Shop");
  assert.equal(copy.wtSourceLabel("de", "Kampagne: Neu im Shop"), "Kampagne: Neu im Shop");
  const known = "Bitte melde dich erneut an.";
  const fallback = "Speichern nicht möglich.";
  assert.equal(copy.wtError("en", known, fallback), "Please log in again.");
  assert.equal(copy.wtError("en", "Unbekannte Meldung", fallback), "Could not save.");
  assert.equal(copy.wtError("de", "Unbekannte Meldung", fallback), "Unbekannte Meldung");
});

test("the creator profile asks for examples, not for real messages", async () => {
  const settings = await read("src/app/settings/ai-usage/CreatorSettings.tsx");
  assert.match(settings, /"Beispielnachrichten – so schreiben", "Example messages – write like this"/u);
  const route = await read("src/app/api/creators/route.ts");
  assert.match(route, /Für die Freigabe sind drei Beispielnachrichten nötig\./u);
  for (const source of [settings, route]) {
    assert.doesNotMatch(source, /[Ee]chte Beispielnachrichten|Real message examples/u);
  }
});

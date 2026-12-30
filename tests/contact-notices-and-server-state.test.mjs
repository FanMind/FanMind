import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { manualSaveNotice } from "../src/lib/manualEntry.mjs";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const source = async (file) =>
  (await readFile(new URL(`../src/app/fans/[id]/${file}.tsx`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");

/** Keeps the state of one component between renders, like a mounted page does. */
async function mount(file, name, imports = {}) {
  const { outputText } = ts.transpileModule(await source(file), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const slots = [];
  const actions = [];
  let index = 0;
  let actionIndex = 0;
  let effects = [];
  let seen = [];
  let changed = false;
  let active = true;
  const slot = (initial) => {
    const at = index++;
    if (!(at in slots)) slots[at] = typeof initial === "function" ? initial() : initial;
    return [slots[at], (value) => {
      if (Object.is(slots[at], value)) return;
      slots[at] = value;
      changed = true;
    }, at];
  };
  const react = {
    ...React,
    useState: (initial) => slot(initial).slice(0, 2),
    useRef: (initial) => slot(() => ({ current: initial }))[0],
    useContext: () => active,
    useEffect: (run, deps) => {
      const [previous, , at] = slot(null);
      if (!previous || deps.some((dep, position) => !Object.is(dep, previous[position]))) effects.push(run);
      seen.push([at, deps]);
    },
    useActionState: (action, initial) => {
      const at = actionIndex++;
      actions[at] ??= { state: initial, pending: false };
      actions[at].run = action;
      return [actions[at].state, () => {}, actions[at].pending];
    },
  };
  const exports = {};
  const window = new EventTarget();
  new Function("exports", "require", "window", outputText)(exports, (request) => {
    if (request === "react") return react;
    if (request === "react/jsx-runtime") return require(request);
    return imports[request] ?? { default: new Proxy({}, { get: (_, key) => String(key) }) };
  }, window);
  const render = (props) => {
    let html;
    let rounds = 0;
    do {
      changed = false;
      index = 0;
      actionIndex = 0;
      effects = [];
      seen = [];
      html = renderToStaticMarkup(React.createElement(exports[name], props));
      assert.ok((rounds += 1) < 10, "endless render");
      if (!changed) {
        for (const [at, deps] of seen) slots[at] = deps;
        for (const effect of effects) effect();
      }
    } while (changed);
    return html;
  };
  return { render, actions, window, setActive: (value) => { active = value; } };
}

const reportWith = (summary) => ({
  report_json: { kurzprofil: summary },
  summary,
  source_message_count: 4,
  source_from_at: "2026-08-10T08:00:00Z",
  source_to_at: "2026-08-10T09:00:00Z",
  confidence_score: 50,
  review_status: "unreviewed",
  generated_at: "2026-08-10T10:00:00Z",
});

async function mountReport() {
  let refreshed = 0;
  const router = { refresh: () => { refreshed += 1; } };
  const page = await mount("FanAnalysisReport", "FanAnalysisReport", { "next/navigation": { useRouter: () => router } });
  const render = (initialReport, serverSnapshot, active = true) =>
    page.render({ contactId: "c", generationEnabled: true, initialReport, serverSnapshot, active });
  const analysed = (summary) => { page.actions[0].state = { ok: true, message: "Übersicht gespeichert.", report: reportWith(summary) }; };
  const deleted = () => { page.actions[1].state = { ok: true, message: "Profil gelöscht." }; };
  return { ...page, render, analysed, deleted, refreshed: () => refreshed };
}

test("a created overview never disappears before the server has answered", async () => {
  const page = await mountReport();
  const first = {};
  assert.match(page.render(null, first), /Noch keine Kommunikationsübersicht/u);
  page.analysed("Neu hier");
  assert.match(page.render(null, first), /Neu hier/u);
  assert.match(page.render(null, first), /Übersicht gespeichert\./u);
  assert.equal(page.refreshed(), 1);
  assert.match(page.render(reportWith("Neu hier"), {}), /Neu hier/u);
  page.analysed("Zweite");
  assert.match(page.render(reportWith("Neu hier"), first), /Zweite/u);
  assert.equal(page.refreshed(), 2, "every new overview asks the server again");
});

test("a newer server state wins: deleted or renewed in another window", async () => {
  const page = await mountReport();
  const first = {};
  page.render(null, first);
  page.analysed("Neu hier");
  page.render(null, first);
  page.render(reportWith("Neu hier"), {});
  const renewed = page.render(reportWith("Aus dem anderen Fenster"), {});
  assert.match(renewed, /Aus dem anderen Fenster/u);
  assert.doesNotMatch(renewed, /Neu hier/u);
  const gone = page.render(null, {});
  assert.match(gone, /Noch keine Kommunikationsübersicht/u);
  assert.doesNotMatch(gone, /Neu hier|Übersicht gespeichert\./u);

  // The same report is null before and after: only the new answer tells it.
  const other = await mountReport();
  other.render(null, first);
  other.analysed("Neu hier");
  other.render(null, first);
  assert.doesNotMatch(other.render(null, {}), /Neu hier|Übersicht gespeichert\./u);
});

test("the deletion is confirmed until the tab changes or a new overview exists", async () => {
  const page = await mountReport();
  const first = {};
  const report = reportWith("Alt");
  page.render(report, first);
  page.deleted();
  const now = page.render(report, first);
  assert.match(now, /Profil gelöscht\./u);
  assert.doesNotMatch(now, /Kurzfassung/u, "the old report must not flash");
  assert.match(page.render(null, {}), /Profil gelöscht\./u);
  assert.match(page.render(null, {}), /Profil gelöscht\./u);
  page.analysed("Neu");
  const last = {};
  assert.doesNotMatch(page.render(reportWith("Neu"), last), /Profil gelöscht\./u);
  assert.match(page.render(reportWith("Neu"), last), /Übersicht gespeichert\./u);
  page.deleted();
  assert.doesNotMatch(page.render(reportWith("Neu"), last), /Übersicht gespeichert\./u);
  page.render(null, first, false);
  assert.doesNotMatch(page.render(null, first), /Profil gelöscht\./u);
});

test("success messages of the overview end with the tab, late ones wait, errors stay", async () => {
  const page = await mountReport();
  const first = {};
  page.render(null, first);
  page.analysed("Neu");
  assert.match(page.render(null, first), /Übersicht gespeichert\./u);
  page.render(null, first, false);
  assert.doesNotMatch(page.render(null, first), /Übersicht gespeichert\./u);

  page.actions[0].pending = true;
  page.render(null, first, false);
  page.actions[0].pending = false;
  page.analysed("Spät");
  page.render(null, first, false);
  assert.match(page.render(null, first), /Übersicht gespeichert\./u);
  page.render(null, first, false);
  assert.doesNotMatch(page.render(null, first), /Übersicht gespeichert\./u);

  page.actions[0].state = { ok: false, message: "Dienst nicht erreichbar." };
  page.render(null, first);
  page.render(null, first, false);
  assert.match(page.render(null, first), /Dienst nicht erreichbar\./u);
});

const mountForm = async () => {
  const page = await mount("ManualSaveForm", "ManualSaveForm", {
    "next/navigation": { unstable_rethrow() {} },
    "@/lib/manualEntry.mjs": { manualSaveNotice },
    "@/lib/fanmindCopy": { localizedPath: (path) => path },
  });
  const props = { contactId: "c", locale: "de", submitLabel: "Speichern", children: null };
  return { ...page, show: (extra = {}) => page.render({ ...props, save: async () => ({ ok: true, code: "notes_saved" }), ...extra }) };
};

test("a saved message ends with the tab, a late one waits, an error stays", async () => {
  const page = await mountForm();
  const saved = /<div role="status"><p class="safeNotice"><strong>Gespeichert: Notizen wurden aktualisiert\./u;
  page.show();
  page.actions[0].state = { ok: true, code: "notes_saved" };
  assert.match(page.show(), saved);
  page.setActive(false);
  page.show();
  page.setActive(true);
  assert.doesNotMatch(page.show(), /Gespeichert/u);

  page.setActive(false);
  page.actions[0].pending = true;
  page.show();
  page.actions[0].pending = false;
  page.actions[0].state = { ok: true, code: "notes_saved" };
  page.show();
  page.setActive(true);
  assert.match(page.show(), saved);

  page.actions[0].state = { ok: false, code: "notes_save_failed" };
  page.show();
  page.setActive(false);
  page.show();
  page.setActive(true);
  assert.match(page.show(), /role="alert"><strong>Notizen konnten nicht gespeichert werden/u);
});

test("a saved message ends with the window, a late one waits, an error stays", async () => {
  const page = await mountForm();
  const saved = /<div role="status"><p class="safeNotice"><strong>Gespeichert: Notizen wurden aktualisiert\./u;
  const leave = () => page.window.dispatchEvent(new Event("blur"));
  page.show();
  page.actions[0].state = { ok: true, code: "notes_saved" };
  assert.match(page.show(), saved);
  leave();
  assert.doesNotMatch(page.show(), /Gespeichert/u);

  page.actions[0].pending = true;
  page.show();
  leave();
  page.actions[0].pending = false;
  page.actions[0].state = { ok: true, code: "notes_saved" };
  assert.match(page.show(), saved);

  page.actions[0].state = { ok: false, code: "auth_unconfirmed" };
  page.show();
  leave();
  assert.match(page.show(), /role="alert"><strong>Deine Anmeldung konnte nicht bestätigt werden/u);
});

test("new text ends a saved message, also in another form of the same tab", async () => {
  const form = await source("ManualSaveForm");
  assert.match(form, /if \(!showSuccess\) return;\n {4}const wrapper = wrapperRef\.current;\n {4}const area = wrapper\?\.closest\('\[role="tabpanel"\]'\) \?\? wrapper;/u);
  assert.match(form, /const finish = \(\) => setDoneState\(state\);\n {4}area\?\.addEventListener\("input", finish\);/u);
  const report = await source("FanAnalysisReport");
  assert.match(report, /onInput=\{\(\) => setDoneAnalysis\(state\)\}/u);
  const panel = await source("FanContextPanel");
  assert.match(panel, /<FormTabActiveContext value=\{activeTab === tab\.id\}>/u);
  assert.match(panel, /active=\{activeTab === "analysis"\}\n\s+initialReport=\{report\}\n\s+serverSnapshot=\{contact\}/u);
});

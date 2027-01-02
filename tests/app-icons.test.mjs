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

function run(code, imports = {}) {
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, (name) => {
    if (name === "react/jsx-runtime" || name === "react") return require(name);
    return imports[name] ?? { default: new Proxy({}, { get: (_, key) => String(key) }) };
  });
  return exports;
}

const iconSource = await read("src/components/FanMindFunctionIcon.tsx");
const icons = run(iconSource);
const draw = (name) => renderToStaticMarkup(React.createElement(icons.FanMindFunctionIcon, { name }));
const keys = [...iconSource.slice(iconSource.indexOf("FanMindFunctionIconKey ="), iconSource.indexOf(";", iconSource.indexOf("FanMindFunctionIconKey =")))
  .matchAll(/\| "(\w+)"/gu)].map(([, key]) => key);

/** The terms of the signed-in app and their only icon. */
const terms = {
  Dashboard: "dashboard",
  "Fans / Kontakte": "contacts",
  Posteingang: "inbox",
  "Follow-ups": "followups",
  "Kanäle": "channels",
  "Profil & Konto": "profile",
  "Top-Fans": "topFans",
  Reaktivierung: "reactivation",
  Notizen: "notes",
  Kontaktwissen: "knowledge",
  Analyse: "analytics",
  Einstellungen: "settings",
  Paket: "package",
  Rechnungen: "invoices",
  "KI-Nutzung": "usage",
  "KI-Antworten": "ai",
  Abmelden: "logout",
  Verwaltung: "admin",
  Kampagnen: "campaigns",
  Abschlussquote: "completionRate",
  "Aktive Fans": "activity",
  "Creator-Chat": "creatorChat",
};

test("every term has an icon and no icon stands for two terms", () => {
  assert.equal(new Set(Object.values(terms)).size, Object.keys(terms).length);
  for (const [term, key] of Object.entries(terms)) {
    assert.ok(keys.includes(key), `${term} has no icon`);
    if (key !== "generic") assert.notEqual(draw(key), draw("generic"), `${term} only has the placeholder`);
  }
  const owner = new Map();
  for (const key of keys) {
    const picture = draw(key);
    assert.ok(!owner.has(picture), `${key} looks like ${owner.get(picture)}`);
    owner.set(picture, key);
    // The parts count as well: a shield with a different mark is still a shield.
    for (const [, path] of picture.matchAll(/<path d="([^"]{30,})"/gu)) {
      assert.ok(!owner.has(path), `${key} shares a shape with ${owner.get(path)}`);
      owner.set(path, key);
    }
  }
});

test("the navigation uses exactly the icon of each term", async () => {
  const { getWorkspaceNavigation } = run(await read("src/lib/workspaceNavigation.ts"), {
    "@/lib/admin": { isPlatformAdminEmail: () => false },
    "@/lib/featureSwitches": { isFeatureOn: () => false },
    "@/lib/unfinishedFeatures": { showUnfinished: { reactivationNavigation: true } },
    "@/lib/workspaceCopy": { wt: (_, text) => text },
  });
  const order = (route) => {
    const { mainNavigation, settingsNavigation, savedViews } = getWorkspaceNavigation(route, "de", 0, true);
    return [...mainNavigation, ...settingsNavigation, ...savedViews].map(({ label, icon }) => [label, icon]);
  };
  const expected = [
    ["Dashboard", terms.Dashboard], ["Fans", terms["Fans / Kontakte"]], ["Posteingang", terms.Posteingang],
    ["Follow-ups", terms["Follow-ups"]], ["Onboarding", "roadmap"], ["Kanäle", terms["Kanäle"]],
    ["Profil & Konto", terms["Profil & Konto"]], ["Adminbereich", terms.Verwaltung],
    ["Top-Fans", terms["Top-Fans"]], ["Reaktivierung", terms.Reaktivierung],
  ];
  for (const route of ["dashboard", "fans", "inbox", "channels", "followups", "settings", "top-fans", "admin"]) {
    assert.deepEqual(order(route), expected, `${route}: same entries, icons and order on every page`);
  }
});

test("the app names its icons and draws none of its own", async () => {
  const used = {
    "src/components/WorkspaceKpiStrip.tsx": [/label: wt\(locale, "Gesamtfans"\)[\s\S]*?icon: "contacts"/u, /label: wt\(locale, "Offene Follow-ups"\)[\s\S]*?icon: "followups"/u, /label: wt\(locale, "Reaktivierung"\)[\s\S]*?icon: "reactivation"/u],
    "src/components/WorkspaceShell.tsx": [/<FanMindFunctionIcon name=\{icon\} \/>/u, /<FanMindFunctionIcon name="logout" \/>/u, /\n {2}icon: FanMindFunctionIconKey;/u],
    "src/app/fans/TopFanToggleForm.tsx": [/name="topFans"/u],
    "src/app/fans/[id]/FanContextPanel.tsx": [/"notes", icon: "notes"/u, /"knowledge", icon: "knowledge"/u, /"followups", icon: "followups"/u, /"analysis", icon: "analytics"/u],
    "src/app/fans/[id]/AiReplySuggestions.tsx": [/name="ai"/u],
    "src/app/settings/AccountTabs.tsx": [/name=\{tab\.key === "aiUsage" \? "usage" : tab\.key\}/u],
    "src/app/settings/page.tsx": [/name="settings"/u],
    "src/app/dashboard/page.tsx": [/name="inbox"/u],
    "src/app/top-fans/page.tsx": [/name="topFans"/u],
  };
  for (const [path, patterns] of Object.entries(used)) {
    const source = await read(path);
    for (const pattern of patterns) assert.match(source, pattern, path);
  }
  // Own drawings and guessing by text stay out of the signed-in pages.
  const files = [];
  for (const directory of ["dashboard", "fans", "inbox", "followups", "channels", "top-fans", "reactivation", "reach", "onboarding", "settings"]) {
    for (const entry of await readdir(new URL(`../src/app/${directory}/`, import.meta.url), { recursive: true })) {
      if (entry.endsWith(".tsx")) files.push(`src/app/${directory}/${entry.replaceAll("\\", "/")}`);
    }
  }
  for (const path of [...files, "src/components/WorkspaceShell.tsx", "src/components/WorkspaceKpiStrip.tsx", "src/components/WorkspaceHeader.tsx"]) {
    const source = await read(path);
    assert.doesNotMatch(source, /<svg\b|resolveFanMindFunctionIcon/u, path);
  }
});

test("each channel has its own logo", async () => {
  const source = await read("src/components/PlatformLogo.tsx");
  const { PlatformLogo } = run(source, { "next/image": { default: ({ src }) => React.createElement("img", { src }) } });
  const names = ["facebook", "instagram", "whatsapp", "tiktok", "twitter", "telegram", "email", "manual", "discord"];
  const pictures = names.map((platform) => renderToStaticMarkup(React.createElement(PlatformLogo, { platform })).match(/<img src="[^"]*"|<svg[\s\S]*<\/svg>/u)[0]);
  assert.equal(new Set(pictures).size, names.length);
});

test("the phone menu is a labelled button above the content", async () => {
  const [shell, responsive, sidebar] = await Promise.all([
    read("src/components/WorkspaceShell.tsx"),
    read("src/components/WorkspaceSidebarResponsive.module.css"),
    read("src/components/WorkspaceSidebar.module.css"),
  ]);
  assert.match(shell, /PHONE_VIEWPORT_QUERY = "\(max-width: 720px\)"/u);
  assert.match(shell, /inert=\{isPhone && !sidebarCollapsed\}/u, "nothing behind the open menu takes the focus");
  assert.match(shell, /event\.key !== "Escape"[\s\S]*?setNarrowCollapsed\(true\);\n {6}toggleRef\.current\?\.focus\(\);/u);
  // The bar has its own row in every state, so it never covers the content.
  assert.match(
    responsive,
    /@media \(max-width: 720px\) \{\n {2}\.shell,\n {2}\.shellInitial,\n {2}\.shellCollapsed \{\n {4}grid-template-columns: minmax\(0, 1fr\) !important;\n {4}grid-template-rows: 56px minmax\(0, 1fr\) !important;/u,
  );
  assert.match(responsive, /\.content \{\n {4}grid-row: 2;/u);
  assert.match(sidebar, /@media \(max-width: 720px\) \{[\s\S]*?\.sidebarInitial,\n {2}\.sidebarCollapsed \{\n {4}width: 100%;\n {4}max-width: 100%;\n {4}height: 56px;/u);
});

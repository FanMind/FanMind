import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
    if (name === "react/jsx-runtime") return require(name);
    return imports[name] ?? { default: new Proxy({}, { get: (_, key) => String(key) }) };
  });
  return exports;
}

const copy = run(await read("src/lib/workspaceCopy.ts"));
const flags = async () => {
  try {
    return run(await read("src/lib/unfinishedFeatures.ts")).showUnfinished;
  } catch {
    return {};
  }
};
const hidden = await flags();
const shown = Object.fromEntries(Object.keys(hidden).map((key) => [key, true]));
const html = (component, props) => renderToStaticMarkup(React.createElement(component, props));
const icons = run(await read("src/components/FanMindFunctionIcon.tsx"));
const withFlags = (showUnfinished) => ({
  "@/components/FanMindFunctionIcon": icons,
  "./FanMindFunctionIcon": icons,
  "@/lib/workspaceCopy": copy,
  "@/lib/unfinishedFeatures": { showUnfinished },
  "@/lib/admin": { isPlatformAdminEmail: () => false },
  "next/image": { default: ({ alt }) => React.createElement("img", { alt }) },
});

test("the KPI strip shows only cards with a real number", async () => {
  const source = await read("src/components/WorkspaceKpiStrip.tsx");
  const render = (state, locale) =>
    html(run(source, withFlags(state)).WorkspaceKpiStrip, {
      contactCount: 7,
      openFollowupCount: 3,
      followupCompletionRate: { percentage: 40 },
      locale,
    });
  const labels = (markup) => [...markup.matchAll(/<p class="kpiLabel">([^<]*)</gu)].map(([, label]) => label);

  assert.deepEqual(labels(render(hidden, "de")), ["Gesamtfans", "Offene Follow-ups", "Follow-up-Abschlussquote"]);
  assert.equal(labels(render(hidden, "en")).length, 3);
  for (const locale of ["de", "en"]) assert.doesNotMatch(render(hidden, locale), /Coming Soon|kpiCardComingSoon/u);
  assert.match(render(hidden, "de"), /class="kpiGrid kpiGridThree"/u);

  // Nothing was removed: the switch brings all six cards and both marks back.
  const all = render(shown, "de");
  assert.equal(labels(all).length, 6);
  assert.equal(all.match(/alt="Coming Soon"/gu).length, 2);
  assert.doesNotMatch(all, /kpiGridThree/u);
});

test("the header has no button that never works", async () => {
  const source = await read("src/components/WorkspaceHeader.tsx");
  const render = (state, searchAction = "/fans") =>
    html(run(source, withFlags(state)).WorkspaceHeader, {
      title: "Fans", subtitle: "", searchPlaceholder: "Suche", primaryActionLabel: "Neu", primaryActionHref: "#neu", searchAction,
    });
  assert.doesNotMatch(render(hidden), /<button|bald|disabled/u);
  assert.match(render(hidden), /type="search"[\s\S]*<a class="primaryButton" href="#neu">Neu<\/a>/u);
  assert.equal(render(shown).match(/<button[^>]*disabled/gu).length, 2);
  // A search field that finds nothing is no better: it needs a page that evaluates it.
  assert.doesNotMatch(render(hidden, null), /<form|<input|Suche/u);
  assert.match(render(hidden, null), /<a class="primaryButton" href="#neu">Neu<\/a>/u);
  const fans = await read("src/app/fans/page.tsx");
  assert.match(fans, /searchAction: "\/fans",\n\s+searchValue: searchQuery,/u);
  assert.match(fans, /filterFanGroupsBySearch\(tagFilteredFanGroups, searchQuery\)/u);
});

test("pages for customers show no planning words", async () => {
  for (const path of ["src/app/top-fans/page.tsx", "src/app/settings/ai-usage/CreatorSettings.tsx"]) {
    assert.doesNotMatch(await read(path), /\bMVP\b|Phase \d|Coming Soon|Roadmap/u, path);
  }
  const settings = await read("src/app/settings/page.tsx");
  const start = settings.indexOf("{showUnfinished.workspaceSettingsPreview ? (");
  const card = settings.slice(start, settings.indexOf(") : null}", start));
  assert.notEqual(start, -1);
  assert.equal(settings.match(/MVP/gu).length, card.match(/MVP/gu).length);
  assert.match(settings, /\.\.\.\(showUnfinished\.workspaceSettingsPreview\n\s+\? \{\n\s+primaryActionLabel/u);
  const usage = await read("src/app/settings/ai-usage/page.tsx");
  const note = usage.slice(usage.indexOf("{showUnfinished.plannedAddOns ? ("), usage.indexOf(") : (", usage.indexOf("{showUnfinished.plannedAddOns ? (")));
  assert.equal(usage.match(/Coming Soon/gu).length, note.match(/Coming Soon/gu).length);
  assert.deepEqual([hidden.plannedAddOns, hidden.workspaceSettingsPreview, hidden.plannedChannels], [false, false, false]);
});

test("the contact list offers filters for connected channels and for those a fan really uses", async () => {
  const source = await read("src/app/fans/page.tsx");
  const part = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
  const { PLATFORM_OPTIONS } = run(await read("src/lib/contactPlatform.ts"));
  const code = `import { showUnfinished } from "@/lib/unfinishedFeatures";
    import { wt } from "@/lib/workspaceCopy";
    import Link from "next/link";
    import { PLATFORM_OPTIONS } from "options";
    const styles: any = {}, PlatformLogo = () => null, getPlatformLogoLabel = String, getFansListHref = ({ channel }: any) => "/fans?channel=" + channel;
    ${part("const channelFilters = [", "async function logout")}
    export ${part("function ChannelFilters(", "\nfunction TagFilter")}`;
  const filters = (state, usedChannels = [], activeChannel = "all") =>
    [...html(run(code, { ...withFlags(state), "next/link": { default: "a" }, options: { PLATFORM_OPTIONS } }).ChannelFilters, {
      activeChannel, activeTag: "", searchQuery: "", locale: "de", usedChannels: new Set(usedChannels),
    }).matchAll(/channel=(\w+)/gu)].map(([, value]) => value);
  assert.deepEqual(filters(hidden), ["all", "instagram", "facebook"]);
  assert.deepEqual(filters(hidden, ["whatsapp", "manual"]), ["all", "whatsapp", "instagram", "facebook"]);
  assert.deepEqual(filters(hidden, [], "discord"), ["all", "instagram", "facebook", "discord"], "an opened address keeps its filter");
  assert.equal(filters(shown).length, 10);
  assert.match(source, /usedChannels=\{new Set\(fanGroups\.flatMap\(\(group\) => group\.platforms\)\)\}/u);
});

test("the menu has no reactivation entry while the address stays", async () => {
  const source = await read("src/lib/workspaceNavigation.ts");
  const views = (state) =>
    run(source, withFlags(state)).getWorkspaceNavigation("fans").savedViews.map(({ href }) => href);
  assert.deepEqual(views(hidden), ["/top-fans"]);
  assert.deepEqual(views(shown), ["/top-fans", "/reactivation"]);
  assert.match(await read("src/app/reactivation/page.tsx"), /export default async function/u);
});

test("the channels page offers only channels with a real connection or entry", async () => {
  const source = await read("src/app/channels/ChannelsGrid.tsx");
  const render = (state) =>
    html(
      run(source, {
        ...withFlags(state),
        react: { ...React, useEffect() {} },
        "react-dom": { createPortal: (children) => children },
        "@/components/ComingSoonMark": { ComingSoonMark: () => React.createElement("i", { className: "soon" }) },
        "@/components/PlatformLogo": { PlatformLogo: () => null, getPlatformLogoLabel: () => "" },
      }).ChannelsGrid,
      { facebookLiveSetupStatus: {}, facebookConnection: null, instagramConnection: null, locale: "de" },
    );
  const names = (markup) => [...markup.matchAll(/<h3>([^<]*)</gu)].map(([, name]) => name);
  assert.deepEqual(names(render(hidden)).sort(), ["Facebook", "Instagram", "Manuell", "TikTok", "WhatsApp", "X / Twitter"]);
  assert.doesNotMatch(render(hidden), /class="soon"|role="tab/u);
  assert.doesNotMatch(render(hidden), /Phase \d|Roadmap|Coming Soon/u);
  assert.match(render(hidden), />In Vorbereitung</u);
  assert.doesNotMatch(render(hidden), />Beta<|>Verbunden</u);
  assert.match(render(shown), /Phase 7 \/ Roadmap/u);
  assert.equal(names(render(shown)).length, 16);
  assert.match(render(shown), /class="soon"[\s\S]*/u);
  assert.equal(render(shown).match(/role="tab"/gu).length, 4);
  // In the dialog as well, all planning words pass the same filter.
  assert.doesNotMatch(source, /[^a-zA-Z]wt\(locale, (?:activeChannel|channel)\.(?:status|technology)\)|[^a-zA-Z]wt\(locale, "Kanal-Roadmap"\)/u);
  // Coming back from a provider still opens the dialog of any known channel.
  assert.match(source, /const group = channelGroups\.find\(group => group\.channels\.some/u);
  assert.match(source, /showUnfinished\.plannedChannels && !isMetaPilotChannel\(activeChannel\.key\) \? \(\n\s*<button/u);
});

test("no insights permission is offered while nothing reads statistics", async () => {
  const source = await read("src/app/channels/ChannelsGrid.tsx");
  assert.equal(hidden.insightsPermissions, false);
  // Both buttons stay in the code, each behind the switch.
  assert.equal(source.match(/showUnfinished\.insightsPermissions && metaChannelsEnabled\.(?:facebook|instagram) \? \(\s*<button[^\n]*"insights"\)/gu)?.length, 2);
  assert.equal(source.match(/beginMetaAuthorization\("(?:facebook|instagram)", "insights"\)/gu)?.length, 2);
});

test("no channel dialog claims stored insights while the switch is off", async () => {
  const source = `${await read("src/app/channels/ChannelsGrid.tsx")}\nexport { channelGroups };`;
  const connected = { facebookConnection: { scopes: [] }, instagramConnection: { scopes: [] } };
  const steps = run(await read("src/app/channels/ChannelConnectionSteps.tsx"), withFlags(hidden));
  const dialogs = (showUnfinished, locale) => {
    let states = [];
    const { ChannelsGrid, channelGroups } = run(source, {
      ...withFlags(showUnfinished),
      react: { ...React, useState: (initial) => [states.length ? states.shift() : initial, () => {}], useEffect() {} },
      "react-dom": { createPortal: (children) => children },
      "@/components/PlatformLogo": { PlatformLogo: () => null, getPlatformLogoLabel: () => "" },
      "next/link": { default: "a" },
      "./ChannelConnectionSteps": steps,
      "./FacebookCommentSyncForm": { FacebookCommentSyncForm: () => null },
    });
    return ["facebook", "instagram"].flatMap((key) =>
      [{ facebookConnection: null, instagramConnection: null }, connected].map((connection) => {
        states = [channelGroups[0].id, channelGroups[0].channels.find((channel) => channel.key === key), ""];
        return html(ChannelsGrid, { facebookLiveSetupStatus: {}, metaChannelsEnabled: { facebook: true, instagram: true }, ...connection, locale });
      }),
    );
  };
  globalThis.document = { body: {} };
  try {
    for (const locale of ["de", "en"]) {
      for (const dialog of dialogs(hidden, locale)) assert.doesNotMatch(dialog, /insight|auswert|statisti|analytic/iu);
    }
    // "inkrementell" is a word for developers; the sentence now says where the chats are stored.
    assert.match(dialogs(hidden, "de")[2], />Freigegebene Chats werden in FanMind gespeichert\.</u);
    // The switch brings the old sentences back: new and connected accounts, except connected Facebook.
    const [facebookNew, , instagramNew, instagramConnected] = dialogs({ ...hidden, insightsPermissions: true }, "de");
    assert.match(facebookNew, />Eigene Posts und Insights werden als Workspace-Cache gespeichert\.</u);
    assert.match(instagramNew, />Eigene Posts\/Insights werden gecacht; autorisierte Chats werden inkrementell gespeichert\.</u);
    assert.match(instagramConnected, />Eigene Posts\/Insights: als Workspace-Cache vorgesehen</u);
  } finally {
    delete globalThis.document;
  }
});

test("the contact menu without a function is not rendered", async () => {
  assert.equal(hidden.contactActionMenu, false);
  assert.match(
    await read("src/app/fans/[id]/page.tsx"),
    /\{showUnfinished\.contactActionMenu \? \(\n\s*<FanActionMenu/u,
  );
  // As soon as the menu does more than show a message, it belongs back on the page.
  assert.match(await read("src/app/fans/[id]/FanActionMenu.tsx"), /ist im Demo-Modus vorbereitet und sendet nichts automatisch/u);
});

test("the top fan star tells its state, name and action in both languages", async () => {
  const source = await read("src/app/fans/TopFanToggleForm.tsx");
  const { TopFanToggleForm } = run(source, {
    ...withFlags(hidden),
    "react-dom": { useFormStatus: () => ({ pending: false }) },
    "./actions": { updateTopFanMark: "/x" },
  });
  const star = (locale, isTopFan) =>
    html(TopFanToggleForm, { compact: true, contactId: "c", contactName: "Sandra", isTopFan, locale, returnTo: "/fans" })
      .match(/<button[\s\S]*<\/button>/u)[0];
  assert.match(star("de", false), /aria-label="Als Top-Fan markieren: Sandra" aria-pressed="false"[^>]*title="Als Top-Fan markieren"/u);
  assert.match(star("de", true), /aria-label="Als Top-Fan markieren: Sandra" aria-pressed="true"[^>]*title="Top-Fan-Markierung entfernen"/u);
  assert.match(star("en", false), /aria-label="Mark as top fan: Sandra" aria-pressed="false"[^>]*title="Mark as top fan"/u);
  assert.match(star("en", true), /title="Remove top fan mark"/u);

  const css = await read("src/app/fans/fans.module.css");
  assert.match(css, /\.topFanStar\[aria-pressed="true"\] svg \{\n {2}fill: currentColor;/u);
  assert.match(css, /\.topFanStar:focus-visible \{\n {2}outline: 2px solid/u);
  const [, size] = css.match(/\n\.topFanStar \{[^}]*width: (\d+)px;/u);
  assert.ok(Number(size) >= 24);
  assert.match(css, /pointer: coarse\) \{\n {2}\.topFanStar \{\n {4}width: 44px;\n {4}height: 44px;/u);

  const list = await read("src/app/fans/page.tsx");
  assert.doesNotMatch(list, /wt\(locale, "Top-Fan"\) : "—"/u);
});

test("the footer names who sends, without the old sync promise", async () => {
  const page = await read("src/app/dashboard/page.tsx");
  assert.match(
    page,
    /<strong>\{wt\(locale, "Keine automatische Sendefunktion\."\)\}<\/strong>\s*<span>\{wt\(locale, "Du prüfst und sendest jede Antwort selbst\."\)\}<\/span>/u,
  );
  assert.equal(copy.wt("en", "Keine automatische Sendefunktion."), "No automatic sending.");
  assert.equal(copy.wt("en", "Du prüfst und sendest jede Antwort selbst."), "You review and send every reply yourself.");
  assert.doesNotMatch(page, /Pflichtbereich/u);
});

test("deleting a contact looks like the app and the name keeps its place on phones", async () => {
  const panel = await read("src/app/fans/[id]/FanContextPanel.tsx");
  assert.match(
    panel,
    /className=\{polishStyles\.deleteContact\}\s*action=\{deleteContactAndCreatorData\}[\s\S]*?window\.confirm[\s\S]*?<button className=\{polishStyles\.deleteButton\} type="submit">\s*\{locale === "en" \? "Delete contact and data" : "Kontakt und Daten löschen"\}/u,
  );
  assert.match(await read("src/app/fans/[id]/fan-context-polish.module.css"), /\.deleteContact \.deleteButton:focus-visible \{\n {2}outline: 2px/u);
  assert.match(
    await read("src/app/fans/[id]/fan-detail.module.css"),
    /@media \(max-width: 720px\) \{[^@]*?\.contactHeaderTop \{\n {4}align-items: flex-start;\n {4}flex-direction: column;[^@]*?\.headerActions \{\n {4}justify-content: flex-start;[^@]*?white-space: normal;/u,
  );
});

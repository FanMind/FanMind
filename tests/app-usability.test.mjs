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
    if (name === "react/jsx-runtime" || name === "react") return imports[name] ?? require(name);
    return imports[name] ?? { default: new Proxy({}, { get: (_, key) => String(key) }) };
  });
  return exports;
}

const copy = run(await read("src/lib/workspaceCopy.ts"));
const { showUnfinished } = run(await read("src/lib/unfinishedFeatures.ts"));

test("the fan list keeps one table that turns into cards on narrow screens", async () => {
  const [page, css] = await Promise.all([read("src/app/fans/page.tsx"), read("src/app/fans/fans.module.css")]);
  const table = page.slice(page.indexOf("<table"), page.indexOf("</table>"));
  // Changing the display removes the table semantics, so the roles are explicit.
  assert.equal((page.match(/<table\b/gu) ?? []).length, 1, "no second list with the same content");
  assert.equal((table.match(/<th role="columnheader"/gu) ?? []).length, 9);
  assert.equal((table.match(/<td role="cell"/gu) ?? []).length, 9);
  assert.equal((table.match(/<tr[^>]* role="row"/gu) ?? []).length, 2);
  assert.doesNotMatch(table, /<t[dh]>/u);
  for (const label of ["Status", "Kanäle", "Tags", "Angelegt", "Nächstes Follow-up", "Antwortkanal", "Neu"]) {
    assert.ok(table.includes(`data-label={wt(locale, "${label}")}`), label);
  }
  const narrow = css.slice(css.lastIndexOf("@media (max-width: 960px)"));
  assert.match(narrow, /\.crmTable \{\n {4}display: block;\n {4}min-width: 0;/u);
  assert.match(narrow, /content: attr\(data-label\) \/ "";/u, "the label is not read twice");
  assert.doesNotMatch(narrow, /thead \{[^}]*display: none/u, "the headings stay for screen readers");
  for (const area of ["name", "status", "star", "channels", "tags", "created", "followup", "reply", "unseen"]) {
    assert.ok(narrow.includes(`grid-area: ${area};`), area);
  }
});

async function channels(props = {}, { active = null, locale = "de" } = {}) {
  let call = 0;
  // activeGroupId, activeChannel, notice, socialConnected
  const states = [undefined, active, undefined, undefined];
  const useState = (initial) => {
    const index = call++;
    return [states[index % 4] ?? (typeof initial === "function" ? initial() : initial), () => {}];
  };
  const { ChannelsGrid } = run(await read("src/app/channels/ChannelsGrid.tsx"), {
    react: { ...React, useState, useEffect() {} },
    "react-dom": { createPortal: (children) => children },
    "@/lib/workspaceCopy": copy,
    "@/lib/unfinishedFeatures": { showUnfinished },
    "@/components/PlatformLogo": { PlatformLogo: () => null, getPlatformLogoLabel: () => "" },
    "@/components/ComingSoonMark": { ComingSoonMark: () => null },
    "./SocialProviderConnection": { SocialProviderConnection: () => null },
  });
  const markup = renderToStaticMarkup(
    React.createElement(ChannelsGrid, { facebookLiveSetupStatus: {}, metaChannelsEnabled: { facebook: true, instagram: true }, facebookConnection: null, instagramConnection: null, locale, ...props }),
  );
  return Object.fromEntries(
    markup.split("<article").slice(1).map((card) => [card.match(/<h3>([^<]*)/u)[1], card.slice(0, card.indexOf("</article>"))]),
  );
}
test("the Threads card exists only while its switch is on", async () => {
  assert.equal(Object.hasOwn(await channels(), "Threads"), false);
  assert.equal(Object.hasOwn(await channels({ whatsappEnabled: true }), "Threads"), false);
  for (const whatsappEnabled of [false, true]) {
    const cards = await channels({ threadsEnabled: true, whatsappEnabled });
    assert.match(cards.Threads, /Direktnachrichten gibt Threads nicht frei/u);
    assert.ok(cards.Facebook && cards.WhatsApp && !cards.Reddit);
  }
  assert.match((await channels({ threadsEnabled: true, connectedSocialChannels: ["threads"] })).Threads, /Verbunden/u);
});

const statusWords = /Verbunden|Nicht verbunden|Nicht verfügbar(?=\|)|In Vorbereitung|Erneut verbinden nötig|vorbereitet|Beta|Roadmap|Live/gu;

test("every channel card has exactly one status and it fits the connection", async () => {
  const cases = [
    [{}, {}, { Facebook: "In Vorbereitung", Instagram: "In Vorbereitung", WhatsApp: "Nicht verfügbar", TikTok: "In Vorbereitung" }],
    [{ instagramOAuthConfigured: true }, {}, { Instagram: "Nicht verbunden", WhatsApp: "Nicht verfügbar" }],
    [
      { facebookConnection: { has_page_access_token: true }, instagramConnection: { has_access_token: false }, connectedSocialChannels: ["tiktok"] },
      {},
      { Facebook: "Verbunden", Instagram: "Erneut verbinden nötig", WhatsApp: "Nicht verfügbar", TikTok: "Verbunden", "X / Twitter": "In Vorbereitung" },
    ],
  ];
  for (const [props, options, expected] of cases) {
    const cards = await channels(props, options);
    for (const [name, label] of Object.entries(expected)) {
      const text = cards[name].replace(/<[^>]*>/gu, "|").slice(cards[name].indexOf(">"));
      assert.deepEqual(text.match(statusWords), [label], `${name}: ${text}`);
    }
  }
});

test("card and dialog take the status from one place", async () => {
  const [grid, social] = await Promise.all([
    read("src/app/channels/ChannelsGrid.tsx"),
    read("src/app/channels/SocialProviderConnection.tsx"),
  ]);
  assert.equal((grid.match(/activeStatus\?\.label/gu) ?? []).length, 2);
  assert.doesNotMatch(grid, /channelText\(locale, (?:activeChannel|channel)\.status\)/u);
  assert.match(social, /status\?\.connected \? null : <> · \{wt\(locale, "Anbindung in Vorbereitung"\)\}/u);
  for (const label of ["Verbunden", "Nicht verbunden", "Erneut verbinden nötig", "In Vorbereitung"]) {
    assert.notEqual(copy.wt("en", label), label);
  }
});

test("the KPI cards draw no made-up curves", async () => {
  assert.doesNotMatch(await read("src/components/WorkspaceKpiStrip.tsx"), /sparkline/iu);
  assert.doesNotMatch(await read("src/app/dashboard/dashboard.module.css"), /sparkline/iu);
});

test("labels are understandable in both languages", async () => {
  const [fans, contact, inbox, landing] = await Promise.all([
    read("src/app/fans/page.tsx"), read("src/app/fans/[id]/page.tsx"), read("src/app/inbox/page.tsx"), read("src/lib/landingEnglishCopy.ts"),
  ]);
  assert.match(fans, /platform === "manual"\s*\? wt\(locale, "Von Hand antworten"\)/u);
  assert.equal(copy.wt("en", "Von Hand antworten"), "Reply by hand");
  assert.equal(copy.wt("en", "Inhaber"), "Owner");
  assert.doesNotMatch(inbox, /<span>Owner<\/span>/u);
  assert.doesNotMatch(landing, /messages and reminders"/u);
  for (const source of [fans, contact, inbox]) assert.doesNotMatch(source, /Workspace-Owner/u);
});

test("the contact page has one way back to the list", async () => {
  const contact = await read("src/app/fans/[id]/page.tsx");
  assert.doesNotMatch(contact, /"Zur Fanliste"/u);
  assert.equal((contact.match(/styles\.backLink/gu) ?? []).length, 1);
});

test("the search field is named once on screen", async () => {
  const css = await read("src/app/dashboard/dashboard.module.css");
  assert.match(css, /\.searchBox label \{[^}]*clip-path: inset\(50%\);/u);
});

test("customers never read the internal name of the stored package", async () => {
  const load = async () => run(await read("src/lib/dashboardFeatures.ts"), {
    "@/lib/publicDailyPlanPolicy.mjs": { resolvePublicWorkspacePlanId: (workspace) => workspace.plan_id },
    "@/lib/billing": { getBillingStatusLabel: (status) => `status:${status}` },
  });
  const features = await load();
  const workspace = { plan_id: "pilot", commercial_option: "pilot_only", billing_status: "active" };
  assert.equal(features.getWorkspacePlanLabel(workspace), "FanMind-Paket");
  assert.equal(features.getCustomerOptionLabel("pilot_only"), "FanMind-Paket");
  assert.equal(features.getWorkspacePlanStatus(workspace), "status:active", "a paid package is no demo");
  assert.equal(features.getCustomerOptionLabel("growth_preview"), features.getCommercialOptionLabel("growth_preview"));
  assert.match(features.getCommercialOptionLabel("pilot_only"), /Intern/u, "the admin area keeps the internal name");
  for (const path of [
    "src/app/onboarding/page.tsx", "src/app/settings/page.tsx", "src/app/settings/accountPages.tsx",
    "src/app/settings/AccountSections.tsx", "src/app/settings/ai-usage/page.tsx", "src/app/settings/profile/data-export/route.ts",
  ]) {
    assert.doesNotMatch(await read(path), /getCommercialOptionLabel|Pilot \/ Setup/u, path);
  }
});

test("a high newest message opens at its beginning, unless somebody has scrolled", async () => {
  const source = await read("src/app/fans/[id]/NewestMessageStart.tsx");
  const open = (scrollTop, boxTop, newestTop) => {
    const box = {
      scrollTop,
      getBoundingClientRect: () => ({ top: boxTop }),
      querySelector: () => ({ getBoundingClientRect: () => ({ top: newestTop }) }),
    };
    run(source, {
      react: { useRef: () => ({ current: { previousElementSibling: box } }), useEffect: (effect) => effect() },
    }).NewestMessageStart();
    return box.scrollTop;
  };
  assert.equal(open(0, 100, -200), -308);
  assert.equal(open(0, 100, 150), 0, "a short message stays at the end");
  assert.equal(open(-40, 100, -200), -40, "the position of the reader stays");
  const css = await read("src/app/fans/[id]/fan-detail.module.css");
  assert.match(css, /\n\.timeline \{\n {2}grid-template-columns: minmax\(0, 1fr\);/u);
});

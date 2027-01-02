import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import * as metaProviderError from "../src/lib/metaProviderErrorPolicy.mjs";

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");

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

const copy = run(await read("src/lib/workspaceCopy.ts"));
const channel = (file) => read(`src/app/channels/${file}.tsx`);

let realWhatsAppBox = null;

/** Renders the real channel components with the given states and server data. */
async function setUp(hooks = {}, imports = {}) {
  let states = [];
  const react = {
    ...React,
    useState: (initial) => {
      const [forced] = states.splice(0, 1);
      return [forced === undefined ? initial : forced, () => {}];
    },
    useActionState: () => [states.shift() ?? null, "", states.shift() ?? false],
    useEffect() {},
    useRef: () => ({ current: null }),
    useCallback: (callback) => callback,
    ...hooks,
  };
  const shared = {
    react,
    "@/lib/workspaceCopy": copy,
    "@/lib/metaProviderErrorPolicy.mjs": metaProviderError,
    // The whole catalogue is rendered here, also the planned channels.
    "@/lib/unfinishedFeatures": { showUnfinished: { plannedChannels: true } },
    "react-dom": { createPortal: (children) => children },
    "next/link": { default: (props) => React.createElement("a", props) },
    "@/components/ComingSoonMark": { ComingSoonMark: ({ alt = "" }) => React.createElement("i", { title: alt }) },
    "@/components/PlatformLogo": {
      PlatformLogo: ({ label = "Manuell" }) => React.createElement("i", { title: label }),
      getPlatformLogoLabel: () => "Manuell",
    },
    "./metaSyncActions": {},
    "./stagingFacebookIngressActions": {},
    "./stagingInstagramIngressActions": {},
    "./WhatsAppConnectionBox": realWhatsAppBox ?? { WhatsAppConnectionBox: () => null },
    ...imports,
  };
  for (const file of ["ChannelConnectionSteps", "FacebookCommentSyncForm", "SocialProviderConnection", "StagingFacebookIngressControls", "StagingInstagramIngressControls"]) {
    shared[`./${file}`] = run(await channel(file), shared);
  }
  const source = `${await channel("ChannelsGrid")}\nexport { channelGroups };`;
  const grid = run(source, shared);
  const render = (component, props, ...values) => {
    states = values;
    return renderToStaticMarkup(React.createElement(component, props));
  };
  return { grid, shared, render };
}

const ready = {
  facebookAppIdConfigured: true,
  facebookAppSecretConfigured: true,
  redirectUriConfigured: false,
  tokenEncryptionConfigured: true,
  stagingIngressEnabled: true,
};
const bothOn = { facebook: true, instagram: true };
const connected = {
  facebookConnection: {
    page_id: "1208778912321696",
    page_name: "Bäckerei Übermut",
    webhook_subscribed: true,
    scopes: [],
    last_messenger_sync_at: "2026-08-10T08:00:00Z",
    last_messenger_sync_error: "Interner Übertragungsfehler",
    last_comment_fetch_error: "Interner Übertragungsfehler",
  },
  instagramConnection: { unified: true, account_name: "bäckerei", scopes: [], last_messenger_sync_error: "Interner Übertragungsfehler" },
};

const facebookErrors = [
  "disconnect_unconfirmed", "page_selection_required", "workspace_inactive", "config", "page_permissions",
  "page_discovery_token_debug_http_400_190", "no_page", "no_page_token", "page_selection_fetch", "comment_review", "other",
];

/** German words that must not reach an English page. */
const german = /[äöüßÄÖÜ„]|\b(?:und|oder|nicht|noch|wird|werden|der|die|das|den|ein|eine|einen|kein|keine|für|mit|ist|bei|als|zur|Eingang|Eingänge|Kanal|Kanäle|Nachrichten|Kommentare|Verbindung|Sicherheit|Zweck|Kategorie|vormerken|vorbereitet|geplant|bereit|fehlt|aktiv|aus|ja|nein|Manuell|jetzt)\b/u;

test("every card and dialog of the channels page is English in the English view", async () => {
  const { grid, render } = await setUp();
  const { ChannelsGrid, channelGroups } = grid;
  const pages = [];
  const previous = globalThis.document;
  globalThis.document = { body: {} };
  try {
    for (const group of channelGroups) {
      for (const active of group.channels) {
        const props = { facebookLiveSetupStatus: ready, metaChannelsEnabled: bothOn, facebookConnection: null, instagramConnection: null };
        for (const demo of [false, true]) {
          pages.push([{ ...props, demoConnectionsDisabled: demo }, active, group.id]);
        }
        if (active.key === "facebook" || active.key === "instagram") {
          pages.push([{ ...props, ...connected }, active, group.id]);
          for (const code of facebookErrors) {
            pages.push([{ ...props, facebookError: code, instagramError: code }, active, group.id]);
          }
        }
      }
    }
    assert.ok(pages.length > 100);
    for (const [props, active, groupId] of pages) {
      const text = (locale) =>
        render(ChannelsGrid, { ...props, locale }, groupId, active, "")
          .replaceAll("Bäckerei Übermut", "")
          .replaceAll("bäckerei", "")
          .replace(/ (?!title=|alt=|aria-label=)[\w-]+="[^"]*"/gu, "")
          .replace(/<\/?\w+|>/gu, " | ");
      const english = text("en");
      assert.equal(english.match(german)?.[0], undefined, `${active.key}: ${english.match(new RegExp(`.{60}(?:${german.source}).{60}`, "u"))?.[0]}`);
      assert.match(text("de"), /Keine automatische Sendefunktion\. Antworten werden vorbereitet und manuell geprüft\./u);
    }
  } finally {
    globalThis.document = previous;
  }
});

test("stored names stay, a stored sync error becomes a general sentence", async () => {
  const { grid, render } = await setUp();
  const { ChannelsGrid, channelGroups } = grid;
  const facebook = channelGroups[0].channels.find(({ key }) => key === "facebook");
  globalThis.document = { body: {} };
  try {
    const page = (locale) => render(ChannelsGrid, { facebookLiveSetupStatus: ready, metaChannelsEnabled: bothOn, ...connected, locale }, "global", facebook, "");
    assert.match(page("en"), /Connected page: Bäckerei Übermut/u);
    assert.match(page("en"), /The last message fetch failed\./u);
    assert.match(page("de"), /Verbundene Seite: Bäckerei Übermut/u);
    assert.match(page("de"), /Der letzte Nachrichtenabruf ist fehlgeschlagen\./u);
    assert.doesNotMatch(page("de") + page("en"), /Interner Übertragungsfehler/u);
    // Connected Facebook and Instagram dialogs keep the other permissions, but offer no insights permission.
    const instagram = channelGroups[0].channels.find(({ key }) => key === "instagram");
    for (const channel of [facebook, instagram]) {
      const dialog = render(ChannelsGrid, { facebookLiveSetupStatus: ready, metaChannelsEnabled: bothOn, ...connected, locale: "de" }, "global", channel, "");
      assert.match(dialog, /Kommentare freigeben/u, channel.key);
      assert.doesNotMatch(dialog, /Insights freigeben/u, channel.key);
    }
  } finally {
    delete globalThis.document;
  }
});

test("a stored fetch error shows only its step and numbers, in both languages", async () => {
  const { grid, render } = await setUp();
  const { ChannelsGrid, channelGroups } = grid;
  const instagram = channelGroups[0].channels.find(({ key }) => key === "instagram");
  globalThis.document = { body: {} };
  try {
    const page = (locale, last_messenger_sync_error) =>
      render(ChannelsGrid, {
        facebookLiveSetupStatus: ready, metaChannelsEnabled: bothOn, ...connected, locale,
        instagramConnection: { ...connected.instagramConnection, last_messenger_sync_error },
      }, "global", instagram, "").replaceAll("<!-- -->", "");
    const stored = "Interner Übertragungsfehler (Nachrichten, Meta-Fehler 200/2534048, HTTP 403)";
    assert.match(page("de", stored), /fehlgeschlagen\.<small> \(Nachrichten, Meta-Fehler 200\/2534048, HTTP 403\)<\/small>/u);
    assert.match(page("en", stored), /failed\.<small> \(Messages, Meta error 200\/2534048, HTTP 403\)<\/small>/u);
    assert.doesNotMatch(page("de", stored) + page("en", stored), /Interner Übertragungsfehler/u);
    assert.doesNotMatch(page("de", "Interner Übertragungsfehler (token EAAsecret)"), /<small>|EAAsecret/u);
  } finally {
    delete globalThis.document;
  }
});

test("the Instagram dialog shows the expiry and asks to reconnect before and after it", async () => {
  const { grid, render } = await setUp();
  const { ChannelsGrid, channelGroups } = grid;
  const instagram = channelGroups[0].channels.find(({ key }) => key === "instagram");
  globalThis.document = { body: {} };
  try {
    const page = (locale, reconnect_notice, on = true) =>
      render(ChannelsGrid, {
        facebookLiveSetupStatus: ready, metaChannelsEnabled: { ...bothOn, instagram: on }, instagramOAuthConfigured: true, ...connected, locale,
        instagramConnection: { ...connected.instagramConnection, token_expires_at: "2027-03-01T12:00:00+00:00", reconnect_notice },
      }, "global", instagram, "").replaceAll("<!-- -->", "");
    assert.match(page("de", null), /Verbindung gültig bis: [^<]*2027/u);
    assert.match(page("en", null), /Connection valid until: [^<]*2027/u);
    assert.doesNotMatch(page("de", null), /neu verbinden/u);
    assert.match(page("de", "soon"), /läuft bald ab[^<]*<\/p><button type="button">Instagram neu verbinden/u);
    assert.match(page("de", "expired"), /ist abgelaufen[^<]*<\/p><button type="button">Instagram neu verbinden/u);
    assert.match(page("en", "soon"), /expires soon[^<]*<\/p><button type="button">Reconnect Instagram/u);
    assert.match(page("en", "expired"), /has expired[^<]*<\/p><button type="button">Reconnect Instagram/u);
    assert.doesNotMatch(page("de", "expired", false), /Instagram neu verbinden/u);
  } finally {
    delete globalThis.document;
  }
});

test("connection steps and the social provider panel name the platform in both languages", async () => {
  const { shared, render } = await setUp();
  const { SocialProviderConnection } = shared["./SocialProviderConnection"];
  const status = { available: true, connected: true, accountName: "Bäckerei" };
  const messages = [{ id: "1", senderId: "456", text: "Schöne Grüße" }];
  const panel = (locale) => render(SocialProviderConnection, { provider: "x", demo: false, locale }, status, "", false, messages);
  const english = panel("en");
  assert.match(english, /aria-label="Connect X \/ Twitter"/u);
  assert.match(english, /Log in on the official X \/ Twitter page and confirm access\./u);
  assert.match(english, /Schöne Grüße/u, "message texts are not changed");
  assert.equal(english.replaceAll("Schöne Grüße", "").replaceAll("Bäckerei", "").match(german)?.[0], undefined);
  assert.match(panel("de"), /aria-label="X \/ Twitter verbinden"/u);
  assert.match(panel("de"), /Melde dich auf der offiziellen Seite von X \/ Twitter an und bestätige den Zugriff\./u);
});

test("every text of the channel files and the admin link has an English version", async () => {
  const files = ["page", "ChannelsGrid", "ChannelConnectionSteps", "FacebookCommentSyncForm", "SocialProviderConnection", "StagingFacebookIngressControls", "StagingInstagramIngressControls"];
  let checked = 0;
  for (const file of files) {
    const source = await channel(file);
    for (const [, text] of source.matchAll(/\bwt\(\s*locale,\s*"((?:[^"\\]|\\.)*)"/gu)) {
      checked += 1;
      if (text !== "Details") assert.notEqual(copy.wt("en", text), text, text);
    }
  }
  assert.ok(checked > 150);
  const navigation = run(await read("src/lib/workspaceNavigation.ts"), {
    "@/lib/workspaceCopy": copy,
    "@/lib/admin": {},
    "@/lib/featureSwitches": { isFeatureOn: () => false },
    "@/lib/unfinishedFeatures": { showUnfinished: {} },
  });
  const label = (locale) => navigation.getWorkspaceNavigation("dashboard", locale, 0, true).settingsNavigation.at(-1).label;
  assert.equal(label("en"), "Admin area");
  assert.equal(label("de"), "Adminbereich");
});

test("account pages pass on the shared follow-up rate and the AI usage page has an English title", async () => {
  for (const file of ["page", "accountPages", "referral/page"]) {
    const source = await read(`src/app/settings/${file}.tsx`);
    assert.match(source, /getWorkspaceFollowupKpis\(workspace\.id\)/u, file);
    assert.match(source, /<WorkspaceShell[\s\S]*?followupCompletionRate=\{/u, file);
    assert.doesNotMatch(source, /getOpenFollowupCount/u, file);
  }
  assert.match(
    await read("src/app/settings/ai-usage/page.tsx"),
    /export \{ generateAccountMetadata as generateMetadata \} from "\.\.\/accountMetadata";/u,
  );
});

test("with the switch on, the WhatsApp card and dialog show the real connection state", async () => {
  const { grid, render } = await setUp();
  const { ChannelsGrid, channelGroups } = grid;
  const group = channelGroups.find(({ channels }) => channels.some(({ key }) => key === "whatsapp"));
  const whatsapp = group.channels.find(({ key }) => key === "whatsapp");
  globalThis.document = { body: {} };
  try {
    for (const [connection, label] of [
      [null, "Nicht verbunden"],
      [{ display_name: "Test", has_access_token: true }, "Verbunden"],
      [{ display_name: "Test", has_access_token: false }, "Erneut verbinden nötig"],
    ]) {
      const html = render(ChannelsGrid, {
        facebookLiveSetupStatus: ready, facebookConnection: null, instagramConnection: null,
        whatsappEnabled: true, whatsappConnection: connection, locale: "de",
      }, group.id, whatsapp, "");
      assert.ok(html.includes(`Status: ${label}</li>`), label);
      assert.doesNotMatch(html, /Status: Beta</u);
    }
  } finally {
    delete globalThis.document;
  }
});

for (const channel of ["facebook", "instagram"]) {
  test(`${channel}: switched off there is no connect button, an existing connection stays removable`, async () => {
    const { grid, render } = await setUp();
    const { ChannelsGrid, channelGroups } = grid;
    const card = channelGroups[0].channels.find(({ key }) => key === channel);
    const connectLabel = { facebook: /Eigene Facebook-Seite verbinden/u, instagram: /Eigenes Instagram-Konto verbinden/u }[channel];
    globalThis.document = { body: {} };
    try {
      const page = (on, extra, locale = "de") => render(ChannelsGrid, {
        facebookLiveSetupStatus: ready, facebookConnection: null, instagramConnection: null,
        instagramOAuthConfigured: true, metaChannelsEnabled: { ...bothOn, [channel]: on }, locale, ...extra,
      }, "global", card, "");
      assert.match(page(true, {}), connectLabel);
      const off = page(false, {});
      assert.doesNotMatch(off, connectLabel);
      assert.match(off, /Status: Nicht verfügbar/u);
      assert.match(off, /Eine neue Verbindung ist noch nicht möglich\./u);
      const english = page(false, {}, "en");
      assert.match(english, /Status: Unavailable/u);
      assert.match(english, /A new connection is not possible yet\./u);
      const stored = { ...connected, facebookConnection: { ...connected.facebookConnection, has_page_access_token: true }, instagramConnection: { ...connected.instagramConnection, has_access_token: true } };
      const kept = page(false, stored);
      assert.match(kept, /Status: Verbunden/u);
      // Card and dialog of this channel must not call a working connection unavailable.
      const [cards, dialog] = kept.split('role="dialog"');
      const card_ = cards.split("<article").find((entry) => entry.includes(`<h3>${card.name}</h3>`));
      for (const part of [card_, dialog]) {
        assert.match(part, /Deine Verbindung besteht weiter\. Neue Verbindungen sind derzeit nicht möglich\./u);
        assert.doesNotMatch(part, /Derzeit nicht verfügbar\. Eine neue Verbindung/u);
      }
      assert.match(kept, /Verbindung trennen/u);
      assert.match(kept, /DMs jetzt synchronisieren/u);
      assert.doesNotMatch(kept, /Kommentare freigeben|Berechtigung prüfen|DM-Zugriff prüfen/u);
    } finally {
      delete globalThis.document;
    }
  });
}

test("Instagram offers no comment approval where comments are not subscribed", async () => {
  const { grid, render } = await setUp();
  const { ChannelsGrid, channelGroups } = grid;
  const card = channelGroups[0].channels.find(({ key }) => key === "instagram");
  globalThis.document = { body: {} };
  try {
    const page = (extra) => render(ChannelsGrid, {
      facebookLiveSetupStatus: ready, ...connected, facebookConnection: null,
      instagramConnection: { ...connected.instagramConnection, has_access_token: true, scopes: [] },
      instagramOAuthConfigured: true, metaChannelsEnabled: bothOn, locale: "de", ...extra,
    }, "global", card, "");
    const dialog = (extra) => page(extra).split('role="dialog"')[1];
    assert.match(dialog({ instagramCommentsOffered: true }), />Kommentare freigeben</u);
    assert.doesNotMatch(dialog({ instagramCommentsOffered: false }), />Kommentare freigeben</u);
    assert.match(dialog({ instagramCommentsOffered: false }), /DM-Zugriff prüfen/u);
  } finally {
    delete globalThis.document;
  }
});

test("WhatsApp: switched off there is no connect form, a stored number stays removable", async () => {
  const { grid, shared, render } = await setUp();
  const { ChannelsGrid, channelGroups } = grid;
  const whatsapp = channelGroups[0].channels.find(({ key }) => key === "whatsapp");
  const box = run(await channel("WhatsAppConnectionBox"), shared).WhatsAppConnectionBox;
  const connection = { display_name: "Test", has_access_token: true };
  const stored = render(box, { connection, available: false, error: null, disabled: false, locale: "en" });
  assert.match(stored, /api\/integrations\/whatsapp\/disconnect/u);
  assert.match(stored, /WhatsApp is currently unavailable\./u);
  assert.doesNotMatch(stored, /whatsapp\/connect/u);
  globalThis.document = { body: {} };
  try {
    const page = (props) => render(ChannelsGrid, {
      facebookLiveSetupStatus: ready, facebookConnection: null, instagramConnection: null, locale: "de", ...props,
    }, "global", whatsapp, "");
    assert.match(page({ whatsappEnabled: false }), /Status: Nicht verfügbar/u);
    assert.match(page({ whatsappEnabled: false }), /Eine neue Verbindung ist noch nicht möglich\./u);
    assert.match(page({ whatsappEnabled: false, whatsappConnection: connection }), /Status: Nicht verfügbar/u);
  } finally {
    delete globalThis.document;
  }
});

/** Runs the grid as the browser does after a redirect and returns the opened dialog. */
async function returnTo(search, props, locale) {
  const effects = [];
  const opened = [];
  const { grid, render } = await setUp({
    useEffect: (effect) => effects.push(effect),
    useState: (initial) => [typeof initial === "function" ? initial() : initial, (value) => opened.push(value)],
  });
  const all = {
    facebookLiveSetupStatus: ready, facebookConnection: null, instagramConnection: null,
    metaChannelsEnabled: bothOn, locale, ...props,
  };
  const previous = { window: globalThis.window, document: globalThis.document };
  globalThis.window = {
    location: { search },
    requestAnimationFrame: (callback) => callback(),
    cancelAnimationFrame() {},
    addEventListener() {},
  };
  globalThis.document = { body: {} };
  try {
    render(grid.ChannelsGrid, all);
    effects[0]();
    const active = opened.find((value) => value?.key === "whatsapp");
    assert.ok(active, `${search} opens the WhatsApp dialog`);
    // Second render with the channel the effect picked.
    const second = await setUp();
    return second.render(second.grid.ChannelsGrid, all, "global", active, "").split('role="dialog"')[1];
  } finally {
    Object.assign(globalThis, previous);
  }
}

for (const [locale, unavailable, disconnected, failed] of [
  ["de", /Status: Nicht verfügbar/u, /Verbindung getrennt\./u, /Die Trennung konnte nicht bestätigt werden\./u],
  ["en", /Status: Unavailable/u, /Connection disconnected\./u, /The disconnection could not be confirmed\./u],
]) {
  test(`WhatsApp switched off, ${locale}: the return from disconnecting says unavailable and what happened`, async () => {
    // The WhatsApp box is stubbed in the harness; use the real one here.
    const { shared } = await setUp();
    const box = run(await channel("WhatsAppConnectionBox"), shared);
    const stubbed = { whatsappEnabled: false };
    for (const [search, props, message] of [
      ["?disconnected=whatsapp", { ...stubbed, whatsappDisconnected: true }, disconnected],
      ["?whatsapp_error=disconnect", { ...stubbed, whatsappError: "disconnect", whatsappConnection: { display_name: "Test", has_access_token: true } }, failed],
    ]) {
      realWhatsAppBox = box;
      try {
        const dialog = await returnTo(search, props, locale);
        assert.match(dialog, unavailable, search);
        assert.match(dialog, message, search);
        assert.doesNotMatch(dialog, />Beta<|Status: Beta|selbst beantworten|answer them yourself|whatsapp\/connect/u, search);
      } finally {
        realWhatsAppBox = null;
      }
    }
  });
}

/** Words that only a developer or the operator understands. */
const developerWords = /Webhook|serverseitig|server-side|on the server|Token|Berechtigungen: \d|Permissions: \d|inbound|outbound|Erstabgleich|je Thread|per thread|KI-Kontext|AI context|OAuth|Payment|payment|Serverkonfiguration|Server configuration|App-ID|App ID|Callback|inkrementell|incremental|Scraping/u;

/** The dialog of one channel as production shows it: no planned channels, no staging ingress. */
async function productionDialog(key, props, locale, imports = {}) {
  const { grid, render } = await setUp({}, { "@/lib/unfinishedFeatures": { showUnfinished: {} }, ...imports });
  const channel = grid.channelGroups[0].channels.find((entry) => entry.key === key);
  globalThis.document = { body: {} };
  try {
    return render(grid.ChannelsGrid, {
      facebookLiveSetupStatus: { ...ready, stagingIngressEnabled: false }, facebookConnection: null, instagramConnection: null,
      instagramOAuthConfigured: true, metaChannelsEnabled: bothOn, locale, ...props,
    }, "global", channel, "").split('role="dialog"')[1];
  } finally {
    delete globalThis.document;
  }
}
const customer = {
  facebookConnection: {
    page_id: "1208778912321696", page_name: "Testseite", webhook_subscribed: true, has_page_access_token: true,
    scopes: ["pages_messaging"], last_messenger_sync_at: "2026-08-10T08:00:00Z",
    last_messenger_sync_imported_inbound_count: 3, last_messenger_sync_imported_outbound_count: 2,
    last_messenger_sync_skipped_count: 7, last_comment_fetch_at: "2026-08-10T08:00:00Z", last_comment_fetch_count: 4,
  },
  instagramConnection: {
    unified: false, account_name: "testkonto", has_access_token: true, webhook_subscribed: true,
    scopes: ["instagram_business_basic"], last_messenger_sync_at: "2026-08-10T08:00:00Z",
    last_messenger_sync_imported_inbound_count: 5, last_messenger_sync_imported_outbound_count: 0,
  },
};
const commentScopes = {
  facebook: [["pages_read_engagement", "pages_read_user_content"]],
  instagram: [["instagram_business_manage_comments"], ["instagram_manage_comments"]],
};

for (const channel of ["facebook", "instagram"]) {
  test(`${channel}: a customer reads connected, last fetch with new messages and the comment approval`, async () => {
    for (const [locale, fetched, count, comments] of [
      ["de", /Letzter Abruf: 10\.08\.2026/u, /Zuletzt geladen: 5</u, /Kommentare: nicht freigegeben</u],
      ["en", /Last fetch: Aug 10, 2026/u, /Last loaded: 5</u, /Comments: not approved</u],
    ]) {
      const dialog = await productionDialog(channel, customer, locale);
      assert.match(dialog, fetched);
      assert.match(dialog, count);
      assert.match(dialog, comments);
      assert.match(dialog, locale === "de" ? /Status: Verbunden</u : /Status: Connected</u);
      assert.equal(dialog.match(developerWords)?.[0], undefined, locale);
      // Not connected yet.
      const empty = await productionDialog(channel, {}, locale);
      assert.equal(empty.match(developerWords)?.[0], undefined, `${locale} not connected`);
      assert.doesNotMatch(dialog + empty, /gescrapt|gespiegelt|Consumer|scraped|mirrored|consumer/u);
      // The buttons the operator uses on the test page do not exist here.
      assert.doesNotMatch(dialog + empty, /Staging|Instagram-Empfang|Instagram reception|Instagram-Abonnement|Instagram subscription/u);
    }
  });

  test(`${channel}: comments are offered for approval only while the approval is missing`, async () => {
    const approve = />Kommentare freigeben</u;
    assert.match(await productionDialog(channel, customer, "de"), approve);
    for (const scopes of commentScopes[channel]) {
      const key = `${channel}Connection`;
      const dialog = await productionDialog(channel, { [key]: { ...customer[key], scopes } }, "de");
      assert.doesNotMatch(dialog, approve, String(scopes));
      assert.match(dialog, /Kommentare: freigegeben</u, String(scopes));
    }
  });

  test(`${channel}: the instruction names the own click in FanMind and the close button is at the top`, async () => {
    for (const [locale, sentence, close] of [
      ["de", "Du sendest jede Antwort selbst, im Originalkanal oder, wo freigeschaltet, mit deinem Klick in FanMind.", "Schließen"],
      ["en", "You send every reply yourself, in the original channel or, where enabled, with your own click in FanMind.", "Close"],
    ]) {
      const dialog = await productionDialog(channel, {}, locale);
      assert.ok(dialog.includes(sentence), sentence);
      assert.doesNotMatch(dialog, /sende sie selbst im Originalkanal|send it yourself in the original channel/u);
      assert.ok(dialog.indexOf(`aria-label="${close}"`) < dialog.indexOf("modalBody"), "close button before the body");
    }
  });
}

test("WhatsApp: a connected number shows no token wording", async () => {
  const { shared } = await setUp();
  const box = run(await channel("WhatsAppConnectionBox"), shared);
  for (const locale of ["de", "en"]) {
    const dialog = await productionDialog("whatsapp", { whatsappEnabled: true, whatsappConnection: { display_name: "Test", has_access_token: true } }, locale, { "./WhatsAppConnectionBox": box });
    assert.match(dialog, /api\/integrations\/whatsapp\/disconnect/u);
    assert.equal(dialog.match(developerWords)?.[0], undefined, locale);
  }
});

test("the staging buttons for the operator exist on the staging system only", async () => {
  const { stagingFacebookIngressEnabled } = await import("../src/lib/facebookStagingIngressPolicy.mjs");
  const { stagingInstagramIngressEnabled, UNIFIED_APP } = await import("../src/lib/instagramUnifiedPolicy.mjs");
  const identity = await import("../src/lib/stagingOperatorIdentity.mjs");
  const staging = {
    FANMIND_STAGING_OPERATOR_SESSION_ENABLED: "true", FANMIND_RUNTIME_ENVIRONMENT: "staging",
    NEXT_PUBLIC_APP_URL: identity.STAGING_ORIGIN, NEXT_PUBLIC_SUPABASE_URL: identity.STAGING_AUTH_ORIGIN,
    FACEBOOK_APP_ID: UNIFIED_APP, INSTAGRAM_APP_ID: UNIFIED_APP, INSTAGRAM_LOGIN_MODE: "unified",
    FACEBOOK_APP_SECRET: "a".repeat(32), INSTAGRAM_APP_SECRET: "a".repeat(32), INSTAGRAM_UNIFIED_CONFIG_ID: "12345",
    FACEBOOK_REDIRECT_URI: `${identity.STAGING_ORIGIN}/api/integrations/facebook/callback`,
    INSTAGRAM_REDIRECT_URI: `${identity.STAGING_ORIGIN}/api/integrations/instagram/callback`,
  };
  const instagram = (env) => stagingInstagramIngressEnabled(env, identity.OPERATOR_USER, identity.OPERATOR_WORKSPACE, "fanmind.crm");
  assert.equal(stagingFacebookIngressEnabled(staging), true);
  assert.equal(instagram(staging), true);
  const production = { ...staging, FANMIND_RUNTIME_ENVIRONMENT: "production" };
  assert.equal(stagingFacebookIngressEnabled(production), false);
  assert.equal(instagram(production), false);
  // With the flags on, the buttons are still in the dialogs.
  assert.match(await productionDialog("facebook", { ...customer, facebookLiveSetupStatus: ready }, "de"), /Staging-Seitenabonnement prüfen.*Staging-Empfang aktivieren/u);
  assert.match(await productionDialog("instagram", { instagramConnection: { ...customer.instagramConnection, unified: true } }, "de"), /Instagram-Empfang aktivieren/u);
});

test("merging: fans of the same name stay apart when there is only a long sender id", async () => {
  const list = await read("src/app/fans/page.tsx");
  const start = list.indexOf("/** Without long sender ids");
  const { mergeTargetHandles } = run(`${list.slice(start, list.indexOf("const maxVisiblePlatformBadges", start))}\nexport { mergeTargetHandles };`.replace(/^/u, 'import { isProviderHandle } from "./filtering.mjs";\n'), {
    "./filtering.mjs": await import("../src/app/fans/filtering.mjs"),
  });
  assert.equal(mergeTargetHandles(["178414000000000001"]), "…000001");
  assert.notEqual(mergeTargetHandles(["178414000000000001"]), mergeTargetHandles(["178414000000000002"]));
  assert.equal(mergeTargetHandles(["10000000-0000-4000-8000-000000000001:41000000123"]), "…000123");
  assert.equal(mergeTargetHandles(["@sandra", "178414000000000001"]), "@sandra");
  assert.equal(mergeTargetHandles([]), "");
  assert.match(list, /mergeTargetHandles\(target\.handles\)/u);
});

test("the login page names the own click in FanMind in both languages", async () => {
  const login = await read("src/app/login/page.tsx");
  assert.match(login, /Du sendest jede Antwort selbst, im Originalkanal oder, wo freigeschaltet, mit deinem Klick in FanMind\./u);
  assert.match(login, /You send every reply yourself, in the original channel or, where enabled, with your own click in FanMind\./u);
  assert.doesNotMatch(login, /sendet der Nutzer selbst im Originalkanal|sent by the user in the original channel/u);
});

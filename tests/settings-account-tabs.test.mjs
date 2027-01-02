import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { auditActorLabel } from "../src/lib/auditActorLabel.mjs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const tabsSource = await readFile("src/app/settings/AccountTabs.tsx", "utf8");
const accountSectionsSource = await readFile("src/app/settings/AccountSections.tsx", "utf8");
const profilePageSource = await readFile("src/app/settings/profile/page.tsx", "utf8");
const packagePageSource = await readFile("src/app/settings/package/page.tsx", "utf8");
const invoicesPageSource = await readFile("src/app/settings/invoices/page.tsx", "utf8");
const aiUsagePageSource = await readFile("src/app/settings/ai-usage/page.tsx", "utf8");
const referralPageSource = await readFile("src/app/settings/referral/page.tsx", "utf8");

const expectedTabs = [
  ["profile", "/settings/profile", "Profil", "Profil & Workspace"],
  ["package", "/settings/package", "Paket", "Status & Optionen"],
  ["invoices", "/settings/invoices", "Rechnungen", "Archiv & PDF"],
  ["aiUsage", "/settings/ai-usage", "KI-Nutzung", "Aktionen & Schätzwerte"],
  ["referral", "/settings/referral", "Empfehlungen", "Link & Rabatt"],
];

test("settings account tabs are defined once in the complete canonical order", () => {
  const positions = expectedTabs.map(([key, href, label, meta]) => {
    const position = tabsSource.indexOf(`key: "${key}"`);
    assert.notEqual(position, -1, `missing tab key ${key}`);
    assert.match(tabsSource, new RegExp(`key: "${key}"[\\s\\S]*?href: "${href}"`));
    assert.match(tabsSource, new RegExp(`key: "${key}"[\\s\\S]*?label: "${label}"`));
    assert.match(tabsSource, new RegExp(`key: "${key}"[\\s\\S]*?meta: "${meta}"`));
    return position;
  });
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
  assert.equal((tabsSource.match(/href: "\/settings\//g) ?? []).length, 5);
});

test("all five account routes render the shared tab component with the correct active page", () => {
  assert.match(accountSectionsSource, /<AccountTabs activePage=\{activePage\} locale=\{locale\} \/>/);
  assert.match(profilePageSource, /renderSettingsAccountPage\("profile"/);
  assert.match(packagePageSource, /renderSettingsAccountPage\("package"/);
  assert.match(invoicesPageSource, /renderSettingsAccountPage\("invoices"/);
  assert.match(aiUsagePageSource, /<AccountTabs activePage="aiUsage" locale=\{locale\} \/>/);
  assert.match(referralPageSource, /<AccountTabs activePage="referral" locale=\{locale\} \/>/);
});

test("settings pages no longer keep separate manual tab lists", () => {
  for (const [file, source] of [
    ["src/app/settings/AccountSections.tsx", accountSectionsSource],
    ["src/app/settings/ai-usage/page.tsx", aiUsagePageSource],
    ["src/app/settings/referral/page.tsx", referralPageSource],
  ]) {
    assert.doesNotMatch(source, /const\s+(ACCOUNT_TABS|accountTabs|SETTINGS_ACCOUNT_TABS)\s*=\s*\[/, file);
  }
});

const settingsSources = [
  "src/app/settings/page.tsx",
  "src/app/settings/AccountSections.tsx",
  "src/app/settings/accountPages.tsx",
  "src/app/settings/ReferralCopyButton.tsx",
  "src/app/settings/referral/page.tsx",
  "src/app/settings/support/page.tsx",
  "src/app/settings/account-deletion/page.tsx",
  "src/app/settings/account-deletion/AccountDeletionClient.tsx",
  "src/components/BillingPortalButton.tsx",
  "src/components/BillingCheckoutButton.tsx",
];

async function loadSettingsCopy() {
  const modules = {};
  for (const [name, path] of [["@/lib/workspaceCopy", "src/lib/workspaceCopy.ts"], ["st", "src/lib/settingsCopy.ts"]]) {
    const { outputText } = ts.transpileModule(await readFile(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    const target = { exports: {} };
    new Function("module", "exports", "require", outputText)(target, target.exports, (id) => modules[id]);
    modules[name] = target.exports;
  }
  return modules.st.st;
}

function eachNode(path, source, visit) {
  const walk = (node) => {
    visit(node);
    ts.forEachChild(node, walk);
  };
  walk(ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
}

const german = /[äöüßÄÖÜ]|\b(?:und|oder|der|die|das|dem|den|ein|eine|kein|keine|nicht|noch|wird|wurde|werden|ist|für|von|zum|zur|mit|bei|nach|auf|ab|Paket|Datum|Betrag|Rechnung|Rechnungen|Hinweis|Steuern?|Telefon|Ort|Land|Profil|Konto|Einstellungen|Aktiv|Aktuell|Aktionen|Anfragen|Ansehen|Monat|Monate|Tag|Kopiert|Nutzer|kündbar|offen|bezahlt|geschlossen|vorbereitet|Vorher)\b/u;

test("account pages show no fixed German text in English and unchanged German", async () => {
  const st = await loadSettingsCopy();
  const sameInBoth = /^(?:Workspace|Demo|PDF|Status|Referral Growth Window|FanMind|Coming Soon|—)$/u;
  let checked = 0;
  for (const path of settingsSources) {
    eachNode(path, await readFile(path, "utf8"), (node) => {
      if (ts.isJsxText(node) && /\p{L}{2}/u.test(node.text)) {
        const text = node.text.trim();
        assert.ok(sameInBoth.test(text) || /^The settings and the consent text below/u.test(text), `${path}: untranslated "${text}"`);
      }
      if (!ts.isCallExpression(node)) return;
      const name = node.expression.getText();
      if (name !== "t" && name !== "st") return;
      const strings = [];
      const collect = (child) => {
        // Comparisons such as status === "scheduled" are codes, not visible text.
        if (ts.isBinaryExpression(child) && child.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) return;
        if (ts.isStringLiteral(child)) strings.push(child.text);
        ts.forEachChild(child, collect);
      };
      node.arguments.forEach(collect);
      for (const text of strings) {
        checked += 1;
        assert.equal(st("de", text), text);
        if (german.test(text)) assert.notEqual(st("en", text), text, `${path}: "${text}"`);
        assert.doesNotMatch(st("en", text), german, `${path}: "${text}"`);
      }
    });
  }
  assert.ok(checked > 150, `only ${checked} texts found`);
});

test("server messages and package data of the account pages have an English version", async () => {
  const st = await loadSettingsCopy();
  const { AI_TIER_IDS, formatAiTierPrice, getAiTierConfig } = await import("../src/config/aiTiers.mjs");
  const { evaluateReferralWorkspaceEligibility } = await import("../src/lib/referralPolicy.mjs");
  const texts = new Set(AI_TIER_IDS.flatMap((id) => {
    const tier = getAiTierConfig(id);
    return [tier.name, tier.description, tier.publicStatus, formatAiTierPrice(tier), ...tier.features];
  }));
  for (const workspace of [null, { billing_status: "demo_free" }, {}, { monthly_fee_cents: 1 }]) texts.add(evaluateReferralWorkspaceEligibility(workspace).reason);
  // Error, status and package texts reach the pages as plain strings.
  for (const [path, skip] of [
    ["src/app/settings/actions.ts", /^Kündigung zurückgenommen\.$/u],
    ["src/lib/settingsNotices.ts"],
    ["src/app/settings/AccountSections.tsx", /^Noch nicht hinterlegt$/u],
    ["src/app/settings/account-deletion/AccountDeletionClient.tsx"],
    ["src/app/settings/referral/page.tsx"],
    ["src/app/api/account-deletion/route.ts"],
    ["src/app/api/billing/checkout/route.ts"],
    ["src/lib/customerBilling.ts"],
    ["src/lib/billing.ts"],
  ]) {
    eachNode(path, await readFile(path, "utf8"), (node) => {
      if (!ts.isStringLiteral(node) || !german.test(node.text) || skip?.test(node.text)) return;
      // Bilingual lines (locale === "en" ? ... : ...) already carry their English text.
      if (ts.isConditionalExpression(node.parent) && /"en"$/u.test(node.parent.condition.getText())) return;
      texts.add(node.text);
    });
  }
  for (const text of texts) {
    assert.equal(st("de", text), text);
    assert.doesNotMatch(st("en", text), german, text);
  }
  assert.equal(st("en", "„PLZ“ darf höchstens 24 Zeichen lang sein."), "“Postal code” can be at most 24 characters long.");
  assert.equal(st("en", "Workspace-Name ist erforderlich."), "Workspace name is required.");
  assert.equal(st("en", "referrals konnte nicht geladen werden (404)."), "referrals could not be loaded (404).");
  assert.equal(st("en", "Freier Text eines Kunden"), "Freier Text eines Kunden");
});

test("English deletion phrases are mapped to the phrases the server accepts", async () => {
  const st = await loadSettingsCopy();
  const { ACCOUNT_DELETION_CONFIRMATION_PHRASE, ACCOUNT_DELETION_CANCEL_PHRASE } = await import("../src/lib/accountDeletionPolicy.mjs");
  const client = await readFile("src/app/settings/account-deletion/AccountDeletionClient.tsx", "utf8");
  assert.ok(client.includes(`const REQUEST_PHRASE = "${ACCOUNT_DELETION_CONFIRMATION_PHRASE}";`));
  assert.ok(client.includes(`const CANCEL_PHRASE = "${ACCOUNT_DELETION_CANCEL_PHRASE}";`));
  assert.equal(st("en", ACCOUNT_DELETION_CONFIRMATION_PHRASE), "DELETE ACCOUNT");
  assert.equal(st("en", ACCOUNT_DELETION_CANCEL_PHRASE), "CANCEL DELETION REQUEST");
  assert.match(client, /confirmation === requestPhrase \? REQUEST_PHRASE : confirmation/u);
  assert.match(client, /cancelConfirmation === cancelPhrase \? CANCEL_PHRASE : cancelConfirmation/u);
});

test("English account pages set an English browser title and German pages keep the layout title", async () => {
  const metadata = await readFile("src/app/settings/accountMetadata.ts", "utf8");
  assert.match(metadata, /locale === "en" \? \{ title: \{ absolute: "FanMind – AI CRM for fan communication" \} \} : \{\}/u);
  for (const page of ["", "profile/", "package/", "invoices/", "referral/", "support/"]) {
    const source = await readFile(`src/app/settings/${page}page.tsx`, "utf8");
    assert.match(source, /export \{ generateAccountMetadata as generateMetadata \} from "\.\.?\/accountMetadata";/u, page || "settings");
  }
});

test("contract card texts reach 4.5:1 on the card and its tiles", async () => {
  const css = (await readFile("src/app/settings/profile/profile.module.css", "utf8")).replace(/\r\n/gu, "\n");
  const rule = (selector) => css.split(`\n${selector} {`)[1].split("\n}")[0];
  const colors = (text) => [...text.matchAll(/rgba?\(([^)]+)\)|#([0-9a-f]{6})\b/giu)].map(([, list, hex]) =>
    hex ? [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16)) : list.split(",").map(Number));
  const background = (selector) => colors(rule(selector).split(/background:/u)[1].split(";")[0]);
  const over = ([r, g, b, alpha = 1], below) => [r, g, b].map((value, index) => value * alpha + below[index] * (1 - alpha));
  const luminance = (color) => color.map((value) => value / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const contrast = (a, b) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };
  assert.match(css, /\.managementCard \.headerCopy,\n\.managementCard \.cancelBox p \{/u);
  const textColor = (selector) => colors(rule(selector).split(/(?:^|\n) *color:/u)[1].split(";")[0])[0];
  // Lightest page background of the brightest theme (.fanmind-theme-light).
  const page = [31, 42, 68];
  const [from, to, base] = background(".managementCard");
  const [tile] = background(".subscriptionGrid div");
  for (const stop of [from, to]) {
    const card = over(stop, over(base, page));
    for (const color of [[248, 251, 255], textColor(".managementCard .cancelBox p"), textColor(".cancelBox summary")]) {
      assert.ok(contrast(color, card) >= 4.5, `card: ${contrast(color, card).toFixed(2)}`);
    }
    for (const selector of [".subscriptionGrid dt", ".subscriptionGrid dd"]) {
      const ratio = contrast(textColor(selector), over(tile, card));
      assert.ok(ratio >= 4.5, `${selector}: ${ratio.toFixed(2)}`);
    }
  }
  // The support page is light in the light color scheme, so it must not use the light muted shell text.
  assert.match(await readFile("src/app/settings/support/page.tsx", "utf8"), /"--fanmind-shell-muted":"var\(--foreground\)"/u);
});

async function redirectTargetOf(route, query) {
  const load = async (path, require) => {
    const { outputText } = ts.transpileModule(await readFile(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    new Function("exports", "require", outputText)(exports, require);
    return exports;
  };
  let target;
  const navigation = { redirect: (url) => { target = url; } };
  let helper;
  try {
    helper = await load("src/app/settings/redirectWithQuery.ts", () => navigation);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const page = await load(`src/app/settings/${route}/page.tsx`, (id) => (id === "next/navigation" ? navigation : helper));
  await page.default({ searchParams: Promise.resolve(query) });
  return target;
}

test("legacy settings routes keep the query and always redirect to their fixed internal target", async () => {
  for (const [route, path] of [["billing", "/settings/invoices"], ["plan", "/settings/package"]]) {
    assert.equal(await redirectTargetOf(route, {}), path);
    assert.equal(await redirectTargetOf(route, { lang: "en" }), `${path}?lang=en`);
    assert.equal(await redirectTargetOf(route, { lang: "de" }), `${path}?lang=de`);

    const target = await redirectTargetOf(route, { lang: ["en", "de"], next: "https://example.com/?a=1&b=2", skipped: undefined });
    const url = new URL(target, "http://localhost");
    assert.equal(url.origin, "http://localhost");
    assert.equal(url.pathname, path);
    assert.deepEqual([...url.searchParams], [["lang", "en"], ["lang", "de"], ["next", "https://example.com/?a=1&b=2"]]);
  }
});

test("the log of a cancellation never stores the customer's email address", async () => {
  const requests = [];
  const exports = {};
  const workspace = { id: "workspace", owner_user_id: "user", stripe_subscription_id: "sub_Synthetic", subscription_cancel_requested_at: "2027-01-01T00:00:00Z" };
  let stripeError = null, logFails = false;
  const modules = {
    "@/lib/capacityBillingTarget.mjs": { isCapacityCheckoutWorkspace: () => false },
    "next/navigation": { redirect(url) { throw new Error(url); } },
    "@/lib/supabase/server": {
      getSupabaseServerUser: async () => ({ data: { user: { id: "user", email: "customer@example.test" } } }),
      getUserWorkspaceDashboard: async () => ({ workspace }),
    },
    "@/lib/supabase/config": { getSupabaseApiKeyHeaders: () => ({}), getSupabaseRestUrl: (table) => table },
    "@/lib/subscriptionCancellation": { resolveSubscriptionCancellation: () => ({ canSelfService: true, effectiveEndAt: "2027-02-01T00:00:00Z", stripeCancelAtPeriodEnd: true }) },
    "@/lib/stripeBilling": { updateStripeSubscriptionCancellation: async () => ({ error: stripeError }) },
  };
  runInNewContext(ts.transpileModule(await readFile("src/app/settings/actions.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, AbortSignal, process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic" } },
    require: (name) => modules[name] ?? {},
    fetch: async (url, init) => { requests.push({ url, body: init.body, signal: init.signal }); if (logFails && url === "operations_audit_log") throw new Error("log"); return new Response(null, { status: 201 }); },
  });
  for (stripeError of [null, new Error("stripe")]) for (const action of ["requestSubscriptionCancellation", "revokeSubscriptionCancellation"]) {
    workspace.subscription_cancel_requested_at = action.startsWith("revoke") ? "2027-01-01T00:00:00Z" : null;
    await assert.rejects(exports[action](), /settings\/package/u);
  }
  const entries = requests.filter(({ url }) => url === "operations_audit_log");
  assert.deepEqual(entries.map(({ body }) => [JSON.parse(body).actor_user_id, JSON.parse(body).outcome]), [["user", "success"], ["user", "success"], ["user", "failure"], ["user", "failure"]]);
  for (const { body } of requests) assert.doesNotMatch(body, /customer@example|actor_email|sub_Synthetic/u);
  for (const { signal } of entries) assert.ok(signal instanceof AbortSignal, "the log never holds the customer back");
  [logFails, stripeError] = [true, null];
  workspace.subscription_cancel_requested_at = null;
  await assert.rejects(exports.requestSubscriptionCancellation(), /cancel_saved/u, "a failed log entry does not undo the cancellation");
});

test("the admin log names the customer without an address and still tells an admin apart", () => {
  assert.equal(auditActorLabel({ actor_email: "admin@example.test", actor_user_id: "admin" }), "admin@example.test");
  assert.equal(auditActorLabel({ actor_user_id: "user", action: "subscription_cancellation_request" }), "Nutzer");
  assert.equal(auditActorLabel({ actor_user_id: "admin", action: "free_access_ai_limit_changed" }), "Admin");
  assert.equal(auditActorLabel({ actor_email: null, actor_user_id: null }), "System");
});

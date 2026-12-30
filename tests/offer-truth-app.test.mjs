import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

import { capacityPricingKnowledge } from "../src/lib/capacityRegistrationPolicy.mjs";
import { getDemoInvoicesForWorkspace } from "../src/lib/customerBillingPolicy.mjs";
import * as support from "../src/lib/publicSupportPolicy.mjs";

// Owner decisions of 2026-12-29 for the signed-in app, the admin area and the support answers.
const read = async (path) => (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
const appFiles = [
  "src/app/settings/AccountSections.tsx",
  "src/app/settings/AccountTabs.tsx",
  "src/lib/settingsCopy.ts",
  "src/lib/dashboardFeatures.ts",
  "src/lib/fanmindCopy.ts",
  "src/lib/customerBillingPolicy.mjs",
  "src/lib/customerBilling.ts",
  "src/lib/publicSupportPolicy.mjs",
  "src/lib/capacityRegistrationPolicy.mjs",
  "src/app/billing/pending/page.tsx",
  "src/app/billing/success/page.tsx",
  "src/app/admin/billing/page.tsx",
];

function load(source, modules = {}) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const target = { exports: {} };
  const element = (type, props) => ({ type, props: props ?? {} });
  const known = { "react/jsx-runtime": { jsx: element, jsxs: element, Fragment: "fragment" }, ...modules };
  new Function("module", "exports", "require", outputText)(target, target.exports, (id) => known[id] ?? { default: {} });
  return target.exports;
}

function nodes(tree, match, found = []) {
  if (Array.isArray(tree)) tree.forEach((child) => nodes(child, match, found));
  else if (tree && typeof tree === "object") {
    if (match(tree)) found.push(tree);
    nodes(tree.props?.children, match, found);
  }
  return found;
}

function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join(" ");
  if (tree && typeof tree === "object") return text(tree.props?.children);
  return typeof tree === "string" || typeof tree === "number" ? String(tree) : "";
}

const Checkout = () => null;
const unfinished = load(await read("src/lib/unfinishedFeatures.ts")).showUnfinished;
const AiTiers = await import("../src/config/aiTiers.mjs");
const workspaceCopy = load(await read("src/lib/workspaceCopy.ts"));
const settingsCopy = load(await read("src/lib/settingsCopy.ts"), { "@/lib/workspaceCopy": workspaceCopy });
const billing = load(await read("src/lib/billing.ts"), {
  "@/lib/demoMode": { isDemoWorkspace: () => false },
  "@/lib/paymentTermsActivationPolicy.mjs": { CURRENT_PAYMENT_TERMS_VERSION: "test" },
});

async function renderPackage(workspace, { locale = "de", capacityManagement = null, adminAccess = false, showUnfinished = unfinished } = {}) {
  const { PackageSettingsSection } = load(await read("src/app/settings/AccountSections.tsx"), {
    "@/config/aiTiers.mjs": AiTiers,
    "@/lib/capacityRegistrationPolicy.mjs": await import("../src/lib/capacityRegistrationPolicy.mjs"),
    "@/lib/subscriptionCancellation": await import("../src/lib/subscriptionCancellationPolicy.mjs"),
    "@/lib/publicDailyPlanPolicy.mjs": await import("../src/lib/publicDailyPlanPolicy.mjs"),
    "@/lib/adminCrmAccessPolicy.mjs": { isAdminCrmAccessWorkspace: () => adminAccess },
    "@/lib/billing": billing,
    "@/lib/dashboardFeatures": { getCommercialOptionLabel: String, getWorkspacePlanLabel: String },
    "@/lib/settingsCopy": settingsCopy,
    "@/lib/unfinishedFeatures": { showUnfinished },
    "@/components/BillingCheckoutButton": { BillingCheckoutButton: Checkout },
    "@/components/CapacityPackageSelection": { CapacityPackageSelection: "capacity-selection" },
    "@/components/ComingSoonMark": { ComingSoonMark: "coming-soon" },
    "./AccountTabs": { SETTINGS_ACCOUNT_TABS: [] },
  });
  const tree = PackageSettingsSection({ workspace, locale, capacityManagement, cancelAction() {}, revokeCancelAction() {} });
  const cards = nodes(tree, (node) => node.type === "article");
  return {
    names: cards.map((card) => text(nodes(card, (node) => node.type === "h3"))),
    cards,
    text: text(tree),
    checkouts: nodes(tree, (node) => node.type === Checkout),
    mails: nodes(tree, (node) => node.type === "a" && /^mailto:/u.test(node.props.href ?? "")),
  };
}

const workspace = (commercial_option, extra = {}) => ({
  id: "w", name: "Synthetic", plan_id: "starter", commercial_option, billing_status: "active", ...extra,
});
const capacityManagement = {
  currentPackage: "capacity_199", cancellationPending: false, cancellationIntent: null, canCancel: true, canRequest: false, pending: null,
};
const starterNames = ["Starter Flex", "Starter 12 Monate", "Starter 12 months"];

test("the app no longer mentions a 990 euro setup fee in German or English", async () => {
  for (const path of appFiles) {
    const source = await read(path);
    assert.doesNotMatch(source, /990\s*€|€\s*990|99_?000|Pilot Setup/u, path);
    assert.doesNotMatch(source, /[1-9]\d*\s*€ (?:Setup|Einrichtung)|€[1-9]\d* setup/u, path);
  }
});

test("no app text offers SEPA or a bank payment", async () => {
  for (const path of appFiles) {
    const source = await read(path);
    assert.doesNotMatch(source, /SEPA[- ](?:Lastschrift|Bestätigung|via|direct)|Lastschrift|Überweisung|bank transfer/u, path);
  }
  assert.doesNotMatch(await read("src/lib/billing.ts"), /return "[^"]*SEPA/u);
  // The state stays: Stripe reports every submitted but unconfirmed payment with it.
  const label = billing.getBillingStatusLabel("pending_sepa_mandate");
  assert.equal(label, "Zahlungsbestätigung offen");
  assert.equal(settingsCopy.st("en", label), "Awaiting payment confirmation");
  assert.match(await read("src/app/admin/billing/page.tsx"), /<div className=\{styles\.methodList\}><div><strong>Kreditkarte<\/strong><span>[^<]*<\/span><\/div><\/div>/u);
});

test("only a customer with exactly this Starter contract sees its card, without a purchase or change offer", async () => {
  for (const locale of ["de", "en"]) {
    for (const [option, name] of [["starter_paid_setup", "Starter Flex"], ["starter_no_setup_commitment", locale === "en" ? "Starter 12 months" : "Starter 12 Monate"]]) {
      // Every state, including those where a checkout would otherwise be offered.
      for (const billing_status of ["active", "pending_sepa_mandate", "payment_failed", "past_due", "cancelled", null]) {
        const view = await renderPackage(workspace(option, { billing_status }), { locale });
        assert.deepEqual(view.names.filter((item) => starterNames.includes(item)), [name], `${option} ${billing_status}`);
        assert.equal(view.checkouts.length, 0, `${option} ${billing_status}`);
        assert.equal(view.mails.length, 0, `${option} ${billing_status}`);
        assert.match(text(view.cards[0]), locale === "en" ? /€312\/month/u : /312 €\/Monat/u);
      }
    }
  }
});

test("everybody else sees no Starter card and no Starter add-on", async () => {
  const others = [
    [workspace("pilot_only", { plan_id: "pilot", billing_status: "demo_free" })],
    [workspace("internal_daily_test", { plan_id: "pilot" })],
    [workspace("growth_preview", { plan_id: "growth" })],
    // The plan ID "starter" alone is no proof of the former package.
    [workspace(null)],
    [workspace("pilot_only", { plan_id: "pilot" }), { capacityManagement }],
    [workspace("starter_paid_setup"), { capacityManagement }],
    [workspace("starter_paid_setup"), { adminAccess: true }],
  ];
  for (const [row, options] of others) {
    const view = await renderPackage(row, options);
    assert.deepEqual(view.names.filter((item) => starterNames.includes(item) || /^KI /u.test(item)), [], JSON.stringify(row));
    assert.doesNotMatch(view.text, /Starter-|\+[12]00 €/u, JSON.stringify(row));
  }
});

test("nobody sees an add-on that cannot be booked, the switch brings all of them back", async () => {
  const planned = ["Reichweitenanalyse", "Kampagnen-Insights", "Custom Add-on"];
  for (const locale of ["de", "en"]) {
    for (const [row, options] of [[workspace("starter_paid_setup")], [workspace(null)], [workspace("pilot_only"), { capacityManagement }]]) {
      const view = await renderPackage(row, { ...options, locale });
      assert.equal(nodes(view.cards, (node) => node.type === "coming-soon").length, 0);
      assert.doesNotMatch(view.text, /Coming Soon|Roadmap|KI Plus|KI Ultra|AI Plus|AI Ultra|Kampagnen|Campaign|Custom Add-on/u);
    }
  }
  assert.deepEqual((await renderPackage(workspace("starter_paid_setup"))).names, ["Starter Flex", "KI Standard"]);
  // Without any add-on the heading above them is gone as well.
  assert.doesNotMatch((await renderPackage(workspace(null))).text, /Zusatzpakete/u);

  const showUnfinished = Object.fromEntries(Object.keys(unfinished).map((key) => [key, true]));
  assert.deepEqual((await renderPackage(workspace(null), { showUnfinished })).names, planned);
  const starter = await renderPackage(workspace("starter_paid_setup"), { showUnfinished });
  assert.deepEqual(starter.names, ["Starter Flex", "KI Standard", "KI Plus", "KI Ultra", ...planned]);
  assert.match(starter.text, /Zusatzpakete[\s\S]*KI Plus und KI Ultra sind noch nicht buchbar/u);
});

test("Daily testers keep their own card and payment button", async () => {
  const daily = (billing_status) => workspace("internal_daily_test", { plan_id: "pilot", billing_status });
  assert.equal((await renderPackage(daily("active"))).names[0], "Daily");
  assert.equal((await renderPackage(daily("payment_failed"))).checkouts.length, 1);
});

test("the referral tab is not rendered, its page and definition stay", async () => {
  const { AccountTabs, SETTINGS_ACCOUNT_TABS } = load(await read("src/app/settings/AccountTabs.tsx"), {
    "next/link": { default: "a" },
  });
  assert.ok(SETTINGS_ACCOUNT_TABS.some((tab) => tab.key === "referral"));
  for (const locale of ["de", "en"]) {
    for (const activePage of ["profile", "referral"]) {
      const links = nodes(AccountTabs({ activePage, locale }), (node) => node.props?.href).map((node) => node.props.href);
      assert.deepEqual(links, ["/settings/profile", "/settings/package", "/settings/invoices", "/settings/ai-usage"]);
    }
  }
  assert.match(await read("src/app/settings/referral/page.tsx"), /getWorkspaceReferralSummary/u);
});

test("support answers state prices, cancellation and payment like the legal texts", async () => {
  for (const answer of [support.publicSupportPricingReply("de"), capacityPricingKnowledge()]) {
    assert.match(answer, /FanMind 99: 99 €\/Monat; FanMind 199: 199 €\/Monat; FanMind 312: 312 €\/Monat/u);
    assert.match(answer, /monatlich zum Ende des bezahlten Monats kündbar/u);
    assert.match(answer, /nur mit Kreditkarte/u);
    assert.doesNotMatch(answer, /Starter|Daily|Empfehl|Referral|€\/Tag/u);
  }
  const english = support.publicSupportPricingReply("en");
  assert.match(english, /cancelled monthly, effective at the end of the paid month/u);
  assert.match(english, /credit card only/u);
  assert.match(support.PUBLIC_SUPPORT_INSTRUCTIONS, /monatlich zum Ende des bezahlten Monats kündbar\. Gezahlt wird nur mit Kreditkarte/u);
  assert.match(support.PUBLIC_SUPPORT_INSTRUCTIONS, /versendet keine Nachrichten automatisch/u);
  for (const path of ["src/app/agb/page.tsx", "src/app/zahlungsbedingungen/page.tsx"]) {
    assert.match(await read(path), /monatlich zum Ende des bezahlten Monats kündbar/u, path);
  }
});

test("stored contract names are labelled correctly and demo invoices show a current package", async () => {
  const features = load(await read("src/lib/dashboardFeatures.ts"), {
    "@/lib/billing": billing, "@/lib/plans": {}, "@/lib/publicDailyPlanPolicy.mjs": await import("../src/lib/publicDailyPlanPolicy.mjs"),
  });
  assert.equal(features.getCommercialOptionLabel("starter_paid_setup"), "Starter Flex · 312 €/Monat · monatlich kündbar");
  assert.equal(features.getCommercialOptionLabel("starter_no_setup_commitment"), "Starter 12 Monate · 312 €/Monat · 12 Monate Bindung");
  const admin = await read("src/app/admin/billing/page.tsx");
  assert.match(admin, /option === "starter_paid_setup"\) return "Starter Flex";/u);
  assert.match(admin, /option === "starter_no_setup_commitment"\) return "Starter 12 Monate";/u);
  const invoices = getDemoInvoicesForWorkspace({ name: "FanMind Demo Workspace", billing_status: "demo_free" });
  assert.deepEqual(invoices.map((invoice) => [invoice.total, invoice.description]), Array(2).fill([9900, "FanMind 99 · Monatspaket"]));
});

test("the product showcase addresses the user, not a team", async () => {
  assert.doesNotMatch(await read("src/components/landing/ProductShowcaseSection.tsx"), /dein Team|your team/iu);
});

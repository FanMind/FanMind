import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import * as dailyPolicy from "../src/lib/publicDailyPlanPolicy.mjs";

const require = createRequire(import.meta.url);
const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");

function run(code, globals = {}) {
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), outputText)(exports, require, ...Object.values(globals));
  return exports;
}

const { wt } = run(await read("src/lib/workspaceCopy.ts"));
const { showUnfinished } = run(await read("src/lib/unfinishedFeatures.ts"));

const folders = ["fans", "dashboard", "inbox", "top-fans", "followups", "channels", "reach", "reactivation", "account-deletion"];
const files = [
  "src/lib/workspaceNavigation.ts", "src/lib/plans.ts", "src/lib/settingsNotices.ts", "src/app/settings/page.tsx",
  "src/app/settings/accountPages.tsx", "src/components/onboarding/OnboardingMaster.tsx",
  "src/components/CapacityPackageSelection.tsx",
];
for (const folder of folders) {
  const base = new URL(`../src/app/${folder}/`, import.meta.url);
  for (const file of await readdir(base, { recursive: true })) {
    if (file.endsWith(".tsx")) files.push(`src/app/${folder}/${file.replaceAll("\\", "/")}`);
  }
}

test("no workspace page names a setup fee, bank debit, former quotas or internal package words", async () => {
  for (const path of files) {
    const source = await read(path);
    assert.doesNotMatch(source, /990\s*€|€\s*Setup|Pilot \/ Setup|einmalige Einrichtung|Lastschrift|Bankeinzug/u, path);
    assert.doesNotMatch(source, /Starter Option|Starter-Funktionen|Starter: 1 E-Mail|1 \/ 3 \/ 10|Capacity-(?:v2|Sandbox)|Zielpaket|Referral-Rabatt/u, path);
  }
  const copy = await read("src/lib/workspaceCopy.ts");
  assert.doesNotMatch(copy, /SEPA direct|SEPA confirmation|email inbox\. Growth|1 \/ 3 \/ 10/u);
});

test("the dashboard names an existing contract without offering anything", async () => {
  const source = await read("src/app/dashboard/page.tsx");
  const start = source.indexOf("function getWorkspaceDisplay(");
  const { getWorkspaceDisplay } = run(
    `${source.slice(start, source.indexOf("\nfunction ", start + 1))}\nexport { getWorkspaceDisplay };`,
    {
      ...dailyPolicy,
      isAdminCrmAccessWorkspace: (workspace) => workspace.admin === true,
      adminCrmAccessLabel: () => "Dauerhaft kostenlos",
      getCommercialOptionLabel: String,
      formatEuro: String,
    },
  );
  const label = (workspace) => {
    const { packageName, commercialOptionName } = getWorkspaceDisplay(workspace);
    return [packageName, commercialOptionName];
  };
  const starter = (commercial_option) => ({ plan_id: "starter", commercial_option, setup_fee_cents: 99000, monthly_fee_cents: 31200 });
  assert.deepEqual(label(starter("starter_paid_setup")), ["Starter Flex", "312 €/Monat · monatlich kündbar"]);
  assert.deepEqual(label(starter("starter_no_setup_commitment")), ["Starter 12 Monate", "312 €/Monat · 12 Monate"]);
  // The monthly packages are stored as "pilot": never shown as Starter, Pilot or Setup.
  assert.equal(label({ plan_id: "pilot", commercial_option: "pilot_only" })[0], "FanMind-Paket");
  assert.equal(label({ plan_id: "pilot", commercial_option: "internal_daily_test" })[0], "Daily");
  assert.equal(label({ admin: true })[0], "Starter CRM");
  assert.equal(label({ member_safe_projection: true })[0], "Teamzugang");
  assert.notEqual(wt("en", "Zahlungsbestätigung offen"), "Zahlungsbestätigung offen");
});

test("the referral programme is hidden on the settings page and linked from no workspace page", async () => {
  assert.equal(showUnfinished.referralProgram, false);
  const settings = await read("src/app/settings/page.tsx");
  assert.match(settings, /\{showUnfinished\.referralProgram \? \(\n\s*<section\n[^>]*referralPanel[^>]*id="referral-growth-window"/u);
  assert.match(settings, /const referralSummary = workspace && showUnfinished\.referralProgram/u);
  for (const path of files) assert.doesNotMatch(await read(path), /["'`]\/settings\/referral|#referral-growth-window/u, path);
  assert.match(await read("src/app/settings/referral/page.tsx"), /getWorkspaceReferralSummary/u);
});

test("FanMind offers no sending through Telegram, whatever the environment switch says", async () => {
  assert.equal(showUnfinished.telegramSend, false);
  const page = await read("src/app/fans/[id]/page.tsx");
  const [, expression] = page.match(/telegramSendEnabled=\{\n?([\s\S]*?)\n\s*\}\n/u) ?? [];
  assert.ok(expression);
  const enabled = (flag, value) =>
    new Function("showUnfinished", "process", `return ${expression.trim()};`)(
      { telegramSend: flag }, { env: { FANMIND_ENABLE_TELEGRAM_SEND: value } },
    );
  assert.equal(enabled(false, "true"), false);
  assert.equal(enabled(true, "true"), true);
  assert.equal(enabled(true, "false"), false);

  const replies = await read("src/app/fans/[id]/AiReplySuggestions.tsx");
  assert.match(replies, /const canSendTelegram =\n\s*telegramSendEnabled &&/u);
  assert.match(replies, /\{canSendTelegram \? \(/u);
  assert.match(replies, /originalChannelAction\.href/u);
  // The inbox must not sound as if FanMind sent a reply after an approval.
  assert.doesNotMatch(await read("src/app/inbox/page.tsx"), /nach Freigabe gesendet|sent only after approval/u);
});

test("the package selection states prices, cancellation and payment in both languages", async () => {
  const source = await read("src/components/CapacityPackageSelection.tsx");
  assert.match(source, /Monatlich zum Ende des bezahlten Monats kündbar\. Zahlung nur mit Kreditkarte\./u);
  assert.match(source, /Cancel monthly, effective at the end of the paid month\. Payment by credit card only\./u);
});

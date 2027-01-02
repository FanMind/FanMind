import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const folder = mkdtempSync(path.join(tmpdir(), "fanmind-switches-"));
const file = path.join(folder, ".fanmind-feature-switches.json");

// The module gets its own process, so no other test sees these settings.
function load(source, { imports = {}, env = {}, fetch } = {}) {
  const { outputText } = ts.transpileModule(readFileSync(source, "utf8"), {
    compilerOptions: { esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", "process", "fetch", "console", outputText)(
    exports,
    (name) => (name in imports ? imports[name] : name === "server-only" ? {} : require(name)),
    { env: { FANMIND_RUNTIME_SETTINGS_FILE: path.join(folder, "settings.json"), ...env }, cwd: () => folder },
    fetch,
    { error(message) { errors.push(message); } },
  );
  return exports;
}

const memory = Symbol.for("fanmind.feature-switches");
const errors = [];
let switches;
/** A new server process knows nothing of an earlier choice. */
function restart(options) {
  delete globalThis[memory];
  switches = load("src/lib/featureSwitches.ts", options);
}
restart();
const keys = Object.keys(switches.featureSwitches);
const on = () => keys.filter((key) => switches.isFeatureOn(key));
const ready = { OPENAI_API_KEY: "synthetic", FANMIND_SUPPORT_CENTRE_ENABLED: "true", FANMIND_PUBLIC_DEMO_ENABLED: "true" };

test.after(() => { delete globalThis[memory]; rmSync(folder, { recursive: true, force: true }); });
test.beforeEach(() => { rmSync(file, { force: true }); errors.length = 0; restart(); });

test("without a saved choice today's state counts, a file that was never readable turns everything off", () => {
  assert.deepEqual(on(), ["aiReplies", "publicHelp", "publicDemo"]);
  for (const broken of ["", "{", "null", "[]"]) {
    restart();
    writeFileSync(file, broken);
    assert.deepEqual(on(), [], broken);
    assert.equal(switches.getSwitchFileState().problem, "damaged");
  }
  for (const damaged of ["true", "null", "{}", '{"enabled":"true"}']) {
    writeFileSync(file, `{"aiReplies":${damaged}}`);
    assert.deepEqual(on(), ["publicHelp", "publicDemo"], damaged);
  }
});

/** A server process whose reads fail while `fail.code` is set. */
function restartWithFailingReads() {
  const fs = require("node:fs");
  const fail = { code: null };
  restart({ imports: { "node:fs": { ...fs, readFileSync(...args) {
    if (fail.code) throw Object.assign(new Error(fail.code), { code: fail.code });
    return fs.readFileSync(...args);
  } } } });
  return fail;
}

test("a failed read keeps the last known choice and never overwrites the file", () => {
  const fail = restartWithFailingReads();
  switches.saveFeatureSwitch("publicHelp", false, "admin");
  const before = readFileSync(file, "utf8");
  for (const code of ["EACCES", "EMFILE", "EIO"]) {
    fail.code = code;
    assert.deepEqual(on(), ["aiReplies", "publicDemo"], code);
    assert.equal(switches.getSwitchFileState().problem, "unreadable");
    assert.throws(() => switches.saveFeatureSwitch("publicHelp", true, "admin"), /feature_switches_unreadable/u);
    assert.throws(() => switches.saveAdminNumber("aiMonthlyWarningUsd", 50, "admin"), /feature_switches_unreadable/u);
    assert.throws(() => switches.confirmSwitches("admin"), /feature_switches_unreadable/u);
  }
  assert.equal(readFileSync(file, "utf8"), before);
  assert.deepEqual(errors, ["feature_switches_unreadable"], "logged once, with a fixed code");
  fail.code = null;
  assert.equal(switches.getSwitchFileState().problem, null);
});

test("a choice that was only read after a restart also survives a failed read", () => {
  switches.saveFeatureSwitch("publicDemo", false, "admin");
  const fail = restartWithFailingReads();
  assert.deepEqual(on(), ["aiReplies", "publicHelp"]);
  fail.code = "EIO";
  assert.deepEqual(on(), ["aiReplies", "publicHelp"]);
});

test("turning off works without saving, until a save or a restart", async () => {
  const fail = restartWithFailingReads();
  switches.saveFeatureSwitch("publicHelp", true, "admin");
  const before = readFileSync(file, "utf8");
  fail.code = "EIO";
  const off = { feature: "aiReplies", enabled: "false", confirmed: "yes" };
  history.length = 0;
  assert.equal(await press("switchFeatureAction", off), "/admin/settings?switch=off_unsaved");
  assert.deepEqual(history[0][0], { setting: "aiReplies", from: true, to: false, saved: false });
  assert.deepEqual([on(), switches.isHeldOff("aiReplies")], [["publicHelp", "publicDemo"], true]);
  assert.equal(await press("switchFeatureAction", { ...off, enabled: "true" }), "/admin/settings?switch=unreadable");
  fail.code = null;
  assert.equal(readFileSync(file, "utf8"), before);
  assert.deepEqual(on(), ["publicHelp", "publicDemo"], "still off when the file is back");
  assert.equal(await problem([]), "unsaved");
  // The next save of anything writes it down.
  switches.saveAdminNumber("aiMonthlyWarningUsd", 50, "admin");
  assert.equal(await problem([]), null);
  restart();
  assert.deepEqual(on(), ["publicHelp", "publicDemo"]);
  assert.equal(await problem([history[0][0]]), null, "it was saved in the end");
});

test("an unsaved off that is on again after a restart is reported until the admin decides", async () => {
  const fail = restartWithFailingReads();
  switches.saveFeatureSwitch("publicHelp", true, "admin");
  fail.code = "EIO";
  history.length = 0;
  await press("switchFeatureAction", { feature: "publicHelp", enabled: "false", confirmed: "yes" });
  restart();
  assert.equal(switches.isFeatureOn("publicHelp"), true);
  const changes = async () => latestChanges(history.map(([metadata]) => ({ metadata })).reverse());
  assert.equal(await problem(await changes()), "on_again");
  await press("confirmSwitchesAction", { shown: JSON.stringify(switches.currentSwitchState()) });
  assert.equal(await problem(await changes()), null);
});

const latestChanges = (rows) => load("src/lib/operations.ts", {
  env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic" }, fetch: async () => Response.json(rows),
  imports: { "@/lib/paymentAlerts.mjs": {}, "@/lib/supabase/config": { getSupabaseHeaders: () => ({}), getSupabaseRestUrl: (table) => `https://example.test/${table}` } },
}).getLatestSwitchChanges();

test("only a switch replaces a damaged file, and it turns nothing else on", () => {
  switches.saveFeatureSwitch("aiReplies", false, "admin");
  assert.deepEqual(on(), ["publicHelp", "publicDemo"]);
  assert.equal(switches.getSavedSwitches().aiReplies.updatedBy, "admin");

  writeFileSync(file, "{");
  assert.deepEqual(on(), ["publicHelp", "publicDemo"], "the last known choice stays");
  assert.throws(() => switches.saveAdminNumber("aiMonthlyWarningUsd", 50, "admin"), /feature_switches_damaged/u);
  assert.equal(readFileSync(file, "utf8"), "{");
  restart();
  switches.saveFeatureSwitch("publicDemo", true, "admin");
  assert.deepEqual(on(), ["publicDemo"]);
});

const problem = (changed) => load("src/app/admin/settings/switchProblem.ts", { imports: {
  "@/lib/featureSwitches": switches, "@/lib/operations": { getLatestSwitchChanges: async () => changed.map((item) => (typeof item === "string" ? { setting: item } : item)) },
} }).findSwitchProblem();

test("a lost file stays reported until every earlier choice is saved again", async () => {
  assert.equal(await problem([]), null);
  switches.saveFeatureSwitch("publicDemo", false, "admin");
  switches.saveFeatureSwitch("publicHelp", false, "admin");
  switches.saveAdminNumber("aiMonthlyWarningUsd", 50, "admin");
  const changed = ["publicDemo", "publicHelp", "aiMonthlyWarningUsd", "all", "removedLater"];
  assert.equal(await problem(changed), null);
  rmSync(file);
  assert.equal(await problem([]), "lost");
  assert.deepEqual(on(), ["aiReplies"], "until a restart the choice stays");

  restart();
  assert.equal(await problem(changed), "lost");
  switches.saveFeatureSwitch("publicDemo", false, "admin");
  assert.equal(await problem(changed), "lost", "one switch is not enough");
  const shown = JSON.stringify(switches.currentSwitchState());
  assert.equal(await press("confirmSwitchesAction", { shown }, { admin: false }), "/dashboard");
  assert.equal(await press("confirmSwitchesAction", { shown: "{}" }), "/admin/settings?switch=changed");
  assert.equal(await problem(changed), "lost");
  assert.equal(await press("confirmSwitchesAction", { shown }), "/admin/settings?switch=confirmed");
  assert.equal(await problem(changed), null);
  assert.equal(JSON.stringify(switches.currentSwitchState()), shown, "confirming changes nothing");
  assert.match(readFileSync("src/app/admin/billing/AdminOverview.tsx", "utf8"), /if \(switchProblem\)[\s\S]*\/admin\/settings/u);
});

test("the test site keeps its own files, and a release or a restore leaves them alone", async () => {
  const paths = [];
  const env = { NODE_ENV: "production", FANMIND_RUNTIME_SETTINGS_FILE: "" };
  for (const runtime of ["staging", "production", undefined]) {
    restart({ env: { ...env, FANMIND_RUNTIME_ENVIRONMENT: runtime }, imports: { "node:fs": { readFileSync(name) { paths.push(name); return "{}"; } } } });
    switches.getSavedSwitches();
  }
  const name = path.basename(file);
  assert.deepEqual(paths.map((item) => item.replaceAll("\\", "/")), [`/var/www/fanmind-staging/${name}`, `/var/www/fanmind/${name}`, `/var/www/fanmind/${name}`]);
  const daily = [];
  for (const runtime of ["staging", "production", undefined]) {
    const settings = load("src/lib/runtimeProductSettings.ts", { env: { ...env, FANMIND_RUNTIME_ENVIRONMENT: runtime }, imports: {
      "node:fs/promises": { readFile: async (pathname) => { daily.push(pathname); return "{}"; } },
      "@/lib/publicDailyTestPlanPolicy.mjs": { getPublicDailyBetaStatus: () => ({ enabled: false, updatedAt: null }) },
    } });
    await settings.getPublicDailyBetaStatusFromServer();
  }
  const live = "/var/www/fanmind/.fanmind-runtime-settings.json";
  assert.deepEqual(daily, ["/var/www/fanmind-staging/.fanmind-runtime-settings.json", live, live]);
  const copies = readFileSync(".github/workflows/deploy-staging.yml", "utf8").split("rsync --archive --delete").slice(1);
  assert.equal(copies.length, 2);
  for (const copy of copies) for (const kept of [name, path.basename(live)]) assert.ok(copy.split('"$SOURCE_DIR/"')[0].includes(`--exclude '${kept}'`), kept);
});

test("the settings file is private and leaves no temporary file behind", () => {
  switches.saveFeatureSwitch("aiReplies", false, "admin");
  // Windows has no such file modes.
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(readdirSync(folder), [path.basename(file)]);
});

test("amounts stay in their range and a damaged one counts as not set", () => {
  const key = "aiMonthlyWarningUsd";
  assert.equal(switches.getAdminNumber(key), null);
  for (const bad of ["0", "10001", "1.5", "-5", "", "abc", "1e3", null, undefined]) assert.equal(switches.parseAdminNumber(key, bad), null, String(bad));
  assert.throws(() => switches.saveAdminNumber(key, 0, "admin"));
  switches.saveAdminNumber(key, 50, "admin");
  assert.equal(switches.getAdminNumber(key), 50);
  assert.deepEqual(on(), ["aiReplies", "publicHelp", "publicDemo"]);
  writeFileSync(file, `{"${key}":{"value":-1}}`);
  assert.equal(switches.getAdminNumber(key), null);
});

const history = [];
async function press(action, values, { admin = true, env = ready, historyWorks = true } = {}) {
  const stop = (to) => { throw new Error(to); };
  const actions = load("src/app/admin/settings/actions.ts", { imports: {
    "next/cache": { revalidatePath() {} },
    "next/navigation": { redirect: stop },
    "@/lib/admin": { requirePlatformAdmin: async () => (admin ? { id: "admin", email: "admin@example.test" } : stop("/dashboard")) },
    "@/lib/featureSwitches": switches,
    "@/lib/operations": { SWITCHES_CONFIRMED: "all", recordSwitchChange: async (change, by) => { if (historyWorks) history.push([change, by.email]); return historyWorks; } },
    "./switchReadiness": load("src/app/admin/settings/switchReadiness.ts", { env, imports: {
      "@/lib/featureSwitches": switches, "@/lib/supabase/config": {},
    } }),
  } });
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return actions[action](form).then(() => assert.fail("no redirect"), (error) => error.message);
}

test("switching needs an admin, a confirmation and, only for turning on, a ready server", async () => {
  const off = { feature: "publicDemo", enabled: "false", confirmed: "yes" };
  assert.equal(await press("switchFeatureAction", off, { admin: false }), "/dashboard");
  assert.equal(await press("switchFeatureAction", { ...off, confirmed: "" }), "/admin/settings?switch=invalid");
  assert.equal(await press("switchFeatureAction", { ...off, feature: "constructor" }), "/admin/settings?switch=invalid");
  assert.equal(switches.isFeatureOn("publicDemo"), true);

  assert.equal(await press("switchFeatureAction", off, { env: {} }), "/admin/settings?switch=off");
  assert.equal(await press("switchFeatureAction", { ...off, enabled: "true" }, { env: {} }), "/admin/settings?switch=not_ready");
  assert.equal(switches.isFeatureOn("publicDemo"), false);
  assert.equal(await press("switchFeatureAction", { ...off, enabled: "true" }), "/admin/settings?switch=on");
  assert.equal(switches.isFeatureOn("publicDemo"), true);

  const amount = { number: "aiMonthlyWarningUsd", value: "75" };
  assert.equal(await press("saveAdminNumberAction", amount, { admin: false }), "/dashboard");
  assert.equal(await press("saveAdminNumberAction", { ...amount, value: "0" }), "/admin/settings?switch=range");
  assert.equal(await press("saveAdminNumberAction", amount), "/admin/settings?switch=saved");
  assert.equal(switches.getAdminNumber("aiMonthlyWarningUsd"), 75);
});

test("every change is kept with person, old and new value, and a failed entry stops nothing", async () => {
  history.length = 0;
  const off = { feature: "aiReplies", enabled: "false", confirmed: "yes" };
  const amount = { number: "aiMonthlyWarningUsd", value: "75" };
  await press("switchFeatureAction", off);
  await press("saveAdminNumberAction", amount);
  await press("saveAdminNumberAction", { ...amount, value: "80" });
  assert.deepEqual(history, [
    [{ setting: "aiReplies", from: true, to: false }, "admin@example.test"],
    [{ setting: "aiMonthlyWarningUsd", from: null, to: 75 }, "admin@example.test"],
    [{ setting: "aiMonthlyWarningUsd", from: 75, to: 80 }, "admin@example.test"],
  ]);
  assert.equal(await press("switchFeatureAction", { ...off, feature: "publicDemo" }, { historyWorks: false }), "/admin/settings?switch=off&history=failed");
  assert.equal(switches.isFeatureOn("publicDemo"), false);
  writeFileSync(file, "{");
  assert.equal(await press("saveAdminNumberAction", amount), "/admin/settings?switch=damaged");
  assert.equal(history.length, 3);

  let sent;
  const operations = (respond) => load("src/lib/operations.ts", {
    env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic" }, fetch: async (url, init) => { sent = { url, ...init }; return respond(); },
    imports: { "@/lib/paymentAlerts.mjs": {}, "@/lib/supabase/config": { getSupabaseHeaders: () => ({}), getSupabasePublicConfig: () => null, getSupabaseRestUrl: (table) => `https://example.test/${table}` } },
  });
  const change = { setting: "aiReplies", from: true, to: false };
  const admin = { id: "admin", email: "admin@example.test" };
  assert.equal(await operations(() => Response.json([{}])).recordSwitchChange(change, admin), true);
  const row = JSON.parse(sent.body);
  assert.ok(sent.url.endsWith("/operations_audit_log"));
  assert.deepEqual([row.actor_user_id, row.actor_email, row.outcome, row.metadata], ["admin", "admin@example.test", "success", change]);
  assert.deepEqual(await latestChanges([{ metadata: change }, { metadata: { ...change, to: true } }, { metadata: null }]), [change], "only the newest counts");
  // The table refuses actions that contain these words.
  assert.doesNotMatch(row.action, /secret|token|apikey|api_key|password|bearer/iu);
  for (const broken of [() => new Response("", { status: 500 }), () => { throw new Error("offline"); }]) {
    assert.equal(await operations(broken).recordSwitchChange(change, admin), false);
    assert.equal(await operations(broken).getSwitchHistory(), null);
    assert.deepEqual(await operations(broken).getLatestSwitchChanges(), []);
  }
});

test("the visitor switch never stops the help of signed-in customers, the AI switch stops both", () => {
  const help = load("src/lib/customerHelp.ts", { imports: { "@/lib/featureSwitches": switches } });
  const visitor = new Request("https://example.test/", { headers: { "x-customer-help": "true" } });
  const customer = help.markCustomerHelp(new Request("https://example.test/"));
  const state = () => [help.isAiHelpOn(visitor), help.isAiHelpOn(customer), help.isAiHelpOn()];
  assert.deepEqual(state(), [true, true, true]);
  switches.saveFeatureSwitch("publicHelp", false, "admin");
  assert.deepEqual(state(), [false, true, true]);
  switches.saveFeatureSwitch("publicHelp", true, "admin");
  switches.saveFeatureSwitch("aiReplies", false, "admin");
  assert.deepEqual(state(), [false, false, false]);
  for (const word of ["Website-Chat", "Hilfe"]) assert.ok(switches.featureSwitches.aiReplies.whenOff.includes(word), word);
});

test("channels and sales show what the server really allows", async () => {
  const channelAvailability = await import("../src/lib/channelAvailability.mjs");
  const status = (env, { chain = true, frozen = false, terms = "v1" } = {}) => load("src/app/admin/settings/serverStatus.ts", { env, imports: {
    "@/lib/capacityBillingTarget.mjs": { CAPACITY_COMMERCIAL_TERMS_VERSION: terms },
    "@/lib/channelAvailability.mjs": channelAvailability,
    "@/lib/stripeBillingWriteFreeze.mjs": { isStripeBillingWriteFrozen: () => frozen },
    "@/lib/stripeCapacityCheckout": { canSellCapacityPackage: () => true, capacityChainLivemode: () => true, capacitySandboxCustomerChainEnabled: () => chain },
  } });
  const instagram = (env) => status({ FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_INSTAGRAM_ENABLED: "true", ...env }).channelStatus()[0];
  assert.equal(instagram({}).state, "blocked");
  assert.equal(instagram({ FANMIND_INSTAGRAM_WORKSPACE_ID: "wrong" }).state, "blocked");
  assert.match(instagram({ FANMIND_INSTAGRAM_WORKSPACE_ID: "11111111-1111-4111-8111-111111111111" }).text, /eigene Konten/u);
  assert.match(instagram({ FANMIND_INSTAGRAM_WORKSPACE_ID: "all" }).text, /alle Kunden/u);
  assert.equal(instagram({ FANMIND_INSTAGRAM_ENABLED: "false" }).state, "off");

  const capacity = { installed: true, policy: { globalCapacityEnabled: true, emergencySpendFreeze: false, packageSalesEnabled: { capacity_99: true } } };
  assert.equal(status({}).package99Status(capacity, true).state, "on");
  assert.match(status({}).package99Status(capacity, false).text, /kaufen\. Es fehlt noch: Steuer/u);
  for (const options of [{ chain: false }, { frozen: true }]) assert.equal(status({}, options).package99Status(capacity, true).state, "blocked");
  assert.match(status({}, { chain: false, terms: null }).package99Status(capacity, true).text, /Zahlungsbedingungen, Freigabe der Zahlung/u);
});

test("the saved warning amount replaces the server amount in the AI costs", async () => {
  const usage = load("src/lib/adminAiUsage.ts", {
    env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic", FANMIND_AI_ADMIN_MONTHLY_BUDGET_CENTS: "1000" },
    fetch: async () => new Response("[]", { headers: { "content-range": "*/0" } }),
    imports: {
      "@/lib/featureSwitches": switches,
      "@/lib/supabase/config": { getSupabaseHeaders: () => ({}), getSupabaseRestUrl: (table) => `https://example.test/${table}` },
      "@/lib/aiUsageCostMetrics.mjs": await import("../src/lib/aiUsageCostMetrics.mjs"),
      "@/lib/aiUsageDashboardMetrics.mjs": await import("../src/lib/aiUsageDashboardMetrics.mjs"),
    },
  });
  const budget = async () => JSON.stringify((await usage.getAdminAiUsageSummary()).summary);
  assert.match(await budget(), /"budgetCents":1000\b/u);
  switches.saveAdminNumber("aiMonthlyWarningUsd", 75, "admin");
  assert.match(await budget(), /"budgetCents":7500\b/u);
});

test("the page reloads its warnings after a confirmation was saved, also from the menu", async () => {
  const run = async (ok, props = {}) => {
    let refreshed = 0;
    const jsx = (type, attributes) => ({ type, ...attributes });
    const { NotificationActions } = load("src/app/admin/operations/NotificationActions.tsx", {
      fetch: async () => ({ ok }),
      imports: {
        react: { useState: (value) => [value, () => {}] }, "react/jsx-runtime": { jsx, jsxs: jsx },
        "next/navigation": { useRouter: () => ({ refresh: () => { refreshed += 1; } }) },
        "../billing/adminBilling.module.css": {},
      },
    });
    const view = NotificationActions({ item: { id: "1", title: "", updated_at: "", read_at: null, acknowledged_at: null }, ...props });
    await view.children[1].onClick();
    return refreshed;
  };
  assert.equal(await run(true), 1);
  assert.equal(await run(true, { onUpdated: async () => { throw new Error("offline"); } }), 1);
  assert.equal(await run(false), 0);
});

test("a switch only adds a stop: the server settings stay in charge", () => {
  const read = (source) => readFileSync(source, "utf8");
  assert.match(read("src/lib/demoProtection.ts"), /process\.env\.FANMIND_PUBLIC_DEMO_ENABLED === "true" && isFeatureOn\("publicDemo"\)/u);
  const help = read("src/app/api/public-support/route.ts");
  assert.ok(help.indexOf('FANMIND_SUPPORT_CENTRE_ENABLED!=="true"') < help.indexOf("!isAiHelpOn(request)"));
  assert.ok(help.indexOf("!isAiHelpOn(request)") < help.indexOf("api.openai.com"));
  // Channels and sales have no switch here.
  assert.deepEqual(keys, ["aiReplies", "publicHelp", "publicDemo"]);
  assert.doesNotMatch(read("src/app/admin/settings/actions.ts"), /instagram|facebook|whatsapp|stripe|capacity/iu);
});

test("the Daily message names the state that really applies", async () => {
  const { dailyMessage, withHistoryNote } = load("src/app/admin/settings/dailyMessage.ts");
  const on = { enabled: true, cleanupRequired: false, neverSet: false };
  const off = { ...on, enabled: false };
  assert.equal(dailyMessage("failed", on), "Nicht gespeichert. Daily ist noch an.");
  assert.equal(dailyMessage("failed", { ...off, cleanupRequired: true }), "Nicht gespeichert. Daily ist noch aus.");
  assert.match(dailyMessage("busy", on), /an anderer Stelle geändert wird\. Daily ist jetzt an/u);
  assert.match(dailyMessage(undefined, { ...off, cleanupRequired: true, neverSet: true }), /noch nichts gespeichert/u);
  assert.match(dailyMessage("disabled_cleanup_required", { ...off, cleanupRequired: true }), /Zahlungslinks müssen noch/u);
  assert.match(dailyMessage("enabled", on), /eingeschaltet/u);
  assert.match(dailyMessage("disabled", off), /ausgeschaltet/u);
  assert.match(dailyMessage("enabled", off), /ausgeschaltet/u, "an old address never claims that Daily is on");
  assert.equal(dailyMessage(undefined, on), null);
  assert.equal(withHistoryNote("Gespeichert.", false), "Gespeichert.");
  assert.match(withHistoryNote("Gespeichert.", true), /^Gespeichert\. Nur der Eintrag unter „Letzte Änderungen“ hat nicht geklappt\.$/u);
  for (const [file, use] of [["page.tsx", "withHistoryNote(message, Boolean(result) && historyFailed)"], ["QuickSettings.tsx", "withHistoryNote(message.text, historyFailed)"]]) {
    assert.ok(readFileSync(`src/app/admin/settings/${file}`, "utf8").includes(use), file);
  }

  const status = async (code) => load("src/lib/runtimeProductSettings.ts", { imports: {
    "node:fs/promises": { readFile: async () => { throw Object.assign(new Error(code), { code }); } }, "@/lib/publicDailyTestPlanPolicy.mjs": {},
  } }).getPublicDailyBetaStatusFromServer();
  assert.deepEqual(await status("ENOENT"), { enabled: false, updatedAt: null, cleanupRequired: true, neverSet: true });
  assert.equal((await status("EACCES")).neverSet, false, "an unreadable file is not a missing one");
});

test("the history names Daily, and Daily never counts as a lost switch", async () => {
  const settings = readFileSync("src/app/admin/settings/QuickSettings.tsx", "utf8");
  assert.match(settings, /\[DAILY_SETTING\]: \{ name: "Daily für neue Anmeldungen" \}/u);
  assert.match(readFileSync("src/lib/operations.ts", "utf8"), /DAILY_SETTING = "dailyBeta"/u);
  assert.ok(!switches.isFeatureKey("dailyBeta"));
});

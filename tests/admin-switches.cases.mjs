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
    compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", "process", "fetch", "console", outputText)(
    exports,
    (name) => (name in imports ? imports[name] : name === "server-only" ? {} : require(name)),
    { env: { FANMIND_RUNTIME_SETTINGS_FILE: path.join(folder, "settings.json"), ...env }, cwd: () => folder },
    fetch,
    { error() {} },
  );
  return exports;
}

const switches = load("src/lib/featureSwitches.ts");
const keys = Object.keys(switches.featureSwitches);
const on = () => keys.filter((key) => switches.isFeatureOn(key));
const ready = { OPENAI_API_KEY: "synthetic", FANMIND_SUPPORT_CENTRE_ENABLED: "true", FANMIND_PUBLIC_DEMO_ENABLED: "true" };

test.after(() => rmSync(folder, { recursive: true, force: true }));
test.beforeEach(() => rmSync(file, { force: true }));

test("without a saved choice today's state counts, unreadable settings turn everything off", () => {
  assert.deepEqual(on(), ["aiReplies", "publicHelp", "publicDemo"]);
  for (const broken of ["", "{", "null", "[]"]) {
    writeFileSync(file, broken);
    assert.deepEqual(on(), [], broken);
  }
  for (const damaged of ["true", "null", "{}", '{"enabled":"true"}']) {
    writeFileSync(file, `{"aiReplies":${damaged}}`);
    assert.deepEqual(on(), ["publicHelp", "publicDemo"], damaged);
  }
});

test("a choice changes one switch, and repairing a broken file turns nothing else on", () => {
  switches.saveFeatureSwitch("aiReplies", false, "admin");
  assert.deepEqual(on(), ["publicHelp", "publicDemo"]);
  assert.equal(switches.getSavedSwitches().aiReplies.updatedBy, "admin");

  writeFileSync(file, "{");
  switches.saveFeatureSwitch("publicDemo", true, "admin");
  assert.deepEqual(on(), ["publicDemo"]);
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

async function press(action, values, { admin = true, env = ready } = {}) {
  const stop = (to) => { throw new Error(to); };
  const actions = load("src/app/admin/settings/actions.ts", { imports: {
    "next/cache": { revalidatePath() {} },
    "next/navigation": { redirect: stop },
    "@/lib/admin": { requirePlatformAdmin: async () => (admin ? { id: "admin" } : stop("/dashboard")) },
    "@/lib/featureSwitches": switches,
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

test("a switch only adds a stop: the server settings stay in charge", () => {
  const read = (source) => readFileSync(source, "utf8");
  assert.match(read("src/lib/demoProtection.ts"), /process\.env\.FANMIND_PUBLIC_DEMO_ENABLED === "true" && isFeatureOn\("publicDemo"\)/u);
  const help = read("src/app/api/public-support/route.ts");
  assert.ok(help.indexOf('FANMIND_SUPPORT_CENTRE_ENABLED!=="true"') < help.indexOf('!isFeatureOn("aiReplies")||!isFeatureOn("publicHelp")'));
  assert.ok(help.indexOf('isFeatureOn("publicHelp")') < help.indexOf("api.openai.com"));
  // Channels and sales have no switch here.
  assert.deepEqual(keys, ["aiReplies", "publicHelp", "publicDemo"]);
  assert.doesNotMatch(read("src/app/admin/settings/actions.ts"), /instagram|facebook|whatsapp|stripe|capacity/iu);
});

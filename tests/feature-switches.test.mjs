import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(file, imports = {}) {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, (name) => {
    if (name in imports) return imports[name];
    return name === "server-only" ? {} : require(name);
  });
  return exports;
}

const folder = mkdtempSync(path.join(tmpdir(), "fanmind-switches-"));
const file = path.join(folder, ".fanmind-feature-switches.json");
process.env.FANMIND_RUNTIME_SETTINGS_FILE = path.join(folder, "settings.json");
test.after(() => rmSync(folder, { recursive: true, force: true }));
test.beforeEach(() => {
  rmSync(file, { force: true });
  delete globalThis[Symbol.for("fanmind.feature-switches")];
});

const switches = load("src/lib/featureSwitches.ts");
const keys = ["fanLists", "ownAnalytics", "campaigns"];
const on = () => keys.filter((key) => switches.isFeatureOn(key));

test("new parts stay off without a saved choice and with a damaged file", () => {
  assert.deepEqual(on(), []);
  for (const broken of ["", "{", "null", '{"campaigns":true}', '{"campaigns":{"enabled":"true"}}']) {
    writeFileSync(file, broken);
    assert.deepEqual(on(), [], broken);
  }
});

test("the settings page shows every switch once", () => {
  const groups = readFileSync("src/app/admin/settings/QuickSettings.tsx", "utf8").split("const groups")[1].split("];\n")[0];
  for (const key of Object.keys(switches.featureSwitches)) assert.equal(groups.split(`"${key}"`).length, 2, key);
});

async function press(feature, enabled, tables = []) {
  const requests = [];
  const readiness = load("src/app/admin/settings/switchReadiness.ts", {
    "@/lib/featureSwitches": switches,
    "@/lib/supabase/config": {
      getSupabaseHeaders: (key) => ({ key }),
      getSupabaseRestUrl: (table) => `https://db.example.test/rest/v1/${table}`,
    },
  });
  const { switchFeatureAction } = load("src/app/admin/settings/actions.ts", {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: (to) => { throw new Error(to); } },
    "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin", email: "admin@example.test" }) },
    "@/lib/featureSwitches": switches,
    "@/lib/operations": { recordSwitchChange: async () => true },
    "./switchProblem": {},
    "./switchReadiness": readiness,
  });
  const saved = [globalThis.fetch, process.env.SUPABASE_SERVICE_ROLE_KEY];
  process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
  globalThis.fetch = async (url, { method }) => {
    const table = url.pathname.split("/").at(-1);
    requests.push(`${method} ${table}`);
    return new Response(null, { status: tables.includes(table) ? 200 : 404 });
  };
  const form = new FormData();
  for (const [name, value] of Object.entries({ feature, enabled, confirmed: "yes" })) form.set(name, value);
  try {
    await switchFeatureAction(form);
  } catch ({ message }) {
    return { to: message.replace("/admin/settings?switch=", ""), requests };
  } finally {
    globalThis.fetch = saved[0];
    if (saved[1] === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = saved[1];
  }
}

test("lists and analytics need nothing more, campaigns need both tables and can always be turned off", async () => {
  for (const key of ["fanLists", "ownAnalytics"]) {
    assert.equal((await press(key, "true")).to, "on");
    assert.equal((await press(key, "false")).to, "off");
  }
  const missing = await press("campaigns", "true", ["workspace_campaigns"]);
  assert.equal(missing.to, "not_ready");
  assert.deepEqual(missing.requests, ["HEAD workspace_campaigns", "HEAD workspace_campaign_recipients"]);
  assert.deepEqual(on(), []);
  assert.equal((await press("campaigns", "true", ["workspace_campaigns", "workspace_campaign_recipients"])).to, "on");
  assert.deepEqual(on(), ["campaigns"]);
  assert.equal((await press("campaigns", "false")).to, "off");
  assert.deepEqual(on(), []);
});

test("the menu follows the switches", () => {
  const menu = () =>
    load("src/lib/workspaceNavigation.ts", {
      "@/components/WorkspaceShell": {},
      "@/lib/admin": { isPlatformAdminEmail: () => false },
      "@/lib/featureSwitches": switches,
      "@/lib/unfinishedFeatures": { showUnfinished: {} },
      "@/lib/workspaceCopy": { wt: (_, text) => text },
    }).getWorkspaceNavigation("fans").savedViews.map(({ href }) => href);
  assert.deepEqual(menu(), ["/top-fans"]);
  for (const key of keys) switches.saveFeatureSwitch(key, true, "admin");
  assert.deepEqual(menu(), ["/top-fans", "/campaigns", "/reach"]);
});

import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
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
test.beforeEach(() => rmSync(file, { force: true }));

const switches = load("src/lib/featureSwitches.ts");
const keys = Object.keys(switches.featureSwitches);
const on = () => keys.filter((key) => switches.isFeatureOn(key));

test("everything is off without a saved choice and with unreadable settings", () => {
  assert.deepEqual(keys, ["fanLists", "ownAnalytics", "campaigns"]);
  assert.deepEqual(on(), []);
  for (const broken of ["", "{", "null", "[]", '{"campaigns":true}', '{"campaigns":{"enabled":"true"}}', '{"campaigns":null}']) {
    writeFileSync(file, broken);
    assert.deepEqual(on(), [], broken);
  }
});

test("one switch changes at once, leaves the others alone and can be turned off again", () => {
  switches.saveFeatureSwitch("fanLists", true, "admin");
  switches.saveFeatureSwitch("campaigns", true, "admin");
  assert.deepEqual(on(), ["fanLists", "campaigns"]);
  switches.saveFeatureSwitch("fanLists", false, "admin");
  assert.deepEqual(on(), ["campaigns"]);
  assert.equal(switches.getSavedSwitches().campaigns.updatedBy, "admin");
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(readdirSync(folder), [path.basename(file)]);
  assert.equal(switches.isFeatureKey("constructor"), false);
});

async function press(values, { admin = true, tables = [] } = {}) {
  const requests = [];
  const readiness = load("src/app/admin/funktionen/readiness.ts", {
    "@/lib/featureSwitches": switches,
    "@/lib/supabase/config": {
      getSupabaseHeaders: (key) => ({ key }),
      getSupabaseRestUrl: (table) => `https://db.example.test/rest/v1/${table}`,
    },
  });
  const stop = (to) => { throw new Error(to); };
  const { switchFeature } = load("src/app/admin/funktionen/actions.ts", {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: stop },
    "@/lib/admin": { requirePlatformAdmin: async () => (admin ? { id: "admin" } : stop("/dashboard")) },
    "@/lib/featureSwitches": switches,
    "./readiness": readiness,
  });
  const saved = [globalThis.fetch, process.env.SUPABASE_SERVICE_ROLE_KEY];
  process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
  globalThis.fetch = async (url, { method }) => {
    const table = url.pathname.split("/").at(-1);
    requests.push(`${method} ${table}`);
    return new Response(null, { status: tables.includes(table) ? 200 : 404 });
  };
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  try {
    await switchFeature(form);
  } catch ({ message }) {
    return { to: message.replace("/admin/funktionen?result=", ""), requests };
  } finally {
    globalThis.fetch = saved[0];
    if (saved[1] === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = saved[1];
  }
}

test("only a platform admin can switch, and only known features", async () => {
  assert.equal((await press({ feature: "fanLists", enabled: "true" }, { admin: false })).to, "/dashboard");
  for (const values of [{}, { feature: "other", enabled: "true" }, { feature: "__proto__", enabled: "true" }, { feature: "fanLists", enabled: "yes" }]) {
    assert.equal((await press(values)).to, "invalid");
  }
  assert.equal(switches.getSavedSwitches().fanLists, undefined);
  assert.equal((await press({ feature: "fanLists", enabled: "true" })).to, "on");
  assert.deepEqual(on(), ["fanLists"]);
});

test("campaigns stay off until both tables exist, and can always be turned off", async () => {
  const campaigns = (enabled) => ({ feature: "campaigns", enabled });
  const missing = await press(campaigns("true"), { tables: ["workspace_campaigns"] });
  assert.equal(missing.to, "not_ready");
  assert.deepEqual(missing.requests, ["HEAD workspace_campaigns", "HEAD workspace_campaign_recipients"]);
  assert.deepEqual(on(), []);
  assert.equal((await press(campaigns("true"), { tables: ["workspace_campaigns", "workspace_campaign_recipients"] })).to, "on");
  assert.deepEqual(on(), ["campaigns"]);
  assert.equal((await press(campaigns("false"))).to, "off");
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

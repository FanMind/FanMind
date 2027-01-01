// Runs in the Mobile CI, which has the real query library: the follow-up
// requests of data.ts against a caught fetch. No database is contacted.
//
// The filter on the embedded contact is named after the alias "contact":
// PostgREST finds an embed by its table name or its alias
// (findNode in src/PostgREST/Plan.hs).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

const mobile = createRequire(import.meta.url);
const ts = mobile("typescript");
const { PostgrestClient } = mobile("@supabase/postgrest-js");

const requests = [];
const supabase = new PostgrestClient("http://postgrest.invalid", {
  fetch: async (url, options) => {
    const address = new URL(String(url));
    requests.push({ method: options?.method ?? "GET", table: address.pathname.slice(1), query: address.searchParams });
    return new Response(options?.method === "HEAD" ? null : "[]", {
      headers: { "content-type": "application/json", "content-range": "*/3" },
    });
  },
});

async function load(path) {
  const source = await readFile(new URL(`../src/lib/${path}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const modules = {};
  for (const [, name] of outputText.matchAll(/require\("([^"]+)"\)/gu)) {
    if (name === "@/lib/supabase") modules[name] = { supabase };
    else if (name.endsWith(".mjs")) modules[name] = await import(`../src/lib/${name.slice("@/lib/".length)}`);
    else modules[name] = await load(`${name.slice("@/lib/".length)}.ts`);
  }
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)((name) => modules[name], module, module.exports);
  return module.exports;
}

const data = await load("data.ts");
const ACTIVE = "(status.is.null,status.not.ilike.archived)";
const OPEN = "(status.is.null,status.not.in.(completed,done))";

async function requestsOf(read) {
  requests.length = 0;
  await read();
  return [...requests];
}

function assertActiveFollowups(request) {
  assert.match(request.query.get("select"), /,contact:contacts!inner\(id,display_name,handle\)$/u);
  assert.deepEqual(request.query.getAll("contact.or"), [ACTIVE]);
  assert.equal(request.query.get("contacts.or"), null);
  // The filter for open follow-ups stays next to it.
  assert.ok(request.query.getAll("or").includes(OPEN));
}

test("the follow-up list asks only for follow-ups of active fans", async () => {
  const sent = await requestsOf(() => data.listFollowups("w"));
  assert.equal(sent.length, 1);
  assertActiveFollowups(sent[0]);
});

test("today's follow-ups and their count leave archived fans out", async () => {
  const sent = await requestsOf(() => data.listTodaysFollowups("w", "2027-01-05"));
  assert.equal(sent[0].method, "HEAD");
  // The count and one page per priority group.
  assert.equal(sent.length, 6);
  sent.forEach(assertActiveFollowups);
});

test("the dashboard counts neither archived fans nor their follow-ups", async () => {
  const sent = await requestsOf(() => data.loadDashboardCounts("w"));
  assert.equal(sent.length, 2);
  assertActiveFollowups(sent.find(({ table }) => table === "followups"));
  assert.deepEqual(sent.find(({ table }) => table === "contacts").query.getAll("or"), [ACTIVE]);
});

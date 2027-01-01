// Runs in the Mobile CI, which has the real query library: the query of the
// local reminder against a caught fetch. No database is contacted.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

import * as policy from "../src/lib/followupReminderPolicy.mjs";

const mobile = createRequire(import.meta.url);
const ts = mobile("typescript");
const { PostgrestClient } = mobile("@supabase/postgrest-js");

async function load(path, modules) {
  const source = await readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (name) => {
      assert.ok(name in modules, `unexpected import ${name}`);
      return modules[name];
    },
    module,
    module.exports,
  );
  return module.exports;
}

test("the reminder leaves out archived fans in the request itself", async () => {
  const requests = [];
  const supabase = new PostgrestClient("http://postgrest.invalid", {
    fetch: async (url) => {
      requests.push(new URL(String(url)));
      return new Response("[]", { headers: { "content-type": "application/json" } });
    },
  });
  let loadFollowups;
  await load("lib/localFollowupReminder.ts", {
    "expo-notifications": {},
    "@/lib/followupReminderPolicy.mjs": policy,
    "@/lib/followupReminderScheduler.mjs": {
      createFollowupReminderScheduler: (input) => {
        loadFollowups = input.loadFollowups;
        return {};
      },
    },
    "@/lib/followupStatus": await load("lib/followupStatus.ts", {}),
    "@/lib/pushNotifications": {},
    "@/lib/secureStorage": { secureSessionStorage: {} },
    "@/lib/supabase": { supabase },
  });

  assert.deepEqual(await loadFollowups("w", { from: "2027-01-05", to: "2027-01-18" }), []);
  assert.equal(requests.length, 1);
  const query = requests[0].searchParams;
  assert.equal(query.get("select"), "due_date,contact:contacts!inner(status)");
  // PostgREST finds an embed by its table name or its alias, so "contact.or".
  assert.deepEqual(query.getAll("contact.or"), ["(status.is.null,status.not.ilike.archived)"]);
  assert.equal(query.get("contacts.or"), null);
  assert.deepEqual(query.getAll("or"), ["(status.is.null,status.not.in.(completed,done))"]);
  assert.deepEqual(query.getAll("due_date"), ["gte.2027-01-05", "lte.2027-01-18"]);
});

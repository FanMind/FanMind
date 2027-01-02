import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import * as crmAccess from "../src/lib/adminCrmAccessPolicy.mjs";

async function load(path, deps, globals = {}) {
  const { outputText } = ts.transpileModule(await readFile(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), outputText)(exports, (name) => deps[name] ?? {}, ...Object.values(globals));
  return exports;
}

const list = await load("src/lib/adminCustomerList.ts", {
  "@/lib/adminCrmAccessPolicy.mjs": crmAccess,
  "@/lib/billing": { getBillingStatusLabel: (status) => `Status ${status}` },
});
const now = new Date("2027-01-02T12:00:00Z");
const account = (id, extra = {}) => ({ id, email: `${id}@beispiel.invalid`, display_name: id, created_at: "2026-12-01T00:00:00Z", email_confirmed_at: "2026-12-01T00:00:00Z", last_sign_in_at: null, ...extra });
const workspace = (id, owner, extra = {}) => ({ id, name: `Studio ${id}`, owner_user_id: owner, created_at: "2026-12-01T00:00:00Z", billing_status: "pending_payment_setup", billing_manual_override: false, test_access_flags: {}, ...extra });
const statusOf = (accounts, workspaces, options = {}) =>
  list.buildCustomerList(accounts, workspaces, { workspacesComplete: true, now, ...options }).map((item) => [item.key, item.status]);

test("one list holds every account and every Workspace exactly once", () => {
  const accounts = [account("a"), account("b"), account("c", { email_confirmed_at: null })];
  const workspaces = [workspace("w1", "a", { billing_status: "active" }), workspace("w2", "a"), workspace("w3", "gone"), workspace("w4", null)];
  const keys = statusOf(accounts, workspaces).map(([key]) => key);
  assert.deepEqual([...keys].sort(), ["b", "c", "w1", "w2", "w3", "w4"]);
  assert.equal(keys[0], "b", "waiting accounts come first");
});

test("the status follows the real access", () => {
  const cases = [
    ["waiting", { test_access_flags: { account_workspace: true } }],
    ["other", { test_access_flags: { account_workspace: true, capacity_checkout: {} } }],
    ["free", { billing_status: "demo_free", billing_manual_override: true, test_access_flags: { admin_crm_access: true, no_expiry: true } }],
    ["free", { billing_status: "demo_free", test_access_flags: { admin_crm_access: true, temporary_processing_access: true, temporary_processing_access_expires_at: "2027-02-01" } }],
    ["blocked", { billing_status: "demo_free", test_access_flags: { admin_crm_access: true, temporary_processing_access: true, temporary_processing_access_expires_at: "2026-12-31" } }],
    ["blocked", { billing_status: "manual_suspended", test_access_flags: { account_workspace: true } }],
    ["paying", { billing_status: "active" }],
    ["problem", { billing_status: "past_due" }],
    ["problem", { billing_status: "payment_failed" }],
    ["other", { billing_status: "cancelled" }],
  ];
  for (const [status, extra] of cases) assert.deepEqual(statusOf([account("a")], [workspace("w", "a", extra)]), [["w", status]], JSON.stringify(extra));
  assert.deepEqual(statusOf([account("a", { email_confirmed_at: null })], []), [["a", "unconfirmed"]]);
  assert.deepEqual(statusOf([account("a")], [], { workspacesComplete: false }), [["a", "unknown"]], "a missing Workspace proves nothing when the list is incomplete");
});

test("search ignores accents and case and also finds team members", () => {
  const [customer] = list.buildCustomerList([account("a", { display_name: "Zoë Süd" })], [workspace("w", "a")], { workspacesComplete: true, now });
  const text = list.customerSearchText(customer, [
    { workspace_id: "w", email: "team@beispiel.invalid", display_name: null },
    { workspace_id: "x", email: "fremd@beispiel.invalid", display_name: null },
  ]);
  for (const word of ["zoe", "SÜD", "studio", "a@beispiel", "team@"]) assert.ok(text.includes(list.normalizeCustomerSearch(word)), word);
  assert.ok(!text.includes("fremd@"));
});

test("an opened account is still found after it received its Workspace", () => {
  const before = list.buildCustomerList([account("a")], [], { workspacesComplete: true, now });
  const after = list.buildCustomerList([account("a")], [workspace("w", "a")], { workspacesComplete: true, now });
  assert.equal(list.findCustomer(before, "a").key, "a");
  assert.equal(list.findCustomer(after, "a").key, "w");
  assert.equal(list.findCustomer(after, "missing"), null);
});

const uuid = (number) => `${String(number).padStart(8, "0")}-1111-4111-8111-111111111111`;
async function billing(fetch) {
  return load("src/lib/adminBilling.ts", {
    "@/lib/supabase/config": { getSupabaseHeaders: () => ({}), getSupabaseAuthUrl: (path) => `https://database.invalid${path}`, getSupabaseRestUrl: (path) => `https://database.invalid/${path}` },
  }, { process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic" } }, fetch });
}
function accountPages(total, { withTotal = true, failOn = 0 } = {}) {
  const pages = [];
  return { pages, fetch: async (url) => {
    const page = Number(new URL(url).searchParams.get("page"));
    pages.push(page);
    if (page === failOn) return new Response("", { status: 500 });
    const users = Array.from({ length: Math.max(0, Math.min(50, total - (page - 1) * 50)) }, (_, index) => ({ id: uuid((page - 1) * 50 + index + 1) }));
    return Response.json(withTotal ? { users, total } : { users });
  } };
}

test("the list loads every account, not only the newest 50", async () => {
  for (const withTotal of [true, false]) {
    for (const total of [0, 50, 51, 320]) {
      const result = await (await billing(accountPages(total, { withTotal }).fetch)).listAllAdminRegisteredUsers();
      assert.deepEqual([result.users.length, result.complete, result.error], [total, true, null], `${total} ${withTotal}`);
    }
  }
  const small = accountPages(12);
  await (await billing(small.fetch)).listAllAdminRegisteredUsers();
  assert.deepEqual(small.pages, [1]);
  const many = await (await billing(accountPages(1_001).fetch)).listAllAdminRegisteredUsers();
  assert.deepEqual([many.users.length, many.complete], [1_000, false]);
  const failed = await (await billing(accountPages(320, { failOn: 4 }).fetch)).listAllAdminRegisteredUsers();
  assert.equal(failed.complete, false);
  assert.ok(failed.error);
});

test("an unreadable fan count is never shown as zero", async () => {
  const count = async (response) => (await billing(async () => response)).getWorkspaceContactCount(uuid(1));
  assert.equal(await count(new Response(null, { headers: { "content-range": "*/0" } })), 0);
  assert.equal(await count(new Response(null, { headers: { "content-range": "0-999/1234" } })), 1234);
  assert.equal(await count(new Response(null, { status: 500 })), null);
  assert.equal(await count(new Response(null)), null);
});

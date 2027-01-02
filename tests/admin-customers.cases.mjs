import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import * as crmAccess from "../src/lib/adminCrmAccessPolicy.mjs";
import * as capacity from "../src/lib/capacityBillingTarget.mjs";
import * as codes from "../src/lib/freeAccessCodePolicy.mjs";

const require = createRequire(import.meta.url);
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

async function load(path, deps, globals = {}) {
  const { outputText } = ts.transpileModule(await readFile(path, "utf8"), {
    compilerOptions: { esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), outputText)(exports, (name) => deps[name] ?? {}, ...Object.values(globals));
  return exports;
}

const bounded = await import("../src/lib/httpMutationPolicy.mjs");
const lock = await load("src/lib/adminAccessLock.ts", { "@/lib/capacityBillingTarget.mjs": capacity, "@/lib/httpMutationPolicy.mjs": bounded, "@/lib/freeAccessCodePolicy.mjs": codes }, { Request });
const list = await load("src/lib/adminCustomerList.ts", {
  "@/lib/adminCrmAccessPolicy.mjs": crmAccess,
  "@/lib/billing": { getBillingStatusLabel: (status) => `Status ${status}` },
});
const config = { getSupabaseHeaders: () => ({}), getSupabaseAuthUrl: (path) => `https://database.invalid${path}`, getSupabaseRestUrl: (path) => `https://database.invalid/${path}` };
const processing = await import("../src/lib/workspaceProcessingPolicy.mjs");
const now = new Date("2027-01-02T12:00:00Z");
const account = (id, extra = {}) => ({ id, email: `${id}@beispiel.invalid`, display_name: id, created_at: "2026-12-01T00:00:00Z", email_confirmed_at: "2026-12-01T00:00:00Z", last_sign_in_at: null, ...extra });
const workspace = (id, owner, extra = {}) => ({ id, name: `Studio ${id}`, owner_user_id: owner, created_at: "2026-12-01T00:00:00Z", billing_status: "pending_payment_setup", billing_manual_override: false, test_access_flags: {}, ...extra });
const statusOf = (accounts, workspaces, options = {}) =>
  list.buildCustomerList(accounts, workspaces, options.members ?? [], { workspacesComplete: true, membersComplete: true, now, ...options }).map((item) => [item.key, item.status]);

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

test("a team member of somebody else is not a waiting customer", () => {
  const studio = workspace("w", "boss", { billing_status: "active" });
  const members = [{ workspace_id: "w", user_id: "boss" }, { workspace_id: "w", user_id: "helper" }, { workspace_id: "gone", user_id: "new" }];
  const accounts = [account("boss"), account("helper"), account("new")];
  const status = (options) => Object.fromEntries(statusOf(accounts, [studio], { members, ...options }));
  assert.deepEqual(status(), { w: "paying", helper: "team", new: "waiting" });
  assert.deepEqual(status({ membersComplete: false }), { w: "paying", helper: "team", new: "unknown" }, "a missing membership proves nothing when the list is incomplete");
  assert.deepEqual(status({ workspacesComplete: false }), { w: "paying", helper: "unknown", new: "unknown" });
  const own = list.buildCustomerList([account("helper")], [studio, workspace("x", "helper")], members, { workspacesComplete: true, membersComplete: true, now });
  assert.deepEqual(own.map((item) => [item.key, item.status, item.account?.id]), [["w", "paying", undefined], ["x", "other", "helper"]], "an own Workspace keeps its own row and actions");
});

test("each Workspace row carries the account of its owner", () => {
  const rows = list.buildCustomerList([account("a"), account("b")], [workspace("w1", "b"), workspace("w2", "a"), workspace("w3", "gone")],
    [{ workspace_id: "w1", user_id: "a" }], { workspacesComplete: true, membersComplete: true, now });
  assert.deepEqual(Object.fromEntries(rows.map((item) => [item.key, item.account?.id ?? null])), { w1: "b", w2: "a", w3: null });
});

test("an opened customer disappears as soon as the search no longer matches", () => {
  const rows = [["a", "anna", "free"], ["b", "ben", "paying"], ["t", "theo", "team"]].map(([key, search, status]) => ({ key, search, status }));
  const keys = (query, status, limit = 30, selected = "b") => list.visibleCustomers(list.filterCustomers(rows, query, status), limit, selected).map((row) => row.key);
  assert.deepEqual(keys("", "all"), ["a", "b"], "team members are not counted as customers");
  assert.deepEqual(keys("", "all", 1), ["b", "a"], "an opened match beyond the page stays visible");
  assert.deepEqual(keys("anna", "all"), ["a"]);
  assert.deepEqual(keys("", "free"), ["a"]);
  assert.deepEqual(keys("theo", "all"), ["t"]);
  assert.deepEqual(keys("", "team"), ["t"]);
});

test("search ignores accents and case and also finds team members", () => {
  const [customer] = list.buildCustomerList([account("a", { display_name: "Zoë Süd" })], [workspace("w", "a")], [], { workspacesComplete: true, membersComplete: true, now });
  const text = list.customerSearchText(customer, [
    { workspace_id: "w", email: "team@beispiel.invalid", display_name: null },
    { workspace_id: "x", email: "fremd@beispiel.invalid", display_name: null },
  ]);
  for (const word of ["zoe", "SÜD", "studio", "a@beispiel", "team@"]) assert.ok(text.includes(list.normalizeCustomerSearch(word)), word);
  assert.ok(!text.includes("fremd@"));
});

test("an opened account is still found after it received its Workspace", () => {
  const before = list.buildCustomerList([account("a")], [], [], { workspacesComplete: true, membersComplete: true, now });
  const after = list.buildCustomerList([account("a")], [workspace("w", "a")], [], { workspacesComplete: true, membersComplete: true, now });
  assert.equal(list.findCustomer(before, "a").key, "a");
  assert.equal(list.findCustomer(after, "a").key, "w");
  assert.equal(list.findCustomer(after, "missing"), null);
});

const uuid = (number) => `${String(number).padStart(8, "0")}-1111-4111-8111-111111111111`;
async function billing(fetch, deps = {}) {
  const globals = { process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic" } }, fetch, console: { error: () => {} } };
  return load("src/lib/adminBilling.ts", {
    "@/lib/adminAccessLock": lock,
    "@/lib/adminCrmAccessPolicy.mjs": crmAccess,
    "@/lib/operations": await load("src/lib/operations.ts", { "@/lib/supabase/config": config }, globals),
    "@/lib/supabase/config": config,
    ...deps,
  }, globals);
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

test("memberships load up to the limit and a gap is named", async () => {
  const members = (count, { profilesFail = false } = {}) => {
    const urls = [];
    return { urls, fetch: async (value) => {
      const url = new URL(value);
      urls.push(url);
      if (url.pathname === "/workspace_members") return Response.json(Array.from({ length: count }, (_, index) => ({ id: uuid(index + 1), workspace_id: uuid(1), user_id: uuid(index + 1) })));
      const ids = url.searchParams.get("id").slice(4, -1).split(",");
      if (profilesFail && ids.includes(uuid(150))) return new Response("", { status: 500 });
      return Response.json(ids.map((id) => ({ id, email: `${id}@beispiel.invalid`, display_name: null })));
    } };
  };
  const all = members(250);
  const loaded = await (await billing(all.fetch)).listAdminBillingMembers();
  assert.equal(all.urls[0].searchParams.get("limit"), "1000");
  assert.ok(all.urls.every((url) => url.href.length < 8_000));
  assert.deepEqual([loaded.members.length, loaded.members.every((member) => member.email), loaded.complete, loaded.error], [250, true, true, null]);
  assert.equal((await (await billing(members(1_000).fetch)).listAdminBillingMembers()).complete, false);
  const failed = await (await billing(members(250, { profilesFail: true }).fetch)).listAdminBillingMembers();
  assert.deepEqual([failed.members.length, failed.members.filter((member) => member.email).length], [250, 150]);
  assert.match(failed.error, /nicht abrufbar/u);
});

const proxy = new Proxy({}, { get: (_, name) => String(name) });
const components = { "./adminBilling.module.css": { __esModule: true, default: proxy }, "./adminCustomers.module.css": { __esModule: true, default: proxy } };
async function component(path, deps = {}) {
  const all = { ...components, react: require("react"), "react/jsx-runtime": require("react/jsx-runtime"), "@/lib/adminAccessLock": lock, "next/link": { __esModule: true, default: ({ scroll, ...props }) => createElement("a", { ...props, "data-scroll": scroll }) }, "@/lib/adminCustomerList": list, ...deps };
  return load(path, all, { process: { env: {} } });
}
const isInternalTestWorkspace = (item) => item?.test_access_flags?.internal === true;
async function customerPage(accounts, workspaces, { members = [], selectedId, team = { members: [], complete: true, error: null }, query = "", ...props } = {}) {
  const { AdminCustomers } = await component("src/app/admin/billing/AdminCustomers.tsx", {
    "@/app/admin/gutscheine/actions": { setFreeAccessAiLimitAction: "/ai-limit" },
    "@/lib/adminBilling": { getWorkspaceContactCount: async () => 7, isInternalTestWorkspace, listAdminBillingMembers: async () => team },
    "@/lib/adminCrmAccessPolicy.mjs": crmAccess,
    "@/lib/freeAccessCodePolicy.mjs": { ...codes, isFreeAccessCodesEnabled: () => true },
    "./ConfirmedAction": await component("src/app/admin/billing/ConfirmedAction.tsx"),
    "./CustomerList": await component("src/app/admin/billing/CustomerList.tsx", {
      react: { ...require("react"), useState: (value) => [value === "" ? query : value, () => {}] },
    }),
  });
  const customers = list.buildCustomerList(accounts, workspaces, members, { workspacesComplete: true, membersComplete: true, now });
  const page = AdminCustomers({ customers, members, membersComplete: true, errors: [], complete: true, selectedId, notice: null, planLabel: () => "Paket 99", ...props });
  // The static renderer cannot wait for the async detail, so it is resolved first.
  const resolve = async (node) => {
    if (Array.isArray(node)) return Promise.all(node.map(resolve));
    if (!node?.props) return node;
    const detail = node.props.detail ? await node.props.detail.type(node.props.detail.props) : node.props.detail;
    return { ...node, props: { ...node.props, ...("detail" in node.props ? { detail } : {}), ...(node.props.children ? { children: await resolve(node.props.children) } : {}) } };
  };
  return renderToStaticMarkup(await resolve(page));
}
const forms = (html) => [...html.matchAll(/<form[^>]*action="([^"]*)"[^>]*>([^]*?)<\/form>/gu)].map(([, action, body]) => ({
  action,
  mode: body.match(/name="mode" value="([^"]*)"/u)?.[1] ?? null,
  ...(/name="seen_access"/u.test(body) ? { seen: body.match(/name="seen_access" value="([^"]*)"/u)[1].replaceAll("&quot;", '"') } : {}),
  asks: body.match(/<p[^>]*>Name: <strong><bdi>([^<]*)<\/bdi><\/strong><\/p><p[^>]*>E-Mail: <strong><bdi>([^<]*)<\/bdi><\/strong><\/p><p>[^<]+<\/p><button/u)?.slice(1).join(" | ") ?? null,
}));

test("every action of an opened customer hits exactly this customer, and blocking asks by name", async () => {
  const accounts = ["a", "b", "c", "d"].map((id) => account(id));
  const free = { billing_status: "demo_free", billing_manual_override: true, test_access_flags: { admin_crm_access: true, internal: true, no_expiry: true } };
  const workspaces = [workspace("wa", "a", free), workspace("wb", "b", free), workspace("wc", "c", { billing_status: "active" })];
  const seenOf = (id) => lock.accessState(workspaces.find((item) => item.id === id));
  const crm = (id) => `/api/admin/billing/users/${id}/crm-access`;

  const managed = await customerPage(accounts, workspaces, { selectedId: "wb" });
  assert.equal(managed.match(/aria-expanded="true"/gu).length, 1);
  assert.match(managed, /data-open="true"><a[^>]*aria-expanded="true"[^>]*><span[^>]*><strong><bdi>Studio wb/u);
  assert.equal(managed.match(/<details class="confirm"><summary>/gu).length, 1, "the question starts closed");
  assert.match(managed, /KI-Grenze wieder auf (?:<!-- -->)?5/u);
  const who = "Studio wb | b@beispiel.invalid";
  assert.deepEqual(forms(managed), [
    { action: crm("b"), mode: "permanent", seen: seenOf("wb"), asks: null },
    { action: crm("b"), mode: "temporary", seen: seenOf("wb"), asks: null },
    { action: "/ai-limit", mode: null, seen: seenOf("wb"), asks: null },
    { action: crm("b"), mode: "blocked", asks: who },
  ]);
  assert.match(managed, /name="workspaceId" value="wb"/u);

  const paying = await customerPage(accounts, workspaces, { selectedId: "wc", team: { members: [{ id: "m", user_id: "helper", role: "member" }], complete: true, error: null } });
  assert.deepEqual(forms(paying), [
    { action: "/api/admin/billing/workspaces/wc/internal-test", mode: null, seen: seenOf("wc"), asks: "Studio wc | c@beispiel.invalid" },
    { action: "/api/admin/billing/workspaces/wc/suspend", mode: null, asks: "Studio wc | c@beispiel.invalid" },
    { action: "/api/admin/billing/users/helper/confirm-email", mode: null, asks: null },
  ]);
  assert.equal(paying.match(/>Abbrechen</gu).length, 2);

  const waiting = await customerPage(accounts, workspaces, { selectedId: "d" });
  assert.deepEqual(forms(waiting), [{ action: crm("d"), mode: "permanent", seen: "", asks: null }, { action: crm("d"), mode: "temporary", seen: "", asks: null }]);
});

test("a team member only leads to the Workspace, and internal tests are marked", async () => {
  const members = [{ workspace_id: "w", user_id: "helper" }];
  const internal = workspace("t", "a", { billing_status: "demo_free", billing_manual_override: true, test_access_flags: { internal: true, no_expiry: true } });
  const html = await customerPage([account("a"), account("helper")], [workspace("w", "gone"), internal], { members, selectedId: "helper" });
  assert.deepEqual(forms(html), []);
  assert.match(html, /href="\/admin\/billing\/workspaces\/w"[^>]*>Arbeitsbereich/u);
  assert.match(html, /Alle <b>2<\/b>/u);
  const all = await customerPage([account("a"), account("helper")], [workspace("w", "gone"), internal], { members });
  assert.match(all, /data-status="free">Interner Testzugang</u);
  assert.doesNotMatch(all, /Wartet auf Freischaltung/u);
});

test("the list shows only the matches", async () => {
  const accounts = [account("anna"), account("ben"), account("carla", { email_confirmed_at: null })];
  const shown = async (props) => [...(await customerPage(accounts, [], props)).matchAll(/aria-expanded="[^"]*"[^>]*><span[^>]*><strong><bdi>([^<]*)</gu)].map((match) => match[1]).sort();
  assert.deepEqual(await shown({}), ["anna", "ben", "carla"]);
  assert.deepEqual(await shown({ status: "waiting" }), ["anna", "ben"]);
  assert.deepEqual(await shown({ query: "BEN" }), ["ben"]);
  assert.deepEqual(await shown({ query: "ben", selectedId: "anna" }), ["ben"]);
});

test("an incomplete list says so", async () => {
  const page = (props) => customerPage([account("a")], [], props);
  assert.doesNotMatch(await page({}), /Es sind sehr viele/u);
  assert.match(await page({ complete: false }), /sehr viele Kunden[^<]*fehlen einige/u);
  assert.match(await page({ membersComplete: false }), /sehr viele Teammitglieder/u);
  assert.match(await page({ errors: ["Gerade nicht abrufbar"] }), /Gerade nicht abrufbar/u);
});

async function customerDetail(item, result, history) {
  const source = "src/app/admin/billing/workspaces/[workspaceId]/page.tsx";
  const { default: Page } = await component(source, {
    "../../adminBilling.module.css": components["./adminBilling.module.css"],
    "../../AdminBillingShell": { AdminBillingShell: ({ children }) => children },
    "../../ConfirmedAction": await component("src/app/admin/billing/ConfirmedAction.tsx"),
    "@/lib/admin": { requirePlatformAdmin: async () => ({ email: "admin@beispiel.invalid" }) },
    "@/lib/adminBilling": { getAdminBillingWorkspace: async () => ({ workspace: item, error: null }), isInternalTestWorkspace, listStripeInvoicesForWorkspace: async () => ({ invoices: [], error: null }) },
    "@/lib/adminCrmAccessPolicy.mjs": crmAccess,
    "@/lib/billing": { getBillingStatusLabel: (status) => status },
    "@/lib/capacityBillingTarget.mjs": { isLegacyCheckoutClosed: () => true },
    "@/lib/dashboardFeatures": { getCommercialOptionLabel: () => "" },
    "@/lib/freeAccessCodePolicy.mjs": codes,
    "@/lib/internalDailyTestReadinessPolicy.mjs": { isInternalDailyTestStripeReady: () => false },
    "@/lib/runtimeProductSettings": { getPublicDailyTestPlanEnabled: async () => false },
    "@/lib/workspaceProcessingPolicy.mjs": processing,
    "@/lib/stripeBilling": { getStripeConfigStatus: () => ({}) },
  });
  return renderToStaticMarkup(await Page({ params: Promise.resolve({ workspaceId: item.id }), searchParams: Promise.resolve({ result, history }) }));
}

test("the customer page also asks by name and e-mail before blocking or the internal test", async () => {
  const item = workspace("w", "a", { billing_status: "active", owner_email: "echt@beispiel.invalid" });
  const asked = forms(await customerDetail(item)).filter((form) => /\/(?:suspend|internal-test)$/u.test(form.action));
  assert.deepEqual(asked.map(({ action, asks }) => [action, asks]), ["suspend", "internal-test"].map((action) => [`/api/admin/billing/workspaces/w/${action}`, "Studio w | echt@beispiel.invalid"]));
  assert.match(await customerDetail({ ...item, owner_email: null }), /E-Mail: <strong>Gerade nicht abrufbar/u);
  assert.match(await customerDetail(item, "not-saved"), /role="alert"[^>]*>Nicht gespeichert\. /u);
  assert.match(await customerDetail(item, "partly-saved"), /role="alert"[^>]*>Nicht gespeichert oder nur teilweise\./u);
});

test("blocking, the internal test and the e-mail confirmation report a failure", async () => {
  const redirects = await load("src/lib/adminRedirects.ts", { "next/server": { NextResponse: { redirect: (url, init) => new Response(null, { ...init, headers: { location: url.href } }) } } }, { process: { env: {} } });
  const run = async (path, name, params, ok, extra) => {
    const result = async (...args) => { assert.equal(args[0], uuid(1)); return { ok, status: ok ? 200 : 503, ...extra }; };
    const { POST } = await load(path, {
      "next/server": { NextResponse: Response }, "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin" }) },
      "@/lib/adminBilling": { [name]: result, UNLOCK_CHOICE_NEEDED: "unlock_choice_needed" }, "@/lib/adminRedirects": redirects,
      "@/lib/httpMutationPolicy.mjs": { ...bounded, isTrustedFanMindMutationRequest: () => true }, "@/lib/adminAccessLock": lock,
    });
    const request = new Request("https://admin.invalid/x", { headers: { accept: "text/html", referer: `https://admin.invalid/admin/billing?tab=customers&customer=${uuid(2)}&crm_access=updated` } });
    Object.defineProperty(request, "nextUrl", { value: new URL(request.url) });
    return new URL((await POST(request, { params: Promise.resolve(params) })).headers.get("location"));
  };
  const base = "src/app/api/admin/billing";
  for (const [ok, value] of [[true, "saved"], [false, "not-saved"]]) {
    for (const [action, name] of [["suspend", "suspendAdminWorkspace"], ["unsuspend", "unsuspendAdminWorkspace"], ["internal-test", "markWorkspaceAsInternalTestAccess"]]) {
      const path = `${base}/workspaces/[workspaceId]/${action}/route.ts`;
      const used = name ?? (await readFile(path, "utf8")).match(/import \{ (\w+) \} from "@\/lib\/adminBilling"/u)[1];
      const url = await run(path, used, { workspaceId: uuid(1) }, ok);
      assert.deepEqual([url.pathname, url.searchParams.get("result")], [`/admin/billing/workspaces/${uuid(1)}`, value], action);
    }
    const url = await run(`${base}/users/[userId]/confirm-email/route.ts`, "confirmAdminBillingUserEmail", { userId: uuid(1) }, ok);
    assert.deepEqual([url.searchParams.get("customer"), url.searchParams.getAll("crm_access")], [uuid(2), [value]]);
  }
  const meanwhile = await run(`${base}/workspaces/[workspaceId]/unsuspend/route.ts`, "unsuspendAdminWorkspace", { workspaceId: uuid(1) }, false, { error: "access_changed" });
  assert.equal(meanwhile.searchParams.get("result"), "changed");
  for (const [ok, extra, value] of [[false, { error: "unlock_choice_needed" }, "choose"], [true, { locked: false }, "not-locked"], [true, { locked: "payment" }, "unlocked-unpaid"], [true, { locked: "purchase" }, "unlocked-purchase"], [false, { error: "purchase_locked" }, "purchase-open"]]) {
    const url = await run(`${base}/workspaces/[workspaceId]/unsuspend/route.ts`, "unsuspendAdminWorkspace", { workspaceId: uuid(1) }, ok, extra);
    assert.equal(url.searchParams.get("result"), value);
  }
  const listChanged = await run(`${base}/users/[userId]/crm-access/route.ts`, "setAdminRegisteredUserCrmAccess", { userId: uuid(1) }, false, { error: "access_changed" });
  assert.deepEqual([listChanged.searchParams.get("customer"), listChanged.searchParams.getAll("crm_access")], [uuid(2), ["changed"]]);
  for (const [action, name] of [["suspend", "suspendAdminWorkspace"], ["unsuspend", "unsuspendAdminWorkspace"]]) for (const [recorded, expected] of [[true, null], [false, "missing"]]) {
    const url = await run(`${base}/workspaces/[workspaceId]/${action}/route.ts`, name, { workspaceId: uuid(1) }, true, { recorded });
    assert.deepEqual([url.searchParams.get("result"), url.searchParams.get("history")], ["saved", expected], action);
  }
  const partly = await run(`${base}/workspaces/[workspaceId]/internal-test/route.ts`, "markWorkspaceAsInternalTestAccess", { workspaceId: uuid(1) }, false, { partly: true });
  assert.equal(partly.searchParams.get("result"), "partly-saved");
  const openPurchase = await run(`${base}/workspaces/[workspaceId]/internal-test/route.ts`, "markWorkspaceAsInternalTestAccess", { workspaceId: uuid(1) }, false, { error: "purchase_locked" });
  assert.equal(openPurchase.searchParams.get("result"), "purchase-open");
  for (const page of ["page.tsx", "workspaces/[workspaceId]/page.tsx"]) assert.match(await readFile(`src/app/admin/billing/${page}`, "utf8"), /=== "not-saved"[^]{0,90}Nicht gespeichert\./u, page);
  const lost = await billing(async () => { throw new Error("offline"); });
  assert.equal((await lost.confirmAdminBillingUserEmail(uuid(1))).ok, false);
  for (const mode of ["permanent", "blocked"]) assert.deepEqual([(await lost.setAdminRegisteredUserCrmAccess(uuid(1), { id: "admin" }, { mode })).error], ["crm_access_database_unreachable"]);
});

test("every route passes on the access that the page showed", async () => {
  for (const [path, name, index] of [["users/[userId]/crm-access", "setAdminRegisteredUserCrmAccess", 2], ["workspaces/[workspaceId]/unsuspend", "unsuspendAdminWorkspace", 2], ["workspaces/[workspaceId]/internal-test", "markWorkspaceAsInternalTestAccess", 2]]) {
    for (const [fields, expected] of [[{ mode: "permanent", seen_access: "shown" }, "shown"], [{ mode: "permanent" }, null]]) {
      let passed;
      const { POST } = await load(`src/app/api/admin/billing/${path}/route.ts`, {
        "next/server": { NextResponse: Response }, "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin" }) },
        "@/lib/adminBilling": { [name]: async (...args) => { passed = args[index]?.mode ? args[index].seenAccess : args[index]; return { ok: true, status: 200 }; } },
        "@/lib/adminRedirects": { getSafeAdminRefererPath: () => null, redirectAdminHtml: () => null, withAdminResult: () => "" },
        "@/lib/httpMutationPolicy.mjs": { ...bounded, isTrustedFanMindMutationRequest: () => true }, "@/lib/adminAccessLock": lock,
      });
      await POST(new Request("https://admin.invalid/", { method: "POST", body: new URLSearchParams(fields) }), { params: Promise.resolve({ workspaceId: uuid(1), userId: uuid(1) }) });
      assert.equal(passed, expected, path);
    }
  }
});

test("a name cannot turn around or fake what the question shows", async () => {
  const name = "Studio \u202Edilavni.leipsieb@a\u2066 (fremd@beispiel.invalid)\u2069";
  const html = await customerPage([account("a", { email: "echt@beispiel.invalid" })], [workspace("w", "a", { name, billing_status: "active" })], { selectedId: "w" });
  assert.doesNotMatch(html, /[\u202A-\u202E\u2066-\u2069]/u);
  const asked = forms(html).filter((form) => form.asks);
  assert.equal(asked.length, 2);
  for (const { asks } of asked) assert.equal(asks, "Studio dilavni.leipsieb@a (fremd@beispiel.invalid) | echt@beispiel.invalid");
});

test("the search ignores invisible characters on both sides", () => {
  const [customer] = list.buildCustomerList([account("a", { display_name: "Le\u200Bna\u00A0Süd" })], [], [], { workspacesComplete: true, membersComplete: true, now });
  const text = list.customerSearchText(customer, []);
  for (const query of ["lena", "Le\u2060na", "\u202Elena süd", "sud"]) assert.equal(list.filterCustomers([{ status: "waiting", search: text }], query, "all").length, 1, query);
});

test("a name cannot fake a second line with wide gaps", () => {
  assert.equal(list.readableText(" Studio  \n\t\u00A0\u2003\u3164\u2800 E-Mail: fremd@beispiel.invalid "), "Studio E-Mail: fremd@beispiel.invalid");
  assert.equal(list.readableText("Studio \u200B \u2060 \uFEFF\u200D \u00AD E-Mail"), "Studio E-Mail", "invisible characters do not keep the gap");
  for (const empty of ["\u3164", "\u200B", " \u2060 "]) assert.equal(list.readableText(empty), "");
  assert.equal(list.readableText("Lena \u{1F469}\u200D\u{1F3A8} Süd"), "Lena \u{1F469}\u200D\u{1F3A8} Süd", "an emoji stays whole");
});

test("the internal test is not saved when the e-mail confirmation failed", async () => {
  const run = async (confirmed, stored = true) => {
    const changes = [];
    const api = await billing(async (value, { method = "GET" } = {}) => {
      const url = String(value);
      if (method === "PUT") return new Response("{}", { status: confirmed ? 200 : 500 });
      if (method === "PATCH") {
        changes.push(url);
        if (!stored) return new Response("{}", { status: 500 });
        return Response.json([{ id: uuid(1) }]);
      }
      return Response.json(method === "GET" && url.includes("workspaces") ? [workspace(uuid(1), uuid(2))] : {});
    });
    const { ok, partly } = await api.markWorkspaceAsInternalTestAccess(uuid(1), { id: "admin" }, null);
    return [ok, changes.length, partly];
  };
  assert.deepEqual(await run(true), [true, 1, undefined]);
  assert.deepEqual(await run(false), [false, 0, undefined]);
  assert.deepEqual(await run(true, false), [false, 1, true], "the address is confirmed, the access is not");
});

test("a page loaded earlier never overwrites an access its admin did not see", async () => {
  const first = "2027-01-02T10:00:00+00:00";
  const second = "2027-01-02T11:00:00+00:00";
  const expires = (day, extra = {}) => ({ admin_crm_access: true, internal: true, billing_disabled: true, no_expiry: false, temporary_processing_access: true, temporary_processing_access_expires_at: `${day}T21:59:59.999+00:00`, ...extra });
  const permanent = { admin_crm_access: true, internal: true, billing_disabled: true, no_expiry: true, temporary_processing_access: false };
  const managed = (flags, extra = {}) => workspace(uuid(1), uuid(2), { plan_id: "starter", commercial_option: "starter_paid_setup", billing_provider: "manual", payment_collection_method: "none", billing_status: "demo_free", billing_suspended_at: null, test_access_flags: flags, ...extra });
  const locked = (at, extra = {}) => workspace(uuid(1), uuid(2), { billing_status: "manual_suspended", billing_suspended_at: at, ...extra });
  const open = workspace(uuid(1), uuid(2), { billing_status: "active", billing_suspended_at: null });
  const setup = async (row, { afterwards = null } = {}) => {
    const sent = [];
    const api = await billing(async (value, { method = "GET" } = {}) => {
      const url = new URL(value);
      if (method !== "GET") sent.push({ method, url });
      if (url.pathname.startsWith("/admin/users/")) return Response.json({ id: uuid(2), email: "a@beispiel.invalid", email_confirmed_at: first });
      if (url.pathname === "/rpc/admin_set_registered_user_crm_access") return Response.json([{ workspace_id: uuid(1) }]);
      if (method === "PATCH") return Response.json(afterwards ? [] : [{ id: uuid(1) }]);
      return Response.json(sent.some((item) => item.method === "PATCH") && afterwards ? [afterwards] : row ? [row] : []);
    });
    return { api, sent };
  };
  const admin = { id: "admin" };
  const grant = async (row, input) => {
    const { api, sent } = await setup(row);
    const { ok, error } = await api.setAdminRegisteredUserCrmAccess(uuid(2), admin, input);
    return [ok, error, sent.length];
  };
  const until = (day, seen) => ({ mode: "temporary", expiresAt: day, ...(seen === undefined ? {} : { seenAccess: lock.accessState(seen) }) });
  const forever = (seen) => ({ mode: "permanent", ...(seen === undefined ? {} : { seenAccess: lock.accessState(seen) }) });
  const changed = [false, "access_changed", 0];
  const saved = [true, null, 1];
  const already = [true, null, 0];

  const august = managed(expires("2028-08-31"));
  const september = managed(expires("2028-09-01"));
  assert.deepEqual(await grant(september, until("2028-03-01", august)), changed, "an extension by another admin stays");
  assert.deepEqual(await grant(managed(permanent), until("2028-03-01", august)), changed);
  assert.deepEqual(await grant(september, forever(august)), changed);
  assert.deepEqual(await grant(managed({ ...permanent, free_ai_monthly_usd: 20 }), forever(managed(permanent))), changed, "a new AI limit is not reset");
  assert.deepEqual(await grant(august, until("2028-09-01", august)), saved);
  assert.deepEqual(await grant(null, forever(null)), saved, "an account without a Workspace");
  // Sent twice: the first request already did it.
  assert.deepEqual(await grant(managed(expires("2028-03-01", { temporary_processing_access_expires_at: "2028-03-01T22:59:59.999+00:00" })), until("2028-03-01", august)), already);
  assert.deepEqual(await grant(managed(permanent), forever(null)), already);
  // A page without the field keeps working, but never lifts a lock.
  assert.deepEqual(await grant(august, until("2028-09-01")), saved);
  for (const at of [first, second]) {
    const row = managed(permanent, { billing_status: "manual_suspended", billing_suspended_at: at });
    assert.deepEqual(await grant(row, forever()), changed);
    assert.deepEqual(await grant(row, forever(managed(permanent))), changed);
    assert.deepEqual(await grant(row, { mode: "blocked" }), saved, "locking is always possible");
  }
  const lockedAgain = managed(permanent, { billing_status: "manual_suspended", billing_suspended_at: second });
  assert.deepEqual(await grant(lockedAgain, forever({ ...lockedAgain, billing_suspended_at: first })), changed, "locked again");
  assert.deepEqual(await grant(lockedAgain, forever(lockedAgain)), saved);

  const internal = workspace(uuid(1), uuid(2), { billing_status: "demo_free", billing_suspended_at: null, setup_fee_cents: 0, monthly_fee_cents: 0, test_access_flags: { internal: true, test: true, billing_disabled: true, no_expiry: true } });
  for (const [name, run, reached] of [
    ["unsuspend", (api, seen) => api.updateAdminBillingWorkspace(uuid(1), admin, { billing_status: "active", billing_suspended_at: null }, seen, true), open],
    ["internal test", (api, seen) => api.markWorkspaceAsInternalTestAccess(uuid(1), admin, seen), internal],
  ]) {
    const attempt = async (row, seen, options) => {
      const { api, sent } = await setup(row, options);
      const { ok, error } = await run(api, seen && lock.accessState(seen));
      return { ok, error, patch: sent.find((item) => item.method === "PATCH")?.url.searchParams ?? null };
    };
    for (const seen of [null, open, locked(second)]) assert.deepEqual(await attempt(locked(first), seen), { ok: false, error: "access_changed", patch: null }, name);
    const done = await attempt(locked(first), locked(first));
    assert.equal(done.ok, true, name);
    assert.deepEqual(["billing_status", "billing_suspended_at", "test_access_flags"].map((column) => done.patch.get(column)), ["eq.manual_suspended", `eq.${first}`, "eq.{}"], name);
    assert.equal((await attempt(open, null)).ok, true, `${name}: a page without the field`);
    assert.deepEqual(await attempt(reached, locked(first)), { ok: true, error: null, patch: null }, `${name}: sent twice`);
    assert.equal((await attempt(locked(first), locked(first), { afterwards: reached })).ok, true, `${name}: sent twice at once`);
    assert.equal((await attempt(open, open, { afterwards: locked(first) })).error, "access_changed", `${name}: locked at the very moment of saving`);
  }
  // Recording a payment changes more than the access, so a lost race is never reported as saved.
  const race = await setup(open, { afterwards: open });
  assert.equal((await race.api.updateAdminBillingWorkspace(uuid(1), admin, { billing_status: "active" }, lock.accessState(open))).error, "access_changed");
});

test("every part of the access counts in the comparison", () => {
  const base = { billing_status: "demo_free", billing_suspended_at: null, test_access_flags: { temporary_processing_access: true, temporary_processing_access_expires_at: "2028-08-31T21:59:59.999Z" } };
  const flags = (extra) => ({ ...base, test_access_flags: { ...base.test_access_flags, ...extra } });
  const others = {
    status: { ...base, billing_status: "active" }, lock: { ...base, billing_suspended_at: "2027-01-02T10:00:00Z" },
    permanent: flags({ no_expiry: true }), temporary: flags({ temporary_processing_access: false }), expiry: flags({ temporary_processing_access_expires_at: "2028-09-01T21:59:59.999Z" }),
    "AI limit": flags({ free_ai_monthly_usd: 20 }), internal: flags({ internal: true }), "free access": flags({ admin_crm_access: true }), "without payment": flags({ billing_disabled: true }),
  };
  for (const [name, other] of Object.entries(others)) assert.equal(lock.accessUnchanged(other, lock.accessState(base)), false, name);
  assert.equal(new Set(Object.values(others).map(lock.accessState)).size, Object.keys(others).length);
  assert.equal(lock.accessUnchanged(flags({ temporary_processing_access_expires_at: "2028-08-31T21:59:59.999+00:00" }), lock.accessState(base)), true, "the same moment written differently");
});

test("the AI limit is not saved over a change the admin did not see", async () => {
  const run = async (row, { seen, usd = "20", view, works = true } = {}) => {
    const limits = [];
    const { setFreeAccessAiLimitAction } = await load("src/app/admin/gutscheine/actions.ts", {
      "next/cache": { revalidatePath: () => {} }, "next/navigation": { redirect: (path) => { throw new Error(path); } },
      "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin" }) },
      "@/lib/adminAccessLock": lock, "@/lib/adminBilling": { getAdminBillingWorkspace: async () => ({ workspace: row, error: null }) },
      "@/lib/freeAccessCodePolicy.mjs": { ...codes, isFreeAccessCodesEnabled: () => true },
      "@/lib/freeAccessCodes": { setFreeAccessAiLimit: async (_admin, id, value) => { limits.push([id, value]); return works; } },
    });
    const form = new FormData();
    for (const [name, value] of Object.entries({ workspaceId: uuid(1), usd, view, seen_access: seen && lock.accessState(seen) })) if (value) form.set(name, value);
    const url = new URL((await setFreeAccessAiLimitAction(form).catch((error) => error)).message, "https://admin.invalid");
    return [url.searchParams.get("result") ?? url.searchParams.get("crm_access"), limits.length];
  };
  const row = (usd) => workspace(uuid(1), uuid(2), { billing_status: "demo_free", billing_suspended_at: null, test_access_flags: { admin_crm_access: true, free_ai_monthly_usd: usd } });
  assert.deepEqual(await run(row(5), { seen: row(5) }), ["updated", 1]);
  assert.deepEqual(await run(row(50), { seen: row(5) }), ["changed", 0]);
  assert.deepEqual(await run(row(50), { seen: row(5), view: "workspace" }), ["changed", 0]);
  assert.deepEqual(await run(row(20), { seen: row(5) }), ["updated", 1], "sent twice");
  assert.deepEqual(await run(row(50)), ["updated", 1], "a page without the field");
  assert.deepEqual(await run(row(5), { seen: row(5), works: false }), ["failed", 1]);
  assert.deepEqual(await run(null, { seen: row(5) }), ["failed", 0]);
});

test("starting or ending a test subscription never lifts a lock", async () => {
  const at = "2027-01-02T10:00:00+00:00";
  const internal = { owner_user_id: uuid(2), owner_email: "a@beispiel.invalid", commercial_option: "internal_daily_test", setup_fee_cents: 0, monthly_fee_cents: 0, stripe_subscription_id: null, stripe_checkout_session_id: "cs_test_1", test_access_flags: { internal: true, test: true, billing_disabled: true } };
  const run = async (action, row, answer = Response.json([{ id: uuid(1) }])) => {
    const sent = [];
    const expired = [];
    let started = 0;
    const api = await billing(async (value, { method = "GET", body } = {}) => {
      const url = new URL(value);
      if (url.pathname.startsWith("/admin/users/")) return Response.json({ id: uuid(2), email: "a@beispiel.invalid" });
      if (method !== "PATCH") return Response.json([row]);
      sent.push({ body: JSON.parse(body), filter: url.searchParams });
      return answer;
    }, {
      "@/lib/internalDailyTestReadinessPolicy.mjs": { isInternalDailyTestBillingRuntimeReady: () => true, isInternalDailyTestStripeReady: () => true },
      "@/lib/runtimeProductSettings": { getPublicDailyTestPlanEnabled: async () => true },
      "@/lib/stripeBillingWriteFreeze.mjs": { STRIPE_BILLING_WRITE_FREEZE_CODE: "frozen" },
      "@/lib/stripeClient": { getStripeClient: () => null },
      "@/lib/stripeBilling": { getStripeConfigStatus: () => ({}), resolveCheckoutPlan: () => ({ paymentCollectionMethod: "card" }), createStripeCheckoutSession: async () => { started += 1; return { id: "cs_test_2", url: "https://pay.invalid/" }; }, expireStripeCheckoutSession: async (id) => { expired.push(id); return true; } },
    });
    const { ok, error } = await api[action](uuid(1), { id: "admin" });
    return { ok, error, sent, expired, started };
  };
  const start = "startInternalDailyTestCheckout";
  const cancel = "cancelInternalDailyTestSubscription";
  const locked = workspace(uuid(1), uuid(2), { ...internal, billing_status: "manual_suspended", billing_suspended_at: at });
  const open = workspace(uuid(1), uuid(2), { ...internal, billing_suspended_at: null });

  const ended = await run(cancel, locked);
  assert.deepEqual([ended.ok, ended.sent.length, ended.expired], [true, 1, ["cs_test_1"]]);
  assert.ok(!("billing_status" in ended.sent[0].body), "the lock stays");
  assert.equal(ended.sent[0].filter.get("billing_suspended_at"), `eq.${at}`);
  assert.equal((await run(cancel, open)).sent[0].body.billing_status, "demo_free");

  const refused = await run(start, locked);
  assert.deepEqual([refused.ok, refused.started, refused.sent.length], [false, 0, 0], "nothing starts at Stripe for a locked Workspace");
  const started = await run(start, open);
  assert.deepEqual([started.ok, started.sent[0].body.billing_status], [true, "pending_payment_setup"]);
  assert.equal(started.sent[0].filter.get("billing_suspended_at"), "is.null");

  // The test subscription ends during a lock: its access does not come back with the unlocking.
  const before = { ...internal, billing_status: "pending_payment_setup", billing_suspended_at: null };
  const remembered = { ...locked, billing_suspended_reason: lock.manualLockReason(before) };
  const during = (await run(cancel, remembered)).sent[0].body;
  assert.ok(!("billing_status" in during));
  assert.equal(lock.accessBeforeLock({ ...remembered, ...during }).billing_status, "demo_free");

  for (const action of [start, cancel]) {
    const race = await run(action, open, Response.json([]));
    assert.deepEqual([race.ok, race.error], [false, "access_changed"], action);
    assert.deepEqual(race.expired, [action === start ? "cs_test_2" : "cs_test_1"]);
    for (const answer of [new Response(""), new Response("x"), Response.json({}), Response.json(null), Response.json([{}, {}])]) {
      assert.equal((await run(action, open, answer)).ok, false, "only exactly one saved row counts");
    }
  }
});

test("both customer pages send the access they show", async () => {
  const at = "2027-01-02T10:00:00+00:00";
  const managed = workspace("w", "a", { billing_status: "manual_suspended", billing_suspended_at: at, test_access_flags: { admin_crm_access: true } });
  const grants = forms(await customerPage([account("a")], [managed], { selectedId: "w" })).filter((form) => form.mode);
  assert.deepEqual(grants.map(({ mode, seen }) => [mode, seen]), [["permanent", lock.accessState(managed)], ["temporary", lock.accessState(managed)]]);
  const item = workspace("w", "a", { billing_status: "manual_suspended", billing_suspended_at: at });
  const detail = await customerDetail(item, "changed");
  assert.deepEqual(forms(detail).filter((form) => "seen" in form).map(({ action, seen }) => [action.split("/").at(-1), seen]), ["unsuspend", "internal-test", "mark-paid"].map((action) => [action, lock.accessState(item)]));
  assert.match(detail, /role="alert"[^>]*>Nicht gespeichert\. Der Zugang wurde inzwischen geändert\./u);
  assert.match(await customerDetail(item, "payment-saved"), /role="status"[^>]*>Die Zahlung ist verbucht\.</u);
  assert.match(await customerDetail(item, "payment-saved-locked"), /role="status"[^>]*>Die Zahlung ist verbucht\. Die Sperre bleibt/u);
  assert.match(await readFile("src/app/admin/billing/page.tsx", "utf8"), /crmAccessStatus === "changed"\s*\? \{ ok: false, text: "Nicht gespeichert\. Der Zugang wurde inzwischen geändert\./u);
  const css = await readFile("src/app/admin/billing/adminBilling.module.css", "utf8");
  assert.match(css, /p\.badgeOk, p\.badgeWarn, p\.badgeBad \{[^}]*white-space:normal/u, "messages wrap on the phone");
  const request = (body) => new Request("https://admin.invalid/", { method: "POST", body });
  assert.equal(await lock.readSeenAccess(request(new URLSearchParams({ seen_access: "x" }))), "x");
  for (const body of [new URLSearchParams(), "x", undefined]) assert.equal(await lock.readSeenAccess(request(body)), null);
});

test("a very long name wraps on the customer page instead of covering the amount", async () => {
  const css = await readFile("src/app/admin/billing/adminBilling.module.css", "utf8");
  const rule = css.match(/^\.crmHeroMain \{([^}]*)\}/mu)?.[1] ?? "";
  assert.match(rule, /min-width:\s*0/u);
  assert.match(rule, /overflow-wrap:\s*anywhere/u);
  assert.doesNotMatch(css.match(/^\.crmHeroMain h1 \{([^}]*)\}/mu)[1], /nowrap/u);
  const name = "Sehrlangername".repeat(9);
  assert.match(await customerDetail(workspace("w", "a", { name })), new RegExp(`class="crmHeroMain">[^]*<h1>${name}</h1>[^]*class="crmHeroAside"`, "u"));
});

const lockAdmin = { id: "admin", email: "admin@beispiel.invalid" };
/** A small database: conditional PATCH requests save only when their filters match. */
const store = async (row, { meanwhile, logFails = false } = {}) => {
  const state = { row: workspace(uuid(1), uuid(2), { billing_suspended_at: null, billing_suspended_reason: null, ...row }), patches: 0, meanwhile, log: [] };
  const api = await billing(async (value, { method = "GET", body } = {}) => {
    const url = new URL(value);
    if (url.pathname.startsWith("/admin/users/")) return Response.json({ id: uuid(2), email: "a@beispiel.invalid" });
    if (url.pathname === "/operations_audit_log") {
      if (logFails) return new Response("{}", { status: 500 });
      state.log.push(JSON.parse(body));
      return Response.json([{}]);
    }
    if (method !== "PATCH") return Response.json([state.row]);
    if (state.meanwhile) state.row = { ...state.row, ...state.meanwhile.shift() };
    if (!state.meanwhile?.length) state.meanwhile = null;
    for (const [column, filter] of url.searchParams) {
      if (["id", "select"].includes(column)) continue;
      const current = state.row[column] ?? null;
      if (filter !== (current === null ? "is.null" : `eq.${typeof current === "string" ? current : JSON.stringify(current)}`)) return Response.json([]);
    }
    state.patches += 1;
    state.row = { ...state.row, ...JSON.parse(body) };
    return Response.json([{ id: uuid(1) }]);
  });
  const access = () => [state.row.billing_status, state.row.billing_suspended_at, state.row.billing_suspended_reason, state.row.billing_manual_override];
  return { state, access, internal: (seen = lock.accessState(state.row)) => api.markWorkspaceAsInternalTestAccess(uuid(1), lockAdmin, seen), lock: () => api.suspendAdminWorkspace(uuid(1), lockAdmin), unlock: (choice = null, seen = lock.accessState(state.row)) => api.unsuspendAdminWorkspace(uuid(1), lockAdmin, seen, choice) };
};

test("unlocking gives back exactly the access from before the lock, or asks", async () => {
  const at = "2026-12-20T10:00:00+00:00";
  for (const before of [
    { billing_status: "active" }, { billing_status: "pending_payment_setup" }, { billing_status: "cancelled" }, { billing_status: "past_due" }, { billing_status: null },
    { billing_status: "demo_free", billing_manual_override: true }, { billing_status: "suspended", billing_suspended_at: at, billing_suspended_reason: "payment" },
  ]) {
    const db = await store(before);
    const original = db.access();
    for (let times = 0; times < 2; times += 1) {
      assert.equal((await db.lock()).ok, true);
      assert.deepEqual([db.state.row.billing_status, db.state.row.billing_manual_override], ["manual_suspended", false]);
    }
    const result = await db.unlock();
    assert.equal(result.ok, true);
    assert.equal(result.locked, before.billing_status === "suspended" ? "payment" : undefined);
    assert.deepEqual(db.access(), original, `${before.billing_status}`);
  }

  const open = await store({ billing_status: "cancelled" });
  assert.deepEqual([(await open.unlock()).locked, open.state.patches], [false, 0], "nothing changes without a lock");

  // An older lock and a payment lock do not say what was before, so nothing opens without a choice.
  for (const row of [{ billing_status: "manual_suspended", billing_suspended_reason: "admin_manual" }, { billing_status: "suspended", billing_suspended_reason: "x" }, { billing_status: "manual_suspended", billing_suspended_reason: 'admin_manual:["manual_suspended",null,null,false]' }, { billing_status: "manual_suspended", billing_suspended_reason: "admin_manual:{" }]) {
    for (const choice of [null, "before", "internal", "x"]) {
      const db = await store({ ...row, billing_suspended_at: at });
      assert.deepEqual([(await db.unlock(choice)).error, db.state.patches], ["unlock_choice_needed", 0]);
    }
    for (const [choice, status] of [["active", "active"], ["unpaid", "pending_payment_setup"], ["cancelled", "cancelled"]]) {
      const db = await store({ ...row, billing_suspended_at: at });
      assert.equal((await db.unlock(choice)).ok, true);
      assert.deepEqual(db.access(), [status, null, null, false]);
    }
  }
  // Stripe may have reported something during the lock that was discarded.
  for (const ids of [{ stripe_subscription_id: "sub_1" }, { stripe_checkout_session_id: "cs_1" }, { test_access_flags: { capacity_checkout: "public" } }]) {
    const db = await store({ billing_status: "active", ...ids });
    await db.lock();
    assert.equal((await db.unlock()).error, "unlock_choice_needed");
    assert.equal((await db.unlock("before")).ok, true);
    assert.equal(db.state.row.billing_status, "active");
  }
  const internal = await store({ billing_status: "manual_suspended", billing_suspended_at: at, billing_suspended_reason: "admin_manual", test_access_flags: { internal: true } });
  assert.equal((await internal.unlock("internal")).ok, true);
  assert.deepEqual(internal.access(), ["demo_free", null, null, true]);

  // An outdated page unlocks nothing.
  const outdated = await store({ billing_status: "active" });
  await outdated.lock();
  for (const seen of [null, lock.accessState({ billing_status: "active", billing_suspended_at: null })]) assert.equal((await outdated.unlock("active", seen)).error, "access_changed");

  // The access changes while the lock is being saved: the lock remembers the new one.
  const raced = await store({ billing_status: "active" }, { meanwhile: [{ billing_status: "past_due" }] });
  assert.equal((await raced.lock()).ok, true);
  assert.equal((await raced.unlock()).ok, true);
  assert.equal(raced.state.row.billing_status, "past_due");
  // It keeps changing: locked anyway, and unlocking asks.
  const busy = await store({ billing_status: "active" }, { meanwhile: ["past_due", "active", "past_due", "active"].map((billing_status) => ({ billing_status })) });
  assert.equal((await busy.lock()).ok, true);
  assert.deepEqual(busy.access().slice(0, 3).filter((value) => value === "manual_suspended" || value === "admin_manual"), ["manual_suspended", "admin_manual"]);

  const busyPurchase = await store({ billing_status: "suspended", billing_suspended_reason: "stripe_reconciliation_required" }, { meanwhile: [1, 2, 3, 4].map((day) => ({ billing_suspended_at: `2026-12-0${day}T10:00:00Z` })) });
  await busyPurchase.lock();
  assert.ok(lock.isPurchaseLocked(busyPurchase.state.row) && busyPurchase.state.row.billing_status === "manual_suspended", "an open purchase is never forgotten");

  // What changes during a lock also holds afterwards.
  const unpaid = await store({ billing_status: "past_due" });
  await unpaid.lock();
  Object.assign(unpaid.state.row, lock.changeAccessBeforeLock(unpaid.state.row, { billing_status: "active" }));
  await unpaid.unlock();
  assert.equal(unpaid.state.row.billing_status, "active");
  assert.deepEqual(lock.changeAccessBeforeLock({ billing_status: "manual_suspended", billing_suspended_reason: "admin_manual" }, { billing_status: "active" }), {});
});

test("the customer page says what unlocking restores, or asks for it", async () => {
  const before = (status, extra = {}) => {
    const open = { billing_status: status, billing_suspended_at: null, billing_suspended_reason: null, ...extra };
    return workspace("w", "a", { ...open, billing_status: "manual_suspended", billing_suspended_at: "2027-01-02T10:00:00Z", billing_suspended_reason: lock.manualLockReason(open) });
  };
  const known = await customerDetail(before("cancelled"));
  assert.match(known, /Nach dem Entsperren gilt wieder: (?:<!-- -->)?cancelled/u);
  assert.doesNotMatch(known, /name="access_after"/u);
  const stripe = await customerDetail(before("active", { stripe_subscription_id: "sub_1" }));
  assert.match(stripe, /<select[^>]*name="access_after" required=""><option value="" disabled="" selected="">Bitte wählen<\/option><option value="before">Wie vor der Sperre: active</u);
  assert.match(stripe, /Meldungen von Stripe zählen während einer Sperre nicht/u);
  assert.match(await customerDetail(workspace("w", "a", { billing_status: "suspended" })), /Der Stand vor der Sperre ist nicht bekannt/u);
  const open = await customerDetail(workspace("w", "a", { billing_status: "active" }));
  assert.ok(!forms(open).some((form) => form.action.endsWith("/unsuspend")));
  for (const html of [open, await customerPage([account("a")], [workspace("w", "a", { billing_status: "active" })], { selectedId: "w" })]) assert.match(html, /Neue Fan-Nachrichten werden in dieser Zeit nicht gespeichert\./u);
  for (const [result, text] of [["choose", "Nicht entsperrt"], ["not-locked", "keine Sperre mehr"], ["unlocked-unpaid", "wegen einer offenen Zahlung gesperrt"]]) assert.match(await customerDetail(before("active"), result), new RegExp(text, "u"));
});

const purchaseReasons = ["stripe_reconciliation_required", "stripe_canonical_canceled"];
const purchaseIds = [{}, { stripe_subscription_id: "sub_1" }, { test_access_flags: { capacity_checkout: "public" } }];

test("an open purchase at Stripe is never unlocked here, also not underneath a lock set by hand", async () => {
  const at = "2026-12-20T10:00:00+00:00";
  for (const reason of purchaseReasons) for (const ids of purchaseIds) {
    const purchase = { billing_status: "suspended", billing_suspended_at: at, billing_suspended_reason: reason, ...ids };
    const name = `${reason} ${JSON.stringify(ids)}`;
    const direct = await store(purchase);
    for (const choice of [null, "before", "active", "unpaid", "cancelled"]) assert.equal((await direct.unlock(choice)).error, "purchase_locked", name);
    assert.equal((await direct.internal()).error, "purchase_locked", name);
    assert.equal(direct.state.patches, 0, name);

    const db = await store(purchase);
    const original = db.access();
    await db.lock();
    assert.equal((await db.internal()).error, "purchase_locked", name);
    assert.deepEqual(lock.changeAccessBeforeLock(db.state.row, { billing_status: "active", billing_suspended_at: null, billing_suspended_reason: null }), {}, "a payment keeps it");
    const result = await db.unlock("active");
    assert.deepEqual([result.ok, result.locked], [true, "purchase"], name);
    assert.deepEqual(db.access(), original, name);
  }
});

test("the customer page explains an open purchase instead of offering a choice", async () => {
  for (const reason of purchaseReasons) for (const ids of purchaseIds) {
    const purchase = workspace("w", "a", { billing_status: "suspended", billing_suspended_at: "2026-12-20T10:00:00Z", billing_suspended_reason: reason, ...ids });
    const direct = await customerDetail(purchase);
    assert.match(direct, /Gesperrt, weil der Abgleich mit Stripe offen ist/u);
    assert.ok(!forms(direct).some((form) => form.action.endsWith("/unsuspend")));
    const byHand = await customerDetail({ ...purchase, billing_status: "manual_suspended", billing_suspended_reason: lock.manualLockReason(purchase) });
    assert.match(byHand, /Nach dem Entsperren bleibt der Zugang gesperrt/u);
    assert.ok(forms(byHand).some((form) => form.action.endsWith("/unsuspend")));
    for (const html of [direct, byHand]) {
      assert.doesNotMatch(html, /name="access_after"/u);
      assert.match(html, /<input type="checkbox" disabled="" name="lift_payment_suspension"/u);
    }
  }
  for (const [result, text] of [["purchase-open", "Nicht gespeichert, weil der Abgleich"], ["unlocked-purchase", "Deine Sperre ist aufgehoben. Der Zugang bleibt gesperrt"], ["payment-saved-purchase", "Die Zahlung ist verbucht. Der Zugang bleibt gesperrt"]]) assert.match(await customerDetail(workspace("w", "a"), result), new RegExp(text, "u"));
});

test("locking and unlocking are logged without customer data", async () => {
  const db = await store({ billing_status: "past_due", billing_manual_override: true });
  assert.equal((await db.lock()).recorded, true);
  assert.equal((await db.unlock()).recorded, true);
  const open = { status: "past_due", paymentLock: false, override: true };
  const shut = { status: "manual_suspended", paymentLock: false, override: false };
  const entry = { actor_user_id: "admin", actor_email: "admin@beispiel.invalid", target_table: "workspaces", target_id: uuid(1), severity: "warning", outcome: "success" };
  assert.deepEqual(db.state.log, [
    { ...entry, action: "workspace_locked", metadata: { from: open, to: shut } },
    { ...entry, action: "workspace_unlocked", metadata: { from: shut, to: open, choice: "before" } },
  ]);
  const older = await store({ billing_status: "manual_suspended", billing_suspended_at: "2026-12-20T10:00:00Z", billing_suspended_reason: "admin_manual" });
  await older.unlock();
  assert.deepEqual(older.state.log, [], "a refused unlocking is no change");
  await older.unlock("unpaid");
  assert.equal(older.state.log[0].metadata.choice, "unpaid");
  await older.unlock("unpaid");
  assert.equal(older.state.log.length, 1, "nothing was locked any more");

  const silent = await store({ billing_status: "active" }, { logFails: true });
  assert.deepEqual([await silent.lock(), silent.state.row.billing_status], [{ ok: true, status: 200, error: null, recorded: false }, "manual_suspended"]);
  assert.deepEqual([(await silent.unlock()).recorded, silent.state.row.billing_status], [false, "active"]);
  const item = workspace("w", "a", { billing_status: "active" });
  assert.match(await customerDetail(item, "saved", "missing"), /role="alert"[^>]*>Die Änderung gilt, konnte aber nicht ins Protokoll/u);
  assert.doesNotMatch(await customerDetail(item, "saved"), /Protokoll/u);
});

test("the customer page says when the contract has already ended", async () => {
  const ended = /Das Vertragsende ist schon vorbei/u;
  for (const status of ["active", "manual_suspended"]) assert.match(await customerDetail(workspace("w", "a", { billing_status: status, subscription_effective_end_at: "2026-12-01T00:00:00Z" })), ended);
  for (const end of [null, "2099-01-01T00:00:00Z"]) assert.doesNotMatch(await customerDetail(workspace("w", "a", { billing_status: "active", subscription_effective_end_at: end })), ended);
});

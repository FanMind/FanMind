import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFile(path, "utf8");

test("every admin page is reachable from exactly one of the five areas", async () => {
  const tabs = await read("src/app/admin/billing/AdminTabs.tsx");
  const keys = [...tabs.split("const areas")[0].matchAll(/\| "([a-z-]+)"/gu)].map((match) => match[1]);
  const pages = [...tabs.matchAll(/\{ key: "([a-z-]+)", label: "[^"]+", href: "([^"]+)" \}/gu)];
  assert.deepEqual(pages.map((match) => match[1]).sort(), [...keys].sort());
  assert.equal((tabs.match(/pages: \[/gu) ?? []).length, 5);

  const folders = (await readdir("src/app/admin", { withFileTypes: true })).filter((entry) => entry.isDirectory());
  for (const { name } of folders) {
    assert.ok(pages.some((match) => match[2].split("?")[0] === `/admin/${name}`), name);
    const source = await read(`src/app/admin/${name}/page.tsx`);
    assert.match(source, /<AdminBillingShell/u, name);
    assert.match(source, /<AdminTabs activeTab=/u, name);
  }
});

test("the admin overview never shows unreadable data as zero or as done", async () => {
  const overview = await read("src/app/admin/billing/AdminOverview.tsx");
  assert.match(overview, /task\.count === null \|\| task\.count > 0/u);
  assert.match(overview, /gerade nicht abrufbar/u);
  const page = await read("src/app/admin/billing/page.tsx");
  assert.match(page, /waitingKnown = readable && membersLoaded && \(waiting > 0 \|\| complete\);/u);
  assert.match(page, /customerCount=\{readable && membersLoaded \?/u);
  assert.match(page, /waitingUsers=\{waitingKnown \? waiting : null\}/u);
});

test("the admin area uses the dark page background of the app", async () => {
  assert.match(await read("src/app/admin/billing/AdminBillingShell.tsx"), /className=\{dashboardStyles\.page\}/u);
});

const filesNamed = async (root, name) =>
  (await readdir(root, { recursive: true }))
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => path.split("/").at(-1) === name)
    .map((path) => `${root}/${path}`);

test("every admin page checks for the platform admin", async () => {
  const pages = await filesNamed("src/app/admin", "page.tsx");
  assert.ok(pages.length > 12);
  for (const path of pages) {
    const source = await read(path);
    if (path === "src/app/admin/page.tsx") assert.match(source, /\{\s*redirect\("\/admin\/billing"\);\s*\}/u, path);
    else assert.match(source, /await requirePlatformAdmin\(\)/u, path);
  }
});

test("every admin server action checks for the platform admin first", async () => {
  const gate = /^\s*(?:const \w+ = )?await requirePlatformAdmin\(\);/u;
  // Found by the directive, not by the file name, so that no action file is missed.
  const sources = (await readdir("src/app/admin", { recursive: true })).filter((path) => /\.[cm]?[jt]sx?$/u.test(path)).map((path) => `src/app/admin/${path.replaceAll("\\", "/")}`);
  const files = [];
  for (const path of sources) {
    const source = await read(path);
    // Counted anywhere, so a directive on the same line as its function is seen too.
    const directives = source.match(/["']use server["']/gu)?.length ?? 0;
    const wholeFile = /^\s*["']use server["']/u.test(source.replace(/\/\*[^]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, ""));
    if (wholeFile) files.push(path);
    // The only action inside a component is the sign-out, which everybody may use.
    else if (directives) assert.deepEqual([path, directives, /async function logout\(\) \{\s*"use server";/u.test(source)], ["src/app/admin/billing/AdminBillingShell.tsx", 1, true], path);
  }
  assert.ok(files.includes("src/app/admin/billing/paymentAlertActions.ts"));
  assert.ok(files.length > 2);
  for (const path of files) {
    const source = await read(path);
    const bodies = new Map(source.split(/^(?:export )?async function /mu).slice(1).map((part) => [part.split("(")[0], part.slice(part.indexOf("{\n") + 1)]));
    const actions = [...source.matchAll(/^export (?!type\b)(?:async function (\w+))?/gmu)];
    assert.ok(actions.length > 0, path);
    for (const [, name] of actions) {
      assert.ok(name, `${path}: only async functions are exported`);
      const body = bodies.get(name);
      // An action may hand over at once to a local helper that holds the check.
      const helper = body.match(/^\s*await (\w+)\(/u)?.[1];
      assert.match(gate.test(body) ? body : (bodies.get(helper) ?? ""), gate, `${path} ${name}`);
    }
  }
});

test("every outcome of an admin decision has its own honest message", async () => {
  const alerts = await read("src/app/admin/billing/PaymentAlerts.tsx");
  const repurchase = await read("src/lib/capacityRepurchase.mjs");
  const messages = new Map([...alerts.split("const RESULTS")[1].split("\n};")[0].matchAll(/^ {2}(\w+): "([^"]+)"/gmu)].map((match) => [match[1], match[2]]));
  const outcomes = [...new Set([...repurchase.matchAll(/result\((?:released === true \? )?'(\w+)'(?: : '(\w+)')?\)/gu)].flatMap((match) => [match[1], match[2]]).filter(Boolean))];
  assert.ok(outcomes.length === 6, outcomes.join());
  assert.deepEqual([...messages.keys()].sort(), ["failed", "activated", "activation_failed", "activation_not_intact", ...outcomes.map((name) => `repurchase_${name}`)].sort());
  assert.equal(new Set(messages.values()).size, messages.size);
  const reversal = [...alerts.split("const REVERSAL_RESULTS")[1].split("\n};")[0].matchAll(/^ {2}(\w+): "/gmu)].map((match) => match[1]);
  const states = (await read("src/lib/capacitySandboxBilling.d.mts")).split("resolveReversedPurchase")[1].match(/status: ('[^}]+)/u)[1].match(/\w+/gu);
  assert.deepEqual(reversal.sort(), states.map((name) => `reversal_${name}`).sort());
  // "Erledigt" and a removed discount must not read as an activation or a refund.
  assert.match(alerts, /„Erledigt“ blendet diese Meldung samt allen Knöpfen dauerhaft aus\. Es schaltet nichts frei und erstattet nichts\. Soll der Kunde neu kaufen können, klicke zuerst auf „Neuen Kauf erlauben“\./u);
  assert.match(alerts, /erst mit der nächsten bezahlten Rechnung ohne fremden Rabatt, nicht sofort/u);

  const workspace = await read("src/app/admin/billing/workspaces/[workspaceId]/page.tsx");
  assert.match(workspace, /"ai-limit-saved" \? <p role="status"[^>]*>Die KI-Grenze wurde gespeichert\./u);
  assert.match(workspace, /"ai-limit-failed" \? <p role="alert"[^>]*>Die KI-Grenze wurde nicht gespeichert\./u);
  assert.match(workspace, /paymentFailed \? <p role="alert"[^>]*>Die Zahlung wurde nicht verbucht\./u);
});

test("every admin API method checks for the platform admin", async () => {
  const gate = /await requirePlatformAdmin\(\)|!isPlatformAdminEmail\(data\.user\.email\)|await supportCentreActor\(\)|await enqueueBackupJob\(request, data\.user,/u;
  const routes = await filesNamed("src/app/api/admin", "route.ts");
  assert.ok(routes.length > 15);
  for (const path of routes) {
    const source = await read(path);
    const methods = source.split(/^export async function (?=[A-Z]+\()/mu).slice(1);
    assert.ok(methods.length > 0, path);
    assert.equal(methods.length, (source.match(/^export (?!const (?:runtime|dynamic|maxDuration|revalidate)\b)/gmu) ?? []).length, path);
    for (const method of methods) assert.match(method, gate, `${path} ${method.slice(0, 6)}`);
  }

  // Two routes rely on a shared helper, so the helper itself must hold the check.
  const support = (await read("src/lib/supportCentreServer.ts")).split("export async function supportCentreActor()")[1].split("\nexport ")[0];
  assert.match(support, /!isPlatformAdminEmail\(data\.user\.email\)\) return null/u);
  const backup = (await read("src/lib/backupOperations.ts")).split("export async function enqueueBackupJob(")[1];
  assert.match(backup, /^[^\n]*\n\s*if \(!isPlatformAdminEmail\(user\.email\)\) return \{ status:403/u);
});

// Runs the real query functions; the database answers by applying the sent filter.
async function operations(rows, failFrom = Infinity) {
  let changes = 0;
  const { outputText } = ts.transpileModule(await read("src/lib/operations.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  const matches = (row, group) => group.split(",").every((rule) => {
    const [, column, operator, value] = rule.match(/^(\w+)\.(eq|is)\.(\w+)$/u);
    return operator === "eq" ? row[column] === value : value === "null" && row[column] === null;
  });
  const isOpen = (row, query) => {
    const closed = query.get("status").match(/^not\.in\.\((.*)\)$/u)[1].split(",");
    const groups = [...query.get("or").matchAll(/and\(([^()]*)\)/gu)].map((match) => match[1]);
    return !closed.includes(row.status) && groups.some((group) => matches(row, group));
  };
  const fetch = async (url, { method = "GET", body } = {}) => {
    const query = new URL(url).searchParams;
    if (method === "PATCH" && query.get("id").startsWith("in.")) {
      assert.ok(url.length < 6_000, "the address stays short");
      // PostgREST 12 and 13 refuse `or` on a change that returns other columns.
      if (query.has("or") || ++changes >= failFrom) return new Response("", { status: 400 });
      const list = (name) => query.get(name).match(/^(?:not\.)?in\.\((.*)\)$/u)[1].split(",");
      const openColumn = { "eq.critical": "acknowledged_at", "eq.warning": "read_at" }[query.get("severity")];
      assert.equal(query.get(openColumn), "is.null");
      const found = rows.filter((row) => list("id").includes(row.id) && !list("status").includes(row.status) &&
        list("source").includes(row.source) && row[openColumn] === null &&
        `eq.${row.severity}` === query.get("severity") && row.updated_at <= query.get("updated_at").slice(4));
      found.forEach((row) => Object.assign(row, JSON.parse(body)));
      return Response.json(found.map(({ id }) => ({ id })));
    }
    if (method === "PATCH") {
      const found = rows.filter((row) => `eq.${row.id}` === query.get("id") &&
        (!query.has("acknowledged_at") || row.acknowledged_at === null) &&
        (!query.has("updated_at") || row.updated_at <= query.get("updated_at").slice(4)));
      found.forEach((row) => Object.assign(row, JSON.parse(body)));
      return Response.json(found);
    }
    assert.match(query.get("order"), /^severity\.asc,created_at\.desc/u);
    return Response.json(rows
      .filter((row) => isOpen(row, query))
      .sort((left, right) => left.severity.localeCompare(right.severity) || right.created_at.localeCompare(left.created_at))
      .slice(0, Number(query.get("limit"))));
  };
  new Function("exports", "require", "process", "fetch", outputText)(exports, () => ({
    getSupabaseHeaders: () => ({}), getSupabaseRestUrl: (table) => `https://database.invalid/${table}`,
  }), { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic" } }, fetch);
  return exports;
}

test("an old reopened critical warning stays open behind any number of newer messages", async () => {
  const row = (id, severity, day, extra = {}) =>
    ({ id, severity, status: "open", created_at: `2026-${day}T00:00:00Z`, read_at: null, acknowledged_at: null, ...extra });
  const rows = [
    ...Array.from({ length: 60 }, (_, index) => row(`info-${index}`, "info", "12-30")),
    ...Array.from({ length: 1_050 }, (_, index) => row(`warning-${index}`, "warning", "12-29")),
    row("critical-old", "critical", "01-01", { read_at: "2026-01-02T00:00:00Z" }),
    row("critical-done", "critical", "12-31", { acknowledged_at: "2026-12-31T00:00:00Z" }),
    row("critical-dismissed", "critical", "12-31", { status: "dismissed" }),
    row("critical-resolved", "critical", "12-31", { status: "resolved" }),
    row("warning-dismissed", "warning", "12-31", { status: "dismissed" }),
  ];
  const { groupOpenWarnings, getOpenAdminWarnings, getOpenWarningLevel, markAdminNotificationRead, OPEN_ADMIN_WARNINGS_LIMIT } = await operations(rows);
  const open = async () => (await getOpenAdminWarnings()).data.map((item) => item.id);
  assert.equal((await open())[0], "critical-old");
  assert.equal((await open()).length, OPEN_ADMIN_WARNINGS_LIMIT);
  const all = (await getOpenAdminWarnings()).data;
  assert.equal(groupOpenWarnings(all).more, true);
  assert.equal(groupOpenWarnings(all.slice(1)).more, false);
  assert.equal(await getOpenWarningLevel(), "critical");

  await markAdminNotificationRead("critical-old", "admin");
  assert.ok((await open()).includes("critical-old"), "reading is not enough for a critical case");
  await markAdminNotificationRead("critical-old", "admin", true);
  assert.ok(!(await open()).includes("critical-old"));
  assert.equal(await getOpenWarningLevel(), "warning");
  await markAdminNotificationRead("warning-0", "admin");
  assert.ok(rows.find((item) => item.id === "warning-0").read_at);
  for (const item of rows) item.status = "dismissed";
  assert.deepEqual(await open(), [], "a closed case never counts as open");
  assert.equal(await getOpenWarningLevel(), "none");
  assert.equal((await markAdminNotificationRead("missing", "admin", true)).error, "admin_notification_not_found");
});

test("equal warnings are one row, and confirming it touches only what the row showed", async () => {
  const id = (number) => `${String(number).padStart(8, "0")}-1111-4111-8111-111111111111`;
  const row = (number, extra = {}) => {
    const at = new Date(Date.UTC(2026, 6, 1) + number * 36e5).toISOString();
    return { id: id(number), severity: "critical", source: "backup_worker", title: "Backup fehlgeschlagen", message: "full_backup ist fehlgeschlagen.", status: "open", created_at: at, updated_at: at, read_at: null, acknowledged_at: null, ...extra };
  };
  const rows = [
    ...Array.from({ length: 515 }, (_, index) => row(index)),
    row(600, { message: "database_backup ist fehlgeschlagen." }),
    row(601, { severity: "warning" }),
  ];
  const { groupOpenWarnings, getOpenAdminWarnings, acknowledgeOpenWarnings } = await operations(rows);
  const { groups, more } = groupOpenWarnings((await getOpenAdminWarnings()).data);
  assert.deepEqual([groups.map((group) => group.ids.length), more], [[1, 515, 1], false]);
  const [, big] = groups;
  assert.deepEqual([big.firstAt, big.lastAt, big.latest.id], [rows[0].created_at, rows[514].created_at, id(514)]);

  // Meanwhile: a new one, one that came back, one that got worse and one confirmed by somebody else.
  rows.push(row(700));
  rows[1].updated_at = "2026-12-31T00:00:00.000Z";
  rows[2].severity = "warning";
  rows[3].acknowledged_at = "2026-12-30T00:00:00.000Z";
  const seen = { ids: big.ids, severity: "critical", seenUntil: big.seenUntil };
  assert.deepEqual(await acknowledgeOpenWarnings(seen, "admin"), { acknowledged: 512, error: null });
  assert.equal(rows[3].acknowledged_at, "2026-12-30T00:00:00.000Z");
  const left = groupOpenWarnings((await getOpenAdminWarnings()).data).groups.flatMap((group) => group.ids).sort();
  assert.deepEqual(left, [id(1), id(2), id(600), id(601), id(700)]);
  assert.equal(rows.length, 518, "nothing is deleted");

  for (const bad of [{ ids: [] }, { ids: ["x"] }, { ids: [`${id(1)}),id.not.is.null`] }, { severity: "info" }, { seenUntil: "" }, { seenUntil: "now()" }]) {
    assert.deepEqual(await acknowledgeOpenWarnings({ ...seen, ...bad }, "admin"), { acknowledged: 0, error: "admin_warnings_invalid" }, JSON.stringify(bad));
  }

  // A warning counts as open until it is read.
  const warnings = [row(1, { severity: "warning" }), row(2, { severity: "warning", read_at: "2026-12-30T00:00:00.000Z" })];
  const second = await operations(warnings);
  assert.deepEqual(await second.acknowledgeOpenWarnings({ ...seen, severity: "warning" }, "admin"), { acknowledged: 1, error: null });

  // The third package fails: what was saved before is counted, the rest stays open.
  const failing = Array.from({ length: 300 }, (_, index) => row(index));
  const partly = await (await operations(failing, 3)).acknowledgeOpenWarnings({ ...seen, ids: failing.map((item) => item.id) }, "admin");
  assert.deepEqual(partly, { acknowledged: 200, error: "admin_notifications returned 400" });
  assert.equal(failing.filter((item) => item.acknowledged_at === null).length, 100);
});

test("a single message is only confirmed as the admin saw it", async () => {
  const seen = "2026-12-30T00:00:00.000+00:00";
  const rows = [{ id: "1", updated_at: "2026-12-31T00:00:00.000+00:00", acknowledged_at: null }];
  const { markAdminNotificationRead } = await operations(rows);
  const press = (body) => route(markAdminNotificationRead, body);
  assert.equal((await press({ acknowledge: true, seenUntil: seen })).status, 409);
  for (const body of [{ acknowledge: true }, { acknowledge: true, seenUntil: "now()" }]) assert.equal((await press(body)).status, 400);
  assert.equal(rows[0].acknowledged_at, null);
  assert.equal((await press({ acknowledge: true, seenUntil: rows[0].updated_at })).status, 200);
  assert.ok(rows[0].acknowledged_at);
  const first = { ...rows[0] };
  assert.equal((await press({ acknowledge: true, seenUntil: rows[0].updated_at })).status, 409, "a second admin does not take over the confirmation");
  assert.deepEqual(rows[0], first);
});

async function route(markAdminNotificationRead, value) {
  const { outputText } = ts.transpileModule(await read("src/app/api/admin/notifications/[id]/read/route.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exports = {};
  new Function("exports", "require", outputText)(exports, (name) => ({
    "next/server": { NextResponse: Response }, "@/lib/admin": { isPlatformAdminEmail: () => true },
    "@/lib/httpMutationPolicy.mjs": { isTrustedFanMindMutationRequest: () => true, readBoundedJsonRequest: async () => ({ ok: true, value }) },
    "@/lib/operations": { markAdminNotificationRead },
    "@/lib/supabase/server": { getSupabaseServerUser: async () => ({ data: { user: { id: "admin" } } }) },
  })[name]);
  return exports.POST(new Request("https://example.test/"), { params: Promise.resolve({ id: "1" }) });
}

test("cases of different customers are never one row and never confirmed together", async () => {
  const id = (number) => `${String(number).padStart(8, "0")}-1111-4111-8111-111111111111`;
  const at = "2026-12-30T00:00:00.000Z";
  const rows = ["stripe_payment_alert", "operations_monitor", null].flatMap((source, index) => [0, 1].map((number) => (
    { id: id(index * 2 + number), severity: "critical", source, title: "Gekauft, aber nicht freigeschaltet", message: "Bitte prüfen.", status: "open", created_at: at, updated_at: at, read_at: null, acknowledged_at: null })));
  const { groupOpenWarnings, getOpenAdminWarnings, acknowledgeOpenWarnings } = await operations(rows);
  assert.deepEqual(groupOpenWarnings((await getOpenAdminWarnings()).data).groups.map((group) => group.ids.length), [1, 1, 1, 1, 1, 1]);
  const forged = { ids: rows.map((row) => row.id), severity: "critical", seenUntil: at };
  assert.deepEqual(await acknowledgeOpenWarnings(forged, "admin"), { acknowledged: 0, error: null });
  assert.ok(rows.every((row) => row.acknowledged_at === null));
});

test("confirming a row needs the answer to the question and reports a partial failure", async () => {
  const calls = [];
  const press = async (fields, result = { acknowledged: 2, error: null }) => {
    const { outputText } = ts.transpileModule(await read("src/app/admin/operations/actions.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    const exports = {};
    const stop = (to) => { throw new Error(to); };
    new Function("exports", "require", outputText)(exports, (name) => ({
      "next/cache": { revalidatePath() {} }, "next/navigation": { redirect: stop },
      "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin" }) },
      "@/lib/operations": { acknowledgeOpenWarnings: async (seen) => { calls.push(seen); return result; } },
    })[name]);
    const form = new FormData();
    for (const [name, value] of Object.entries({ ids: "a,b", severity: "critical", seenUntil: "now", ...fields })) form.set(name, value);
    return exports.acknowledgeWarningsAction(form).then(() => assert.fail("no redirect"), (error) => error.message);
  };
  for (const fields of [{}, { confirmed: "" }, { confirmed: "true" }]) assert.equal(await press(fields), "/admin/operations?acknowledged=0&failed=1");
  assert.equal(calls.length, 0);
  assert.equal(await press({ confirmed: "yes" }), "/admin/operations?acknowledged=2");
  assert.equal(await press({ confirmed: "yes" }, { acknowledged: 1, error: "x" }), "/admin/operations?acknowledged=1&failed=1");
  assert.deepEqual(calls[0], { ids: ["a", "b"], severity: "critical", seenUntil: "now" });
  const group = await read("src/app/admin/operations/AcknowledgeGroup.tsx");
  assert.match(group, /disabled=\{pending\}/u);
  assert.match(group, /Abbrechen/u);
});

test("the overview counts and the operations page lists the same open warnings", async () => {
  const overview = await read("src/app/admin/billing/AdminOverview.tsx");
  const page = await read("src/app/admin/operations/page.tsx");
  for (const source of [overview, page]) assert.match(source, /getOpenAdminWarnings\(\)\.catch/u);
  for (const path of ["src/app/admin/billing/AdminBillingShell.tsx", "src/app/api/admin/notifications/route.ts"]) {
    assert.match(await read(path), /getOpenWarningLevel\(\)/u, path);
  }
  assert.match(overview, /task\.more \? "\+" : ""/u);
  for (const source of [overview, page]) assert.match(source, /groupOpenWarnings\(warnings\.data\)/u);
  assert.match(page, /openWarnings\.more \? "\+" : ""/u);
  assert.match(page, /<NotificationActions item=\{latest\} \/>/u);
  assert.match(await read("src/app/admin/operations/NotificationActions.tsx"), /response\.status === 409[\s\S]*!response\.ok\) throw[\s\S]*role="alert"/u);
});

test("the overview keeps its figures and counts payment problems like the payments page", async () => {
  const overview = await read("src/app/admin/billing/AdminOverview.tsx");
  for (const label of ["Neuen Kunden anlegen", "Aktive Workspaces", "Pilot-Demos", "Offene Zahlungen", "Letzte Admin-Aktionen", "Letzte Aktivitäten"]) {
    assert.ok(overview.includes(label), label);
  }
  const signal = (await read("src/app/admin/billing/page.tsx")).split("function hasInvoiceSignal")[1].split("\n}")[0];
  for (const status of ["past_due", "payment_failed"]) {
    assert.ok(signal.includes(`"${status}"`), status);
    assert.match(overview, new RegExp(`paymentProblems = new Set\\(.*"${status}"`, "u"));
  }
});

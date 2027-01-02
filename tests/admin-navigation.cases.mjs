import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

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
  assert.match(await read("src/app/admin/billing/page.tsx"), /registeredUserWorkspaceError \? null : waitingUsers/u);
});

test("the admin area uses the dark page background of the app", async () => {
  assert.match(await read("src/app/admin/billing/AdminBillingShell.tsx"), /className=\{dashboardStyles\.page\}/u);
});

const filesNamed = async (root, name) =>
  (await readdir(root, { recursive: true })).filter((path) => path.split("/").at(-1) === name).map((path) => `${root}/${path}`);

test("every admin page checks for the platform admin", async () => {
  const pages = await filesNamed("src/app/admin", "page.tsx");
  assert.ok(pages.length > 12);
  for (const path of pages) {
    const source = await read(path);
    if (path === "src/app/admin/page.tsx") assert.match(source, /\{\s*redirect\("\/admin\/billing"\);\s*\}/u, path);
    else assert.match(source, /await requirePlatformAdmin\(\)/u, path);
  }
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

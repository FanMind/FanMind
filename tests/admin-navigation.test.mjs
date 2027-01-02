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
    assert.match(source, /requirePlatformAdmin\(\)/u, name);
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

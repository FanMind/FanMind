import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");

const panelPath = "src/app/fans/[id]/FanContextPanel.tsx";

test("opened contact tabs stay mounted and are only hidden", async () => {
  const panel = await read(panelPath);

  assert.match(panel, /hidden=\{activeTab !== tab\.id\}/u);
  assert.match(panel, /activeTab === tab\.id \|\| visitedTabs\.includes\(tab\.id\)/u);
  assert.match(panel, /aria-controls=\{`context-\$\{tab\.id\}`\}/u);
  assert.match(panel, /id=\{`context-\$\{tab\.id\}`\}\n\s+key=\{tab\.id\}\n\s+role="tabpanel"/u);
  assert.match(panel, /aria-labelledby=\{`context-tab-\$\{tab\.id\}`\}/u);
  assert.doesNotMatch(panel, /\{activeTab === "(?:notes|knowledge|followups|analysis)" \? \(\n\s+</u);
});

test("the tab from the address is not read while React hydrates", async () => {
  const panel = await read(panelPath);

  assert.doesNotMatch(panel, /typeof window === "undefined"/u);
  assert.match(panel, /\(\) => true,\n\s+\(\) => false,/u);
  assert.match(panel, /if \(hydrated && selectedTab === null\) setSelectedTab\(tabFromHash\(\)\);/u);
});

test("drafts belong to one contact and never leave the open page", async () => {
  assert.match(
    await read("src/app/fans/[id]/page.tsx"),
    /<FanContextPanel\n\s+key=\{contact\.id\}/u,
  );
  for (const file of ["FanContextPanel.tsx", "ManualSaveForm.tsx"]) {
    assert.doesNotMatch(
      await read(`src/app/fans/[id]/${file}`),
      /localStorage|sessionStorage|document\.cookie/u,
      file,
    );
  }
});

test("a deleted communication profile does not return from the kept tab", async () => {
  const report = await read("src/app/fans/[id]/FanAnalysisReport.tsx");
  assert.match(
    report,
    /ownResult\.snapshot === serverSnapshot\n\s+\? ownResult\.report\n\s+: initialReport;/u,
  );
  assert.doesNotMatch(report, /state\.report \?\? initialReport/u);
});

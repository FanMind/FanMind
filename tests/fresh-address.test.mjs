import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function loadFreshAddress() {
  const source = await readFile("src/lib/freshAddress.ts", "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return (await import(`data:text/javascript,${encodeURIComponent(outputText)}`)).freshAddress;
}

test("an address with a hash differs on every redirect and keeps filters and anchor", async () => {
  const freshAddress = await loadFreshAddress();
  const href = "/fans?channel=instagram&q=Anna%20A&tag=VIP&lang=en&notice=fan_created#fans-list";
  const first = freshAddress(href);
  assert.match(first, /^\/fans\?channel=instagram&q=Anna%20A&tag=VIP&lang=en&notice=fan_created&r=[0-9a-f]{8}#fans-list$/u);
  assert.notEqual(freshAddress(href), first);
  assert.match(freshAddress("/fans/c1#followups"), /^\/fans\/c1\?r=[0-9a-f]{8}#followups$/u);
});

test("an address without a hash stays as it is, the browser loads it anyway", async () => {
  const freshAddress = await loadFreshAddress();
  assert.equal(freshAddress("/fans?notice=contact_deleted"), "/fans?notice=contact_deleted");
});

test("no fan redirect of a Server Action keeps a fixed address with a hash", async () => {
  for (const path of ["src/app/fans/actions.ts", "src/app/fans/[id]/contextActions.ts"]) {
    const source = await readFile(path, "utf8");
    assert.doesNotMatch(source, /redirect\(\s*[`"]\/[^`"]*#/u, path);
    assert.doesNotMatch(source, /redirect\(\s*`\$\{returnTo\}[^`]*#/u, path);
  }
});

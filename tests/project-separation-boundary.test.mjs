import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const retiredPaths = ["src/app/chatadmin", "src/app/api/chatadmin", "scripts/operations/chat-admin-model-preflight.mjs", "e2e-component/chat-admin-client.test.mjs", "e2e-component/chat-admin-network-boundary.test.mjs"];

test("FanMind has no active ChatAdmin route, client or provider preflight", async () => {
  for (const path of retiredPaths) await assert.rejects(access(path), {code: "ENOENT"});
  const [deploy, browser, pkg] = await Promise.all([
    readFile("scripts/operations/deploy-isolated-release.sh", "utf8"),
    readFile(".github/workflows/browser-e2e.yml", "utf8"),
    readFile("package.json", "utf8"),
  ]);
  assert.match(deploy, /for retired_path in src\/app\/chatadmin src\/app\/api\/chatadmin scripts\/operations\/chat-admin-model-preflight\.mjs/u);
  assert.match(deploy, /\[\[ -e "\$RELEASE_DIR\/\$retired_path" \|\| -L "\$RELEASE_DIR\/\$retired_path" \]\][\s\S]*?fail "ChatAdmin source must not be present/u);
  assert.ok(deploy.indexOf("for retired_path in") < deploy.indexOf("sudo nginx -t"));
  assert.doesNotMatch(deploy, /node[^\n]*chat-admin-model-preflight/u);
  assert.doesNotMatch(browser, /test:chat-admin-client/u);
  assert.match(browser, /npm run test:e2e:core-flow/u);
  assert.equal(Object.hasOwn(JSON.parse(pkg).scripts, "test:chat-admin-client"), false);
});

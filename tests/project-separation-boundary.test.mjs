import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const retiredPaths = ["src/app/chatadmin", "src/app/api/chatadmin", "scripts/operations/chat-admin-model-preflight.mjs", "e2e-component/chat-admin-client.test.mjs", "e2e-component/chat-admin-network-boundary.test.mjs", "e2e-chatadmin-staging", "playwright.chatadmin-staging.config.mts", "scripts/operations/chat-admin-manual-flow-staging.mjs", "scripts/operations/chat-admin-media-acceptance.mjs"];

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

test("future FanMind release keeps the retired ChatAdmin runtime explicitly disabled", async () => {
  const [workflow, pm2] = await Promise.all([readFile(".github/workflows/deploy-fanmind.yml", "utf8"), readFile("ops/pm2/fanmind.production.config.cjs", "utf8")]);
  assert.match(workflow, /export FANMIND_CHAT_ADMIN_CHARACTER_FANS_ENABLED=false/u);
  assert.match(pm2, /FANMIND_CHAT_ADMIN_CHARACTER_FANS_ENABLED: "false"/u);
  assert.doesNotMatch(workflow, /FANMIND_CHAT_ADMIN_CHARACTER_FANS_ENABLED=true/u);
});

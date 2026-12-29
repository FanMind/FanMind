import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";

const retiredPaths = ["src/app/chatadmin", "src/app/api/chatadmin", "scripts/operations/chat-admin-model-preflight.mjs", "e2e-component/chat-admin-client.test.mjs", "e2e-component/chat-admin-network-boundary.test.mjs", "e2e-chatadmin-staging", "playwright.chatadmin-staging.config.mts", "scripts/operations/chat-admin-manual-flow-staging.mjs", "scripts/operations/chat-admin-media-acceptance.mjs", "src/lib/chatAdminKnowledge.d.mts", "src/lib/chatAdminKnowledge.mjs", "src/lib/chatAdminMediaCatalogue.mjs", "src/lib/chatAdminMediaPolicy.mjs", "src/lib/chatAdminMediaTerms.mjs", "src/lib/chatAdminMediaVideo.ts", "src/lib/chatAdminMixer.d.mts", "src/lib/chatAdminMixer.mjs", "src/lib/chatAdminSalesPlaybook.d.mts", "src/lib/chatAdminSalesPlaybook.mjs", ".github/workflows/chat-admin-media-tests.yml"];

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

test("FanMind release configuration carries no ChatAdmin runtime flag", async () => {
  const [workflow, pm2] = await Promise.all([readFile(".github/workflows/deploy-fanmind.yml", "utf8"), readFile("ops/pm2/fanmind.production.config.cjs", "utf8")]);
  assert.doesNotMatch(workflow, /FANMIND_CHAT_ADMIN_CHARACTER_FANS_ENABLED/u);
  assert.doesNotMatch(pm2, /FANMIND_CHAT_ADMIN_CHARACTER_FANS_ENABLED/u);
});

test("no deployment, preflight or Staging step delivers or requires ChatAdmin provider settings", async () => {
  const files = (await readdir(".github/workflows")).map((file) => `.github/workflows/${file}`);
  files.push("scripts/operations/deploy-isolated-release.sh", "scripts/operations/production-release-preflight.mjs", "scripts/staging-readiness-preflight.mjs", "ops/pm2/fanmind.production.config.cjs");
  for (const file of files) {
    assert.doesNotMatch(await readFile(file, "utf8"), /VENICE_|OPENROUTER_|MISTRAL_|FANMIND_CHAT_ADMIN_(?:REPLY_RATE_LIMIT_MAX|PREVIEW_)|staging-provider-env/u, file);
  }
});

test("application source names ChatAdmin only for disclosure and deletion of retained data", async () => {
  const allowed = new Set(["src/lib/dataDisclosureMetaExport.ts", "src/app/settings/profile/data-export/route.ts",
    "src/lib/chatAdminMediaDeletion.mjs", "src/lib/chatAdminStorageAbsence.d.mts", "src/lib/chatAdminStorageAbsence.mjs"]);
  const found = [];
  for (const entry of await readdir("src", { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:[cm]?[jt]sx?|css|json)$/u.test(entry.name)) continue;
    const file = `${entry.parentPath}/${entry.name}`.replaceAll("\\", "/");
    if (/chat[-_ ]?admin/iu.test(file) || /chat[-_ ]?admin/iu.test(await readFile(file, "utf8"))) found.push(file);
  }
  assert.deepEqual(found.filter((file) => !allowed.has(file)), []);
  const route = await readFile("src/app/settings/profile/data-export/route.ts", "utf8");
  assert.doesNotMatch(route, /"[^"]*ChatAdmin[^"]*"/u);
});

test("only the reviewed minimum of ChatAdmin-named files remains until the retained data is gone", async () => {
  const roots = [".github", "docs", "e2e", "e2e-component", "e2e-core-flow", "ops", "project-memory", "scripts", "src", "supabase", "tests"];
  const found = [];
  for (const root of (await readdir(".")).filter((name) => roots.includes(name))) for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const file = `${entry.parentPath}/${entry.name}`.replaceAll("\\", "/");
    if (entry.isFile() && /chat[-_]?admin|admin[-_]?chat/iu.test(file)) found.push(file);
  }
  assert.deepEqual(found.sort(), [
    "src/lib/chatAdminMediaDeletion.mjs",
    "src/lib/chatAdminStorageAbsence.d.mts",
    "src/lib/chatAdminStorageAbsence.mjs",
    "supabase/controlled/20260920230000_chat_admin_multi_character.sql",
    "supabase/controlled/20260920231000_chat_admin_profile_image_storage.sql",
    "supabase/controlled/20260927200000_chat_admin_character_fans.sql",
    "supabase/controlled/20261007102000_chat_admin_customer_tier.sql",
    "supabase/controlled/20261007190000_chat_admin_structured_offers.sql",
    "supabase/controlled/chat_admin_current_facts.sql",
    "supabase/controlled/chat_admin_media.sql",
    "supabase/controlled/chat_admin_media_catalogue.sql",
    "supabase/controlled/chat_admin_media_storage_finalization.sql",
  ]);
});

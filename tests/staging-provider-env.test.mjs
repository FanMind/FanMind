import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { upsertProviderEnv, deliverProviderKeys, deliverStagingSettings } from "../scripts/operations/staging-provider-env.mjs";

const SECRET = "sk-test-secret-value-never-log";

test("upsert appends a missing provider key in provision format", () => {
  const next = upsertProviderEnv('A="1"\nB="2"\n', { VENICE_API_KEY: SECRET });
  assert.equal(next, `A="1"\nB="2"\nVENICE_API_KEY="${SECRET}"\n`);
});

test("upsert replaces an existing provider key and stays idempotent", () => {
  const once = upsertProviderEnv('VENICE_API_KEY="old"\nA="1"\n', { VENICE_API_KEY: SECRET });
  assert.equal(once, `VENICE_API_KEY="${SECRET}"\nA="1"\n`);
  assert.equal(upsertProviderEnv(once, { VENICE_API_KEY: SECRET }), once);
});

test("delivery writes all configured keys, skips missing ones and never logs a value", async () => {
  const dir = mkdtempSync(join(tmpdir(), "provider-env-"));
  const file = join(dir, ".env.production");
  writeFileSync(file, 'OPENAI_API_KEY="keep-me"\n');
  const lines = [];
  const statuses = await deliverProviderKeys({
    file,
    env: { VENICE_API_KEY: SECRET, OPENROUTER_API_KEY: "", MISTRAL_API_KEY: undefined },
    log: line => lines.push(line),
  });
  assert.deepEqual(statuses, { VENICE_API_KEY: "configured", OPENROUTER_API_KEY: "skipped", MISTRAL_API_KEY: "skipped" });
  const written = readFileSync(file, "utf8");
  assert.match(written, /OPENAI_API_KEY="keep-me"/u);
  assert.match(written, new RegExp(`VENICE_API_KEY="${SECRET}"`, "u"));
  assert.ok(lines.length > 0 && lines.every(line => !line.includes(SECRET)), "log lines must never contain a key value");
  assert.ok(existsSync(file));
});

test("staging setting delivery writes a valid integer, skips missing and rejects malformed values", async () => {
  const dir = mkdtempSync(join(tmpdir(), "staging-setting-"));
  const file = join(dir, ".env.production");
  writeFileSync(file, 'OPENAI_API_KEY="keep-me"\n');
  const lines = [];
  const configured = await deliverStagingSettings({ file, env: { FANMIND_CHAT_ADMIN_REPLY_RATE_LIMIT_MAX: "300" }, log: line => lines.push(line) });
  assert.equal(configured.FANMIND_CHAT_ADMIN_REPLY_RATE_LIMIT_MAX, "configured");
  assert.match(readFileSync(file, "utf8"), /FANMIND_CHAT_ADMIN_REPLY_RATE_LIMIT_MAX="300"/u);
  assert.match(readFileSync(file, "utf8"), /OPENAI_API_KEY="keep-me"/u);
  const malformed = await deliverStagingSettings({ file, env: { FANMIND_CHAT_ADMIN_REPLY_RATE_LIMIT_MAX: "20; rm -rf" }, log: () => {} });
  assert.equal(malformed.FANMIND_CHAT_ADMIN_REPLY_RATE_LIMIT_MAX, "invalid");
  assert.doesNotMatch(readFileSync(file, "utf8"), /rm -rf/u);
  const missing = await deliverStagingSettings({ file, env: {}, log: () => {} });
  assert.equal(missing.FANMIND_CHAT_ADMIN_REPLY_RATE_LIMIT_MAX, "skipped");
  assert.ok(lines.every(line => !line.includes("300") || line.startsWith("STAGING_SETTING_")), "log lines carry the status only");
});

test("delivery creates the env file when it does not exist yet", async () => {
  const dir = mkdtempSync(join(tmpdir(), "provider-env-new-"));
  const file = join(dir, ".env.production");
  const statuses = await deliverProviderKeys({ file, env: { VENICE_API_KEY: SECRET }, log: () => {} });
  assert.equal(statuses.VENICE_API_KEY, "configured");
  assert.equal(readFileSync(file, "utf8"), `VENICE_API_KEY="${SECRET}"\n`);
});

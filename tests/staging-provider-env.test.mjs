import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { upsertProviderEnv, deliverProviderKeys } from "../scripts/operations/staging-provider-env.mjs";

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

test("delivery creates the env file when it does not exist yet", async () => {
  const dir = mkdtempSync(join(tmpdir(), "provider-env-new-"));
  const file = join(dir, ".env.production");
  const statuses = await deliverProviderKeys({ file, env: { VENICE_API_KEY: SECRET }, log: () => {} });
  assert.equal(statuses.VENICE_API_KEY, "configured");
  assert.equal(readFileSync(file, "utf8"), `VENICE_API_KEY="${SECRET}"\n`);
});

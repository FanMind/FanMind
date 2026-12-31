import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { parseEnvText } from "../scripts/operations/process-account-deletion.mjs";

const WORKFLOW = ".github/workflows/production-settings-check.yml";
const workflow = (await readFile(WORKFLOW, "utf8")).replace(/\r\n/gu, "\n");
const script = workflow
  .match(/<<'NODE'\n([\s\S]*?)\n {10}NODE\n/u)[1]
  .replace(/^ {10}/gmu, "");

const SECRET = "invented-secret-9f3a1c77e0";

async function run(content) {
  const directory = await mkdtemp(join(tmpdir(), "fanmind-settings-check-"));
  try {
    const file = join(directory, "invented-settings.txt");
    if (content !== null) await writeFile(file, content);
    const result = spawnSync(process.execPath, ["--input-type=module", "-", file], {
      input: script,
      encoding: "utf8",
    });
    const output = result.stdout + result.stderr;
    const states = Object.fromEntries(
      [...result.stdout.matchAll(/^PRODUCTION_SETTING=([A-Z_]+)\|([a-z_]+)$/gmu)]
        .map((match) => [match[1], match[2]]),
    );
    return { status: result.status, output, states };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const SAFE = [
  "FANMIND_RUNTIME_ENVIRONMENT=production",
  "FANMIND_ENABLE_ISOLATED_RELEASE_DEPLOY=true",
  "FANMIND_DAILY_TEST_EMAILS=invented@example.invalid",
  `SUPABASE_SERVICE_ROLE_KEY=${SECRET}`,
].join("\n");

const BLOCKING_SWITCHES = [
  "FANMIND_FACEBOOK_ENABLED",
  "FANMIND_INSTAGRAM_ENABLED",
  "FANMIND_WHATSAPP_ENABLED",
  "FANMIND_META_REPLY_ENABLED",
  "FANMIND_CREATOR_INTELLIGENCE_ENABLED",
  "FANMIND_PRODUCTION_CAPACITY_CHECKOUT_READY",
  "FANMIND_ENABLE_REFERRAL_BILLING",
  "FANMIND_ENABLE_GROWTH_AGENCY_BILLING",
];

test("a safe file passes and reports every listed name once", async () => {
  const result = await run(SAFE);
  assert.equal(result.status, 0, result.output);
  assert.equal(Object.keys(result.states).length, 12);
  assert.equal(result.states.FANMIND_RUNTIME_ENVIRONMENT, "production");
  assert.equal(result.states.FANMIND_ENABLE_ISOLATED_RELEASE_DEPLOY, "true");
  assert.equal(result.states.FANMIND_DAILY_TEST_EMAILS, "set");
  for (const name of BLOCKING_SWITCHES) assert.equal(result.states[name], "missing");
  assert.match(result.output, /^PRODUCTION_SETTINGS_RESULT=pass$/mu);
});

test("every channel, reply, creator and payment switch turns the run red when true", async () => {
  for (const name of BLOCKING_SWITCHES) {
    for (const line of [`${name}=true`, `export ${name}="true"`, `${name}=' true '`]) {
      const result = await run(`${SAFE}\n${line}\n`);
      assert.equal(result.status, 1, line);
      assert.equal(result.states[name], "true", line);
      assert.ok(result.output.includes(`PRODUCTION_SETTINGS_BLOCKING=${name}|true`), line);
    }
    const off = await run(`${SAFE}\n${name}=false # true\n`);
    assert.equal(off.status, 0, off.output);
    assert.equal(off.states[name], "not_true");
  }
});

test("duplicates are reported and the last assignment decides", async () => {
  const name = "FANMIND_FACEBOOK_ENABLED";
  const on = await run(`${SAFE}\n${name}=false\n${name}=true\n`);
  assert.equal(on.states[name], "duplicate");
  assert.equal(on.status, 1);
  const off = await run(`${SAFE}\n${name}=true\n${name}=false\n`);
  assert.equal(off.states[name], "duplicate");
  assert.equal(off.status, 0, off.output);
  const runtime = await run(`${SAFE}\nFANMIND_RUNTIME_ENVIRONMENT=production\n`);
  assert.equal(runtime.states.FANMIND_RUNTIME_ENVIRONMENT, "duplicate");
  assert.equal(runtime.status, 1);
});

test("a runtime other than production is red, also when only one reader sees it", async () => {
  const rest = SAFE.split("\n").slice(1).join("\n");
  for (const [line, state] of [
    ["", "missing"],
    ["FANMIND_RUNTIME_ENVIRONMENT=", "other"],
    ["FANMIND_RUNTIME_ENVIRONMENT=staging", "other"],
    ["export FANMIND_RUNTIME_ENVIRONMENT=production", "missing"],
    ["FANMIND_RUNTIME_ENVIRONMENT=production # note", "other"],
  ]) {
    const result = await run(`${line}\n${rest}\n`);
    assert.equal(result.states.FANMIND_RUNTIME_ENVIRONMENT, state, line);
    assert.equal(result.status, 1, line);
  }
  const quoted = await run(`FANMIND_RUNTIME_ENVIRONMENT="Production"\r\n${rest}`);
  assert.equal(quoted.states.FANMIND_RUNTIME_ENVIRONMENT, "production");
  assert.equal(quoted.status, 0, quoted.output);
});

test("test list and isolated deploy states follow the app and the deploy workflow", async () => {
  const base = "FANMIND_RUNTIME_ENVIRONMENT=production";
  for (const [value, state] of [["", "empty"], ['" , "', "empty"], ["a@example.invalid", "set"]]) {
    const result = await run(`${base}\nFANMIND_DAILY_TEST_EMAILS=${value}\n`);
    assert.equal(result.states.FANMIND_DAILY_TEST_EMAILS, state, value);
  }
  const name = "FANMIND_ENABLE_ISOLATED_RELEASE_DEPLOY";
  for (const [line, state] of [
    [`  ${name} = true  `, "true"],
    [`${name}="true"`, "not_true"],
    [`export ${name}=true`, "not_true"],
    [`${name}=false`, "not_true"],
    [`${name}=true\n${name}=true`, "duplicate"],
    ["", "missing"],
  ]) {
    assert.equal((await run(`${base}\n${line}\n`)).states[name], state, line);
  }
});

test("a variable reference cannot be evaluated and is red", async () => {
  const result = await run(`${SAFE}\nA=true\nFANMIND_FACEBOOK_ENABLED=$A\n`);
  assert.equal(result.status, 1);
  assert.ok(result.output.includes("PRODUCTION_SETTINGS_BLOCKING=FANMIND_FACEBOOK_ENABLED|unevaluable_reference"));
});

test("no value from the file ever reaches the output", async () => {
  const names = [...BLOCKING_SWITCHES, "FANMIND_RUNTIME_ENVIRONMENT", "FANMIND_DAILY_TEST_EMAILS",
    "FANMIND_STRIPE_BILLING_WRITE_FREEZE", "FANMIND_ENABLE_ISOLATED_RELEASE_DEPLOY"];
  for (const content of [
    `${SAFE}\n${names.map((name) => `${name}=${SECRET}`).join("\n")}\n`,
    `${names.map((name) => `export ${name}="${SECRET}$x"`).join("\n")}\n`,
    `${SECRET}\n"${SECRET}\n${SECRET}=true\nBROKEN='${SECRET}`,
    `${SAFE}\nPADDING=${SECRET.repeat(50000)}`,
  ]) {
    const result = await run(content);
    assert.equal(result.output.includes("invented"), false, result.output);
    for (const line of result.output.trim().split(/\r?\n/u)) {
      assert.match(line, /^PRODUCTION_SETTING(?:S_BLOCKING|S_RESULT|S_ERROR)?=[A-Za-z_|]+$/u);
    }
  }
  const missing = await run(null);
  assert.equal(missing.status, 1);
  assert.equal(missing.output.trim(), "PRODUCTION_SETTINGS_ERROR=file_unreadable");
});

test("both readings match the deletion processor and the Next.js loader", async () => {
  const require = createRequire(createRequire(import.meta.url).resolve("next/package.json"));
  const { processEnv } = require("@next/env");
  const name = "FANMIND_META_REPLY_ENABLED";
  for (const line of [
    `${name}=true`, `${name}="true"`, `${name}='true'`, `export ${name}=true`, `${name}: true`,
    `${name}=true # comment`, `${name}=false\n${name}=true`, `#${name}=true`, `${name}="true" # c`,
    `OTHER="\n${name}=true\n"`,
  ]) {
    const [, parsed] = processEnv(
      [{ path: "invented", contents: line, env: {} }], process.cwd(), console, true,
    );
    const app = parsed?.[name];
    const processor = parseEnvText(line)[name];
    const result = await run(`${SAFE}\n${line}\n`);
    assert.equal(result.status === 1, [app, processor].some((value) => value?.trim() === "true"), line);
  }
});

test("the workflow is manual, main only, serialized with deployment and read-only", () => {
  assert.match(workflow, /^on:\n {2}workflow_dispatch:\n/mu);
  assert.doesNotMatch(workflow, /^ {2}(?:push|pull_request|schedule|workflow_run|workflow_call):/mu);
  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main' && github\.actor_id == '270165082'/u);
  assert.match(workflow, /environment: production\n/u);
  assert.match(workflow, /runs-on: \[self-hosted, fanmind-prod, exoscale, linux, x64\]/u);
  assert.match(workflow, /group: fanmind-production-deploy\n {2}cancel-in-progress: false/u);
  assert.match(workflow, /run-production-settings-check/u);
  assert.match(workflow, /value\?\.releaseCommit === process\.env\.EXPECTED_CURRENT_RELEASE/u);
  assert.doesNotMatch(workflow, /uses:|secrets\.|sudo|pm2|upload-artifact|writeFile|appendFile/u);
});

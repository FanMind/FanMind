import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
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

// The confirmation and release step, exactly as the workflow runs it.
const guard = workflow
  .match(/- name: Verify confirmation[\s\S]*?run: \|\n([\s\S]*?)\n {6}- name: Report/u)[1]
  .replace(/^ {10}/gmu, "");

const SECRET = "invented-secret-9f3a1c77e0";

async function run(content) {
  const directory = await mkdtemp(join(tmpdir(), "fanmind-settings-check-"));
  try {
    const file = join(directory, "invented-settings.txt");
    if (content !== null) await writeFile(file, content);
    return report(file);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function report(file) {
    const result = spawnSync(process.execPath, ["--input-type=module", "-", file], {
      input: script,
      encoding: "utf8",
      timeout: 60_000,
    });
    const output = result.stdout + result.stderr;
    const states = Object.fromEntries(
      [...result.stdout.matchAll(/^PRODUCTION_SETTING=([A-Z_]+)\|([a-z_]+)$/gmu)]
        .map((match) => [match[1], match[2]]),
    );
    return { status: result.status, output, states };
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
  "FANMIND_ENABLE_TELEGRAM_SEND",
];
const INFORMATION_SWITCHES = [
  "FANMIND_STRIPE_BILLING_WRITE_FREEZE",
  "FANMIND_META_CATCHUP_QUEUE_ENABLED",
  "FANMIND_AI_TIER_STRIPE_PERSISTENCE_ENABLED",
  "FANMIND_STRIPE_BILLING_EVENT_LEDGER_ENABLED",
];

test("a safe file passes and reports every listed name once", async () => {
  const result = await run(SAFE);
  assert.equal(result.status, 0, result.output);
  assert.equal(Object.keys(result.states).length, 16);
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

test("Instagram may be on only together with one valid workspace ID", async () => {
  const on = "FANMIND_INSTAGRAM_ENABLED=true";
  const id = "0f8b7c1e-1111-4222-8333-123456789abc";
  const limit = `FANMIND_INSTAGRAM_WORKSPACE_ID="${id}"`;
  const allowed = await run(`${SAFE}\nFANMIND_INSTAGRAM_ENABLED="true"\n${limit}\n`);
  assert.equal(allowed.status, 0, allowed.output);
  assert.equal(allowed.states.FANMIND_INSTAGRAM_ENABLED, "true");
  assert.equal(allowed.output.includes(id), false);
  for (const lines of [
    "",
    "FANMIND_INSTAGRAM_WORKSPACE_ID=",
    "FANMIND_INSTAGRAM_WORKSPACE_ID=All",
    'FANMIND_INSTAGRAM_WORKSPACE_ID=" all "',
    `FANMIND_INSTAGRAM_WORKSPACE_ID=all,${id}`,
    "FANMIND_INSTAGRAM_WORKSPACE_ID=all\nFANMIND_INSTAGRAM_WORKSPACE_ID=all",
    `FANMIND_INSTAGRAM_WORKSPACE_ID=${id},${id}`,
    `#${limit}`,
    `${limit}\n${limit}`,
    `${limit}\nFANMIND_INSTAGRAM_WORKSPACE_ID=`,
    `A=${id}\nFANMIND_INSTAGRAM_WORKSPACE_ID='$A'`,
  ]) {
    const result = await run(`${SAFE}\n${on}\n${lines}\n`);
    assert.equal(result.status, 1, lines);
    assert.ok(result.output.includes("PRODUCTION_SETTINGS_BLOCKING=FANMIND_INSTAGRAM_ENABLED|true"), lines);
  }
  assert.match(allowed.output, /^PRODUCTION_SETTINGS_INSTAGRAM=one_workspace$/mu);
  for (const line of ['FANMIND_INSTAGRAM_WORKSPACE_ID="all"', "FANMIND_INSTAGRAM_WORKSPACE_ID=all"]) {
    const open = await run(`${SAFE}\n${on}\n${line}\n`);
    assert.equal(open.status, 0, open.output);
    assert.match(open.output, /^PRODUCTION_SETTINGS_INSTAGRAM=all_workspaces$/mu);
    // "all" releases nothing else either.
    assert.equal((await run(`${SAFE}\n${on}\n${line}\nFANMIND_FACEBOOK_ENABLED=true\n`)).status, 1);
    // A switched off channel reports no scope.
    assert.doesNotMatch((await run(`${SAFE}\n${line}\n`)).output, /PRODUCTION_SETTINGS_INSTAGRAM=/u);
  }
  // The ID releases nothing else.
  for (const name of BLOCKING_SWITCHES.filter((entry) => entry !== "FANMIND_INSTAGRAM_ENABLED")) {
    assert.equal((await run(`${SAFE}\n${on}\n${limit}\n${name}=true\n`)).status, 1, name);
  }
});

for (const channel of ["FACEBOOK", "WHATSAPP", "META_REPLY"]) {
  test(`${channel} may be on only together with one valid workspace ID`, async () => {
    const id = "0f8b7c1e-1111-4222-8333-123456789abc";
    const on = `FANMIND_${channel}_ENABLED=true`;
    const name = `FANMIND_${channel}_WORKSPACE_ID`;
    for (const line of [`${name}="${id}"`, `${name}=${id}`]) {
      const allowed = await run(`${SAFE}\n${on}\n${line}\n`);
      assert.equal(allowed.status, 0, allowed.output);
      assert.match(allowed.output, new RegExp(`^PRODUCTION_SETTINGS_${channel}=one_workspace$`, "mu"));
      assert.equal(allowed.output.includes(id), false);
    }
    for (const lines of [
      "", `${name}=`, `${name}=all`, `${name}=${id},${id}`, `#${name}=${id}`, `${name}=${id}\n${name}=${id}`,
      `A=${id}\n${name}='$A'`, `FANMIND_INSTAGRAM_WORKSPACE_ID=${id}`,
    ]) {
      const result = await run(`${SAFE}\n${on}\n${lines}\n`);
      assert.equal(result.status, 1, lines);
      assert.ok(result.output.includes(`PRODUCTION_SETTINGS_BLOCKING=FANMIND_${channel}_ENABLED|true`), lines);
    }
    // The ID releases nothing else, and a switched off channel reports no scope.
    for (const other of BLOCKING_SWITCHES.filter((entry) => entry !== `FANMIND_${channel}_ENABLED`)) {
      assert.equal((await run(`${SAFE}\n${on}\n${name}=${id}\n${other}=true\n`)).status, 1, other);
    }
    assert.doesNotMatch((await run(`${SAFE}\n${name}=${id}\n`)).output, new RegExp(`PRODUCTION_SETTINGS_${channel}=`, "u"));
  });
}

test("the review workspace is shown as a state, never as an ID, and invalid values are red", async () => {
  const own = "0f8b7c1e-1111-4222-8333-123456789abc";
  const extra = "9a8b7c6d-2222-4333-8444-abcdef012345";
  const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const base = `${SAFE}\nFANMIND_INSTAGRAM_ENABLED=true\nFANMIND_INSTAGRAM_WORKSPACE_ID="${own}"`;
  const pair = (id, until) => `FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID="${id}"\nFANMIND_INSTAGRAM_REVIEW_UNTIL="${until}"`;
  const check = async (content, state, red) => {
    const result = await run(`${content}\n`);
    assert.match(result.output, new RegExp(`^PRODUCTION_SETTING=review_workspace\\|${state}$`, "mu"), content);
    assert.equal(result.status, red ? 1 : 0, result.output);
    assert.equal(result.output.includes("PRODUCTION_SETTINGS_BLOCKING=review_workspace|invalid"), red, content);
    assert.equal(result.output.includes(extra) || result.output.includes(own), false);
  };
  await check(base, "none", false);
  await check(`${base}\n${pair(extra, day(0))}`, "active", false);
  await check(`${base}\n${pair(extra, day(60))}`, "active", false);
  await check(`${base}\n${pair(extra, day(-1))}`, "expired", false);
  await check(`${SAFE}\n${pair(extra, day(5))}`, "none", false);
  await check(`${base.replace(`"${own}"`, "all")}\n${pair(extra, day(5))}`, "none", false);
  for (const lines of [
    pair(extra, day(61)), pair(extra, "2027-02-30"), pair(extra, "soon"), pair(own, day(5)), pair("all", day(5)),
    pair("", day(5)), `FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID=${extra}`, `FANMIND_INSTAGRAM_REVIEW_UNTIL=${day(5)}`,
    `${pair(extra, day(5))}\nFANMIND_INSTAGRAM_REVIEW_UNTIL=${day(5)}`,
    `D=${day(5)}\nFANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID=${extra}\nFANMIND_INSTAGRAM_REVIEW_UNTIL='$D'`,
  ]) {
    await check(`${base}\n${lines}`, "none", true);
  }
});

test("the reply review workspace is shown as a state and invalid values are red", async () => {
  const own = "0f8b7c1e-1111-4222-8333-123456789abc";
  const extra = "9a8b7c6d-2222-4333-8444-abcdef012345";
  const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const base = `${SAFE}\nFANMIND_META_REPLY_ENABLED=true\nFANMIND_META_REPLY_WORKSPACE_ID="${own}"`;
  const pair = (id, until) => `FANMIND_META_REPLY_REVIEW_WORKSPACE_ID="${id}"\nFANMIND_META_REPLY_REVIEW_UNTIL="${until}"`;
  const check = async (content, state, red) => {
    const result = await run(`${content}\n`);
    assert.match(result.output, new RegExp(`^PRODUCTION_SETTING=meta_reply_review_workspace\\|${state}$`, "mu"), content);
    assert.equal(result.status, red ? 1 : 0, result.output);
    assert.equal(result.output.includes("PRODUCTION_SETTINGS_BLOCKING=meta_reply_review_workspace|invalid"), red, content);
    assert.equal(result.output.includes(extra) || result.output.includes(own), false);
  };
  await check(base, "none", false);
  await check(`${base}\n${pair(extra, day(0))}`, "active", false);
  await check(`${base}\n${pair(extra, day(-1))}`, "expired", false);
  await check(`${SAFE}\n${pair(extra, day(5))}`, "none", false);
  for (const lines of [pair(extra, day(61)), pair(extra, "soon"), pair(own, day(5)), pair("all", day(5)),
    `FANMIND_META_REPLY_REVIEW_UNTIL=${day(5)}`]) {
    await check(`${base}\n${lines}`, "none", true);
  }
});

test("information switches are shown but never turn the run red", async () => {
  for (const name of INFORMATION_SWITCHES) {
    const result = await run(`${SAFE}\n${name}=true\n`);
    assert.equal(result.states[name], "true", name);
    assert.equal(result.status, 0, result.output);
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

test("a variable reference cannot be evaluated and is red, whatever the quoting", async () => {
  for (const value of ["$A", '"$A"', "'$A'", "`$A`", "'${UNSETQA:-true}'", "'$UNSET'"]) {
    const result = await run(`${SAFE}\nA=true\nFANMIND_FACEBOOK_ENABLED=${value}\n`);
    assert.equal(result.status, 1, value);
    assert.ok(result.output.includes(
      "PRODUCTION_SETTINGS_BLOCKING=FANMIND_FACEBOOK_ENABLED|unevaluable_reference"), value);
  }
});

test("only a regular file of at most 1 MiB is read", async () => {
  const padded = (size) => `${SAFE}\n#${"x".repeat(size - SAFE.length - 2)}`;
  assert.equal((await run(padded(1024 * 1024))).status, 0);
  const large = await run(padded(1024 * 1024 + 1));
  assert.equal(large.status, 1);
  assert.equal(large.output.trim(), "PRODUCTION_SETTINGS_ERROR=file_unreadable");
});

test("a device is not read", { skip: !existsSync("/dev/null") }, () => {
  const result = report("/dev/null");
  assert.equal(result.status, 1);
  assert.equal(result.output.trim(), "PRODUCTION_SETTINGS_ERROR=file_unreadable");
});

test("a symbolic link is refused, also to a safe file", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "fanmind-settings-check-"));
  try {
    const target = join(directory, "invented-settings.txt");
    const link = join(directory, "invented-link.txt");
    await writeFile(target, SAFE);
    try {
      await symlink(target, link, "file");
    } catch (error) {
      // Windows without the symbolic link privilege. Linux CI runs this case.
      if (process.platform === "win32" && error.code === "EPERM") return context.skip("no symlink privilege");
      throw error;
    }
    assert.equal(report(target).status, 0);
    const result = report(link);
    assert.equal(result.status, 1);
    assert.equal(result.output.trim(), "PRODUCTION_SETTINGS_ERROR=file_unreadable");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

// Quadratic when no earlier match and no following name can take the run.
test("many blank lines are evaluated quickly and do not hide an assignment", async () => {
  for (const blank of ["\n", "   \n", "\r\n"]) {
    const started = Date.now();
    const result = await run(`${SAFE}\n# start\n${blank.repeat(200_000)}# end\nFANMIND_FACEBOOK_ENABLED\n\n\n=true\n`);
    assert.equal(result.states.FANMIND_FACEBOOK_ENABLED, "true", result.output);
    assert.ok(Date.now() - started < 30_000);
  }
});

// Git Bash on Windows; plain "bash" there may be the WSL launcher.
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";

test("only the confirmation word and the current Production release pass the first step",
  { skip: process.platform === "win32" && !existsSync(bash) }, () => {
    const release = "a".repeat(40);
    const start = ({ confirmation = "run-production-settings-check", expected = release,
      live = release, runtime = "production" } = {}) => spawnSync(bash, ["-s"], {
      // curl is replaced, so no request leaves the test.
      input: `curl() { printf '%s' "$INVENTED_VERSION"; }\n${guard}`,
      encoding: "utf8",
      env: {
        ...process.env,
        CONFIRMATION: confirmation,
        EXPECTED_CURRENT_RELEASE: expected,
        INVENTED_VERSION: JSON.stringify(
          { application: "fanmind", runtimeEnvironment: runtime, releaseCommit: live }),
      },
    });
    const accepted = start();
    assert.equal(accepted.status, 0, accepted.stderr);
    for (const [input, code] of [
      [{ confirmation: "" }, "confirmation_invalid"],
      [{ confirmation: "run-production-settings-check " }, "confirmation_invalid"],
      [{ confirmation: "deploy-reviewed-fanmind" }, "confirmation_invalid"],
      [{ expected: "" }, "expected_release_invalid"],
      [{ live: "b".repeat(40) }, "live_release_mismatch"],
      [{ runtime: "staging" }, "live_release_mismatch"],
    ]) {
      const result = start(input);
      assert.equal(result.status, 1, code);
      assert.equal(result.stderr.trim(), `PRODUCTION_SETTINGS_ERROR=${code}`);
    }
  });


test("no value from the file ever reaches the output", async () => {
  const names = [...BLOCKING_SWITCHES, "FANMIND_RUNTIME_ENVIRONMENT", "FANMIND_DAILY_TEST_EMAILS",
    ...INFORMATION_SWITCHES, "FANMIND_ENABLE_ISOLATED_RELEASE_DEPLOY"];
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
    `OTHER="\n${name}=true\n"`, `A=true\n${name}='$A'`, `${name}='${"$"}{UNSETQA:-true}'`,
    `${name}=\n\n\ntrue`, `${name}\n\n\n=true`, `\n\n  \n${name}="\n\ntrue"`,
  ]) {
    // The loader writes into process.env; a leftover would fill an empty value.
    delete process.env[name];
    delete process.env.A;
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
  assert.equal(workflow.match(/^ *permissions:/gmu).length, 1);
  assert.match(workflow, /^permissions:\n {2}contents: read\n\n/mu);
  assert.doesNotMatch(workflow, /: *write\b|write-all|continue-on-error|always\(\)/u);
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import test from "node:test";

import {
  AccountDeletionProcessorError,
  processAccountDeletion,
} from "../scripts/operations/process-account-deletion.mjs";

const workflow = (await readFile(".github/workflows/production-account-deletion.yml", "utf8"))
  .replace(/\r\n/gu, "\n");
const deploy = (await readFile(".github/workflows/deploy-fanmind.yml", "utf8")).replace(/\r\n/gu, "\n");
const heredoc = (name) => workflow
  .match(new RegExp(`<<'${name}'\\n([\\s\\S]*?)\\n {10}${name}\\n`, "u"))[1]
  .replace(/^ {10}/gmu, "");
const script = heredoc("NODE");
const mask = heredoc("MASK");
const guard = workflow
  .match(/- name: Verify inputs[\s\S]*?run: \|\n([\s\S]*?)\n {6}# Root/u)[1]
  .replace(/^ {10}/gmu, "");

const PROGRAM = "scripts/operations/process-account-deletion.mjs";
const REQUEST_ID = "11111111-2222-4333-8444-555555555555";
const USER_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const WORKSPACE_ID = "99999999-8888-4777-a666-555555555555";
const EMAIL = "invented-person@example.invalid";
const SECRET = "invented-secret-9f3a1c77e0-9f3a1c77e0";

// The program and everything it imports, found in the sources.
async function importClosure(file, found = new Set()) {
  if (found.has(file)) return found;
  found.add(file);
  const source = await readFile(file, "utf8");
  for (const [, specifier] of source.matchAll(/(?:from|import\s*\()\s*["'](\.[^"']+)["']/gu)) {
    await importClosure(posix.join(posix.dirname(file), specifier), found);
  }
  return found;
}
const closure = [...await importClosure(PROGRAM)];
// The order in which the workflow hashes and compares them.
const ordered = [PROGRAM, ...closure.filter((file) => file !== PROGRAM).sort()];
const sha256 = (content) => createHash("sha256").update(content).digest("hex");
const installedPath = (file) => (file === PROGRAM ? `lib/fanmind-ops/${posix.basename(file)}` : file);

// A stand-in processor: replays the lines of a scenario and notes how it was called.
const FAKE = `
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const scenario = JSON.parse(readFileSync(process.env.FANMIND_ENV_FILE, "utf8"));
  const args = process.argv.slice(2);
  appendFileSync(process.env.FANMIND_ENV_FILE + ".calls", JSON.stringify(args) + "\\n");
  const run = args.includes("--execute") ? scenario.execute : scenario.dry;
  for (const line of run.lines) console.log(line);
  for (const line of run.errors ?? []) console.error(line);
  process.exitCode = run.status ?? 0;
}
`;

async function sandbox(body, { fake = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), "fanmind-account-deletion-"));
  const installed = join(root, "installed");
  const envFile = join(root, "invented-settings.txt");
  try {
    const digests = [];
    for (const file of ordered) {
      const target = join(installed, installedPath(file));
      await mkdir(dirname(target), { recursive: true });
      if (fake && file === PROGRAM) await writeFile(target, FAKE);
      else await copyFile(file, target);
      await chmod(target, 0o644);
      digests.push(sha256(await readFile(target)));
    }
    await writeFile(envFile, "");
    return await body({
      installed,
      envFile,
      run(action, requestId = action === "check" ? "" : REQUEST_ID,
        owner = String(process.getuid?.() ?? 0), release = digests.join(" ")) {
        const result = spawnSync(process.execPath,
          ["--input-type=module", "-", action, installed, release, envFile, owner, requestId],
          { input: script, encoding: "utf8", timeout: 60_000 });
        return { status: result.status, output: result.stdout + result.stderr };
      },
      async calls() {
        if (!existsSync(`${envFile}.calls`)) return [];
        return (await readFile(`${envFile}.calls`, "utf8")).trim().split("\n").map(JSON.parse);
      },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const DRY = [
  "ACCOUNT_DELETION_MODE=dry_run",
  "ACCOUNT_DELETION_REQUEST_STATUS=pending",
  "ACCOUNT_DELETION_RESUME=false",
  "ACCOUNT_DELETION_ELIGIBLE=true",
  "ACCOUNT_DELETION_RESULT=dry_run_success",
  "ACCOUNT_DELETION_DATABASE_DEPENDENCIES=clear",
  "ACCOUNT_DELETION_CHARACTER_IMAGE_COUNT=0",
];
const replace = (lines, name, value) => lines
  .filter((line) => !line.startsWith(`ACCOUNT_DELETION_${name}=`))
  .concat(value === null ? [] : [`ACCOUNT_DELETION_${name}=${value}`]);
const RESUME = replace(replace(DRY, "REQUEST_STATUS", "processing"), "RESUME", "true");
const GONE = [
  "ACCOUNT_DELETION_MODE=dry_run",
  "ACCOUNT_DELETION_REQUEST_STATUS=processing",
  "ACCOUNT_DELETION_RESUME=true",
  "ACCOUNT_DELETION_RECOVERY_STATE=auth_user_already_absent",
  "ACCOUNT_DELETION_CHARACTER_IMAGE_COUNT=2",
  "ACCOUNT_DELETION_RESULT=dry_run_resume_ready",
];
const DONE = ["ACCOUNT_DELETION_MODE=execute", "ACCOUNT_DELETION_RESULT=completed"];

async function scenario(action, dry, execute = { lines: DONE }) {
  return sandbox(async (box) => {
    await writeFile(box.envFile, JSON.stringify({ dry: { lines: dry }, execute }));
    return { ...box.run(action), calls: await box.calls() };
  }, { fake: true });
}

test("execute and resume run only directly after a clear dry run of the same request", async () => {
  for (const [action, lines, extra] of [
    ["execute", DRY, []],
    ["execute", replace(DRY, "REQUEST_STATUS", "blocked"), []],
    ["resume", RESUME, ["--resume"]],
    ["resume", GONE, ["--resume"]],
  ]) {
    const result = await scenario(action, lines);
    assert.equal(result.status, 0, result.output);
    assert.deepEqual(result.calls, [
      ["--request-id", REQUEST_ID],
      ["--request-id", REQUEST_ID, "--execute", ...extra, "--confirm", REQUEST_ID],
    ]);
    assert.equal(result.output.includes(REQUEST_ID), false);
  }
});

test("a dry run never executes", async () => {
  const result = await scenario("dry-run", DRY);
  assert.equal(result.status, 0, result.output);
  assert.deepEqual(result.calls, [["--request-id", REQUEST_ID]]);
});

test("anything short of a clear dry run stops before execution", async () => {
  for (const [action, lines] of [
    ["execute", replace(DRY, "ELIGIBLE", "false")],
    ["execute", replace(DRY, "ELIGIBLE", null)],
    ["execute", replace(DRY, "DATABASE_DEPENDENCIES", "release_required")],
    ["execute", replace(DRY, "DATABASE_DEPENDENCIES", "check_failed")],
    ["execute", replace(DRY, "CHARACTER_IMAGE_COUNT", null)],
    ["execute", replace(DRY, "RESULT", null)],
    ["execute", [...DRY, "ACCOUNT_DELETION_ELIGIBLE=true"]],
    ["execute", [...DRY, "ACCOUNT_DELETION_FATAL=character_image_inventory_failed"]],
    ["execute", RESUME],
    ["execute", GONE],
    ["resume", DRY],
    ["resume", replace(RESUME, "ELIGIBLE", "false")],
    ["resume", replace(RESUME, "DATABASE_DEPENDENCIES", "release_required")],
    ["resume", replace(GONE, "RESULT", null)],
    ["resume", replace(GONE, "RECOVERY_STATE", null)],
  ]) {
    const result = await scenario(action, lines);
    assert.equal(result.status, 1, `${action} ${lines}`);
    assert.equal(result.calls.length, 1, `${action} ${lines}`);
    assert.match(result.output, /^PRODUCTION_ACCOUNT_DELETION_ERROR=(?:dry_run_failed|dry_run_not_clear|action_does_not_match_request_status)$/mu);
  }
  const crashed = await sandbox(async (box) => {
    await writeFile(box.envFile, JSON.stringify({ dry: { lines: DRY, status: 1 } }));
    return { ...box.run("execute"), calls: await box.calls() };
  }, { fake: true });
  assert.equal(crashed.status, 1);
  assert.equal(crashed.calls.length, 1);
});

test("a failed execution is red and shows only the fixed code", async () => {
  const result = await scenario("execute", DRY,
    { lines: [], errors: ["ACCOUNT_DELETION_FATAL=execution_gate_disabled"], status: 1 });
  assert.equal(result.status, 1);
  assert.match(result.output, /^ACCOUNT_DELETION_FATAL=execution_gate_disabled$/mu);
  assert.match(result.output, /^PRODUCTION_ACCOUNT_DELETION_ERROR=execution_failed$/mu);
});

test("no address, id, secret or foreign error text reaches the output", async () => {
  const leaks = [
    EMAIL,
    `user ${USER_ID}`,
    `ACCOUNT_DELETION_USER=${USER_ID}`,
    `ACCOUNT_DELETION_EMAIL=${EMAIL}`,
    `ACCOUNT_DELETION_RESULT=${SECRET}`,
    `Error: ${SECRET} at ${REQUEST_ID}`,
  ];
  for (const action of ["dry-run", "execute"]) {
    const result = await scenario(action, [...DRY, ...leaks], { lines: leaks, errors: leaks, status: 1 });
    for (const value of [EMAIL, USER_ID, SECRET, REQUEST_ID, "invented"]) {
      assert.equal(result.output.includes(value), false, result.output);
    }
  }
});

// The lines of the real processor, answered by an invented database.
async function realDryRun({ status, userGone = false }) {
  const lines = [];
  const reply = (code, payload) => ({ ok: code < 300, status: code, json: async () => payload });
  await processAccountDeletion({
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://database.example.invalid",
      SUPABASE_SERVICE_ROLE_KEY: SECRET,
    },
    requestId: REQUEST_ID,
    log: (line) => lines.push(line),
    fetchImpl: async (url) => {
      const target = String(url);
      if (target.includes("/auth/v1/admin/users/")) {
        return userGone ? reply(404, {}) : reply(200, { id: USER_ID, email: EMAIL });
      }
      if (target.includes("select=id%2Cowned_workspace_ids")) {
        return reply(200, [{ id: REQUEST_ID, owned_workspace_ids: [] }]);
      }
      if (target.includes("/account_deletion_requests?")) {
        return reply(200, [{
          id: REQUEST_ID, user_id: USER_ID, workspace_id: null, notification_email: EMAIL, status,
        }]);
      }
      if (target.includes("account_deletion_dependencies_released")) return reply(200, true);
      return reply(200, []);
    },
  });
  return lines;
}

test("the real processor's dry run output passes the execution conditions", async () => {
  for (const [action, input] of [
    ["execute", { status: "pending" }],
    ["resume", { status: "processing" }],
    ["resume", { status: "processing", userGone: true }],
  ]) {
    const result = await scenario(action, await realDryRun(input));
    assert.equal(result.status, 0, result.output);
    assert.equal(result.calls.length, 2);
  }
  await assert.rejects(realDryRun({ status: "completed" }), AccountDeletionProcessorError);
});

test("the compared files are exactly the program's imports and the deploy installs each", async () => {
  const listed = script.match(/const FILES = \[[\s\S]*?\n\];/u)[0];
  const compared = [...listed.matchAll(/'(src\/[^']+)'/gu)].map((match) => match[1]);
  assert.deepEqual([PROGRAM, ...compared], ordered);
  const hashed = workflow.match(/sha256sum \\\n([\s\S]*?) \| cut/u)[1].split(/[\s\\]+/u).filter(Boolean);
  assert.deepEqual(hashed, ordered);
  for (const file of closure) {
    const target = `/usr/local/${installedPath(file)}`;
    assert.ok(deploy.includes(` ${file} ${target}\n`), target);
  }
});

test("a differing, missing, linked or foreign installed file stops every action", async () => {
  for (const file of closure) {
    for (const [change, code] of [
      [(box, path) => writeFile(path, "// other version\n"), "installed_program_differs_from_release"],
      [(box, path) => rm(path), "installed_file_invalid"],
    ]) {
      await sandbox(async (box) => {
        await change(box, join(box.installed, installedPath(file)));
        for (const action of ["check", "dry-run", "execute"]) {
          const result = box.run(action);
          assert.equal(result.status, 1);
          assert.ok(result.output.includes(`PRODUCTION_ACCOUNT_DELETION_ERROR=${code}`), result.output);
        }
        assert.deepEqual(await box.calls(), []);
      }, { fake: true });
    }
  }
  for (const release of ["", "a".repeat(64), `${"a".repeat(64)} `.repeat(4)]) {
    await sandbox(async (box) => {
      const result = box.run("check", "", undefined, release);
      assert.ok(result.output.includes("PRODUCTION_ACCOUNT_DELETION_ERROR=release_checksums_invalid"));
    });
  }
  await sandbox(async (box) => {
    const result = box.run("check", "", String((process.getuid?.() ?? 0) + 1));
    assert.ok(result.output.includes("PRODUCTION_ACCOUNT_DELETION_ERROR=installed_file_invalid"));
  });
});

test("a writable or linked installed program is refused", { skip: process.platform === "win32" }, async () => {
  for (const change of [
    (path) => chmod(path, 0o666),
    async (path) => {
      await rm(path);
      await symlink(join(process.cwd(), PROGRAM), path);
    },
  ]) {
    await sandbox(async (box) => {
      await change(join(box.installed, installedPath(PROGRAM)));
      assert.ok(box.run("check").output.includes("PRODUCTION_ACCOUNT_DELETION_ERROR=installed_file_invalid"));
    });
  }
});

test("check prints only fixed states, read like the real processor reads them", async () => {
  const names = ["FANMIND_ACCOUNT_DELETION_EXECUTION_ENABLED", "FANMIND_ACCOUNT_DELETION_HASH_SECRET",
    "RESEND_API_KEY", "FANMIND_NOTIFICATION_FROM"];
  for (const [content, states] of [
    ["", ["missing", "missing", "missing", "missing"]],
    [`${names[0]}=true\n${names[1]}=${"x".repeat(32)}\n${names[2]}=${SECRET}\n${names[3]}=${EMAIL}\n`,
      ["true", "present", "present", "present"]],
    [`${names[0]}="true"\n${names[1]}=${"x".repeat(31)}\n${names[2]}=""\n`,
      ["true", "too_short", "missing", "missing"]],
    [`${names[0]}=TRUE\nexport ${names[1]}=${SECRET}\n`, ["not_true", "missing", "missing", "missing"]],
    [`${names[0]}=true\n${names[0]}=false\n`, ["not_true", "missing", "missing", "missing"]],
  ]) {
    await sandbox(async (box) => {
      await writeFile(box.envFile, content);
      const result = box.run("check");
      assert.equal(result.status, 0, result.output);
      assert.equal(result.output.replace(/\r/gu, ""), [
        "PRODUCTION_ACCOUNT_DELETION_ACTION=check",
        "PRODUCTION_ACCOUNT_DELETION_PROGRAM=matches_release",
        ...names.map((name, index) => `PRODUCTION_ACCOUNT_DELETION_SETTING=${name}|${states[index]}`),
        "",
      ].join("\n"));
      assert.equal(await readFile(box.envFile, "utf8"), content);
    });
  }
});

// Git Bash on Windows; plain "bash" there may be the WSL launcher.
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";

test("only matching inputs and the current Production release pass",
  { skip: process.platform === "win32" && !existsSync(bash) }, () => {
    const release = "a".repeat(40);
    const start = ({ action = "execute", confirmation = `production-account-deletion-${action}`,
      expected = release, live = release, request = REQUEST_ID,
      execution = `${action}-account-deletion-${request}` } = {}) => spawnSync(bash, ["-s"], {
      // curl is replaced, so no request leaves the test.
      input: `curl() { printf '%s' "$INVENTED_VERSION"; }\n${guard}`,
      encoding: "utf8",
      env: {
        ...process.env,
        ACTION: action,
        CONFIRMATION: confirmation,
        EXPECTED_CURRENT_RELEASE: expected,
        REQUEST_ID: request,
        EXECUTION_CONFIRMATION: execution,
        INVENTED_VERSION: JSON.stringify(
          { application: "fanmind", runtimeEnvironment: "production", releaseCommit: live }),
      },
    });
    for (const input of [{}, { action: "resume" }, { action: "dry-run", execution: "" },
      { action: "check", request: "", execution: "" }]) {
      const result = start(input);
      assert.equal(result.status, 0, result.stderr);
    }
    for (const [input, code] of [
      [{ action: "list" }, "action_invalid"],
      [{ confirmation: "production-account-deletion-dry-run" }, "confirmation_invalid"],
      [{ expected: "main" }, "expected_release_invalid"],
      [{ live: "b".repeat(40) }, "live_release_mismatch"],
      [{ request: "" }, "request_id_invalid"],
      [{ request: `${REQUEST_ID};id` }, "request_id_invalid"],
      [{ request: USER_ID.toUpperCase() }, "request_id_invalid"],
      [{ action: "check", execution: "" }, "request_id_not_allowed"],
      [{ execution: "" }, "execution_confirmation_invalid"],
      [{ execution: `resume-account-deletion-${REQUEST_ID}` }, "execution_confirmation_invalid"],
      [{ execution: `execute-account-deletion-${USER_ID}` }, "execution_confirmation_invalid"],
      [{ action: "dry-run" }, "execution_confirmation_not_allowed"],
    ]) {
      const result = start(input);
      assert.equal(result.status, 1, code);
      assert.equal(result.stderr.trim(), `PRODUCTION_ACCOUNT_DELETION_ERROR=${code}`);
    }
  });

test("the request id is masked before any step carries it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "fanmind-account-deletion-mask-"));
  try {
    const event = join(directory, "event.json");
    await writeFile(event, JSON.stringify({ inputs: {
      action: "execute",
      confirmation: USER_ID,
      expected_current_release: "a".repeat(40),
      request_id: ` ${REQUEST_ID}`,
      execution_confirmation: `execute-account-deletion-${REQUEST_ID}`,
    } }));
    const result = spawnSync(process.execPath, ["--input-type=module", "-"],
      { input: mask, encoding: "utf8", env: { ...process.env, GITHUB_EVENT_PATH: event } });
    assert.equal(result.status, 0, result.stderr);
    const masked = result.stdout.trim().split(/\r?\n/u);
    for (const value of [REQUEST_ID, USER_ID, `execute-account-deletion-${REQUEST_ID}`]) {
      assert.ok(masked.includes(`::add-mask::${value}`), value);
    }
    assert.ok(masked.every((line) => line.startsWith("::add-mask::")));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
  const first = workflow.split("\n  account-deletion:\n")[1].split("\n      - name: ")[1];
  assert.match(first, /^Mask the request id/u);
  assert.doesNotMatch(first, /env:|\$\{\{/u);
});

test("the workflow is manual, main only, owner only, protected and serialized with deployment", () => {
  assert.match(workflow, /^on:\n {2}workflow_dispatch:\n/mu);
  assert.doesNotMatch(workflow, /^ {2}(?:push|pull_request|schedule|workflow_run|workflow_call):/mu);
  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main' && github\.actor_id == '270165082'\n/u);
  assert.match(workflow, /environment: production\n/u);
  assert.match(workflow, /runs-on: \[self-hosted, fanmind-prod, exoscale, linux, x64\]/u);
  assert.match(workflow, /group: fanmind-production-deploy\n {2}cancel-in-progress: false/u);
  assert.match(deploy, /group: fanmind-production-deploy\n {2}cancel-in-progress: false/u);
  assert.match(workflow, /^permissions:\n {2}contents: read\n\n/mu);
  assert.equal(workflow.match(/uses:/gu).length, 1);
  assert.match(workflow, /persist-credentials: false/u);
  // Nothing is checked out on the Production host.
  const [hosted, production] = workflow.split("\n  account-deletion:\n");
  assert.match(hosted, /runs-on: ubuntu-latest\n/u);
  assert.match(hosted, /if: github\.ref == 'refs\/heads\/main' && github\.actor_id == '270165082'\n/u);
  assert.doesNotMatch(hosted.split("\njobs:\n")[1],
    /inputs\.(?:request_id|execution_confirmation)|sudo|self-hosted|environment:/u);
  assert.match(production, /needs: release-checksums\n/u);
  assert.doesNotMatch(production, /uses:|GITHUB_WORKSPACE/u);
  assert.doesNotMatch(workflow, /secrets\.|pm2|upload-artifact|writeFile|appendFile|continue-on-error|always\(\)/u);
  // Inputs reach the shell only through env.
  for (const [, body] of workflow.matchAll(/\n {8}run: \|\n((?: {10}.*\n|\n)+)/gu)) {
    assert.doesNotMatch(body, /\$\{\{/u);
  }
});

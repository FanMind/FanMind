import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, link, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { parseEnvText } from "../scripts/operations/process-account-deletion.mjs";

const workflow = (await readFile(".github/workflows/production-runtime-environment.yml", "utf8"))
  .replace(/\r\n/gu, "\n");
const script = workflow
  .match(/<<'NODE'\n([\s\S]*?)\n {10}NODE\n/u)[1]
  .replace(/^ {10}/gmu, "");
const guard = workflow
  .match(/- name: Verify confirmation[\s\S]*?run: \|\n([\s\S]*?)\n {6}# Root/u)[1]
  .replace(/^ {10}/gmu, "");

const SECRET = "invented-secret-9f3a1c77e0";
const BASE = `# FANMIND_RUNTIME_ENVIRONMENT is only a comment here\nSUPABASE_SERVICE_ROLE_KEY=${SECRET}\n`;
const LINE = "FANMIND_RUNTIME_ENVIRONMENT=production";
// File owners and modes only exist on Linux, where CI and the server run.
const posix = { skip: process.platform === "win32" };

async function sandbox(content, mode = 0o640) {
  const directory = await mkdtemp(join(tmpdir(), "fanmind-runtime-environment-"));
  const file = join(directory, "invented-settings.txt");
  await writeFile(file, content);
  await chmod(file, mode);
  return {
    directory,
    file,
    run(action, runId = "100", applyRunId = "", owner = String(process.getuid())) {
      const result = spawnSync(process.execPath,
        ["--input-type=module", "-", file, action, runId, applyRunId, owner],
        { input: script, encoding: "utf8", timeout: 60_000 });
      const output = result.stdout + result.stderr;
      assert.equal(output.includes("invented"), false, output);
      for (const line of output.trim().split("\n")) {
        assert.match(line, /^PRODUCTION_RUNTIME_[A-Z_]+=[A-Za-z0-9_]*$/u);
      }
      return { status: result.status, output };
    },
    read: () => readFile(file),
    names: async () => (await readdir(directory)).sort(),
    remove: () => rm(directory, { recursive: true, force: true }),
  };
}

async function withFile(content, body, mode) {
  const box = await sandbox(content, mode);
  try {
    await body(box);
  } finally {
    await box.remove();
  }
}

async function refused(content, code, { action = "apply", mode } = {}) {
  await withFile(content, async (box) => {
    const result = box.run(action);
    assert.equal(result.status, 1, result.output);
    assert.ok(result.output.includes(`PRODUCTION_RUNTIME_ERROR=${code}\n`), result.output);
    assert.ok((await box.read()).equals(Buffer.from(content)), "file must be unchanged");
    assert.deepEqual(await box.names(), ["invented-settings.txt"]);
  }, mode);
}

test("apply appends exactly one line and keeps owner, mode and every other byte", posix, async () => {
  for (const [content, separator, mode] of [
    [BASE, "", 0o640], [BASE, "", 0o600], [BASE.slice(0, -1), "\n", 0o640],
    [`${BASE.replaceAll("\n", "\r\n")}`, "", 0o640],
    [Buffer.concat([Buffer.from("# \xff\xfe raw\n", "latin1"), Buffer.from(BASE)]), "", 0o640],
  ]) {
    await withFile(content, async (box) => {
      const original = Buffer.from(content);
      const before = await stat(box.file);
      const result = box.run("apply");
      assert.equal(result.status, 0, result.output);
      assert.match(result.output, /PRODUCTION_RUNTIME_CHANGE=appended\n/u);
      const expected = Buffer.concat([original, Buffer.from(`${separator}${LINE}\n`)]);
      assert.ok((await box.read()).equals(expected));
      const after = await stat(box.file);
      assert.deepEqual([after.uid, after.gid, after.mode], [before.uid, before.gid, before.mode]);
      assert.deepEqual(await box.names(), ["invented-settings.txt", "invented-settings.txt.runtime-before-100"]);
      const backup = await stat(`${box.file}.runtime-before-100`);
      assert.deepEqual([backup.uid, backup.gid, backup.mode], [before.uid, before.gid, before.mode]);
      assert.ok((await readFile(`${box.file}.runtime-before-100`)).equals(original));
      assert.equal(parseEnvText(expected.toString()).FANMIND_RUNTIME_ENVIRONMENT, "production");
    }, mode);
  }
});

test("an existing plain production line stays untouched and is green", posix, async () => {
  for (const line of [LINE, `  ${LINE}  `, 'FANMIND_RUNTIME_ENVIRONMENT="production"']) {
    await withFile(`${BASE}${line}\n`, async (box) => {
      const result = box.run("apply");
      assert.equal(result.status, 0, result.output);
      assert.match(result.output, /STATE=production\nPRODUCTION_RUNTIME_CHANGE=unchanged\n/u);
      assert.equal((await box.read()).toString(), `${BASE}${line}\n`);
      assert.deepEqual(await box.names(), ["invented-settings.txt"]);
    });
  }
});

test("any other occurrence of the name is refused without a change", posix, async () => {
  for (const line of [
    "FANMIND_RUNTIME_ENVIRONMENT=staging", "FANMIND_RUNTIME_ENVIRONMENT=",
    "FANMIND_RUNTIME_ENVIRONMENT=Production", `export ${LINE}`, `${LINE} # note`,
    "FANMIND_RUNTIME_ENVIRONMENT: production", `${LINE}\n${LINE}`, `OTHER=\${FANMIND_RUNTIME_ENVIRONMENT}`,
    "export FANMIND_RUNTIME_ENVIRONMENT", `OTHER="\n${LINE}\n"`,
  ]) {
    await refused(`${BASE}${line}\n`, "name_present_with_other_value_or_form");
  }
});

test("an append that would change another setting is refused", posix, async () => {
  for (const tail of ["OTHER=abc\\", "OTHER=abc\\\n", "OTHER:\n"]) {
    await refused(`${BASE}${tail}`, "append_would_change_other_settings");
  }
});

test("NUL, unexpected owner or mode, size and empty files are refused", posix, async () => {
  await refused(`${BASE}A=\0\n`, "file_contains_nul");
  for (const mode of [0o644, 0o660, 0o400]) {
    await refused(BASE, "file_owner_or_mode_unexpected", { mode });
  }
  await refused("", "file_invalid");
  await refused(`${BASE}#${"x".repeat(1024 * 1024)}\n`, "file_invalid");
  await withFile(BASE, async (box) => {
    const result = box.run("apply", "100", "", String(process.getuid() + 1));
    assert.equal(result.status, process.getuid() === 0 ? 0 : 1, result.output);
  });
});

test("symbolic and hard links are refused without a change", posix, async () => {
  await withFile(BASE, async (box) => {
    const target = `${box.file}.target`;
    await writeFile(target, BASE);
    await chmod(target, 0o640);
    await rm(box.file);
    await symlink(target, box.file);
    for (const action of ["apply", "inspect"]) {
      const result = box.run(action);
      assert.equal(result.status, 1);
      assert.match(result.output, /ERROR=file_is_link\n/u);
    }
    assert.equal(await readFile(target, "utf8"), BASE);
    await rm(box.file);
    await link(target, box.file);
    assert.match(box.run("apply").output, /ERROR=file_invalid\n/u);
    assert.equal(await readFile(target, "utf8"), BASE);
  });
});

test("inspect reports the state and never writes", posix, async () => {
  for (const [content, state] of [
    [BASE, "missing"], [`${BASE}${LINE}\n`, "production"], [`${BASE}export ${LINE}\n`, "conflict"],
  ]) {
    await withFile(content, async (box) => {
      const result = box.run("inspect");
      assert.equal(result.status, 0, result.output);
      assert.ok(result.output.includes(`PRODUCTION_RUNTIME_STATE=${state}\n`));
      assert.equal((await box.read()).toString(), content);
      assert.deepEqual(await box.names(), ["invented-settings.txt"]);
    });
  }
});

test("a repeated run number never overwrites an earlier backup", posix, async () => {
  await withFile(BASE, async (box) => {
    await writeFile(`${box.file}.runtime-before-100`, "earlier");
    const result = box.run("apply");
    assert.match(result.output, /ERROR=backup_not_created\n/u);
    assert.equal((await box.read()).toString(), BASE);
    assert.equal(await readFile(`${box.file}.runtime-before-100`, "utf8"), "earlier");
  });
});

test("rollback removes only its own change from an otherwise unchanged file", posix, async () => {
  await withFile(BASE.slice(0, -1), async (box) => {
    const before = await stat(box.file);
    assert.equal(box.run("apply", "100").status, 0);
    assert.match(box.run("rollback", "101", "999").output, /ERROR=backup_missing\n/u);
    const back = box.run("rollback", "102", "100");
    assert.equal(back.status, 0, back.output);
    assert.match(back.output, /CHANGE=rolled_back\n/u);
    assert.equal((await box.read()).toString(), BASE.slice(0, -1));
    const after = await stat(box.file);
    assert.deepEqual([after.uid, after.gid, after.mode], [before.uid, before.gid, before.mode]);
    assert.match(box.run("rollback", "103", "100").output, /CHANGE=unchanged\n/u);
  });
  await withFile(BASE, async (box) => {
    assert.equal(box.run("apply", "100").status, 0);
    const changed = `${BASE}${LINE}\nADDED_LATER=1\n`;
    await writeFile(box.file, changed);
    const result = box.run("rollback", "101", "100");
    assert.equal(result.status, 1);
    assert.match(result.output, /ERROR=file_changed_since_apply\n/u);
    assert.equal((await box.read()).toString(), changed);
  });
});

test("many blank lines stay fast", posix, async () => {
  await withFile(`# start\n${"\n".repeat(200_000)}# end\n`, async (box) => {
    const started = Date.now();
    assert.equal(box.run("apply").status, 0);
    assert.ok(Date.now() - started < 30_000);
  });
});

const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";

test("only the matching confirmation, run id and Production release pass the first step",
  { skip: process.platform === "win32" }, () => {
    const release = "a".repeat(40);
    const start = ({ action = "apply", confirmation = `production-runtime-environment-${action}`,
      expected = release, live = release, applyRunId = "" } = {}) => spawnSync(bash, ["-s"], {
      // curl is replaced, so no request leaves the test.
      input: `curl() { printf '%s' "$INVENTED_VERSION"; }\n${guard}`,
      encoding: "utf8",
      env: {
        ...process.env,
        ACTION: action,
        CONFIRMATION: confirmation,
        EXPECTED_CURRENT_RELEASE: expected,
        APPLY_RUN_ID: applyRunId,
        INVENTED_VERSION: JSON.stringify(
          { application: "fanmind", runtimeEnvironment: "production", releaseCommit: live }),
      },
    });
    for (const input of [{}, { action: "inspect" }, { action: "rollback", applyRunId: "123" }]) {
      const result = start(input);
      assert.equal(result.status, 0, result.stderr);
    }
    for (const [input, code] of [
      [{ action: "delete" }, "action_invalid"],
      [{ confirmation: "production-runtime-environment-inspect" }, "confirmation_invalid"],
      [{ confirmation: "" }, "confirmation_invalid"],
      [{ action: "rollback" }, "apply_run_id_invalid"],
      [{ action: "rollback", applyRunId: "1/../x" }, "apply_run_id_invalid"],
      [{ applyRunId: "5" }, "apply_run_id_invalid"],
      [{ expected: "x" }, "expected_release_invalid"],
      [{ live: "b".repeat(40) }, "live_release_mismatch"],
    ]) {
      const result = start(input);
      assert.equal(result.status, 1, code);
      assert.equal(result.stderr.trim(), `PRODUCTION_RUNTIME_ERROR=${code}`);
    }
  });

test("the workflow is manual, main only, serialized, read-only to GitHub and never restarts", () => {
  assert.match(workflow, /^on:\n {2}workflow_dispatch:\n/mu);
  assert.doesNotMatch(workflow, /^ {2}(?:push|pull_request|schedule|workflow_run|workflow_call):/mu);
  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main' && github\.actor_id == '270165082'/u);
  assert.match(workflow, /environment: production\n/u);
  assert.match(workflow, /runs-on: \[self-hosted, fanmind-prod, exoscale, linux, x64\]/u);
  assert.match(workflow, /group: fanmind-production-deploy\n {2}cancel-in-progress: false/u);
  assert.equal(workflow.match(/^ *permissions:/gmu).length, 1);
  assert.match(workflow, /^permissions:\n {2}contents: read\n\n/mu);
  assert.doesNotMatch(workflow, /: *write\b|write-all|continue-on-error|always\(\)/u);
  assert.doesNotMatch(workflow, /uses:|secrets\.|pm2|systemctl|npm |next build|upload-artifact|child_process/u);
  assert.equal(workflow.match(/sudo /gu).length, 1);
});

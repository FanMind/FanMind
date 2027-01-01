import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, chown, link, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { parseEnvText } from "../scripts/operations/process-account-deletion.mjs";

const workflow = (await readFile(".github/workflows/production-account-deletion-settings.yml", "utf8"))
  .replace(/\r\n/gu, "\n");
const heredoc = (source, name) => source
  .match(new RegExp(`<<'${name}'\\n([\\s\\S]*?)\\n {10}${name}\\n`, "u"))[1]
  .replace(/^ {10}/gmu, "");
const script = heredoc(workflow, "NODE");
const mask = heredoc(workflow, "MASK");
const deletionMask = heredoc((await readFile(".github/workflows/production-account-deletion.yml", "utf8"))
  .replace(/\r\n/gu, "\n"), "MASK");
const guard = workflow
  .match(/- name: Verify confirmation[\s\S]*?run: \|\n([\s\S]*?)\n {6}# Root/u)[1]
  .replace(/^ {10}/gmu, "");

const GATE = "FANMIND_ACCOUNT_DELETION_EXECUTION_ENABLED";
const SECRET = "FANMIND_ACCOUNT_DELETION_HASH_SECRET";
const OTHER = "invented-other-9f3a1c77e0";
const KEPT = "invented-kept-secret-0123456789abcdef";
const BASE = `# ${SECRET} is only a comment here\nSUPABASE_SERVICE_ROLE_KEY=${OTHER}\nQUOTED="a # b"\n`;
const FILE = "invented-settings.txt";
const BACKUP = `${FILE}.account-deletion-before`;
// File owners and modes only exist on Linux, where CI and the server run.
const posix = { skip: process.platform === "win32" };

async function withFile(content, body, mode = 0o640) {
  const directory = await mkdtemp(join(tmpdir(), "fanmind-deletion-settings-"));
  const file = join(directory, FILE);
  await writeFile(file, content);
  await chmod(file, mode);
  try {
    await body({
      directory,
      file,
      run(action, owner = String(process.getuid()), source = script) {
        const result = spawnSync(process.execPath, ["--input-type=module", "-", file, action, owner],
          { input: source, encoding: "utf8", timeout: 60_000 });
        const output = result.stdout + result.stderr;
        assert.equal(output.includes("invented"), false, output);
        assert.doesNotMatch(output, /[0-9a-f]{32}/u);
        for (const line of output.trim().split("\n")) {
          assert.match(line, /^PRODUCTION_DELETION_SETTINGS_[A-Z_]+=[A-Za-z0-9_|]*$/u);
        }
        return { status: result.status, signal: result.signal, output };
      },
      read: () => readFile(file),
      text: () => readFile(file, "utf8"),
      names: async () => (await readdir(directory)).sort(),
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const state = (output, name) => output.match(new RegExp(`SETTING=${name}\\|([a-z_]+)\\n`, "u"))[1];

test("check reports fixed states and changes nothing", posix, async () => {
  for (const [lines, gate, secret] of [
    ["", "missing", "missing"],
    [`${GATE}=true\n${SECRET}=${KEPT}\n`, "true", "present"],
    [`${GATE}="true"\n${SECRET}="${KEPT}"\n`, "true", "present"],
    [`${GATE}=false\n${SECRET}=${"x".repeat(31)}\n`, "not_true", "too_short"],
    [`${GATE}="true "\n${SECRET}=${"x".repeat(32)}\n`, "not_true", "present"],
    [`${GATE}=true\n${GATE}=true\n${SECRET}=${KEPT}\n${SECRET}=${KEPT}\n`, "duplicate", "duplicate"],
    [`export ${GATE}=true\nexport ${SECRET}=${KEPT}\n`, "conflict", "conflict"],
  ]) {
    await withFile(`${BASE}${lines}`, async (box) => {
      const result = box.run("check");
      assert.equal(result.status, 0, result.output);
      assert.equal(state(result.output, GATE), gate, lines);
      assert.equal(state(result.output, SECRET), secret, lines);
      assert.equal(await box.text(), `${BASE}${lines}`);
      assert.deepEqual(await box.names(), [FILE]);
    });
  }
});

test("enable adds a random secret and the switch, keeps everything else and one tight backup", posix, async () => {
  const secrets = new Set();
  for (const [content, separator, mode] of [
    [BASE, "", 0o640], [BASE, "", 0o600], [BASE.slice(0, -1), "\n", 0o640],
    [BASE.replaceAll("\n", "\r\n"), "", 0o640],
    [Buffer.concat([Buffer.from("# \xff\xfe raw\n", "latin1"), Buffer.from(BASE)]), "", 0o640],
  ]) {
    await withFile(content, async (box) => {
      const original = Buffer.from(content);
      const before = await stat(box.file);
      const result = box.run("enable");
      assert.equal(result.status, 0, result.output);
      assert.match(result.output, /CHANGE=enabled\n/u);
      assert.match(result.output, /BACKUP=created\n/u);
      const written = await box.read();
      assert.ok(written.subarray(0, original.length).equals(original));
      const end = original.includes("\r\n") ? "\\r\\n" : "\\n";
      const added = written.subarray(original.length).toString();
      const match = added.match(new RegExp(`^${separator}${GATE}=true${end}${SECRET}=([0-9a-f]{96})${end}$`, "u"));
      assert.ok(match, "only the two lines are added");
      secrets.add(match[1]);
      assert.equal(parseEnvText(written.toString())[SECRET], match[1]);
      const after = await stat(box.file);
      assert.deepEqual([after.uid, after.gid, after.mode], [before.uid, before.gid, before.mode]);
      assert.deepEqual(await box.names(), [FILE, BACKUP]);
      const backup = await stat(join(box.directory, BACKUP));
      assert.equal(backup.mode & 0o7777, 0o600);
      assert.equal(backup.uid, process.getuid());
      assert.ok((await readFile(join(box.directory, BACKUP))).equals(original));
    }, mode);
  }
  assert.equal(secrets.size, 5);
});

test("disable and a later enable touch only the switch and create no further copy", posix, async () => {
  await withFile(`${BASE}${GATE}=false\n${BASE}`, async (box) => {
    const original = await box.text();
    assert.equal(box.run("enable").status, 0);
    const enabled = await box.text();
    assert.ok(enabled.startsWith(original.replace(`${GATE}=false`, `${GATE}=true`)));
    const again = box.run("enable");
    assert.match(again.output, /CHANGE=unchanged\n/u);

    const off = box.run("disable");
    assert.equal(off.status, 0, off.output);
    assert.match(off.output, /BACKUP=kept\n/u);
    assert.equal(await box.text(), enabled.replace(`${GATE}=true`, `${GATE}=false`));
    assert.match(box.run("disable").output, /CHANGE=unchanged\n/u);

    const on = box.run("enable");
    assert.match(on.output, /BACKUP=kept\n/u);
    assert.equal(await box.text(), enabled, "the existing secret is never replaced");
    assert.deepEqual(await box.names(), [FILE, BACKUP]);
    assert.equal(await readFile(join(box.directory, BACKUP), "utf8"), original);
  });
});

test("an existing secret is kept in every readable form", posix, async () => {
  for (const line of [`${SECRET}=${KEPT}`, `  ${SECRET} = "${KEPT}"`, `${SECRET}='${KEPT}'\r`]) {
    await withFile(`${BASE}${line}\n`, async (box) => {
      const result = box.run("enable");
      assert.equal(result.status, 0, result.output);
      const written = await box.text();
      assert.ok(written.startsWith(`${BASE}${line}\n${GATE}=true`), "line unchanged");
      assert.equal(written.split(SECRET).length, `${BASE}${line}`.split(SECRET).length);
    });
  }
});

test("enable refuses a short, duplicate or unusual secret or switch without any change", posix, async () => {
  for (const [lines, code] of [
    [`${SECRET}=${"x".repeat(31)}`, "secret_too_short"],
    [`${SECRET}=`, "secret_too_short"],
    [`${SECRET}=${KEPT}\n${SECRET}=${KEPT}`, "secret_duplicate"],
    [`export ${SECRET}=${KEPT}`, "secret_in_unexpected_form"],
    [`${SECRET}: ${KEPT}`, "secret_in_unexpected_form"],
    [`${GATE}=false\n${GATE}=false`, "switch_duplicate"],
    [`export ${GATE}=false`, "switch_in_unexpected_form"],
    ["OPEN=value\\", "change_would_affect_other_settings"],
  ]) {
    const content = `${BASE}${lines}\n`;
    await withFile(content, async (box) => {
      const result = box.run("enable");
      assert.equal(result.status, 1, lines);
      assert.ok(result.output.includes(`PRODUCTION_DELETION_SETTINGS_ERROR=${code}\n`), result.output);
      assert.equal(await box.text(), content);
      assert.deepEqual(await box.names(), [FILE]);
    });
  }
});

test("disable switches off every plain switch line, also beside a broken secret", posix, async () => {
  const content = `${GATE}=true\n${BASE}${SECRET}=short\n${GATE}="true"\n`;
  await withFile(content, async (box) => {
    const result = box.run("disable");
    assert.equal(result.status, 0, result.output);
    assert.equal(await box.text(), `${GATE}=false\n${BASE}${SECRET}=short\n${GATE}=false\n`);
  });
  await withFile(BASE, async (box) => {
    assert.match(box.run("disable").output, /CHANGE=unchanged\n/u);
    assert.equal(await box.text(), BASE);
    assert.deepEqual(await box.names(), [FILE]);
  });
});

test("owner and group of another account are kept, the copy stays private", {
  skip: process.platform === "win32" || process.getuid() !== 0,
}, async () => {
  await withFile(BASE, async (box) => {
    await chown(box.file, 1000, 1000);
    const result = box.run("enable", "1000");
    assert.equal(result.status, 0, result.output);
    const after = await stat(box.file);
    assert.deepEqual([after.uid, after.gid, after.mode & 0o7777], [1000, 1000, 0o640]);
    const backup = await stat(join(box.directory, BACKUP));
    assert.deepEqual([backup.uid, backup.mode & 0o7777], [0, 0o600]);
  });
});

// The script with one statement extended by a hard stop of its own process.
const killedAt = (statement, replacement) => {
  assert.equal(script.split(statement).length, 2, statement);
  return script.replace(statement, replacement);
};
const KILL = 'process.kill(process.pid, "SIGKILL");';
const temporaries = (names) => names.filter((name) => name.startsWith(`${FILE}.account-deletion-new-`));

test("a run killed while writing the copy leaves no copy that counts", posix, async () => {
  await withFile(BASE, async (box) => {
    const halfWritten = killedAt("writeFileSync(descriptor, bytes);",
      `if (!like) { writeFileSync(descriptor, bytes.subarray(0, 10)); ${KILL} }\n writeFileSync(descriptor, bytes);`);
    const killed = box.run("enable", undefined, halfWritten);
    assert.equal(killed.signal, "SIGKILL", killed.output);
    assert.equal(await box.text(), BASE);
    assert.equal((await box.names()).includes(BACKUP), false);
    assert.equal(temporaries(await box.names()).length, 1);
    assert.match(box.run("check").output, /LEFTOVER_FILES=1\n/u);

    const result = box.run("enable");
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /BACKUP=created\n/u);
    assert.equal(await readFile(join(box.directory, BACKUP), "utf8"), BASE);
    // The rest of the killed run is neither used nor removed.
    assert.equal(temporaries(await box.names()).length, 1);
  });
});

test("a run killed between naming the copy and removing its temporary name stays usable", posix, async () => {
  await withFile(BASE, async (box) => {
    const linked = killedAt("linkSync(temporary, backupPath);", `linkSync(temporary, backupPath); ${KILL}`);
    assert.equal(box.run("enable", undefined, linked).signal, "SIGKILL");
    assert.equal(await box.text(), BASE);
    assert.equal(await readFile(join(box.directory, BACKUP), "utf8"), BASE);
    assert.equal((await stat(join(box.directory, BACKUP))).nlink, 2);
    const result = box.run("enable");
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /BACKUP=kept\n/u);
    assert.equal(box.run("disable").status, 0);
  });
});

test("a copy that appears meanwhile is never overwritten", posix, async () => {
  await withFile(BASE, async (box) => {
    const raced = killedAt("linkSync(temporary, backupPath);",
      'writeFileSync(backupPath, "earlier", { mode: 0o600 }); linkSync(temporary, backupPath);');
    const result = box.run("enable", undefined, raced);
    assert.match(result.output, /ERROR=backup_not_created\n/u);
    assert.equal(await box.text(), BASE);
    assert.equal(await readFile(join(box.directory, BACKUP), "utf8"), "earlier");
    assert.deepEqual(await box.names(), [FILE, BACKUP]);
  });
});

test("check counts unfinished files and removes none", posix, async () => {
  await withFile(BASE, async (box) => {
    assert.match(box.run("check").output, /LEFTOVER_FILES=0\n/u);
    const names = [`${FILE}.account-deletion-new-aa`, `${FILE}.account-deletion-new-bb`];
    for (const name of [...names, `${FILE}.runtime-new-cc`]) await writeFile(join(box.directory, name), OTHER);
    const result = box.run("check");
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /LEFTOVER_FILES=2\n/u);
    assert.equal((await box.names()).length, 4);
    for (const action of ["enable", "disable"]) assert.doesNotMatch(box.run(action).output, /LEFTOVER/u);
    assert.deepEqual(temporaries(await box.names()), names);
  });
});

test("disable switches plain lines off beside unusual forms and then ends red", posix, async () => {
  for (const unusual of [`export ${GATE}=true`, `${GATE}: true`, `export ${GATE}="true"`,
    `\u00a0${GATE}=true`]) {
    const content = `${GATE}=true\n${BASE}${unusual}\n`;
    await withFile(content, async (box) => {
      const result = box.run("disable");
      assert.equal(result.status, 1, result.output);
      assert.match(result.output, /CHANGE=disabled\n/u);
      assert.match(result.output, /ERROR=switch_in_unexpected_form\n$/u);
      assert.equal(await box.text(), `${GATE}=false\n${BASE}${unusual}\n`);
      const again = box.run("disable");
      assert.equal(again.status, 1);
      assert.match(again.output, /CHANGE=unchanged\n/u);
      assert.equal(box.run("enable").status, 1);
      assert.equal(await box.text(), `${GATE}=false\n${BASE}${unusual}\n`);
    });
  }
  const only = `${BASE}export ${GATE}=true\n`;
  await withFile(only, async (box) => {
    const result = box.run("disable");
    assert.equal(result.status, 1);
    assert.match(result.output, /ERROR=switch_in_unexpected_form\n/u);
    assert.equal(await box.text(), only);
    assert.deepEqual(await box.names(), [FILE]);
  });
});

async function runMask(content) {
  const directory = await mkdtemp(join(tmpdir(), "fanmind-deletion-settings-mask-"));
  try {
    const event = join(directory, "event.json");
    if (content !== null) await writeFile(event, content);
    return spawnSync(process.execPath, ["--input-type=module", "-"],
      { input: mask, encoding: "utf8", env: { ...process.env, GITHUB_EVENT_PATH: event } });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("the first step masks every unexpected input, without env, and fails closed", async () => {
  const release = "a".repeat(40);
  for (const action of ["check", "enable", "disable"]) {
    const result = await runMask(JSON.stringify({ inputs: {
      action, confirmation: `production-account-deletion-settings-${action}`, expected_current_release: release,
    } }));
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "");
  }
  for (const name of ["action", "confirmation", "expected_current_release", "another_field"]) {
    for (const value of ["person@example.invalid", "11111111-2222-4333-8444-555555555555",
      "production-account-deletion-execute"]) {
      const result = await runMask(JSON.stringify({ inputs: { [name]: value } }));
      assert.ok(result.stdout.split(/\r?\n/u).includes(`::add-mask::${value}`), `${name} ${value}`);
    }
  }
  for (const content of [null, "{", "{}"]) {
    const result = await runMask(content);
    assert.equal(result.status, 1);
    assert.equal(result.stdout.trim(), "PRODUCTION_DELETION_SETTINGS_ERROR=mask_failed");
  }
  // The same step as in the deletion workflow, apart from forms and error code.
  const shared = (source) => source.replace(/\/\/ Only these[\s\S]*?\]\);\n/u, "")
    .replace(/PRODUCTION_[A-Z_]+_ERROR/u, "ERROR");
  assert.equal(shared(mask), shared(deletionMask));
  const first = workflow.split("    steps:\n")[1].split("\n      - name: ")[1];
  assert.match(first, /^Mask unexpected input values[\s\S]*set -euo pipefail\n {10}node --input-type=module - <<'MASK'/u);
  assert.doesNotMatch(first, /env:\n|\$\{\{/u);
});

test("unexpected files and backups are refused without a change", posix, async () => {
  for (const [prepare, code] of [
    [(box) => chmod(box.file, 0o644), "file_owner_or_mode_unexpected"],
    [(box) => link(box.file, `${box.file}.second`), "file_invalid"],
    [(box) => writeFile(join(box.directory, BACKUP), "x", { mode: 0o644 }), "backup_invalid"],
    [(box) => symlink(box.file, join(box.directory, BACKUP)), "backup_invalid"],
    [(box) => writeFile(join(box.directory, BACKUP), "", { mode: 0o600 }), "backup_invalid"],
    [async (box) => {
      await writeFile(join(box.directory, BACKUP), "x", { mode: 0o600 });
      await link(join(box.directory, BACKUP), join(box.directory, "foreign-name"));
    }, "backup_invalid"],
  ]) {
    await withFile(BASE, async (box) => {
      await prepare(box);
      const result = box.run("enable");
      assert.equal(result.status, 1, code);
      assert.ok(result.output.includes(`ERROR=${code}\n`), result.output);
      assert.equal(await box.text(), BASE);
    });
  }
  await withFile("x", async (box) => {
    await rm(box.file);
    await symlink("/dev/null", box.file);
    assert.match(box.run("enable").output, /ERROR=file_is_link\n/u);
  });
});

// Git Bash on Windows; plain "bash" there may be the WSL launcher.
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";

test("only a matching confirmation and the current Production release pass",
  { skip: process.platform === "win32" && !existsSync(bash) }, () => {
    const release = "a".repeat(40);
    const start = ({ action = "enable", confirmation = `production-account-deletion-settings-${action}`,
      expected = release, live = release } = {}) => spawnSync(bash, ["-s"], {
      // curl is replaced, so no request leaves the test.
      input: `curl() { printf '%s' "$INVENTED_VERSION"; }\n${guard}`,
      encoding: "utf8",
      env: {
        ...process.env,
        ACTION: action,
        CONFIRMATION: confirmation,
        EXPECTED_CURRENT_RELEASE: expected,
        INVENTED_VERSION: JSON.stringify(
          { application: "fanmind", runtimeEnvironment: "production", releaseCommit: live }),
      },
    });
    for (const action of ["check", "enable", "disable"]) assert.equal(start({ action }).status, 0);
    for (const [input, code] of [
      [{ action: "rotate" }, "action_invalid"],
      [{ confirmation: "production-account-deletion-settings-check" }, "confirmation_invalid"],
      [{ expected: "main" }, "expected_release_invalid"],
      [{ live: "b".repeat(40) }, "live_release_mismatch"],
    ]) {
      const result = start(input);
      assert.equal(result.status, 1, code);
      assert.equal(result.stderr.trim(), `PRODUCTION_DELETION_SETTINGS_ERROR=${code}`);
    }
  });

test("the workflow is manual, guarded, serialized with deployment and restarts nothing", () => {
  assert.match(workflow, /^on:\n {2}workflow_dispatch:\n/mu);
  assert.doesNotMatch(workflow, /^ {2}(?:push|pull_request|schedule|workflow_run|workflow_call):/mu);
  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main' && github\.actor_id == '270165082' && github\.run_attempt == 1\n/u);
  assert.match(workflow, /environment: production\n/u);
  assert.match(workflow, /runs-on: \[self-hosted, fanmind-prod, exoscale, linux, x64\]/u);
  assert.match(workflow, /group: fanmind-production-deploy\n {2}cancel-in-progress: false/u);
  assert.match(workflow, /^permissions:\n {2}contents: read\n\n/mu);
  assert.doesNotMatch(workflow, /uses:|secrets\.|pm2|systemctl|child_process|upload-artifact|continue-on-error|always\(\)/u);
  // The only process arguments are the path, the action and the owner id.
  assert.match(workflow, /sudo -n \/usr\/bin\/node --input-type=module - \\\n {12}\/var\/www\/fanmind\/\.env\.production "\$ACTION" "\$FILE_OWNER" <<'NODE'\n/u);
  for (const [, body] of workflow.matchAll(/\n {8}run: \|\n((?: {10}.*\n|\n)+)/gu)) {
    assert.doesNotMatch(body, /\$\{\{/u);
  }
});

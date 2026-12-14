import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdtemp, open, readdir, readFile, rm, stat, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";

import {
  evaluateCreatorRuntimeEnvironment,
  renderCreatorRuntime,
} from "../scripts/operations/creator-runtime-staging.mjs";
import * as creatorRuntime from "../scripts/operations/creator-runtime-staging.mjs";
import {CREATOR_REFERENCE_ARTIFACT, loadCreatorReference} from "../scripts/operations/load-creator-reference.mjs";

const CRC_TABLE = Array.from({length: 256}, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Build a stored (uncompressed) ZIP in pure Node so this test never depends
// on a host `zip` binary, which the isolated staging runner does not provide.
function createStoredZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const {name, data} of entries) {
    const nameBuffer = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    localParts.push(local, nameBuffer, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x21, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuffer);
    offset += local.length + nameBuffer.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralParts.reduce((sum, part) => sum + part.length, 0), 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

const env = {
  GITHUB_REF: "refs/heads/main",
  GITHUB_SHA: "a".repeat(40),
  FANMIND_CREATOR_RUNTIME_REVIEWED_COMMIT: "a".repeat(40),
  FANMIND_CREATOR_RUNTIME_CONFIRM: "enable-creator-intelligence-staging",
  FANMIND_RUNTIME_ENVIRONMENT: "staging",
  NEXT_PUBLIC_APP_URL: "https://staging.fanmind.ch",
  FANMIND_TARGET_SUPABASE_PROJECT_REF: "vshyhvgcmrlagvfnvomc",
  FANMIND_PRODUCTION_SUPABASE_PROJECT_REF: "drqkpdvtbbrrdwmtrodz",
};

test("Creator reference loads pinned bytes into a private directory without forwarding credentials", async t => {
  const runnerTemp = await mkdtemp(join(tmpdir(), "fanmind-reference-"));
  t.after(() => rm(runnerTemp, {recursive: true, force: true}));
  const names = ["legacy.json", "current.json", "manifest.json"];
  for (const name of names) await writeFile(join(runnerTemp, name), JSON.stringify({name}));
  const zip = join(runnerTemp, "fixture.zip");
  await writeFile(zip, createStoredZip(names.map(name => ({name, data: Buffer.from(JSON.stringify({name}))}))));
  const archive = await readFile(zip);
  const pin = {...CREATOR_REFERENCE_ARTIFACT, sha256: createHash("sha256").update(archive).digest("hex")};
  const api = `https://api.github.com/repos/FanMind/FanMind/actions/artifacts/${pin.id}`;
  const token = "local-test-token";
  const signedUrl = "https://artifacts.example.invalid/private?signature=synthetic";
  const meta = {
    id: pin.id, name: pin.name, expired: false, digest: `sha256:${pin.sha256}`,
    archive_download_url: `${api}/zip`,
    workflow_run: {id: pin.runId, head_sha: pin.sourceHead},
  };
  function fetchFixture({metadata = meta, bytes = archive, location = signedUrl} = {}) {
    return async (url, options) => {
      if (String(url) === api) {
        assert.equal(options.headers.Authorization, `Bearer ${token}`);
        assert.equal(options.redirect, "error");
        return Response.json(metadata);
      }
      if (String(url) === `${api}/zip`) {
        assert.equal(options.headers.Authorization, `Bearer ${token}`);
        assert.equal(options.redirect, "manual");
        return new Response(null, {status: 302, headers: {location}});
      }
      assert.equal(String(url), signedUrl);
      assert.equal(options.headers, undefined);
      assert.equal(options.redirect, "error");
      return new Response(bytes);
    };
  }
  const destination = join(runnerTemp, "creator-transition-reference");
  const options = {runnerTemp, token, pin};
  for (const [fixture, failure] of [
    [{metadata: {...meta, expired: true}}, /reference_metadata_mismatch/u],
    [{metadata: {...meta, workflow_run: {...meta.workflow_run, id: 1}}}, /reference_metadata_mismatch/u],
    [{metadata: {...meta, archive_download_url: signedUrl}}, /reference_metadata_mismatch/u],
    [{location: "http://artifacts.example.invalid/private"}, /reference_download_failed/u],
    [{bytes: Buffer.from("wrong archive")}, /reference_archive_digest/u],
  ]) {
    await assert.rejects(loadCreatorReference(destination, {...options, fetchImpl: fetchFixture(fixture)}), failure);
    await assert.rejects(stat(destination), {code: "ENOENT"});
  }
  const incompleteZip = join(runnerTemp, "incomplete.zip");
  await writeFile(incompleteZip, createStoredZip([{name: "legacy.json", data: Buffer.from(JSON.stringify({name: "legacy.json"}))}]));
  const incomplete = await readFile(incompleteZip);
  const incompletePin = {...pin, sha256: createHash("sha256").update(incomplete).digest("hex")};
  await assert.rejects(loadCreatorReference(destination, {
    ...options, pin: incompletePin,
    fetchImpl: fetchFixture({metadata: {...meta, digest: `sha256:${incompletePin.sha256}`}, bytes: incomplete}),
  }));
  await assert.rejects(stat(destination), {code: "ENOENT"});
  await loadCreatorReference(destination, {...options, fetchImpl: fetchFixture()});
  assert.equal((await stat(destination)).mode & 0o777, 0o700);
  assert.deepEqual((await readdir(destination)).sort(), names.toSorted());
  for (const name of names) {
    const file = await open(join(destination, name), "r");
    try {
      assert.equal((await file.stat()).mode & 0o777, 0o600);
      assert.deepEqual(JSON.parse(await file.readFile("utf8")), {name});
    } finally {
      await file.close();
    }
  }
  await assert.rejects(loadCreatorReference(destination, {...options, fetchImpl: fetchFixture()}), {code: "EEXIST"});
  assert.deepEqual((await readdir(destination)).sort(), names.toSorted());
});

test("Creator runtime activation is Staging-only and exact-head bound", () => {
  assert.equal(evaluateCreatorRuntimeEnvironment(env).ok, true);
  assert.equal(evaluateCreatorRuntimeEnvironment({...env, GITHUB_REF: "refs/heads/feature"}).ok, false);
  assert.equal(evaluateCreatorRuntimeEnvironment({...env, FANMIND_CREATOR_RUNTIME_REVIEWED_COMMIT: "b".repeat(40)}).ok, false);
  assert.equal(evaluateCreatorRuntimeEnvironment({...env, FANMIND_RUNTIME_ENVIRONMENT: "production"}).ok, false);
  assert.equal(evaluateCreatorRuntimeEnvironment({...env, FANMIND_TARGET_SUPABASE_PROJECT_REF: "drqkpdvtbbrrdwmtrodz"}).ok, false);
  assert.equal(evaluateCreatorRuntimeEnvironment({...env, FANMIND_CREATOR_RUNTIME_CONFIRM: "enable-production"}).ok, false);
});

test("Creator runtime rendering replaces prior values without exposing other env contents", () => {
  const original = [
    "NEXT_PUBLIC_APP_URL='https://staging.fanmind.ch'",
    "FANMIND_CREATOR_INTELLIGENCE_ENABLED='false'",
    "OTHER_SECRET='preserve-me'",
    "",
  ].join("\n");
  const enabled = renderCreatorRuntime(original, true);
  assert.match(enabled, /FANMIND_CREATOR_INTELLIGENCE_ENABLED='true'/u);
  assert.doesNotMatch(enabled, /FANMIND_CREATOR_INTELLIGENCE_ENABLED='false'/u);
  assert.equal((enabled.match(/FANMIND_CREATOR_INTELLIGENCE_ENABLED=/gu) ?? []).length, 1);
  assert.match(enabled, /OTHER_SECRET='preserve-me'/u);

  const disabled = renderCreatorRuntime(enabled, false);
  assert.match(disabled, /FANMIND_CREATOR_INTELLIGENCE_ENABLED='false'/u);
  assert.equal((disabled.match(/FANMIND_CREATOR_INTELLIGENCE_ENABLED=/gu) ?? []).length, 1);
});

test("Creator runtime refuses stale already-enabled disk state before restart", () => {
  assert.equal(typeof creatorRuntime.requireCreatorRuntimeDisabled, "function");
  assert.throws(
    () => creatorRuntime.requireCreatorRuntimeDisabled("FANMIND_CREATOR_INTELLIGENCE_ENABLED='true'\n"),
    /CREATOR_RUNTIME_STAGING_ERROR=flag_already_enabled_reconciliation_required/u,
  );
  assert.doesNotThrow(
    () => creatorRuntime.requireCreatorRuntimeDisabled("FANMIND_CREATOR_INTELLIGENCE_ENABLED='false'\n"),
  );
  assert.equal(typeof creatorRuntime.requireCreatorRuntimeOverrideAbsent, "function");
  for (const value of ["true", "false", "unexpected"]) {
    assert.throws(
      () => creatorRuntime.requireCreatorRuntimeOverrideAbsent(
        `FANMIND_CREATOR_INTELLIGENCE_ENABLED='${value}'\n`,
        "runtime_secret",
      ),
      /CREATOR_RUNTIME_STAGING_ERROR=runtime_secret_override/u,
    );
  }
  assert.doesNotThrow(
    () => creatorRuntime.requireCreatorRuntimeOverrideAbsent("OTHER_RUNTIME_SECRET='preserved'\n", "runtime_secret"),
  );
});

test("Creator protected workflow binds deploy, owner workspace, service unit and rollback", async () => {
  const workflow = await readFile(".github/workflows/creator-target-transition-runtime.yml", "utf8");
  const diagnosis = await readFile(".github/workflows/creator-target-drift-diagnosis.yml", "utf8");
  const deploy = await readFile(".github/workflows/deploy-staging.yml", "utf8");
  const recovery = await readFile(".github/workflows/creator-target-admission-recovery.yml", "utf8");
  const ci = await readFile(".github/workflows/ci-fanmind.yml", "utf8");

  const callerPermissions = workflow.match(
    /^  deploy:\n(?:^    .+\n)*?^    permissions:\n((?:^      .+\n)+)^    uses: \.\/\.github\/workflows\/deploy-staging\.yml$/mu,
  )?.[1];
  const sourceSealPermissions = deploy.match(
    /^  ordinary-web-source:\n[\s\S]*?^    permissions:\n((?:^      .+\n)+)/mu,
  )?.[1];
  assert.ok(callerPermissions);
  assert.ok(sourceSealPermissions);
  assert.equal(callerPermissions, sourceSealPermissions);

  assert.match(workflow, /uses: \.\/\.github\/workflows\/deploy-staging\.yml/u);
  assert.doesNotMatch(workflow, /deploy-staging\.yml\/dispatches/u);
  assert.match(deploy, /workflow_call:/u);
  assert.match(deploy, /reviewed_commit:[\s\S]*required: false/u);
  assert.match(deploy, /github\.workflow == 'FanMind Creator Target Transition and Runtime'[\s\S]*github\.event_name == 'issue_comment'[\s\S]*fanmind-staging-deploy-chained-/u);
  assert.doesNotMatch(deploy, /github\.event_name == 'workflow_call'/u);
  assert.doesNotMatch(deploy, /inputs\.reviewed_commit != '' && format\('fanmind-staging-deploy-chained-/u);
  assert.match(deploy, /REVIEWED_RELEASE_COMMIT: \$\{\{ inputs\.reviewed_commit \}\}/u);
  assert.match(deploy, /REVIEWED_RELEASE_COMMIT[\s\S]*EXPECTED_RELEASE_COMMIT[\s\S]*Reviewed Staging release commit does not match/iu);
  assert.ok(deploy.indexOf("Reviewed Staging release commit does not match") < deploy.indexOf("rsync --archive --delete"));
  assert.match(deploy, /--exclude '\.creator-runtime-recovery\.env'/u);

  assert.match(workflow, /FANMIND_STAGING_E2E_WORKSPACE_ID: \$\{\{ vars\.FANMIND_STAGING_E2E_WORKSPACE_ID \}\}/u);
  assert.match(
    workflow,
    /fanmind-creator-target-transition-runtime-consumed:\$\{reviewed\}/u,
  );
  assert.match(workflow, /comment\.body\?\.startsWith\(marker\)/u);
  assert.doesNotMatch(
    workflow,
    /fanmind-creator-target-transition-runtime-consumed:FM-AUTH-CREATOR-TARGET-TRANSITION-RUNTIME-20260927 -->/u,
  );
  assert.match(workflow, /Status: READY_NOW/u);
  assert.ok(workflow.indexOf("Status: READY_NOW") < workflow.indexOf("fanmind-creator-target-transition-runtime-consumed"));
  assert.match(workflow, /creator\.canManage !== true/u);
  assert.match(workflow, /rest\/v1\/workspaces\?select=id%2Cowner_user_id/u);
  assert.match(workflow, /expectedWorkspace\.owner_user_id !== syntheticUserId/u);
  assert.match(workflow, /cmp --silent \/etc\/systemd\/system\/fanmind-staging\.service "\$GITHUB_WORKSPACE\/ops\/systemd\/fanmind-staging\.service"/u);

  assert.doesNotMatch(workflow, /creator-runtime-staging\.mjs restore "\$BACKUP" \|\| true/u);
  assert.doesNotMatch(workflow, /systemctl restart fanmind-staging\.service \|\| true/u);
  assert.match(workflow, /CREATOR_RUNTIME_ROLLBACK_RESTORE=FAILED/u);
  assert.match(workflow, /CREATOR_RUNTIME_ROLLBACK_RESTART=FAILED/u);
  assert.ok(workflow.indexOf("CREATOR_RUNTIME_ROLLBACK_RESTART=FAILED") < workflow.indexOf('rm -f "$BACKUP"'));
  assert.match(workflow, /group: fanmind-staging-deploy\s+cancel-in-progress: false/u);
  assert.match(workflow, /issues: write/u);
  assert.match(workflow, /fanmind-creator-target-transition-runtime-consumed/u);
  assert.match(workflow, /github-actions\[bot\]/u);
  assert.ok(workflow.indexOf("fanmind-creator-target-transition-runtime-consumed") < workflow.indexOf("uses: ./.github/workflows/deploy-staging.yml"));
  assert.doesNotMatch(workflow, /FANMIND_CREATOR_TRANSITION_ADMISSION_MARKER/u);
  assert.match(workflow, /CREATOR_TARGET_TRANSITION_ADMISSION=CLOSED/u);
  assert.match(workflow, /creator-foundation-transition-staging-runner\.mjs --restore-admission/u);
  assert.ok(workflow.indexOf("runtime_creator_readback_failed") < workflow.indexOf("--restore-admission"));
  assert.doesNotMatch(recovery, /workflow_run:/u);
  assert.match(recovery, /workflow_dispatch:/u);
  assert.match(recovery, /group: fanmind-staging-deploy\s+cancel-in-progress: false/u);
  assert.match(recovery, /runs-on: \[self-hosted, fanmind-staging, exoscale, linux, x64\]/u);
  assert.match(recovery, /restore-creator-target-admission/u);
  assert.match(recovery, /creator-foundation-transition-staging-runner\.mjs --restore-admission/u);
  assert.match(recovery, /FANMIND_CREATOR_TRANSITION_REVIEWED_COMMIT: \$\{\{ inputs\.reviewed_commit \}\}/u);
  assert.match(recovery, /ref: \$\{\{ inputs\.reviewed_commit \}\}/u);
  assert.match(recovery, /test "\$\(git rev-parse HEAD\)" = "\$FANMIND_CREATOR_TRANSITION_REVIEWED_COMMIT"/u);
  assert.match(workflow, /FANMIND_CREATOR_TRANSITION_REFERENCE_DIR="\$RUNNER_TEMP\/creator-runtime-reference"/u);
  assert.match(recovery, /FANMIND_CREATOR_TRANSITION_REFERENCE_DIR="\$RUNNER_TEMP\/creator-admission-recovery-reference"/u);
  assert.match(
    ci,
    /name: fanmind-creator-foundation-reference-\$\{\{ github\.sha \}\}[\s\S]*retention-days: 90/u,
  );
  for (const [source, expectedCalls] of [[workflow, 3], [diagnosis, 1], [recovery, 1]]) {
    const calls = source.match(/node scripts\/operations\/load-creator-reference\.mjs "\$FANMIND_CREATOR_TRANSITION_REFERENCE_DIR"/gu);
    assert.equal(calls?.length, expectedCalls);
    assert.doesNotMatch(source, /archive_download_url|actions\/artifacts\/|unzip -q|15326326330/u);
  }
  assert.match(workflow, /trap 'rollback_flag \$\?' EXIT ERR/u);
  assert.match(workflow, /trap 'rollback_flag 130' INT/u);
  assert.match(workflow, /trap 'rollback_flag 143' TERM/u);
  assert.match(workflow, /trap - EXIT ERR INT TERM/u);
  assert.match(workflow, /PERSISTENT_BACKUP=\/var\/www\/fanmind-staging\/\.creator-runtime-recovery\.env/u);
  assert.match(workflow, /install -m 600 "\$ENV_FILE" "\$PERSISTENT_BACKUP"/u);
  assert.match(workflow, /recover:\n\s+name: Recover Creator runtime flag and RPC admission after failed protected run/u);
  assert.match(workflow, /needs: \[authorize, transition, runtime\]/u);
  assert.match(workflow, /needs\.runtime\.result == 'failure'/u);
  assert.match(workflow, /Restore persistent runtime flag before reopening Creator RPC admission/u);
  const internalRecoveryIndex = workflow.indexOf("Restore persistent runtime flag before reopening Creator RPC admission");
  const internalAdmissionIndex = workflow.indexOf("Restore canonical Creator RPC admission only after runtime recovery");
  assert.ok(internalRecoveryIndex >= 0 && internalRecoveryIndex < internalAdmissionIndex);
  assert.match(recovery, /PERSISTENT_BACKUP=\/var\/www\/fanmind-staging\/\.creator-runtime-recovery\.env/u);
  assert.match(recovery, /runtime_recovery_release_mismatch/u);
  assert.match(recovery, /runtime_recovery_readback_failed/u);
  assert.match(recovery, /creator\.available !== false/u);
  assert.ok(recovery.indexOf("runtime_recovery_readback_failed") < recovery.indexOf('rm -f "$PERSISTENT_BACKUP"'));
  for (const source of [workflow, recovery]) {
    assert.doesNotMatch(source, /sudo (?:test|stat|cmp|install|rm)\b/u);
    assert.doesNotMatch(source, /sudo systemctl\b/u);
    assert.match(source, /sudo -n systemctl/u);
  }
  const manualRuntimeIndex = recovery.indexOf("Restore persistent Creator runtime flag before RPC admission");
  const manualAdmissionIndex = recovery.indexOf("Restore exact canonical RPC grants");
  assert.ok(manualRuntimeIndex >= 0 && manualRuntimeIndex < manualAdmissionIndex);

  assert.match(diagnosis, /run-creator-target-drift-diagnosis \(\[0-9a-f\]\{40\}\)/u);
  assert.match(diagnosis, /github\.event\.comment\.user\.login == 'Bernds-tech'/u);
  assert.match(diagnosis, /github\.event\.comment\.user\.id == 270165082/u);
  assert.match(diagnosis, /fanmind-creator-target-drift-diagnosis-consumed:\$\{reviewed\}/u);
  assert.match(diagnosis, /FM-AUTH-CREATOR-TARGET-DRIFT-DIAGNOSIS-20260927/u);
  assert.match(diagnosis, /creator-foundation-transition-staging-runner\.mjs --verify --provider-dimensions/u);
  assert.match(diagnosis, /test "\$status" -eq 0 -o "\$status" -eq 2/u);
  assert.match(diagnosis, /test "\$\{#lines\[@\]\}" -eq 8/u);
  assert.match(diagnosis, /CREATOR_TARGET_TRANSITION_SECTION_STATES/u);
  assert.match(diagnosis, /CREATOR_TARGET_TRANSITION_SECTION_SHA256/u);
  assert.match(diagnosis, /CREATOR_TARGET_TRANSITION_PROVIDER_DIMENSIONS=\(none\|\$dimension/u);
  const hostedStep = diagnosis.match(/- name: Check the Hosted transition contract without a deploy or write[\s\S]*?run: \|\n([\s\S]*?)\n\n/u)?.[1];
  assert.ok(hostedStep);
  const stub = `node() {
    test "$#" -eq 3 && test "$1" = scripts/operations/creator-foundation-transition-staging-runner.mjs &&
      test "$2" = --verify && test "$3" = --hosted-dimensions || return 98
    printf '%s\\n' "$VERIFY_OUTPUT"
    return "$VERIFY_STATUS"
  }
  ${hostedStep}`;
  const verify = (output, status) => execFileSync("bash", ["-c", stub], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
    env: {PATH: process.env.PATH, VERIFY_OUTPUT: output, VERIFY_STATUS: String(status)},
  }).trim();
  for (const [state, legacy, current] of [
    ["LEGACY_EXACT", "none", "fanmind_catalog"],
    ["CURRENT_EXACT", "fanmind_catalog", "none"],
    ["DRIFT", "auth_uid_owner_memberships", "auth_uid_owner_memberships,fanmind_catalog"],
  ]) {
    const output = [
      `CREATOR_HOSTED_TRANSITION_CONTRACT=${state}`,
      `CREATOR_HOSTED_LEGACY_DRIFT=${legacy}`,
      `CREATOR_HOSTED_CURRENT_DRIFT=${current}`,
    ].join("\n");
    assert.equal(verify(output, 0), output);
  }
  assert.throws(() => verify("private database response", 1), error =>
    error.status === 1 && error.stdout === "CREATOR_HOSTED_TRANSITION_CONTRACT=ERROR\n" &&
    !error.stderr.includes("private database response"));
  assert.throws(() => verify("CREATOR_TARGET_TRANSITION_STATE=LEGACY_EXACT", 0));
  assert.throws(() => verify("CREATOR_HOSTED_TRANSITION_CONTRACT=DRIFT\nCREATOR_HOSTED_LEGACY_DRIFT=private_role\nCREATOR_HOSTED_CURRENT_DRIFT=none", 0),
    error => !error.stdout.includes("private_role") && !error.stderr.includes("private_role"));
  assert.doesNotMatch(diagnosis, /creator-foundation-transition-staging-runner\.mjs --apply/u);
  assert.doesNotMatch(diagnosis, /deploy-staging\.yml/u);
  assert.doesNotMatch(diagnosis, /FANMIND_ENABLE_NON_PRODUCTION_WRITES/u);
});

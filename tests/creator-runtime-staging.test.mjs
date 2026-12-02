import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  evaluateCreatorRuntimeEnvironment,
  renderCreatorRuntime,
} from "../scripts/operations/creator-runtime-staging.mjs";
import * as creatorRuntime from "../scripts/operations/creator-runtime-staging.mjs";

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
  assert.match(workflow, /actions\/artifacts\/\$\{id\}/u);
  assert.match(recovery, /actions\/artifacts\/\$\{id\}/u);
  assert.match(
    ci,
    /name: fanmind-creator-foundation-reference-\$\{\{ github\.sha \}\}[\s\S]*retention-days: 90/u,
  );
  const refreshedReferencePin = [
    "const id = 15326326330;",
    "fanmind-creator-foundation-reference-a36219bc30479ca4220b33225b89516139c26fed",
    "meta.workflow_run?.id !== 46301157262",
    'meta.workflow_run?.head_sha !== "bf91ebdc445acc00d3a3b521826c5fa57903d5ed"',
  ];
  const refreshedReferenceDigest = "570be511881b39ea9b4ba8f21a1468f4e8c4c55a424b8409219ffe4f06cc524a";
  const retiredReferencePin = [
    "13079301340",
    "96332518aba47b0fac0825b56dfd3eb2ebc6a3d8",
    "41295151183",
    "36b17e16fc2bb7b145fa9aa9a518cd202f8fc362",
    "287c0a1e6a0015dbe67353da640503227c7f6be958f8c5d51497a1a9c91b1ac1",
    "10916053961",
    "fanmind-creator-foundation-reference-b323361cafc3829e470f6da611c7ab7d8c8664f6",
    "36273161074",
    "3cd67cedbcdc051be855d09de8d5ea3225179217",
    "c570ffde509a3c90f7a451aec06a2463c84ac84a82bdfceaaae3a1f4aef6776c",
  ];
  for (const [source, expectedDownloaders] of [[workflow, 3], [diagnosis, 1], [recovery, 1]]) {
    for (const pin of refreshedReferencePin) {
      assert.equal(source.split(pin).length - 1, expectedDownloaders);
    }
    assert.equal(source.split(refreshedReferenceDigest).length - 1, expectedDownloaders * 2);
    for (const retiredPin of retiredReferencePin) assert.equal(source.includes(retiredPin), false);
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
  assert.doesNotMatch(diagnosis, /creator-foundation-transition-staging-runner\.mjs --apply/u);
  assert.doesNotMatch(diagnosis, /deploy-staging\.yml/u);
  assert.doesNotMatch(diagnosis, /FANMIND_ENABLE_NON_PRODUCTION_WRITES/u);
});

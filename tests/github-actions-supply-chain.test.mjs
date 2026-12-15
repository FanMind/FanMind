import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { spawnSync } from "node:child_process";

import { workflowPolicyErrors } from "../scripts/verify-actions-pinned.mjs";

const CODEQL_V4_39_3_SHA = "33d7b85da1a04171e211befe2c739303b9a4c066";
const SETUP_JAVA_V6_0_1_SHA =
  "de7274f081f381c8f8158605e0321c36c376e2e6";
const HOSTED_CHECKOUT_V7_0_1_SHA =
  "3d3c42e5aac5ba805825da76410c181273ba90b1";
const PG17_SERVICE_IMAGE =
  "postgres:17.11-trixie@sha256:" +
  "e38411452a464af89e5adadb8d223bf53b898d47d6ef918b2d58c08707350449";
const RESTORE_CHECKOUT_V4_SHA =
  "11d5960a326750d5838078e36cf38b85af677262";
const STAGING_DEPLOY_WORKFLOW = "deploy-staging.yml";
const RESTORE_WORKFLOW = "restore-drill-resource-readiness.yml";
const RESTORE_DATABASE_WORKFLOW = "restore-drill-database.yml";
const RESTORE_HOST_WORKFLOW = "restore-drill-host-readiness.yml";
const STAGING_PROVISION_WORKFLOW = "provision-staging-host.yml";
const STAGING_BILLING_CAPTURE_WORKFLOW = "staging-billing-capture.yml";
const CHAT_ADMIN_FAN_STAGING_WORKFLOW = "chat-admin-fan-staging-migration.yml";
const CHAT_ADMIN_STRUCTURED_OFFERS_STAGING_WORKFLOW =
  "chat-admin-structured-offers-staging-migration.yml";
const ORCHESTRATOR_DISPATCH_WORKFLOW = "fanmind-manager-event-dispatch.yml";
const STAGING_PUSH_RUNTIME_WORKFLOW = "staging-push-runtime.yml";
const STAGING_SUPPORT_MEDIA_RUNTIME_WORKFLOW = "staging-support-media-runtime.yml";
const CHAT_ADMIN_MEDIA_HOST_WORKFLOW = "chat-admin-media-host-readiness.yml";
const CREATOR_TARGET_RUNTIME_WORKFLOW = "creator-target-transition-runtime.yml";
const CREATOR_TARGET_RECOVERY_WORKFLOW = "creator-target-admission-recovery.yml";
const DAILY_PRODUCTION_CONTROL_WORKFLOW =
  "internal-daily-test-workspace-provisioning-production-control.yml";

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function workflowEnvBlocks(source) {
  const lines = source.split("\n");
  const blocks = [];

  for (let index = 0; index < lines.length; index += 1) {
    const match = /^(\s*)env:\s*(?:&[A-Za-z0-9_-]+\s*)?$/u.exec(
      lines[index],
    );
    if (!match) continue;

    const indent = match[1].length;
    const keys = [];
    let cursor = index + 1;
    for (; cursor < lines.length; cursor += 1) {
      const line = lines[cursor];
      if (line.trim() === "") continue;
      const childIndent = /^\s*/u.exec(line)?.[0].length ?? 0;
      if (childIndent <= indent) break;
      if (childIndent !== indent + 2) continue;
      const key = /^\s*([A-Za-z_][A-Za-z0-9_]*):/u.exec(line)?.[1];
      if (key) keys.push({ key, line: cursor + 1, value: line.slice(line.indexOf(":") + 1) });
    }
    blocks.push({ indent, keys });
  }

  return blocks;
}

function workflowEnvironmentRegistrationErrors(source, file) {
  const errors = [];

  for (const [index, line] of source.split("\n").entries()) {
    if (/^\s*<<\s*:/u.test(line)) {
      errors.push(`${file}:${index + 1} uses unsupported YAML merge key`);
    }
  }

  for (const block of workflowEnvBlocks(source)) {
    const seen = new Map();
    for (const { key, line, value } of block.keys) {
      const normalized = key.toLocaleLowerCase("en-US");
      if (seen.has(normalized)) {
        errors.push(`${file}:${line} duplicates environment key ${key} case-insensitively`);
      }
      seen.set(normalized, line);
      if (block.indent <= 4 && /\$\{\{\s*runner\./u.test(value)) {
        errors.push(`${file}:${line} uses runner context before a step starts`);
      }
    }
  }

  return errors;
}

test("release integration failures retain reports and still allow the build diagnostic", async () => {
  const workflow = await readFile(".github/workflows/ci-fanmind.yml", "utf8");
  assert.match(workflow, /id: release_integrations[\s\S]*continue-on-error: true[\s\S]*release-integration-report\.txt/u);
  assert.match(workflow, /name: fanmind-release-integration-report[\s\S]*if-no-files-found: error/u);
  assert.match(workflow, /id: build[\s\S]*build-report\.txt/u);
  assert.match(workflow, /steps\.release_integrations\.outcome != 'success'[\s\S]*fanmind-release-integration-report artifact/u);
});

test("authorization roundtrip uses two independent digest-pinned PG17 services", async () => {
  const [workflow, manifest] = await Promise.all([
    readFile(".github/workflows/ci-fanmind.yml", "utf8"),
    readFile("package.json", "utf8"),
  ]);
  const job = workflow.match(
    /\n  pg17_authorization_roundtrip:\n[\s\S]*?(?=\n  [a-z][a-z0-9_]*:\n|$)/u,
  )?.[0] ?? "";
  const images = [...job.matchAll(/^\s+image:\s+(\S+)$/gmu)]
    .map((match) => match[1]);

  assert.deepEqual(images, [PG17_SERVICE_IMAGE, PG17_SERVICE_IMAGE]);
  assert.match(job, /services:\n\s+pg17_source:/u);
  assert.match(job, /\n\s+pg17_target:/u);
  assert.equal([...job.matchAll(/POSTGRES_INITDB_ARGS:/gu)].length, 2);
  assert.equal([...job.matchAll(/--locale-provider=icu/gu)].length, 2);
  assert.match(
    job,
    /FANMIND_PG17_SOURCE_CONTAINER_ID: \$\{\{ job\.services\.pg17_source\.id \}\}/u,
  );
  assert.match(
    job,
    /FANMIND_PG17_TARGET_CONTAINER_ID: \$\{\{ job\.services\.pg17_target\.id \}\}/u,
  );
  assert.match(
    job,
    /FANMIND_PG17_REQUIRE_SERVICE_CONTAINERS: "true"/u,
  );
  assert.equal(
    JSON.parse(manifest).scripts["test:database-authorization:pg17"],
    "node --test tests/database-authorization-pg17-roundtrip.test.mjs",
  );
});

test("parallel PostgreSQL groups wait for both results before publishing evidence", async () => {
  const workflow = await readFile(".github/workflows/ci-fanmind.yml", "utf8");
  const creator = workflow.match(/\n  creator_isolation:\n([\s\S]*?)\n  pg17_result:/u)?.[1] ?? "";
  const commands = creator.match(/run: \|\n([\s\S]*?)\n      - name: Upload/u)?.[1]
    .replace(/^ {10}/gmu, "") ?? "";
  assert.ok(commands);
  assert.match(creator, /CREATOR_CONTAINER_ID: \$\{\{ job\.services\.pg17_source\.id \}\}/u);
  assert.match(creator, /INTEGRATION_CONTAINER_ID: \$\{\{ job\.services\.pg17_integrations\.id \}\}/u);
  assert.deepEqual([...creator.matchAll(/^\s+image:\s+(\S+)$/gmu)].map(match => match[1]),
    [PG17_SERVICE_IMAGE, PG17_SERVICE_IMAGE]);
  assert.match(creator, /if: \$\{\{ success\(\) && steps\.creator_pg17\.outcome == 'success' \}\}/u);
  assert.match(workflow, /needs: \[pg17_authorization_roundtrip, workspace_release_fixtures, creator_isolation\]/u);
  assert.match(workflow, /test "\$BACKUP_RESULT" = success && test "\$WORKSPACE_RESULT" = success && test "\$CREATOR_RESULT" = success/u);

  const fakeCommands = `
node() {
  printf 'node:%s:%s\n' "$FANMIND_CREATOR_PG17_CONTAINER_ID" "$FANMIND_CREATOR_RECONCILIATION_EXPORT"
  test "$FAIL_GROUP" != "$FANMIND_CREATOR_PG17_CONTAINER_ID"
}
npm() {
  printf 'transition:%s\n' "$FANMIND_CREATOR_PG17_CONTAINER_ID"
  test "$FAIL_GROUP" != transition
}
`;
  function run(creatorId, integrationId, failGroup = "") {
    return spawnSync("bash", ["-e", "-c", fakeCommands + commands], {
      encoding: "utf8",
      env: {
        ...process.env,
        CREATOR_CONTAINER_ID: creatorId,
        INTEGRATION_CONTAINER_ID: integrationId,
        FANMIND_CREATOR_RECONCILIATION_EXPORT: "false",
        FAIL_GROUP: failGroup,
      },
    });
  }

  for (const failGroup of ["", "creator", "integration", "transition"]) {
    const result = run("creator", "integration", failGroup);
    assert.equal(result.status, failGroup ? 1 : 0, result.stderr);
    assert.match(result.stdout, /^node:creator:true$/mu);
    assert.match(result.stdout, /^node:integration:false$/mu);
    assert.equal(result.stdout.includes("transition:creator"), failGroup !== "creator");
  }
  for (const ids of [["", "integration"], ["creator", ""], ["creator", "creator"]]) {
    const result = run(...ids);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
  }
});

test("workflow pin verifier rejects mutable references and missing permissions", () => {
  const file = "fixture.yml";
  const pinned = `permissions: read-all\n      - uses: actions/checkout@${HOSTED_CHECKOUT_V7_0_1_SHA}`;
  assert.deepEqual(workflowPolicyErrors({ file, source: pinned }).errors, []);
  const mutable = "jobs:\n      - uses: actions/checkout@v7";
  const { errors } = workflowPolicyErrors({ file, source: mutable });
  assert.equal(errors.length, 2);
  assert.match(errors[0], /permissions block is missing/u);
  assert.match(errors[1], /immutable full commit SHA/u);
  assert.match(workflowPolicyErrors({ file, source: "permissions: write-all" }).errors[0], /write-all is forbidden/u);
});

test("PR truth and required supply-chain coverage partition the full standalone checks", async () => {
  const [ci, supply, manifest] = await Promise.all([
    readFile(".github/workflows/ci-fanmind.yml", "utf8"),
    readFile(".github/workflows/supply-chain-security.yml", "utf8"),
    readFile("package.json", "utf8"),
  ]);
  const prTruth = ci.match(/if \[\[ "\$GITHUB_EVENT_NAME" == pull_request \]\]; then([\s\S]*?)else\s+npm run verify:truth 2>&1 \| tee truth-report\.txt/u)?.[1];
  assert.ok(prTruth);
  const prCommands = prTruth.match(/node scripts\/[\w.-]+\.mjs/gu);
  const scripts = JSON.parse(manifest).scripts;
  assert.deepEqual([...prCommands, scripts["verify:actions-pinned"]], scripts["verify:truth"].split(" && "));
  assert.match(supply, /run: npm run verify:actions-pinned/u);
});

test("workflow environment maps avoid the known GitHub registration hazards", async () => {
  const workflowFiles = (await readdir(".github/workflows"))
    .filter((file) => /\.ya?ml$/u.test(file))
    .sort();

  for (const file of workflowFiles) {
    const source = await readFile(`.github/workflows/${file}`, "utf8");
    assert.deepEqual(workflowEnvironmentRegistrationErrors(source, file), []);
  }
});

test("workflow registration guard detects step env duplicates, merge keys and early runner context", () => {
  const fixture = `env:
  CACHE_ROOT: \${{ runner.temp }}
jobs:
  invalid:
    runs-on: ubuntu-24.04
    env:
      ALL_PROXY: ''
      all_proxy: ''
      TMPDIR: \${{ runner.temp }}
    steps:
      - name: Case-folded step variables
        env: &proxy_environment
          HTTPS_PROXY: ''
          https_proxy: ''
        run: 'true'
      - name: Unsupported merge
        env:
          <<: *proxy_environment
        run: 'true'
`;

  assert.deepEqual(workflowEnvironmentRegistrationErrors(fixture, "fixture.yml"), [
    "fixture.yml:18 uses unsupported YAML merge key",
    "fixture.yml:2 uses runner context before a step starts",
    "fixture.yml:8 duplicates environment key all_proxy case-insensitively",
    "fixture.yml:9 uses runner context before a step starts",
    "fixture.yml:14 duplicates environment key https_proxy case-insensitively",
  ]);
});

test("hosted checkout uses v7 while the isolated restore runner stays on v4", async () => {
  const workflowFiles = (await readdir(".github/workflows"))
    .filter((file) => /\.ya?ml$/u.test(file))
    .sort();
  const workflowRecords = [];

  for (const file of workflowFiles) {
    const source = await readFile(`.github/workflows/${file}`, "utf8");
    const checkoutShas = [
      ...source.matchAll(/actions\/checkout@([0-9a-f]{40})/gu),
    ].map((match) => match[1]);

    workflowRecords.push({
      file,
      source,
      checkoutShas,
      selfHosted:
        /\bruns-on:\s*\[[^\]]*\bself-hosted\b[^\]]*\]/u.test(source) ||
        /\bruns-on:\s*\n\s+group:[^\n]+\n\s+labels:[\s\S]*?\bself-hosted\b/u.test(source),
    });
  }

  const selfHostedWorkflows = workflowRecords.filter(
    (workflow) => workflow.selfHosted,
  );
  const requiredSelfHostedWorkflows = [
    "staging-meta-runtime.yml",
    CREATOR_TARGET_RECOVERY_WORKFLOW,
    STAGING_BILLING_CAPTURE_WORKFLOW,
    STAGING_PUSH_RUNTIME_WORKFLOW,
    STAGING_SUPPORT_MEDIA_RUNTIME_WORKFLOW,
    STAGING_DEPLOY_WORKFLOW,
    STAGING_PROVISION_WORKFLOW,
    RESTORE_DATABASE_WORKFLOW,
    RESTORE_HOST_WORKFLOW,
    RESTORE_WORKFLOW,
  ];
  for (const requiredWorkflow of requiredSelfHostedWorkflows) {
    assert.equal(
      selfHostedWorkflows.some((workflow) => workflow.file === requiredWorkflow),
      true,
      `${requiredWorkflow} must stay on a self-hosted runner`,
    );
  }
  assert.deepEqual(
    selfHostedWorkflows
      .filter((workflow) => workflow.checkoutShas.length > 0)
      .map((workflow) => workflow.file),
    [
      "backup-worker-production-control.yml",
      "backup-worker-root-bootstrap.yml",
      CHAT_ADMIN_MEDIA_HOST_WORKFLOW,
      CREATOR_TARGET_RECOVERY_WORKFLOW,
      CREATOR_TARGET_RUNTIME_WORKFLOW,
      STAGING_DEPLOY_WORKFLOW,
      "enable-staging-tls.yml",
      "install-production-audit-policy.yml",
      DAILY_PRODUCTION_CONTROL_WORKFLOW,
      "production-meta-runtime.yml",
      STAGING_PROVISION_WORKFLOW,
      RESTORE_DATABASE_WORKFLOW,
      RESTORE_WORKFLOW,
      STAGING_BILLING_CAPTURE_WORKFLOW,
      "staging-media-catalogue-runtime.yml",
      "staging-media-toolchain.yml",
      "staging-meta-runtime.yml",
      "staging-private-database-backup.yml",
      STAGING_PUSH_RUNTIME_WORKFLOW,
      STAGING_SUPPORT_MEDIA_RUNTIME_WORKFLOW,
      "support-ai-consent-production.yml",
    ],
  );
  const mediaProxyWorkflow=selfHostedWorkflows.find(workflow=>workflow.file==='enable-staging-tls.yml');
  assert.deepEqual(mediaProxyWorkflow?.checkoutShas,[HOSTED_CHECKOUT_V7_0_1_SHA]);
  const mediaProxyJob=mediaProxyWorkflow.source.split('  media-upload-proxy:')[1];
  for(const binding of ["github.ref == 'refs/heads/main'","github.actor == 'Bernds-tech'","inputs.reviewed_commit == github.sha","inputs.expected_staging_commit == github.sha","environment: staging","group: fanmind-staging-deploy","staging-media-upload-proxy.mjs"] )assert.ok(mediaProxyJob.includes(binding));
  assert.doesNotMatch(mediaProxyJob,/secrets\.|certbot|provision-staging-host|systemctl restart|sudoers/);
  const stagingBackup = selfHostedWorkflows.find(workflow => workflow.file === "staging-private-database-backup.yml");
  assert.deepEqual(stagingBackup?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  for (const binding of [
    "environment: staging", "github.actor_id == '270165082'", "github.run_attempt == 1",
    "refs/heads/main", "inputs.reviewed_controller_commit == github.sha", "group: fanmind-staging-deploy",
    "runs-on: [self-hosted, fanmind-staging, exoscale, linux, x64]", "staging-private-database-backup.sh",
  ]) assert.ok(stagingBackup.source.includes(binding));
  assert.doesNotMatch(stagingBackup.source, /upload-artifact|pull_request:|workflow_call|schedule:|sudo|fanmind-prod/u);
  const backupControl = selfHostedWorkflows.find(workflow => workflow.file === "backup-worker-production-control.yml");
  const mediaHost = selfHostedWorkflows.find(workflow => workflow.file === CHAT_ADMIN_MEDIA_HOST_WORKFLOW);
  assert.deepEqual(mediaHost?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.match(mediaHost.source, /runs-on: \[self-hosted, fanmind-staging, exoscale, linux, x64\]/u);
  assert.match(mediaHost.source, /environment: staging/u);
  assert.match(mediaHost.source, /inputs\.reviewed_commit == github\.sha/u);
  assert.match(mediaHost.source, /group: fanmind-staging-deploy/u);
  assert.match(mediaHost.source, /env -i PATH=\/usr\/bin:\/bin/u);
  assert.doesNotMatch(mediaHost.source, /secrets\.|--env-file|\.env\.production|npm (?:ci|install)|systemctl (?:restart|enable)|workflow_call|pull_request:/u);
  assert.deepEqual([...mediaHost.source.matchAll(/sudo[^\n]+/gu)].map(m=>m[0]), ['sudo -n /usr/local/sbin/fanmind-staging-media-probe \\']);
  for(const marker of ['MEDIA_HOST_READINESS=PASS','MEDIA_HOST_SYNTHETIC_CLEANUP=PASS','STAGING_MEDIA_PROBE_RECEIPT=PASS'])assert.ok(mediaHost.source.includes("grep -Fxq '"+marker+"'"));
  const catalogueRuntime=selfHostedWorkflows.find(workflow=>workflow.file==='staging-media-catalogue-runtime.yml');
  assert.deepEqual(catalogueRuntime?.checkoutShas,[HOSTED_CHECKOUT_V7_0_1_SHA,HOSTED_CHECKOUT_V7_0_1_SHA]);
  for(const required of ["environment: staging","inputs.reviewed_commit == github.sha","group: fanmind-staging-deploy","options: [extended]","staging-support-media-preflight.mjs","staging-media-catalogue-runtime.mjs"])assert.ok(catalogueRuntime.source.includes(required));
  assert.doesNotMatch(catalogueRuntime.source,/options: \[initial|fanmind-prod|workflow_call|pull_request:/u);
  const mediaPrepare=selfHostedWorkflows.find(workflow=>workflow.file==='staging-media-toolchain.yml');
  assert.deepEqual(mediaPrepare?.checkoutShas,[HOSTED_CHECKOUT_V7_0_1_SHA]);
  for(const required of ["environment: staging","github.actor_id == '270165082'","inputs.reviewed_commit == github.sha","group: fanmind-staging-deploy","prepare-staging-media-host.mjs"])assert.ok(mediaPrepare.source.includes(required));
  assert.doesNotMatch(mediaPrepare.source,/secrets\.|workflow_call|pull_request:|systemctl restart/u);
  assert.deepEqual(selfHostedWorkflows.find(workflow => workflow.file === "staging-meta-runtime.yml")?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.deepEqual(backupControl?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  const privilegedBackupJob = backupControl.source.split("\n  control:")[1];
  assert.ok(privilegedBackupJob);
  assert.doesNotMatch(privilegedBackupJob, /actions\/(?:checkout|setup-node)@/u);
  assert.match(privilegedBackupJob, /sudo -n \/usr\/local\/sbin\/fanmind-backup-worker-control/u);
  const auditPolicy = selfHostedWorkflows.find(workflow => workflow.file === "install-production-audit-policy.yml");
  assert.deepEqual(auditPolicy?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  const privilegedAuditJob = auditPolicy.source.split("\n  install:")[1];
  assert.ok(privilegedAuditJob);
  assert.doesNotMatch(privilegedAuditJob, /actions\/(?:checkout|setup-node)@/u);
  assert.match(privilegedAuditJob, /FANMIND_AUDIT_POLICY_INSTALL_APPROVAL/u);
  const restoreWorkflows = selfHostedWorkflows.filter((workflow) =>
    [RESTORE_DATABASE_WORKFLOW, RESTORE_HOST_WORKFLOW, RESTORE_WORKFLOW].includes(
      workflow.file,
    )
  );
  const stagingProvisionWorkflow = selfHostedWorkflows.find(
    (workflow) => workflow.file === STAGING_PROVISION_WORKFLOW,
  );
  const stagingDeployWorkflow = selfHostedWorkflows.find(
    (workflow) => workflow.file === STAGING_DEPLOY_WORKFLOW,
  );
  assert.deepEqual(selfHostedWorkflows.find(workflow => workflow.file === STAGING_BILLING_CAPTURE_WORKFLOW)?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA, HOSTED_CHECKOUT_V7_0_1_SHA, HOSTED_CHECKOUT_V7_0_1_SHA, HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.equal(restoreWorkflows.length, 3);
  for (const restoreWorkflow of restoreWorkflows) {
    assert.deepEqual(
      restoreWorkflow.checkoutShas,
      restoreWorkflow.file === RESTORE_HOST_WORKFLOW ? [] : [RESTORE_CHECKOUT_V4_SHA],
    );
  }
  assert.deepEqual(stagingProvisionWorkflow?.checkoutShas, [
    HOSTED_CHECKOUT_V7_0_1_SHA,
  ]);
  assert.deepEqual(stagingDeployWorkflow?.checkoutShas, [
    HOSTED_CHECKOUT_V7_0_1_SHA, // Exact source checks execute without access to the Staging runner.
    HOSTED_CHECKOUT_V7_0_1_SHA,
    HOSTED_CHECKOUT_V7_0_1_SHA, // Receipt-bound Support recovery uses the same protected checkout.
  ]);
  assert.deepEqual(selfHostedWorkflows.find(workflow => workflow.file === STAGING_PUSH_RUNTIME_WORKFLOW)?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.deepEqual(selfHostedWorkflows.find(workflow => workflow.file === STAGING_SUPPORT_MEDIA_RUNTIME_WORKFLOW)?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA, HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.deepEqual(selfHostedWorkflows.find(workflow => workflow.file === CREATOR_TARGET_RECOVERY_WORKFLOW)?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.deepEqual(selfHostedWorkflows.find(workflow => workflow.file === CREATOR_TARGET_RUNTIME_WORKFLOW)?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA, HOSTED_CHECKOUT_V7_0_1_SHA, HOSTED_CHECKOUT_V7_0_1_SHA, HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.deepEqual(selfHostedWorkflows.find(workflow => workflow.file === DAILY_PRODUCTION_CONTROL_WORKFLOW)?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  for (const restoreWorkflow of restoreWorkflows) {
    assert.match(
      restoreWorkflow.source,
      /runs-on:\s*\n\s+group:\s*fanmind-restore-drill\s*\n\s+labels:\s*\[self-hosted, fanmind-restore, fanmind-restore-01, linux, x64\]/u,
    );
    assert.match(
      restoreWorkflow.source,
      /RESTORE_RUNNER_SCOPE: \$\{\{ vars\.FANMIND_RESTORE_RUNNER_SCOPE \}\}[\s\S]*organization-workflow-allowlist/u,
    );
  }
  assert.match(
    stagingProvisionWorkflow?.source ?? "",
    /runs-on:\s*\[self-hosted, fanmind-prod, exoscale, linux, x64\]/u,
  );
  assert.match(
    stagingDeployWorkflow?.source ?? "",
    /runs-on:\s*\[self-hosted, fanmind-staging, exoscale, linux, x64\]/u,
  );

  const hostedWorkflows = workflowRecords.filter(
    (workflow) => !workflow.selfHosted && workflow.checkoutShas.length > 0,
  );
  assert.deepEqual(
    hostedWorkflows.find((workflow) => workflow.file === CHAT_ADMIN_FAN_STAGING_WORKFLOW)?.checkoutShas,
    [HOSTED_CHECKOUT_V7_0_1_SHA],
  );
  assert.deepEqual(
    hostedWorkflows.find(
      (workflow) => workflow.file === CHAT_ADMIN_STRUCTURED_OFFERS_STAGING_WORKFLOW,
    )?.checkoutShas,
    [HOSTED_CHECKOUT_V7_0_1_SHA],
  );
  assert.deepEqual(
    hostedWorkflows.find((workflow) => workflow.file === ORCHESTRATOR_DISPATCH_WORKFLOW)?.checkoutShas,
    [HOSTED_CHECKOUT_V7_0_1_SHA],
  );
  const supportCustomer = hostedWorkflows.find(workflow => workflow.file === 'support-customer-staging-acceptance.yml');
  assert.deepEqual(supportCustomer?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.match(supportCustomer.source, /environment: staging/u);
  assert.match(supportCustomer.source, /inputs\.reviewed_commit == github\.sha/u);
  assert.doesNotMatch(supportCustomer.source, /SERVICE_ROLE|permissions:\s*write-all/u);
  const mediaPrices = hostedWorkflows.find(workflow => workflow.file === 'chat-admin-media-prices-staging.yml');
  assert.deepEqual(mediaPrices?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.match(mediaPrices.source, /environment: staging/u);
  assert.match(mediaPrices.source, /inputs\.reviewed_commit == github\.sha/u);
  assert.doesNotMatch(mediaPrices.source, /SERVICE_ROLE|permissions:\s*write-all|pull_request:/u);
  const capacityInstall = workflowRecords.find(workflow => workflow.file === 'ai-capacity-staging-install.yml');
  assert.deepEqual(capacityInstall?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.match(capacityInstall.source, /environment: staging/u);
  assert.match(capacityInstall.source, /group: fanmind-staging-deploy/u);
  assert.match(capacityInstall.source, /inputs\.reviewed_commit == github\.sha/u);
  assert.doesNotMatch(capacityInstall.source, /SERVICE_ROLE|permissions:\s*write-all|pull_request:/u);
  const capacitySandbox = workflowRecords.find(workflow => workflow.file === 'capacity-sandbox-schema-staging.yml');
  assert.deepEqual(capacitySandbox?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  for (const boundary of ["environment: staging", "group: fanmind-staging-deploy", "persist-credentials: false",
    "github.actor_id == '270165082'", "inputs.reviewed_commit == github.sha", "github.run_attempt == '1'"]) {
    assert.ok(capacitySandbox.source.includes(boundary), boundary);
  }
  assert.doesNotMatch(capacitySandbox.source, /SERVICE_ROLE|permissions:\s*write-all|pull_request:|schedule:/u);
  for (const consumer of [capacityInstall, capacitySandbox]) {
    assert.match(consumer.source, /inputs\.action == 'verify' && '\["ubuntu-24\.04"\]' \|\| '\["self-hosted","fanmind-staging","exoscale","linux","x64"\]'/u);
    assert.match(consumer.source, /run-capacity-staging\.sh/u);
    assert.doesNotMatch(consumer.source, /upload-artifact|FANMIND_STAGING_CAPACITY_BACKUP_RECEIPT|backup_receipt_sha256|restore_run_id/u);
  }
  const monthlyPrepare = hostedWorkflows.find(workflow => workflow.file === 'monthly-release-prepare.yml');
  assert.deepEqual(monthlyPrepare?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.match(monthlyPrepare.source, /persist-credentials: false/u);
  assert.doesNotMatch(monthlyPrepare.source.replace(/^\s*#.*$/gmu, ''), /environment:|self-hosted|secrets\.|permissions:\s*write-all|pull_request:|schedule:/u);
  const mediaStorage = hostedWorkflows.find(workflow => workflow.file === 'chat-admin-media-storage-staging.yml');
  assert.deepEqual(mediaStorage?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.match(mediaStorage.source, /environment: staging/u);
  assert.match(mediaStorage.source, /group: fanmind-staging-deploy/u);
  assert.match(mediaStorage.source, /inputs\.reviewed_commit == github\.sha/u);
  assert.match(mediaStorage.source, /staging-media-storage-/u);
  assert.doesNotMatch(mediaStorage.source, /SERVICE_ROLE|permissions:\s*write-all|pull_request:|nginx|production:/u);
  const mediaFlow = hostedWorkflows.find(workflow => workflow.file === 'chat-admin-manual-flow-staging.yml');
  assert.deepEqual(mediaFlow?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA, HOSTED_CHECKOUT_V7_0_1_SHA]);
  const refresh = hostedWorkflows.find(workflow => workflow.file === "refresh-automerge-branches.yml");
  assert.deepEqual(refresh?.checkoutShas, [HOSTED_CHECKOUT_V7_0_1_SHA]);
  assert.equal(await exists(".github/workflows/fanmind-dispatch-pilot.yml"), false);
  assert.equal(await exists(".github/workflows/fanmind-dispatch-probe.yml"), false);
  assert.equal(hostedWorkflows.length, 85);
  assert.equal(
    hostedWorkflows.reduce(
      (count, workflow) => count + workflow.checkoutShas.length,
      0,
    ),
    100,
  );
  assert.equal(
    hostedWorkflows.every((workflow) =>
      workflow.checkoutShas.every(
        (checkoutSha) => checkoutSha === HOSTED_CHECKOUT_V7_0_1_SHA,
      ),
    ),
    true,
  );
});

test("CodeQL init and analyze use the same reviewed v4.39.3 commit and minimal permissions", async () => {
  const [source, reader] = await Promise.all([
    readFile(".github/workflows/codeql.yml", "utf8"),
    readFile("docs/security/SUPPLY_CHAIN.md", "utf8"),
  ]);
  const initMatch = source.match(
    /github\/codeql-action\/init@([0-9a-f]{40})\s+#\s+v4\.39\.3/u,
  );
  const analyzeMatch = source.match(
    /github\/codeql-action\/analyze@([0-9a-f]{40})\s+#\s+v4\.39\.3/u,
  );

  assert.equal(initMatch?.[1], CODEQL_V4_39_3_SHA);
  assert.equal(analyzeMatch?.[1], CODEQL_V4_39_3_SHA);
  assert.equal(initMatch?.[1], analyzeMatch?.[1]);
  assert.match(source, /queries: security-extended/u);
  assert.match(source, /security-events: write/u);
  assert.match(source, /contents: read/u);
  assert.doesNotMatch(source, /contents: write/u);
  assert.match(
    reader,
    new RegExp(
      `github/codeql-action[^\\n]+${CODEQL_V4_39_3_SHA}[^\\n]+v4\\.39\\.3`,
      "u",
    ),
  );
  assert.equal([...reader.matchAll(/4\.39\.3/gu)].length, 2);
  assert.doesNotMatch(reader, /4\.37\.7/u);
});

test("native CI and supply-chain reader use the reviewed setup-java v6.0.1 commit", async () => {
  const [workflow, reader] = await Promise.all([
    readFile(".github/workflows/ci-mobile-native.yml", "utf8"),
    readFile("docs/security/SUPPLY_CHAIN.md", "utf8"),
  ]);
  const setupJavaMatch = workflow.match(
    /actions\/setup-java@([0-9a-f]{40})\s+#\s+v6\.0\.1/u,
  );

  assert.equal(setupJavaMatch?.[1], SETUP_JAVA_V6_0_1_SHA);
  assert.match(
    reader,
    new RegExp(
      `actions/setup-java[^\\n]+${SETUP_JAVA_V6_0_1_SHA}[^\\n]+v6\\.0\\.1`,
      "u",
    ),
  );
  assert.doesNotMatch(reader, /v6\.0\.0/u);
});

test("dependency audit and CycloneDX SBOM gates are persistent and short-lived", async () => {
  const [workflow, manifest] = await Promise.all([
    readFile(".github/workflows/supply-chain-security.yml", "utf8"),
    readFile("package.json", "utf8"),
  ]);

  assert.match(workflow, /npm run verify:actions-pinned/u);
  assert.match(workflow, /npm run security:audit/u);
  assert.match(workflow, /npm run security:sbom/u);
  assert.match(workflow, /fanmind-dependency-audit-report/u);
  assert.match(workflow, /fanmind-cyclonedx-sbom/u);
  assert.match(workflow, /retention-days: 7/u);
  assert.match(workflow, /contents: read/u);
  assert.doesNotMatch(workflow, /contents: write/u);

  const parsed = JSON.parse(manifest);
  assert.equal(
    parsed.scripts["verify:actions-pinned"],
    "node scripts/verify-actions-pinned.mjs",
  );
  assert.equal(
    parsed.scripts["security:audit"],
    "node scripts/security/verify-dependency-audit.mjs",
  );
  assert.equal(
    parsed.scripts["security:sbom"],
    "node scripts/security/generate-sbom.mjs",
  );
});

test("Dependabot covers web, Mobile and GitHub Actions without auto-merge configuration", async () => {
  const source = await readFile(".github/dependabot.yml", "utf8");

  assert.match(source, /package-ecosystem: npm[\s\S]*directory: \//u);
  assert.match(source, /package-ecosystem: npm[\s\S]*directory: \/apps\/mobile/u);
  assert.match(source, /package-ecosystem: github-actions/u);
  assert.match(source, /interval: weekly/u);
  assert.doesNotMatch(source, /auto-merge|automerge/u);
});

test("completed one-off and patch workflows are absent", async () => {
  assert.equal(
    await exists(
      ".github/workflows/one-off-apply-top-fan-migration-20260719.yml",
    ),
    false,
  );
  assert.equal(
    await exists(
      ".github/workflows/p1-supply-chain-hardening-patch-20260723.yml",
    ),
    false,
  );
  assert.equal(
    await exists("scripts/security/supply-chain-hardening-patch-temp.mjs"),
    false,
  );
});


test("required supply-chain check runs for every main PR merge candidate", async () => {
  const source = await readFile(".github/workflows/supply-chain-security.yml", "utf8");
  const pullRequest = source.match(/\n  pull_request:\n[\s\S]*?(?=\n  push:)/u)?.[0];
  assert.ok(pullRequest, "required check must retain the main PR trigger");
  assert.match(pullRequest, /branches:\n\s+- main/u);
  assert.doesNotMatch(pullRequest, /\bpaths(?:-ignore)?:/u);
  assert.match(source, /name: Immutable Actions, dependency audit and CycloneDX SBOM/u);
});


test("required CI and media acceptance avoid duplicate branch-push runs", async () => {
  for (const file of ["ci-fanmind.yml", "chat-admin-media-tests.yml"]) {
    const source = await readFile(`.github/workflows/${file}`, "utf8");
    const triggers = source.split("\non:\n")[1]?.split(/\n\S/u)[0] ?? "";
    assert.match(triggers, /^  pull_request:/mu);
    assert.match(triggers, /main/u);
    assert.match(triggers, /^  workflow_dispatch:/mu);
    assert.doesNotMatch(triggers, /^  push:/mu);
    assert.match(source, /cancel-in-progress: true/u);
  }
});


test("memory guard exempts routine presentation work and requires durable records for protected or unknown paths", async () => {
  const source = await readFile(".github/workflows/project-memory-guard.yml", "utf8");
  assert.match(source, /git diff --no-renames --name-only -z/);
  const cases = source.slice(source.indexOf('case "$file" in'), source.indexOf("esac") + 4);
  for (const [file, expected] of [
    ["src/components/FanMindLogo.tsx", "0 0"],
    ["src/components/landing/ProductShowcaseSection.module.css", "0 0"],
    ["docs/operations/FANMIND_WORKSPACE_BUILDER.md", "0 0"],
    ["tests/workspace-sidebar-icons.test.mjs", "0 0"],
    ["src/lib/inboxMetricFormatting.mjs", "0 0"],
    ["project-memory/DECISIONS.md", "0 1"],
    ["src/components/marketing/marketing-consent.module.css", "1 0"],
    ["src/components/FanMindLogo.secret.tsx", "1 0"],
    ["supabase/migrations/controlled.sql", "1 0"],
    ["src/app/api/unknown/route.ts", "1 0"],
  ]) {
    const script = 'meaningful=0; memory_changed=0; file=$1; ' + cases
      + '; echo "$meaningful $memory_changed"';
    const result = spawnSync("bash", ["-c", script, "_", file], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), expected, file);
  }
  assert.match(source, /meaningful.*-eq 1.*memory_changed.*-ne 1/);
});

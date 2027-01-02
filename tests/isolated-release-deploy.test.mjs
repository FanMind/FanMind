import { withIsolatedReleaseHarness } from "./fixtures/isolated-release-harness.mjs";
import { readFileSync } from "node:fs";
import { targetFor, ownerSql, replaceSupportFlag, withActivationRollback, readProductionFile, PRODUCTION } from "../scripts/operations/support-production-control.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const scriptPath = "scripts/operations/deploy-isolated-release.sh";
const workflowPath = ".github/workflows/deploy-fanmind.yml";
const pm2ConfigPath = "ops/pm2/fanmind.production.config.cjs";
const require = createRequire(import.meta.url);

function position(text, value) {
  const result = text.indexOf(value);
  assert.notEqual(result, -1, `Expected marker not found: ${value}`);
  return result;
}

function runChecked(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    ...options,
  });
  assert.equal(
    result.status,
    0,
    [result.stdout, result.stderr].filter(Boolean).join("\n"),
  );
  return result;
}


test("isolated deployment shell script has valid Bash syntax", () => {
  const result = spawnSync("bash", ["-n", scriptPath], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});

test("release is built and verified before PM2 switches away from the live cwd", async () => {
  const script = await readFile(scriptPath, "utf8");
  const archive = position(script, 'git archive --format=tar "$RELEASE_COMMIT"');
  const install = position(script, "npm ci --no-audit --no-fund");
  const truth = position(script, "npm run verify:truth");
  const lint = position(script, "npm run lint");
  const tests = position(script, "npm run test:operations");
  const build = position(script, 'NEXT_DEPLOYMENT_ID="$RELEASE_COMMIT" npm run build');
  const deploymentId = position(
    script,
    'verify_built_deployment_id "$RELEASE_DIR" "$RELEASE_COMMIT"',
  );
  const switchLink = position(script, 'switch_current_link "$RELEASE_DIR"');
  const switchProcess = script.lastIndexOf(
    'reload_pm2_cluster "$RELEASE_DIR/$PM2_CONFIG_RELATIVE_PATH"',
  );
  assert.notEqual(switchProcess, -1);

  assert.ok(archive < install);
  assert.ok(install < truth);
  assert.ok(truth < lint);
  assert.ok(lint < tests);
  assert.ok(tests < build);
  assert.ok(build < deploymentId);
  assert.ok(deploymentId < switchLink);
  assert.ok(switchLink < switchProcess);
});

test("rolling deployment binds Next.js version-skew protection to the exact release", async () => {
  const [script, runbook] = await Promise.all([
    readFile(scriptPath, "utf8"),
    readFile("docs/operations/ISOLATED_RELEASE_DEPLOY.md", "utf8"),
  ]);

  assert.match(
    script,
    /NEXT_DEPLOYMENT_ID="\$RELEASE_COMMIT" npm run build/u,
  );
  assert.match(
    script,
    /payload\?\.config\?\.deploymentId === process\.env\.FANMIND_REQUIRED_DEPLOYMENT_ID/u,
  );
  assert.match(
    runbook,
    /Next\.js deployment identifier/u,
  );
  assert.match(runbook, /version skew/iu);
});

test("production Next.js config accepts only a full release commit as deployment ID", () => {
  const releaseCommit = "1".repeat(40);
  const configProbe = `
    import configModule from "next/dist/server/config.js";
    const loadConfig = configModule.default;
    const config = await loadConfig("phase-production-build", process.cwd(), { silent: true });
    if (config.deploymentId !== process.env.NEXT_DEPLOYMENT_ID) process.exit(9);
  `;

  const accepted = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", configProbe],
    {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, NEXT_DEPLOYMENT_ID: releaseCommit },
    },
  );
  assert.equal(accepted.status, 0, accepted.stderr || accepted.stdout);

  const rejected = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", configProbe],
    {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, NEXT_DEPLOYMENT_ID: "not-a-release-commit" },
    },
  );
  assert.notEqual(rejected.status, 0);
  assert.match(
    `${rejected.stderr}\n${rejected.stdout}`,
    /NEXT_DEPLOYMENT_ID must be a full lowercase Git commit SHA/u,
  );
});

test("release switch is continuously probed without retaining response data", async () => {
  const script = await readFile(scriptPath, "utf8");
  const probeStart = position(script, "start_availability_probe");
  const switchLink = position(script, 'switch_current_link "$RELEASE_DIR"');
  const probeVerify = script.lastIndexOf("verify_availability_probe");

  assert.ok(probeStart < switchLink);
  assert.ok(switchLink < probeVerify);
  assert.match(script, /"\$BASE_URL\/api\/version"/u);
  assert.match(script, /chmod 0600 "\$AVAILABILITY_LOG"/u);
  assert.match(script, /\$0 != "200"/u);
  assert.match(script, /sample_count >= 2/u);
  assert.match(
    script,
    /rollback "release switch availability probe detected an outage"/u,
  );
  assert.doesNotMatch(
    script,
    /AVAILABILITY_LOG[\s\S]{0,160}(?:response body|Authorization|Cookie)/iu,
  );
});

test("failed health or smoke checks invoke rollback before failure", async () => {
  const script = await readFile(scriptPath, "utf8");
  assert.match(script, /rollback "login healthcheck failed"/);
  assert.match(script, /rollback "public smoke test failed"/);
  assert.match(script, /PREVIOUS_CWD/);
  assert.match(script, /PREVIOUS_LINK_TARGET/);
  assert.match(script, /previous release link could not be restored/);
  assert.match(script, /rolling rollback completed to previous release/);
  assert.match(script, /pm2 start npm --name "\$APP_NAME" --cwd "\$PREVIOUS_CWD" -- start/);
  assert.match(script, /git reset --hard "\$RELEASE_COMMIT"/);
  assert.match(script, /unexpected failure after PM2 switched to the new release/);
});

test("every production start and smoke gate is bound to the production runtime", async () => {
  const [script, workflow] = await Promise.all([
    readFile(scriptPath, "utf8"),
    readFile(workflowPath, "utf8"),
  ]);

  assert.match(
    script,
    /FANMIND_RELEASE_COMMIT="\$commit"[\s\S]*?FANMIND_CURRENT_RELEASE_LINK="\$CURRENT_LINK"[\s\S]*?pm2 start "\$config_path"/,
  );
  assert.match(
    script,
    /FANMIND_RELEASE_COMMIT="\$rollback_commit"[\s\S]*?FANMIND_RUNTIME_ENVIRONMENT=production[\s\S]*?pm2 start npm --name "\$APP_NAME" --cwd "\$PREVIOUS_CWD" -- start/,
  );
  assert.match(
    script,
    /FANMIND_RELEASE_COMMIT="\$rollback_commit"[\s\S]*?FANMIND_RUNTIME_ENVIRONMENT=production[\s\S]*?pm2 start npm --name "\$APP_NAME" --cwd "\$SOURCE_DIR" -- start/,
  );
  assert.match(
    script,
    /FANMIND_EXPECTED_RELEASE_COMMIT="\$RELEASE_COMMIT"[\s\S]*?FANMIND_EXPECTED_RUNTIME_ENVIRONMENT=production[\s\S]*?npm run smoke:public/,
  );
  assert.match(
    workflow,
    /export FANMIND_RELEASE_COMMIT="\$RELEASE_COMMIT"[\s\S]*?bash "\$DEPLOY_SCRIPT" "\$RELEASE_COMMIT"/u,
  );
  assert.doesNotMatch(workflow, /pm2 (?:start|reload|delete)\b/u);
});

test("plaintext environment stays shared and releases are retained safely", async () => {
  const script = await readFile(scriptPath, "utf8");
  assert.match(
    script,
    /ln -s "\$SOURCE_DIR\/\.env\.production" "\$TEMP_RELEASE\/\.env\.production"/,
  );
  assert.match(script, /FANMIND_RELEASE_RETENTION_COUNT:-4/);
  assert.match(script, /is_safe_release_path/);
  assert.doesNotMatch(script, /cat .*\.env\.production/);
});

test("current release link is updated atomically with the required privilege", async () => {
  const script = await readFile(scriptPath, "utf8");
  const removeTempLink = position(script, 'sudo rm -f -- "${CURRENT_LINK}.new"');
  const createTempLink = position(script, 'sudo ln -s "$target" "${CURRENT_LINK}.new"');
  const replaceCurrentLink = position(script, 'sudo mv -Tf "${CURRENT_LINK}.new" "$CURRENT_LINK"');

  assert.ok(removeTempLink < createTempLink);
  assert.ok(createTempLink < replaceCurrentLink);
});

test("PM2 production contract uses one rolling cluster worker on the stable release link", async (t) => {
  const runtime = await mkdtemp(join(tmpdir(), "fanmind-pm2-support-"));
  t.after(() => rm(runtime, { recursive: true, force: true }));
  await writeFile(join(runtime, ".env.production"), "FANMIND_SUPPORT_CENTRE_ENABLED=true\n");
  const previousEnv = {
    FANMIND_CURRENT_RELEASE_LINK: process.env.FANMIND_CURRENT_RELEASE_LINK,
    FANMIND_RELEASE_COMMIT: process.env.FANMIND_RELEASE_COMMIT,
    FANMIND_PM2_APP_NAME: process.env.FANMIND_PM2_APP_NAME,
  };

  process.env.FANMIND_CURRENT_RELEASE_LINK = runtime;
  process.env.FANMIND_RELEASE_COMMIT = "a".repeat(40);
  process.env.FANMIND_PM2_APP_NAME = "fanmind";
  const configModule = require.resolve(`../${pm2ConfigPath}`);
  delete require.cache[configModule];
  const config = require(configModule);

  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  assert.equal(config.apps.length, 1);
  assert.deepEqual(
    {
      name: config.apps[0].name,
      cwd: config.apps[0].cwd,
      script: config.apps[0].script,
      instances: config.apps[0].instances,
      execMode: config.apps[0].exec_mode,
      listenTimeout: config.apps[0].listen_timeout,
      killTimeout: config.apps[0].kill_timeout,
      filterEnv: config.apps[0].filter_env,
    },
    {
      name: "fanmind",
      cwd: runtime,
      script: "node_modules/next/dist/bin/next",
      instances: 1,
      execMode: "cluster",
      listenTimeout: 30_000,
      killTimeout: 30_000,
      filterEnv: true,
    },
  );
  assert.equal(config.apps[0].env.FANMIND_SUPPORT_CENTRE_ENABLED, "true");
  assert.equal(config.apps[0].env.FANMIND_RUNTIME_ENVIRONMENT, "production");
  assert.equal(config.apps[0].env.FANMIND_RELEASE_COMMIT, "a".repeat(40));
});

test("legacy migration is followed by a delete-free rolling release in an executed harness", async (t) => withIsolatedReleaseHarness(t, async ({ root, seed, source, releaseRoot, currentLink, pm2State, pm2Actions, operationsHeads, deployScript, oldRelease, baseEnv, firstCommit }) => {
  const rejected = spawnSync("bash", [deployScript, firstCommit], {
    env: { ...baseEnv, FAKE_OPERATIONS_FAIL: "true" }, encoding: "utf8",
  });
  assert.notEqual(rejected.status, 0);
  assert.equal(await readlink(currentLink), oldRelease);
  assert.doesNotMatch(await readFile(pm2Actions, "utf8"), /^(delete|start|reload)$/m);
  assert.deepEqual(await readdir(releaseRoot), ["0".repeat(40)]);
  await writeFile(pm2Actions, "");
  const enabledSupport = spawnSync("bash", [deployScript, firstCommit], {
    env: { ...baseEnv, FANMIND_REQUIRE_SUPPORT_DISABLED: "true" }, encoding: "utf8",
  });
  assert.notEqual(enabledSupport.status, 0);
  assert.match(enabledSupport.stderr, /Support must remain disabled/);
  assert.equal(await readlink(currentLink), oldRelease);
  assert.doesNotMatch(await readFile(pm2Actions, "utf8"), /^(delete|start|reload)$/m);
  await writeFile(pm2Actions, "");
  await writeFile(join(source, ".env.production"), "FANMIND_TEST_ONLY=true\nFANMIND_SUPPORT_CENTRE_ENABLED=false\n");
  const helpWhileDisabled = spawnSync("bash", [deployScript, firstCommit], {
    env: { ...baseEnv, FANMIND_SUPPORT_HELP_BUILD_ENABLE: "true" }, encoding: "utf8",
  });
  assert.notEqual(helpWhileDisabled.status, 0);
  assert.match(helpWhileDisabled.stderr, /Support help UI requires already enabled Support/);
  assert.equal(await readlink(currentLink), oldRelease);
  assert.doesNotMatch(await readFile(pm2Actions, "utf8"), /^(delete|start|reload)$/m);
  const disabledSupport = runChecked("bash", [deployScript, firstCommit], {
    env: { ...baseEnv, FANMIND_REQUIRE_SUPPORT_DISABLED: "true" },
  });
  assert.match(disabledSupport.stdout, /SUPPORT_DEPLOY_DISABLED=PASS/);
  // Existing normal deployments must still preserve an already enabled flag.
  await writeFile(join(source, ".env.production"), "FANMIND_TEST_ONLY=true\nFANMIND_SUPPORT_CENTRE_ENABLED=true\n");
  await writeFile(pm2Actions, "");
  const firstDeploy = runChecked("bash", [deployScript, firstCommit], { env: baseEnv });
  assert.deepEqual((await readFile(operationsHeads, "utf8")).trim().split("\n"), [firstCommit, firstCommit, firstCommit]);
  assert.match(firstDeploy.stdout, /switching release with PM2 rolling reload/u);
  assert.equal(await readlink(currentLink), join(releaseRoot, firstCommit));
  const firstActions = await readFile(pm2Actions, "utf8");
  assert.match(firstActions, /^jlist\njlist\nreload\njlist\nsave\n/m);

  await writeFile(join(seed, "release-marker.txt"), "second release\n");
  runChecked("git", ["add", "release-marker.txt"], { cwd: seed });
  runChecked("git", ["commit", "-m", "second release"], { cwd: seed });
  const secondCommit = runChecked("git", ["rev-parse", "HEAD"], { cwd: seed }).stdout.trim();
  runChecked("git", ["push", "origin", "main"], { cwd: seed });

  const actionBoundary = (await readFile(pm2Actions, "utf8")).length;
  const secondDeploy = runChecked("bash", [deployScript, secondCommit], {
    env: {
      ...baseEnv,
      FAKE_LIVE_COMMIT: firstCommit,
      FANMIND_SUPPORT_HELP_BUILD_ENABLE: "true",
    },
  });
  assert.match(secondDeploy.stdout, /switching release with PM2 rolling reload/u);
  assert.equal(await readlink(currentLink), join(releaseRoot, secondCommit));
  assert.equal(await readFile(join(releaseRoot, secondCommit, ".next/help-build.txt"), "utf8"), "true");

  const secondActions = (await readFile(pm2Actions, "utf8")).slice(actionBoundary);
  assert.match(secondActions, /reload\n/u);
  assert.doesNotMatch(secondActions, /delete\n/u);
  assert.doesNotMatch(secondActions, /start\n/u);

  const finalState = JSON.parse(await readFile(pm2State, "utf8"));
  assert.equal(finalState.processes.length, 1);
  assert.equal(finalState.processes[0].pm2_env.FANMIND_SUPPORT_CENTRE_ENABLED, "true");
  assert.equal(finalState.processes[0].pm2_env.exec_mode, "cluster_mode");
  assert.equal(finalState.processes[0].pm2_env.pm_cwd, currentLink);
  assert.equal(
    finalState.processes[0].pm2_env.FANMIND_RELEASE_COMMIT,
    secondCommit,
  );

  await writeFile(join(seed, "release-marker.txt"), "failing third release\n");
  runChecked("git", ["add", "release-marker.txt"], { cwd: seed });
  runChecked("git", ["commit", "-m", "third release"], { cwd: seed });
  const thirdCommit = runChecked("git", ["rev-parse", "HEAD"], { cwd: seed }).stdout.trim();
  runChecked("git", ["push", "origin", "main"], { cwd: seed });

  const failOnceMarker = join(root, "fail-reload-once");
  const failedDeploy = spawnSync("bash", [deployScript, thirdCommit], {
    encoding: "utf8",
    env: {
      ...baseEnv,
      FAKE_LIVE_COMMIT: secondCommit,
      FAKE_PM2_FAIL_RELOAD_ONCE: failOnceMarker,
    },
  });
  assert.notEqual(failedDeploy.status, 0);
  assert.match(failedDeploy.stdout, /rolling rollback completed to previous release/u);
  assert.equal(await readlink(currentLink), join(releaseRoot, secondCommit));

  const rolledBackState = JSON.parse(await readFile(pm2State, "utf8"));
  assert.equal(
    rolledBackState.processes[0].pm2_env.FANMIND_RELEASE_COMMIT,
    secondCommit,
  );

  const availabilityFailureMarker = join(root, "fail-availability-after-first");
  const unavailableDeploy = spawnSync("bash", [deployScript, thirdCommit], {
    encoding: "utf8",
    env: {
      ...baseEnv,
      FAKE_LIVE_COMMIT: secondCommit,
      FAKE_AVAILABILITY_FAIL_AFTER_FIRST: availabilityFailureMarker,
    },
  });
  assert.notEqual(unavailableDeploy.status, 0);
  assert.match(
    unavailableDeploy.stdout,
    /release switch availability: samples=\d+ non_200=1/u,
  );
  assert.match(
    unavailableDeploy.stdout,
    /rolling rollback completed to previous release/u,
  );
  assert.equal(await readlink(currentLink), join(releaseRoot, secondCommit));

  const availabilityRolledBackState = JSON.parse(
    await readFile(pm2State, "utf8"),
  );
  assert.equal(
    availabilityRolledBackState.processes[0].pm2_env.FANMIND_RELEASE_COMMIT,
    secondCommit,
  );
}));

test("steady-state release switch reloads without deleting the live PM2 process", async () => {
  const script = await readFile(scriptPath, "utf8");
  const rollingBranch = script.match(
    /if pm2_uses_rolling_release_contract; then([\s\S]*?)else/,
  )?.[1];

  assert.ok(rollingBranch);
  assert.match(rollingBranch, /PM2 rolling reload/u);
  assert.match(rollingBranch, /reload_pm2_cluster/);
  assert.doesNotMatch(rollingBranch, /pm2 delete/);
  assert.match(script, /pm2 reload "\$config_path" --only "\$APP_NAME" --update-env/);
});

test("deploy verifies PM2 mode, stable cwd and exact release environment", async () => {
  const script = await readFile(scriptPath, "utf8");
  assert.match(script, /matches\.length === 1/);
  assert.match(script, /exec_mode === "cluster_mode"/);
  assert.match(script, /pm_cwd === process\.env\.FANMIND_EXPECTED_PM2_CWD/);
  assert.match(
    script,
    /FANMIND_RELEASE_COMMIT === process\.env\.FANMIND_EXPECTED_RELEASE_COMMIT/,
  );
  assert.match(script, /rollback "PM2 release contract verification failed"/);
});

test("active and previous symlink targets are protected from rebuild and retention cleanup", async () => {
  const script = await readFile(scriptPath, "utf8");
  assert.match(
    script,
    /\[\[ "\$PREVIOUS_CWD" == "\$RELEASE_DIR" \]\] \|\| \[\[ "\$PREVIOUS_LINK_TARGET" == "\$RELEASE_DIR" \]\]/,
  );
  assert.match(
    script,
    /\[\[ "\$candidate" == "\$PREVIOUS_LINK_TARGET" \]\]/,
  );
});

test("production workflow requires isolated deployment and refuses the legacy fallback", async () => {
  const workflow = await readFile(workflowPath, "utf8");
  const scriptStart = workflow.indexOf('DEPLOY_SCRIPT="$(mktemp');
  assert.ok(scriptStart >= 0);
  const gate = "grep -Eq '^[[:space:]]*FANMIND_ENABLE_ISOLATED_RELEASE_DEPLOY[[:space:]]*=[[:space:]]*true[[:space:]]*$' .env.production";
  assert.ok(workflow.slice(0, scriptStart).trimEnd().endsWith(gate));
  assert.match(
    workflow.slice(scriptStart),
    /git show "\$RELEASE_COMMIT:scripts\/operations\/deploy-isolated-release\.sh"[\s\S]*?bash "\$DEPLOY_SCRIPT" "\$RELEASE_COMMIT"/u,
  );
  assert.match(workflow, /set -euo pipefail/u);
  assert.doesNotMatch(workflow, /git reset --hard|pm2 (?:start|reload|delete)\b/u);
});

test("production deploy is pinned to the immutable triggering commit", async () => {
  const [workflow, script, runbook] = await Promise.all([
    readFile(workflowPath, "utf8"),
    readFile(scriptPath, "utf8"),
    readFile("docs/operations/ISOLATED_RELEASE_DEPLOY.md", "utf8"),
  ]);

  assert.match(workflow, /candidate: \$\{\{ steps\.approval\.outputs\.candidate \}\}/u);
  assert.match(workflow, /node scripts\/operations\/production-release-preflight\.mjs\s+printf 'mode=%s\\ncandidate=%s/u);
  assert.match(workflow, /EXPECTED_RELEASE_COMMIT: \$\{\{ needs\.validate\.outputs\.candidate \}\}/u);
  assert.match(workflow, /\[\[ "\$GITHUB_REF" == refs\/heads\/main && "\$GITHUB_SHA" == "\$EXPECTED_RELEASE_COMMIT" \]\]/u);
  assert.match(workflow, /RELEASE_COMMIT="\$EXPECTED_RELEASE_COMMIT"/u);
  assert.match(
    workflow,
    /git merge-base --is-ancestor "\$EXPECTED_RELEASE_COMMIT" origin\/main/u,
  );
  assert.doesNotMatch(
    workflow,
    /RELEASE_COMMIT="\$\(git rev-parse origin\/main\)"/u,
  );
  assert.doesNotMatch(workflow, /git reset --hard origin\/main/u);
  assert.match(
    script,
    /git merge-base --is-ancestor "\$RELEASE_COMMIT" origin\/main/u,
  );
  assert.doesNotMatch(
    script,
    /git rev-parse origin\/main.*==.*RELEASE_COMMIT/u,
  );
  assert.match(runbook, /immutable commit that triggered the workflow/iu);
});

test("rollback failures fall through to the next safe target and live version lookup is optional", async () => {
  const script = await readFile(scriptPath, "utf8");
  assert.match(script, /PREVIOUS_COMMIT="\$\(read_live_commit \|\| true\)"/);
  assert.match(script, /if FANMIND_RELEASE_COMMIT="\$rollback_commit"[\s\S]*FANMIND_RUNTIME_ENVIRONMENT=production[\s\S]*pm2 start npm --name "\$APP_NAME" --cwd "\$PREVIOUS_CWD" -- start; then/);
  assert.match(script, /previous cwd could not be started; trying source checkout fallback/);
  assert.match(script, /source checkout fallback could not be started/);
  assert.match(script, /manual intervention required/);
});



const email = 'operator@example.test';
const commit = 'a'.repeat(40);
const { parseSupportSetting } = createRequire(import.meta.url)('../ops/pm2/support-runtime-setting.cjs');
const base = {
  GITHUB_REPOSITORY: 'FanMind/FanMind', GITHUB_REF: 'refs/heads/main', GITHUB_ACTOR_ID: '270165082',
  GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_SHA: commit, FANMIND_SUPPORT_REVIEWED_COMMIT: commit,
  FANMIND_RUNTIME_ENVIRONMENT: 'production', NEXT_PUBLIC_SUPABASE_URL: `https://${PRODUCTION}.supabase.co`,
  NEXT_PUBLIC_APP_URL: 'https://fanmind.ch', FANMIND_SUPPORT_CONFIRM: 'support-production-owner',
  FANMIND_BACKUP_DB_HOST: `db.${PRODUCTION}.supabase.co`, FANMIND_BACKUP_DB_USER: 'postgres',
  FANMIND_BACKUP_DB_NAME: 'postgres', FANMIND_BACKUP_PGPASSFILE: '/etc/fanmind-backup/pgpass',
  FANMIND_ADMIN_EMAILS: email,
};
test('Production owner requires the actual configured platform Admin and fixed target', () => {
  assert.equal(targetFor(base, 'owner', email).email, email);
  for (const patch of [
    { NEXT_PUBLIC_SUPABASE_URL: 'https://vshyhvgcmrlagvfnvomc.supabase.co' },
    { FANMIND_ADMIN_EMAILS: 'someone-else@example.test' }, { GITHUB_ACTOR_ID: '123' },
    { FANMIND_BACKUP_DB_USER: 'postgres.another-project' }, { GITHUB_SHA: 'b'.repeat(40) },
    { FANMIND_SUPPORT_CONFIRM: 'support-production-activate' }, { PGOPTIONS: '-c role=postgres' },
  ]) assert.throws(() => targetFor({ ...base, ...patch }, 'owner', email));
});
test('scheduled cleanup allows only explicitly enabled retention/monitor on pinned reviewed source', () => {
  const scheduled = { ...base, GITHUB_EVENT_NAME: 'schedule', GITHUB_SHA: 'b'.repeat(40), FANMIND_SUPPORT_SCHEDULE_ENABLED: 'true' };
  assert.equal(targetFor(scheduled, 'monitor', email).commit, commit);
  assert.equal(targetFor({ ...scheduled, FANMIND_ADMIN_EMAILS: '' }, 'retention', email).commit, commit);
  assert.throws(() => targetFor(scheduled, 'owner', email));
  assert.throws(() => targetFor({ ...scheduled, FANMIND_SUPPORT_SCHEDULE_ENABLED: 'false' }, 'retention', email));
});
test('Owner mutation is one guarded transaction and never changes Auth/admin configuration', () => {
  const sql = ownerSql({ ...targetFor(base, 'owner', email), uuid: '11111111-1111-4111-8111-111111111111' }, true);
  assert.match(sql, /pg_advisory_xact_lock\(1350,1417\)/);
  assert.match(sql, /email_confirmed_at IS NOT NULL/);
  assert.match(sql, /banned_until/);
  assert.match(sql, /lower\(email\)='operator@example.test'/);
  assert.match(sql, /user_id<>/);
  assert.doesNotMatch(sql, /(?:INSERT INTO|UPDATE|DELETE FROM) auth\./i);
  assert.doesNotMatch(sql, /GRANT|ALTER ROLE/i);
});
test('Support flag change preserves unrelated settings and rejects ambiguity', () => {
  const original = 'OTHER_SECRET=private\nFANMIND_SUPPORT_CENTRE_ENABLED=false\nOTHER_FLAG=true\n';
  assert.equal(replaceSupportFlag(original, true), 'OTHER_SECRET=private\nFANMIND_SUPPORT_CENTRE_ENABLED=true\nOTHER_FLAG=true\n');
  assert.equal(replaceSupportFlag('OTHER=true\n', true), 'OTHER=true\nFANMIND_SUPPORT_CENTRE_ENABLED=true\n');
  assert.throws(() => replaceSupportFlag(original + 'FANMIND_SUPPORT_CENTRE_ENABLED=true\n', true));
  assert.throws(() => replaceSupportFlag('FANMIND_SUPPORT_CENTRE_ENABLED="true"\n', true));
});
test('PM2 uses only the persistent support flag and fails closed on ambiguous values', () => {
  assert.equal(parseSupportSetting('UNRELATED_SECRET=private\n'), 'false');
  assert.equal(parseSupportSetting('UNRELATED_SECRET=private\nFANMIND_SUPPORT_CENTRE_ENABLED=true\n'), 'true');
  assert.equal(parseSupportSetting('FANMIND_SUPPORT_CENTRE_ENABLED=false\n'), 'false');
  assert.throws(() => parseSupportSetting('FANMIND_SUPPORT_CENTRE_ENABLED=true\nFANMIND_SUPPORT_CENTRE_ENABLED=false\n'));
  assert.throws(() => parseSupportSetting('FANMIND_SUPPORT_CENTRE_ENABLED=maybe\n'));
  const pm2 = readFileSync('ops/pm2/fanmind.production.config.cjs', 'utf8');
  assert.match(pm2, /FANMIND_SUPPORT_CENTRE_ENABLED: readSupportSetting\(currentReleaseLink\)/);
});
test('activation failure restores the prior state and exposes rollback failure', () => {
  const before = 'UNRELATED_SECRET=keep\nFANMIND_SUPPORT_CENTRE_ENABLED=false\n';
  let state = before;
  let restored = false;
  assert.throws(() => withActivationRollback(
    () => { state = replaceSupportFlag(state, true); },
    () => { throw new Error('health failed'); },
    () => { state = before; restored = true; },
  ), /activation_failed_rolled_back/);
  assert.equal(state, before);
  assert.equal(restored, true);
  assert.throws(() => withActivationRollback(() => { throw new Error('reload'); }, () => {}, () => { throw new Error('rollback reload'); }), /activation_rollback_failed/);
});
test('workflow serializes with deployment and cleanup stays disabled by default', () => {
  const workflow = readFileSync('.github/workflows/support-production-control.yml', 'utf8');
  assert.match(workflow, /group: fanmind-production-deploy/);
  assert.match(workflow, /environment: production/);
  assert.match(workflow, /FANMIND_RUNTIME_ENVIRONMENT=production/);
  assert.match(workflow, /FANMIND_SUPPORT_PRODUCTION_SCHEDULE_ENABLED == 'true'/);
  assert.match(workflow, /git merge-base --is-ancestor/);
  assert.doesNotMatch(workflow, /continue-on-error|\|\| true/);
  const source = readFileSync('scripts/operations/support-production-control.mjs', 'utf8');
  assert.match(source, /classify\(catalogue, reference\) !== 'EXACT'/);
  assert.match(source, /PGSSLMODE: 'verify-full'/);
  assert.match(source, /activation_rollback_failed/);
  assert.match(source, /operational_readiness_missing/);
  assert.doesNotMatch(source, /console\.(?:log|error)\((?:env|result|catalogue|target)/);
});
test('Production config reads use one checked descriptor and reject links, modes and oversized files', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'fanmind-support-file-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const path = join(root, 'setting');
  await writeFile(path, 'PRIVATE=keep\n', { mode: 0o600 });
  const owners = [process.getuid()];
  assert.equal(readProductionFile(path, owners, [0o600], 100).content, 'PRIVATE=keep\n');
  assert.throws(() => readProductionFile(path, owners, [0o600], 2), /protected_file_invalid/);
  await chmod(path, 0o644);
  assert.throws(() => readProductionFile(path, owners, [0o600], 100), /protected_file_invalid/);
  await chmod(path, 0o600);
  await symlink(path, join(root, 'link'));
  assert.throws(() => readProductionFile(join(root, 'link'), owners, [0o600], 100));
});

// Instagram workspace limit gate: never switch to a release that would open
// Instagram to every workspace.
const limitFiles = {
  "src/lib/channelAvailability.mjs": "export function isInstagramWorkspaceAllowed(",
  "src/app/channels/instagramWebhookActions.ts": 'isMetaChannelEnabledForWorkspace(process.env, "instagram", ',
};
const gateWorkspace = "11111111-2222-4333-8444-555555555555";
const instagramOn = `FANMIND_SUPPORT_CENTRE_ENABLED=true\nFANMIND_INSTAGRAM_ENABLED=true\nFANMIND_INSTAGRAM_WORKSPACE_ID=${gateWorkspace}\n`;
const switching = /^(delete|start|reload|save)$/m;

async function commitRelease(seed, files, message) {
  for (const [path, body] of Object.entries(files)) {
    await mkdir(join(seed, path, ".."), { recursive: true });
    await writeFile(join(seed, path), `${body}\n`);
  }
  runChecked("git", ["add", "."], { cwd: seed });
  runChecked("git", ["commit", "-m", message], { cwd: seed });
  runChecked("git", ["push", "origin", "main"], { cwd: seed });
  return runChecked("git", ["rev-parse", "HEAD"], { cwd: seed }).stdout.trim();
}

function assertBlocked(result, code = "instagram_limit_missing_in_release") {
  assert.notEqual(result.status, 0);
  assert.ok(result.stderr.includes(`[fanmind-release] ERROR: INSTAGRAM_LIMIT_GATE=${code}\n`), result.stderr);
  assert.ok(!(result.stdout + result.stderr).includes(gateWorkspace));
  assert.doesNotMatch(result.stdout, /release switch availability|rollback/u);
}

test("the Instagram limit gate runs before the switch and never inside rollback", async () => {
  const script = await readFile(scriptPath, "utf8");
  const call = position(script, 'verify_instagram_limit "$RELEASE_DIR"');
  assert.ok(call < position(script, "\nstart_availability_probe\n"));
  assert.ok(call < position(script, 'if ! switch_current_link "$RELEASE_DIR"'));
  assert.equal(script.split("verify_instagram_limit").length, 3);
  const rollbackBody = script.slice(position(script, "\nrollback() {"), position(script, "\ncleanup() {"));
  assert.doesNotMatch(rollbackBody, /instagram/iu);
  for (const [path, marker] of Object.entries(limitFiles)) {
    assert.ok(script.includes(`'${path}' '${marker}'`), path);
  }
});

// Active as soon as the controller with the limit is part of this checkout.
test("the gate uses the same markers as the Production Meta controller", async () => {
  const controller = await import("../scripts/operations/production-meta-runtime.mjs");
  if (controller.INSTAGRAM_LIMIT_MARKERS) {
    assert.deepEqual({ ...controller.INSTAGRAM_LIMIT_MARKERS }, limitFiles);
  }
});

test("Instagram on blocks a release without the workspace limit, without any switch", async (t) => withIsolatedReleaseHarness(t, async ({ seed, source, currentLink, pm2State, pm2Actions, deployScript, oldRelease, baseEnv, firstCommit }) => {
  const environment = join(source, ".env.production");
  const deploy = (commit) => spawnSync("bash", [deployScript, commit], { env: baseEnv, encoding: "utf8" });
  const assertUntouched = async () => {
    assert.equal(await readlink(currentLink), oldRelease);
    assert.doesNotMatch(await readFile(pm2Actions, "utf8"), switching);
  };

  // Every spelling the runtime reads as "on".
  for (const setting of [
    instagramOn,
    'export FANMIND_INSTAGRAM_ENABLED = "true " # later\n',
    "FANMIND_INSTAGRAM_ENABLED='true'\r\n",
    "FANMIND_INSTAGRAM_ENABLED: true\n",
    "FANMIND_INSTAGRAM_ENABLED=$OTHER\n",
  ]) {
    await writeFile(environment, setting);
    assertBlocked(deploy(firstCommit));
    await assertUntouched();
  }

  // Off in the file, but still carried by the running process.
  await writeFile(environment, "FANMIND_SUPPORT_CENTRE_ENABLED=true\n");
  const originalState = await readFile(pm2State, "utf8");
  const carried = JSON.parse(originalState);
  carried.processes[0].pm2_env.FANMIND_INSTAGRAM_ENABLED = "true";
  await writeFile(pm2State, JSON.stringify(carried));
  assertBlocked(deploy(firstCommit));
  await assertUntouched();
  await writeFile(pm2State, originalState);

  // One of the two enforcing files is not enough.
  await writeFile(environment, instagramOn);
  const [first, second] = Object.entries(limitFiles);
  const partial = await commitRelease(seed, Object.fromEntries([first]), "partial limit");
  assertBlocked(deploy(partial));
  await assertUntouched();

  const limited = await commitRelease(seed, Object.fromEntries([second]), "complete limit");
  const passed = deploy(limited);
  assert.equal(passed.status, 0, passed.stdout + passed.stderr);
  assert.notEqual(await readlink(currentLink), oldRelease);
}));

test("Instagram off or unset changes nothing for a release without the limit", async (t) => withIsolatedReleaseHarness(t, async ({ source, releaseRoot, currentLink, deployScript, baseEnv, firstCommit }) => {
  for (const setting of [
    "",
    "FANMIND_INSTAGRAM_ENABLED=false\n",
    "FANMIND_INSTAGRAM_ENABLED=\n",
    'FANMIND_INSTAGRAM_ENABLED="false" # true\n',
    "# FANMIND_INSTAGRAM_ENABLED=true\n",
    `FANMIND_INSTAGRAM_WORKSPACE_ID=${gateWorkspace}\n`,
  ]) {
    await writeFile(join(source, ".env.production"), `FANMIND_SUPPORT_CENTRE_ENABLED=true\n${setting}`);
    const result = runChecked("bash", [deployScript, firstCommit], { env: baseEnv });
    assert.doesNotMatch(result.stdout + result.stderr, /INSTAGRAM_LIMIT_GATE/u);
    assert.equal(await readlink(currentLink), join(releaseRoot, firstCommit));
  }
}));

test("with Instagram on the automatic rollback still returns to a release without the limit", async (t) => withIsolatedReleaseHarness(t, async ({ root, seed, source, releaseRoot, currentLink, deployScript, baseEnv, firstCommit }) => {
  runChecked("bash", [deployScript, firstCommit], { env: baseEnv });
  const limited = await commitRelease(seed, limitFiles, "limit");
  await writeFile(join(source, ".env.production"), instagramOn);

  const failed = spawnSync("bash", [deployScript, limited], {
    encoding: "utf8",
    env: { ...baseEnv, FAKE_LIVE_COMMIT: firstCommit, FAKE_PM2_FAIL_RELOAD_ONCE: join(root, "fail-once") },
  });
  assert.notEqual(failed.status, 0);
  assert.match(failed.stdout, /rolling rollback completed to previous release/u);
  assert.doesNotMatch(failed.stderr, /INSTAGRAM_LIMIT_GATE/u);
  assert.equal(await readlink(currentLink), join(releaseRoot, firstCommit));
}));

test("Facebook on blocks a release without its limit or without one workspace, without any switch", async (t) => withIsolatedReleaseHarness(t, async ({ seed, source, currentLink, pm2State, pm2Actions, deployScript, oldRelease, baseEnv, firstCommit }) => {
  const environment = join(source, ".env.production");
  const deploy = (commit) => spawnSync("bash", [deployScript, commit], { env: baseEnv, encoding: "utf8" });
  const assertRefused = async (commit, code) => {
    const result = deploy(commit);
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes(`[fanmind-release] ERROR: FACEBOOK_LIMIT_GATE=${code}\n`), result.stderr);
    assert.ok(!(result.stdout + result.stderr).includes(gateWorkspace));
    assert.equal(await readlink(currentLink), oldRelease);
    assert.doesNotMatch(await readFile(pm2Actions, "utf8"), switching);
  };
  const on = "FANMIND_SUPPORT_CENTRE_ENABLED=true\nFANMIND_FACEBOOK_ENABLED=true\n";
  const limit = `FANMIND_FACEBOOK_WORKSPACE_ID=${gateWorkspace}\n`;

  await writeFile(environment, on);
  await assertRefused(firstCommit, "facebook_workspace_missing");
  await writeFile(environment, on + limit);
  await assertRefused(firstCommit, "facebook_limit_missing_in_release");

  // Off in the file, but still carried by the running process.
  await writeFile(environment, "FANMIND_SUPPORT_CENTRE_ENABLED=true\n");
  const originalState = await readFile(pm2State, "utf8");
  const carried = JSON.parse(originalState);
  carried.processes[0].pm2_env.FANMIND_FACEBOOK_ENABLED = "true";
  await writeFile(pm2State, JSON.stringify(carried));
  await assertRefused(firstCommit, "facebook_workspace_missing");
  await writeFile(pm2State, originalState);

  await writeFile(environment, on + limit);
  const limited = await commitRelease(seed, {
    "src/lib/channelAvailability.mjs": "export function isFacebookWorkspaceAllowed(",
    "src/lib/metaWebhook.ts": "isFacebookDataAccessAllowed(process.env, ",
    "src/app/channels/facebookWebhookActions.ts": "isFacebookDataAccessAllowed(process.env, ",
  }, "facebook limit");
  const passed = deploy(limited);
  assert.equal(passed.status, 0, passed.stdout + passed.stderr);
  assert.notEqual(await readlink(currentLink), oldRelease);
}));

test("replying on blocks a release without one workspace or without the limit", async (t) => withIsolatedReleaseHarness(t, async ({ seed, source, currentLink, pm2Actions, deployScript, oldRelease, baseEnv, firstCommit }) => {
  const environment = join(source, ".env.production");
  const deploy = (commit) => spawnSync("bash", [deployScript, commit], { env: baseEnv, encoding: "utf8" });
  const assertRefused = async (commit, code) => {
    const result = deploy(commit);
    assert.notEqual(result.status, 0);
    assert.ok(result.stderr.includes(`[fanmind-release] ERROR: META_REPLY_LIMIT_GATE=${code}\n`), result.stderr);
    assert.ok(!(result.stdout + result.stderr).includes(gateWorkspace));
    assert.equal(await readlink(currentLink), oldRelease);
    assert.doesNotMatch(await readFile(pm2Actions, "utf8"), switching);
  };
  const on = "FANMIND_SUPPORT_CENTRE_ENABLED=true\nFANMIND_META_REPLY_ENABLED=true\n";
  await writeFile(environment, on);
  await assertRefused(firstCommit, "meta_reply_workspace_missing");
  await writeFile(environment, `${on}FANMIND_META_REPLY_WORKSPACE_ID=${gateWorkspace}\n`);
  await assertRefused(firstCommit, "meta_reply_limit_missing_in_release");
  const limited = await commitRelease(seed, {
    "src/lib/metaReplyPolicy.mjs": "FANMIND_META_REPLY_REVIEW_WORKSPACE_ID",
    "src/lib/channelAvailability.mjs": "export function isFacebookWorkspaceAllowed(",
  }, "reply limit");
  const passed = deploy(limited);
  assert.equal(passed.status, 0, passed.stdout + passed.stderr);
}));

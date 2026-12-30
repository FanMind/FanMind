import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { observeProductionBase, sourcePlan, providerReviewSummary, verifySource, discoverStaging, collectEvidence, stagingRun, evaluateTimeline, BUDGET_SECONDS } from "../scripts/operations/monthly-release-package.mjs";
import { completeChecks, REQUIRED_MAIN_CHECKS, REQUIRED_PR_CHECKS } from "../scripts/operations/production-release-preflight.mjs";

const candidate = "b".repeat(40), head = "c".repeat(40);
const repo = { full_name: "FanMind/FanMind" };
const run = (id, path, start = "2026-11-14T11:00:00Z", end = "2026-11-14T11:02:00Z") => ({ id, path, repository: repo, head_sha: candidate, head_branch: "main", run_attempt: 1, event: "workflow_dispatch", status: "completed", conclusion: "success", run_started_at: start, updated_at: end });
const checks = names => ({ total_count: names.length, check_runs: names.map((name, i) => ({ id: i + 1, name, status: "completed", conclusion: "success", app: { slug: "github-actions" } })) });
function responses() {
  return {
    "branches/main": { protected: true, commit: { sha: candidate } },
    [`commits/${candidate}/check-runs?per_page=100&page=1`]: checks(REQUIRED_MAIN_CHECKS),
    [`commits/${head}/check-runs?per_page=100&page=1`]: checks(REQUIRED_PR_CHECKS),
    [`commits/${candidate}/pulls?per_page=100`]: [{ merge_commit_sha: candidate, merged_at: "2026-11-14T10:00:00Z", base: { ref: "main" }, head: { sha: head, repo } }],
    "actions/runs/1": run(1, ".github/workflows/deploy-staging.yml"),
    "actions/runs/2": run(2, ".github/workflows/browser-e2e-staging.yml", "2026-11-14T11:03:00Z", "2026-11-14T11:04:00Z"),
    "actions/runs/1/attempts/1/jobs?per_page=100": { total_count: 1, jobs: [{ name: "Deploy exact reviewed commit to isolated staging", status: "completed", conclusion: "success" }] },
    "actions/runs/2/attempts/1/jobs?per_page=100": { total_count: 1, jobs: [{ name: "Synthetic login and contact read-only flow", status: "completed", conclusion: "success" }] },
  };
}

test("actual Git/CLI preparation, tamper rejection, abort and repeat preparation", async t => {
  const root = mkdtempSync(join(tmpdir(), "fanmind-monthly-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  git("init", "-q"); git("config", "user.email", "synthetic@example.com"); git("config", "user.name", "Synthetic fixture");
  writeFileSync(join(root, "package.json"), "{}\n"); git("add", "."); git("commit", "-qm", "base");
  const base = git("rev-parse", "HEAD");
  mkdirSync(join(root, "supabase", "controlled"), { recursive: true });
  writeFileSync(join(root, "supabase", "controlled", "fixture.sql"), "select 1;\n");
  mkdirSync(join(root, "docs"));
  writeFileSync(join(root, "docs", "guide.md"), "source-only\n");
  mkdirSync(join(root, "e2e")); writeFileSync(join(root, "e2e", "fixture.spec.ts"), "test-only\n");
  mkdirSync(join(root, "src", "lib"), { recursive: true });
  writeFileSync(join(root, "src", "lib", "support.test.mjs"), "test-only\n");
  writeFileSync(join(root, "src", "lib", "support.mjs"), "actual runtime\n");
  writeFileSync(join(root, "feature.txt"), "synthetic source\n"); git("add", "."); git("commit", "-qm", "candidate");
  const sha = git("rev-parse", "HEAD");
  const manifest = sourcePlan(root, base, sha);
  assert.equal(manifest.sql.length, 1); assert.equal(manifest.sql[0].decision, "SEPARATE_CONTROLLED_REVIEW_REQUIRED");
  assert.equal(verifySource(root, manifest), true);
  const changed = structuredClone(manifest); changed.sql[0].sha256 = "0".repeat(64);
  assert.throws(() => verifySource(root, changed));
  assert.throws(() => sourcePlan(root, sha, base));
  assert.throws(() => sourcePlan(root, "main", sha));
  const cli = resolve("scripts/operations/monthly-release-package.mjs");
  const invoke = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8" });
  const output = join(root, "package.json.release");
  const interrupted = invoke("plan", base, "0".repeat(40), output);
  assert.equal(interrupted.status, 1);
  assert.equal(invoke("plan", base, sha, output).status, 0);
  const frozen = readFileSync(output, "utf8");
  assert.equal(invoke("plan", base, sha, output).status, 1);
  assert.equal(readFileSync(output, "utf8"), frozen);
  assert.equal(invoke("verify", output).status, 0);
  rmSync(output);
  assert.equal(invoke("plan", base, sha, output).status, 0);
  assert.equal(readFileSync(output, "utf8"), frozen);
  assert.equal(git("rev-parse", "HEAD"), sha);

  // Use the same admission entry point and artifact bytes as the preparation workflow.
  const generator = resolve("scripts/operations/monthly-release-admission.mjs");
  const draftPath = join(root, "draft.json");
  const propose = (...args) => spawnSync(process.execPath, [generator, ...args], { cwd: root, encoding: "utf8" });
  assert.equal(propose("--draft", output, draftPath).status, 1);
  const fixture = responses();
  manifest.evidence = await collectEvidence(candidate, 1, [2], async path => fixture[path]);
  writeFileSync(output, JSON.stringify(manifest, null, 2) + "\n");
  assert.equal(propose("--draft", output, draftPath).status, 1);
  for (const ref of [manifest.evidence.staging, ...manifest.evidence.acceptances]) ref.candidate = sha;
  const bytes = JSON.stringify(manifest, null, 2) + "\n";
  writeFileSync(output, bytes);
  assert.equal(propose("--draft", output, draftPath).status, 0);
  const draft = JSON.parse(readFileSync(draftPath));
  assert.equal(draft.sourcePackageSha256, createHash("sha256").update(bytes).digest("hex"));
  assert.equal(draft.candidate, sha);
  assert.equal(draft.base, base);
  assert.deepEqual(draft.availableStagingRuns, [{ id: 2, attempt: 1, path: ".github/workflows/browser-e2e-staging.yml" }]);
  assert.equal(draft.coverage.find(row => row.path === "feature.txt").kind, null);
  assert.equal(draft.coverage.find(row => row.path === "docs/guide.md").kind, "source_ci");
  assert.equal(draft.coverage.find(row => row.path === "e2e/fixture.spec.ts").kind, "source_ci");
  assert.equal(draft.coverage.find(row => row.path === "src/lib/support.test.mjs").kind, "source_ci");
  assert.equal(draft.coverage.find(row => row.path === "src/lib/support.mjs").kind, null);
  assert.equal(draft.sql[0].controller, null);
  assert.equal(draft.configuration.supportDisabled, null);
  assert.equal(propose("--draft", output, draftPath).status, 1);
  assert.equal(propose(output, draftPath, join(root, "admission")).status, 1);

});

test("GitHub evidence is exact-source, protected-main and subsequent-Staging bound", async () => {
  const payload = responses();
  const result = await collectEvidence(candidate, 1, [2], async path => payload[path]);
  assert.equal(result.staging.elapsedUpperBoundSeconds, 120);
  assert.equal(result.completeFeatureAcceptance, false);
  for (const mutate of [
    p => { p["branches/main"].protected = false; },
    p => { p["branches/main"].commit.sha = head; },
    p => { p["actions/runs/1"].head_sha = head; },
    p => { p["actions/runs/1"].head_branch = "other"; },
    p => { p["actions/runs/2"].head_branch = "other"; },
    p => { p["actions/runs/2"].conclusion = "failure"; },
    p => { p["actions/runs/2"].path = ".github/workflows/deploy-fanmind.yml"; },
    p => { p["actions/runs/2"].run_started_at = "2026-11-14T10:00:00Z"; },
    p => { p[`commits/${candidate}/check-runs?per_page=100&page=1`].total_count = 101; },
    p => { p[`commits/${head}/check-runs?per_page=100&page=1`].check_runs[0].conclusion = "failure"; },
    p => { p[`commits/${candidate}/pulls?per_page=100`] = []; },
    p => { p["actions/runs/1/attempts/1/jobs?per_page=100"].jobs[0].conclusion = "skipped"; },
    p => { p["actions/runs/2/attempts/1/jobs?per_page=100"].jobs[0].conclusion = "skipped"; },
  ]) {
    const broken = responses(); mutate(broken);
    await assert.rejects(collectEvidence(candidate, 1, [2], async path => broken[path]));
  }
  await assert.rejects(collectEvidence(candidate, 1, [], async path => payload[path]));
  await assert.rejects(collectEvidence(candidate, 1, [1], async path => payload[path]));
  assert.throws(() => stagingRun({ ...payload["actions/runs/1"], repository: { full_name: "other/repo" } }, candidate, [".github/workflows/deploy-staging.yml"]));
});

const automaticProof = "Verify automatic Staging deployment completed";
const automaticJob = () => ({ name: automaticProof, status: "completed", conclusion: "success", steps: [
  { name: automaticProof, status: "completed", conclusion: "success" },
] });

test("only an executed automatic Staging deployment and exact postcondition are accepted", async () => {
  const fixture = responses();
  const deployment = fixture["actions/runs/1"];
  Object.assign(deployment, { event: "workflow_run", head_repository: repo, run_attempt: 2 });
  const path = "actions/runs/1/attempts/2/jobs?per_page=100";
  fixture[path] = { total_count: 1, jobs: [automaticJob()] };
  const collect = data => collectEvidence(candidate, 1, [2], async key => data[key]);
  assert.equal((await collect(fixture)).staging.attempt, 2);
  for (const mutate of [
    data => { data["actions/runs/1"].head_repository = { full_name: "Fork/FanMind" }; },
    data => { data["actions/runs/1"].path = ".github/workflows/other.yml"; },
    data => { data["actions/runs/2"].event = "workflow_run"; },
    data => { data[path].jobs[0].name = "Deploy exact reviewed commit to isolated staging"; },
    data => { data[path].jobs[0].conclusion = "skipped"; },
    data => { data[path].jobs[0].steps[0].conclusion = "skipped"; },
    data => { data[path].jobs[0].steps[0].status = "in_progress"; },
    data => { data[path].jobs[0].steps.push(...data[path].jobs[0].steps); },
    data => { data[path].jobs[0].steps = []; },
    data => { delete data[path]; },
  ]) {
    const invalid = structuredClone(fixture);
    mutate(invalid);
    await assert.rejects(collect(invalid));
  }
});

test("explicit Support requires exercise and cleanup; retired ChatAdmin evidence cannot approve FanMind", async () => {
  const cases = [
    ["support-customer-staging-acceptance", "acceptance", ["Test only synthetic customer sessions and prove cleanup"]],
    ["chat-admin-manual-flow-staging", "media", ["Exercise real synthetic media through application paths",
      "Recover only this run and independently prove cleanup"]],
  ];
  cases.push(["chat-admin-manual-flow-staging", "acceptance", [
    "Execute actual UI and API acceptance with guaranteed cleanup",
    "Recover an interrupted exact receipt and independently prove absence",
  ]]);
  for (const [workflow, name, stepNames] of cases) {
    const payload = responses();
    payload["actions/runs/2"].path = `.github/workflows/${workflow}.yml`;
    const steps = stepNames.map(name => ({ name, status: "completed", conclusion: "success" }));
    const job = { name, status: "completed", conclusion: "success", steps };
    payload["actions/runs/2/attempts/1/jobs?per_page=100"] = { total_count: 1, jobs: [job] };
    if (workflow === "chat-admin-manual-flow-staging") {
      await assert.rejects(collectEvidence(candidate, 1, [2], async key => payload[key]));
      continue;
    }
    assert.equal((await collectEvidence(candidate, 1, [2], async key => payload[key])).acceptances[0].id, 2);
    for (const step of steps) {
      step.conclusion = "skipped";
      await assert.rejects(collectEvidence(candidate, 1, [2], async key => payload[key]));
      step.conclusion = "success";
    }
    if (workflow === "support-customer-staging-acceptance") {
      job.name = "Support customer UI-only";
      await assert.rejects(collectEvidence(candidate, 1, [2], async key => payload[key]));
      job.name = name;
    }
    job.steps = [steps[0], ...steps];
    await assert.rejects(collectEvidence(candidate, 1, [2], async key => payload[key]));
  }
});

test("preparation can retry after its own failed run without ignoring unrelated failures", async () => {
  const path = `commits/${candidate}/check-runs?per_page=100&page=1`;
  const failed = { id: 101, name: "prepare", status: "completed", conclusion: "failure",
    app: { slug: "github-actions" }, check_suite: { id: 201 },
    details_url: "https://github.com/FanMind/FanMind/actions/runs/3/job/101" };
  const jobPath = "actions/runs/3/attempts/1/jobs?per_page=100";
  const payload = responses();
  payload[path].check_runs.push(failed, { ...failed, id: 102, check_suite: { id: 202 }, status: "in_progress", conclusion: null });
  payload[path].total_count += 2;
  payload["actions/runs/3"] = { ...run(3, ".github/workflows/monthly-release-prepare.yml"), check_suite_id: 201, conclusion: "failure" };
  payload[jobPath] = { total_count: 1, jobs: [{ id: 101, name: "prepare", status: "completed", conclusion: "failure" }] };

  assert.equal(completeChecks(payload[path], REQUIRED_MAIN_CHECKS, 202), false);
  await assert.rejects(collectEvidence(candidate, 1, [2], async key => payload[key], 202));
  const evidence = await collectEvidence(candidate, 1, [2], async key => payload[key], 202, { preparation: true });
  assert.equal(evidence.sourceChecks, "PASS_AT_PREPARATION_ONLY");
  for (const mutate of [
    fixture => { fixture["actions/runs/3"].path = ".github/workflows/deploy-fanmind.yml"; },
    fixture => { fixture["actions/runs/3"].head_sha = head; },
    fixture => { fixture["actions/runs/3"].check_suite_id = 999; },
    fixture => { fixture[jobPath].jobs[0].id = 999; },
    fixture => { fixture[path].check_runs[0].conclusion = "failure"; },
    fixture => { fixture[path].check_runs.at(-2).details_url = "https://github.com/Other/Repo/actions/runs/3/job/101"; },
  ]) {
    const invalid = structuredClone(payload);
    mutate(invalid);
    await assert.rejects(collectEvidence(candidate, 1, [2], async key => invalid[key], 202, { preparation: true }));
  }
});

test("budget, incomplete and interrupted writes never assert release acceptance", () => {
  const events = Object.entries(BUDGET_SECONDS).map(([phase, elapsedSeconds]) => ({ phase, elapsedSeconds, outcome: "success" }));
  assert.deepEqual(evaluateTimeline(events), { state: "TIMING_ONLY_WITHIN_BUDGET", totalSeconds: 3600, releaseAccepted: false });
  assert.equal(evaluateTimeline(events.slice(0, 2)).state, "INCOMPLETE");
  assert.equal(evaluateTimeline([{ ...events[0], outcome: "failed" }]).state, "STOPPED_BEFORE_WRITE");
  for (const outcome of ["interrupted", "failed", "unknown"]) {
    assert.equal(evaluateTimeline([events[0], { ...events[1], outcome }]).state, "INSPECTION_REQUIRED");
  }
  assert.equal(evaluateTimeline([{ ...events[0], elapsedSeconds: 601 }]).state, "BUDGET_EXCEEDED_NOT_COMPLETE");
  assert.throws(() => evaluateTimeline([{ ...events[0], elapsedSeconds: -1 }]));
  assert.throws(() => evaluateTimeline([events[1]]));
  // Recovery of preparation restarts from the same exact immutable inputs;
  // this function cannot resume an actual migration or attest a live rollback.
  assert.equal(evaluateTimeline(events).releaseAccepted, false);
});

test("discover unambiguous existing Staging evidence and reject incomplete or conflicting inventories", async () => {
  const payload = responses();
  const deployment = { ...payload["actions/runs/1"], head_branch: "main" };
  const acceptance = { ...payload["actions/runs/2"], head_branch: "main" };
  const automatic = { ...deployment, id: 3, event: "workflow_run", head_repository: repo };
  const discover = (rows, partial = false, autoJob = automaticJob()) => discoverStaging(candidate, async path => {
    if (path === "actions/runs/3/attempts/1/jobs?per_page=100") return { total_count: 1, jobs: [autoJob] };
    const query = new URLSearchParams(path.split("?")[1]);
    const event = query.get("event");
    assert.ok(event === "workflow_dispatch" || (event === "workflow_run" && path.startsWith("actions/workflows/deploy-staging.yml/")));
    assert.ok(path.endsWith(`?head_sha=${candidate}&branch=main&event=${event}&per_page=100`));
    const workflow_runs = rows.filter(run => run.event === event && path.startsWith(`actions/workflows/${run.path.split("/").at(-1)}/runs?`));
    return { total_count: workflow_runs.length + Number(partial), workflow_runs };
  });
  assert.deepEqual(await discover([deployment, acceptance]), { deploymentId: 1, acceptanceIds: [2] });
  assert.deepEqual(await discover([automatic, acceptance]), { deploymentId: 3, acceptanceIds: [2] });
  const deferred = { ...automaticJob(), conclusion: "skipped" };
  assert.deepEqual(await discover([deployment, automatic, acceptance], false, deferred), { deploymentId: 1, acceptanceIds: [2] });
  await assert.rejects(discover([automatic, acceptance], false, deferred));
  for (const rows of [
    [deployment], [acceptance], [deployment, deployment, acceptance],
    [deployment, automatic, acceptance],
    [deployment, acceptance, { ...acceptance, id: 3 }],
    [deployment, { ...acceptance, run_started_at: null }],
    [deployment, { ...acceptance, conclusion: "failure" }],
    [deployment, { ...acceptance, head_sha: head }],
    [deployment, { ...acceptance, run_started_at: deployment.run_started_at }],
  ]) await assert.rejects(discover(rows));
  await assert.rejects(discover([deployment, acceptance], true));
});

test("provider review uses canonical changed paths including deletions without granting or disclosing data", () => {
  const changes = [
    { status: "D", path: "src/app/api/stripe/webhook/route.ts" },
    { status: "A", path: "src/lib/stripeClient.ts" },
    { status: "M", path: "src/app/api/webhooks/meta/route.ts" },
    { status: "M", path: "src/lib/socialProviderPolicy.mjs" },
    { status: "M", path: "src/app/api/webhooks/whatsapp/route.ts" },
    { status: "M", path: "src/lib/telegramWebhook.ts" },
    { status: "M", path: "src/lib/stagingEmailProviderAcceptancePolicy.mjs" },
    { status: "M", path: "shared/unclassified-sensitive-name" },
  ];
  const summary = providerReviewSummary({ base: head, candidate, changes });
  assert.match(summary, /Stripe\*\* \(2 changed paths\)/u);
  for (const label of ["Facebook / Instagram", "TikTok / X", "WhatsApp", "Telegram", "Staging email"]) {
    assert.ok(summary.includes(label));
  }
  for (const [, contract] of summary.matchAll(/blob\/[a-f0-9]{40}\/(docs\/[^)]+)\)/gu)) {
    assert.ok(readFileSync(contract, "utf8").length > 0);
  }
  assert.doesNotMatch(summary, /unclassified-sensitive-name|PASS/u);
  assert.match(providerReviewSummary({ base: head, candidate, changes: changes.slice(-1) }), /No direct provider matches/u);
});

test("public Production base observation is fresh, scoped, size-limited and credential-free", async () => {
  const now = Date.UTC(2026, 10, 25, 12);
  const version = { application: "fanmind", runtimeEnvironment: "production", releaseCommit: candidate,
    checkedAt: new Date(now).toISOString() };
  const observe = (data, status = 200, contentType = "application/json") =>
    observeProductionBase(async (url, options) => {
      assert.equal(url, "https://fanmind.ch/api/version");
      assert.equal(options.method, "GET");
      assert.equal(options.redirect, "error");
      assert.equal(options.credentials, "omit");
      assert.equal(options.cache, "no-store");
      assert.deepEqual(options.headers, { Accept: "application/json" });
      assert.ok(options.signal instanceof AbortSignal);
      return new Response(typeof data === "string" ? data : JSON.stringify(data), {
        status, headers: { "content-type": contentType },
      });
    }, () => now);
  assert.equal(await observe(version), candidate);
  for (const modifications of [
    { application: "other" }, { runtimeEnvironment: "staging" }, { releaseCommit: "main" },
    { releaseCommit: [candidate] }, { checkedAt: null },
    { checkedAt: new Date(now - 120001).toISOString() }, { checkedAt: new Date(now + 30001).toISOString() },
  ]) await assert.rejects(observe({ ...version, ...modifications }));
  await assert.rejects(observe(version, 302));
  await assert.rejects(observe(version, 200, "text/html"));
  await assert.rejects(observe(" ".repeat(4096) + JSON.stringify(version)));
});

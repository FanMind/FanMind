import assert from 'node:assert/strict';
import test from 'node:test';
import { checkReleaseRange, exactStagingMain, verifyStagingSource } from '../scripts/operations/staging-auto-release.mjs';
import { REQUIRED_MAIN_CHECKS, REQUIRED_PR_CHECKS } from '../scripts/operations/production-release-preflight.mjs';

const candidate = 'a'.repeat(40);
const head = 'b'.repeat(40);
const tree = 'c'.repeat(40);
const repository = { full_name: 'FanMind/FanMind' };
const branch = { protected: true, commit: { sha: candidate } };
const completedRun = {
  id: 1, path: '.github/workflows/browser-e2e.yml', event: 'push', head_branch: 'main',
  head_sha: candidate, conclusion: 'success', repository, head_repository: repository, run_attempt: 1,
};
const deployRun = {
  id: 2, path: '.github/workflows/deploy-staging.yml', event: 'workflow_run',
  head_sha: candidate, check_suite_id: 3,
};
const checks = REQUIRED_PR_CHECKS.map((name, index) => ({
  id: index + 10, name, status: 'completed', conclusion: 'success', app: { slug: 'github-actions', id: 15368 },
}));
checks.push({id: 100, name: 'CodeQL', status: 'completed', conclusion: 'success', app: {slug: 'github-code-scanning', id: 57789}});
const browserJobs = REQUIRED_MAIN_CHECKS.slice(-2).map(name => ({
  name, status: 'completed', conclusion: 'success',
}));
const fixtures = {
  'actions/runs/1': completedRun,
  'actions/runs/2': deployRun,
  'branches/main': branch,
  'rules/branches/main': [{type: 'required_status_checks', parameters: {
    required_status_checks: checks.map(check => ({context: check.name, integration_id: check.app.id})),
  }}],
  [`commits/${candidate}/pulls?per_page=100`]: [{
    merge_commit_sha: candidate, merged_at: '2026-01-01', base: { ref: 'main' }, head: { sha: head, repo: repository },
  }],
  [`git/commits/${candidate}`]: { tree: { sha: tree } },
  [`git/commits/${head}`]: { tree: { sha: tree } },
  [`commits/${head}/check-runs?per_page=100&page=1`]: { check_runs: checks, total_count: checks.length },
  'actions/runs/1/attempts/1/jobs?per_page=100': { jobs: browserJobs, total_count: browserJobs.length },
};
const evidence = { candidate, completedRunId: 1, deployRunId: 2 };

test('automatic source seal reuses one byte-identical protected PR and exact Main Browser E2E', async () => {
  const calls = [];
  await verifyStagingSource(evidence, async path => {
    calls.push(path);
    assert.ok(Object.hasOwn(fixtures, path), path);
    return fixtures[path];
  });
  assert.equal(calls.filter(path => path === 'branches/main').length, 2);
  assert.equal(calls.at(-1), 'branches/main');
  assert.equal(exactStagingMain({ ...branch, protected: false }, candidate), false);
});

test('automatic source seal blocks stale, foreign, modified, missing and incomplete evidence', async () => {
  const negatives = [
    ['actions/runs/1', { ...completedRun, event: 'pull_request' }],
    ['actions/runs/1', { ...completedRun, head_repository: { full_name: 'other/fork' } }],
    ['actions/runs/1', { ...completedRun, conclusion: 'failure' }],
    ['rules/branches/main', []],
    [`commits/${head}/check-runs?per_page=100&page=1`, { check_runs: checks.slice(0,-1), total_count: checks.length - 1 }],
    ['actions/runs/2', { ...deployRun, head_sha: head }],
    [`commits/${candidate}/pulls?per_page=100`, []],
    [`git/commits/${head}`, { tree: { sha: head } }],
    [`commits/${head}/check-runs?per_page=100&page=1`, { check_runs: checks.slice(1), total_count: checks.length - 1 }],
    ['actions/runs/1/attempts/1/jobs?per_page=100', { jobs: browserJobs.slice(1), total_count: browserJobs.length }],
  ];
  for (const [invalidPath, value] of negatives) {
    await assert.rejects(verifyStagingSource(evidence, async path => path === invalidPath ? value : fixtures[path]), { message: 'automatic_staging_blocked' });
  }
  let reads = 0;
  await assert.rejects(verifyStagingSource(evidence, async path =>
    path === 'branches/main' && ++reads === 2 ? { ...branch, commit: { sha: head } } : fixtures[path]));
});

test('automatic Staging range sees additions and deletions and excludes protected changes', () => {
  const calls = [];
  const modify = ':100644 100644 aaaaaaa bbbbbbb M\0';
  checkReleaseRange(candidate, head, (...args) => {
    calls.push(args);
    return args[0] === 'diff' ? modify + 'src/app/globals.css\0:100644 000000 aaaaaaa 0000000 D\0public/stale.png\0' : '';
  });
  assert.deepEqual(calls, [
    ['merge-base', '--is-ancestor', head, candidate],
    ['diff', '--raw', '--no-renames', '-z', head, candidate],
  ]);
  assert.throws(() => checkReleaseRange(candidate, head, () => { throw new Error('not an ancestor'); }), /not an ancestor/);
  for (const path of ['supabase/migrations/a.sql', 'src/app/api/jobs/route.ts', 'src/lib/billing.ts',
    'src/app/settings/actions.ts', 'src/app/plans/page.tsx', 'src/components/preview.tsx',
    'scripts/operations/a.mjs', 'infra/service', 'package-lock.json', '.github/workflows/x.yml', '']) {
    assert.throws(() => checkReleaseRange(candidate, head, command => command === 'diff' ? modify + path + '\0' : ''));
  }
  assert.throws(() => checkReleaseRange(candidate, head, command => command === 'diff'
    ? ':100644 120000 aaaaaaa bbbbbbb T\0src/app/globals.css\0' : ''));
});

import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { completeChecks, readCompleteCheckRuns, REQUIRED_PR_CHECKS } from './production-release-preflight.mjs';
import { probeStagingRelease, stableStagingRelease } from './staging-release-recovery.mjs';
import { readOperatorSessionState } from './staging-reviewed-source-policy.mjs';
import { assertPrivatePortalBackupOrder } from './staging-support-media-runtime.mjs';

const REPO = 'FanMind/FanMind';
const BROWSER_CI = '.github/workflows/browser-e2e.yml';
const DEPLOY = '.github/workflows/deploy-staging.yml';
const ONE_SHOT_BACKUP_RELEASE = 'c3746dc9554e428e2229319258b1858266d6b982';
const SHA = /^[a-f0-9]{40}$/u;
const requireValue = condition => { if (!condition) throw new Error('automatic_staging_blocked'); };

function isOrdinaryWebChange(path) {
  return /^src\/(?:app|components)\/.+\.css$/u.test(path)
    || /^public\/.+\.(?:avif|gif|ico|jpe?g|png|webp|woff2?)$/u.test(path)
    || /^(?:docs|project-memory|tests)\//u.test(path);
}

export function exactStagingMain(branch, candidate) {
  return SHA.test(candidate ?? '') && branch?.protected === true && branch.commit?.sha === candidate;
}

export async function verifyStagingSource({ candidate, completedRunId, deployRunId }, get) {
  requireValue(SHA.test(candidate ?? '') && Number.isSafeInteger(completedRunId) && completedRunId > 0
    && Number.isSafeInteger(deployRunId) && deployRunId > 0);
  const [runner, ownRun, branch, prs, mergedCommit, rules] = await Promise.all([
    get(`actions/runs/${completedRunId}`), get(`actions/runs/${deployRunId}`),
    get('branches/main'), get(`commits/${candidate}/pulls?per_page=100`), get(`git/commits/${candidate}`),
    get('rules/branches/main'),
  ]);
  requireValue(exactStagingMain(branch, candidate)
    && runner.id === completedRunId && runner.path === BROWSER_CI && runner.event === 'push'
    && runner.head_branch === 'main' && runner.head_sha === candidate && runner.conclusion === 'success'
    && runner.repository?.full_name === REPO && runner.head_repository?.full_name === REPO
    && ownRun.id === deployRunId && ownRun.path === DEPLOY && ownRun.event === 'workflow_run'
    && ownRun.head_sha === candidate && Number.isSafeInteger(ownRun.check_suite_id));
  const mergedPr = prs.find(pr => pr.merge_commit_sha === candidate && !!pr.merged_at && pr.base?.ref === 'main'
    && pr.head?.repo?.full_name === REPO);
  const head = mergedPr?.head?.sha;
  requireValue(SHA.test(head ?? ''));
  const [headCommit, checks] = await Promise.all([
    get(`git/commits/${head}`), readCompleteCheckRuns(get, head),
  ]);
  requireValue(SHA.test(mergedCommit.tree?.sha ?? '') && headCommit.tree?.sha === mergedCommit.tree.sha
    && completeChecks(checks, REQUIRED_PR_CHECKS));
  const required = rules.filter(rule => rule.type === 'required_status_checks')
    .flatMap(rule => rule.parameters?.required_status_checks ?? []);
  requireValue(REQUIRED_PR_CHECKS.every(name => required.some(rule => rule.context === name && rule.integration_id === 15368))
    && required.some(rule => rule.context === 'CodeQL' && rule.integration_id === 57789)
    && required.every(rule => checks.check_runs.filter(check => check.name === rule.context && check.app?.id === rule.integration_id)
      .sort((a, b) => b.id - a.id)[0]?.conclusion === 'success'));
  // Browser E2E is the exact Main trigger. Reuse its successful jobs and the
  // byte-identical protected PR evidence instead of waiting for duplicate runs
  // of path-filtered Main jobs.
  const jobs = await get(`actions/runs/${completedRunId}/attempts/${runner.run_attempt}/jobs?per_page=100`);
  requireValue(jobs.jobs?.length === jobs.total_count && jobs.total_count <= 100
    && ['Public no-write flows on desktop and mobile Chromium', 'Synthetic regular-user core flow on local providers']
      .every(name => jobs.jobs.some(job => job.name === name && job.status === 'completed' && job.conclusion === 'success')));
  requireValue(exactStagingMain(await get('branches/main'), candidate));
}

function failOutsideOrdinaryRange() { throw new Error('protected_staging_range'); }

export function checkReleaseRange(candidate, previous, git = (...args) => execFileSync('git', args, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
})) {
  requireValue(SHA.test(candidate ?? '') && SHA.test(previous ?? '') && candidate !== previous);
  git('merge-base', '--is-ancestor', previous, candidate);
  const entries = git('diff', '--raw', '--no-renames', '-z', previous, candidate).split('\0');
  const terminator = entries.pop();
  requireValue(terminator === '' && entries.length % 2 === 0);
  if (!entries.length) failOutsideOrdinaryRange();
  for (let index = 0; index < entries.length; index += 2) {
    const [, before, after, change] = entries[index].match(/^:(000000|100644) (000000|100644) [a-f0-9]+ [a-f0-9]+ ([AMD])$/u) ?? [];
    if (!(((change === 'A' && before === '000000' && after === '100644')
      || (change === 'D' && before === '100644' && after === '000000')
      || (change === 'M' && before === '100644' && after === '100644'))
      && isOrdinaryWebChange(entries[index + 1]))) failOutsideOrdinaryRange();
  }
}

function get(path) {
  const token = process.env.GH_TOKEN;
  return fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    redirect: 'error', signal: AbortSignal.timeout(15000), headers: {
      Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  }).then(response => { requireValue(response.ok); return response.json(); });
}

async function main(mode, candidate, previous) {
  if (mode === '--seal') {
    await verifyStagingSource({candidate, completedRunId: Number(previous), deployRunId: Number(process.env.GITHUB_RUN_ID)}, get);
    appendFileSync(process.env.GITHUB_OUTPUT, `candidate=${candidate}\n`);
    return;
  }
  if (mode === '--preserve-metadata') {
    requireValue(stableStagingRelease(readFileSync(candidate, 'utf8')) ===
      stableStagingRelease(readFileSync(previous, 'utf8')));
    return;
  }
  requireValue(exactStagingMain(await get('branches/main'), candidate));
  if (mode === '--already-current') return probeStagingRelease(candidate);
  if (mode === '--current') return;
  requireValue(mode === '--review-range');
  const release = readFileSync('/var/www/fanmind-staging/.release.env', 'utf8');
  requireValue(['true', 'false'].includes(readOperatorSessionState(release)));
  try {
    checkReleaseRange(candidate, previous);
  } catch (error) {
    if (error.message !== 'protected_staging_range') throw error;
    console.log('PROTECTED_CHANGE');
    return;
  }
  if (previous === ONE_SHOT_BACKUP_RELEASE) {
    try { assertPrivatePortalBackupOrder(); }
    catch {
      console.log('MANDATORY_BACKUP_PENDING');
      return;
    }
  }
  console.log('ORDINARY_WEB');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(...process.argv.slice(2)).catch(() => {
    console.error('AUTOMATIC_STAGING=BLOCKED');
    process.exitCode = 1;
  });
}

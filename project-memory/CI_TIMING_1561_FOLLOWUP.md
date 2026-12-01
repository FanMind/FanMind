# FanMind Lean Reform follow-up, 1 December 2026

Baseline: protected main `7c046c0d809eb5ddfadc42a6f731b035b5a81e8e`. Reuses the completed dispatch pilot from #1560 and #1559, the measured PR CI change in #1561, and the execution policy in #1562.

## Current controls and operating steps

| Area | Effective controls and evidence | Disposition |
| --- | --- | --- |
| GitHub merge | Live main ruleset 24945113 requires an up-to-date branch, 12 named checks with their integration identities, and resolved review threads. It requires zero approving reviews. | Keep every context and review-thread rule. Routine same-scope work uses the existing PR path. |
| Workflow inventory | The baseline tree contains 114 workflows and 160 jobs. All 114 paths appear in the GitHub workflow registry. The registry also returns 183 historical paths absent from this tree. The 300 latest Actions runs covered 33 paths across pull requests, push, schedule, dispatch and other events. The sample measures recent activity, not authorization or retirement. | Review triggers, job dependencies and environment bindings from the current tree. Retire a historical definition only when its consumers and retained receipts have been checked. |
| Automatic CI | 13 definitions handle pull requests and another handles pull-request-target branch maintenance. Eight definitions handle push events, nine have schedules. PR CI already omits duplicate branch-push CI. God Mode reuses the Project Memory validators on PRs. Landing language retains full manual coverage and its exact-base documentation shortcut. | Keep required main-push evidence for production admission. The browser builds exercise different public and fixture settings. Keep the existing separate evidence and verify any future artifact reuse against build inputs and trusted source provenance. |
| Independent jobs | 26 baseline workflows declare job dependencies. Native PostgreSQL dominated the recent required PR critical path. The old backup job serialized four steps. The first Workspace test consumed three cluster roles left by the backup roundtrip. Its other fixtures are local to the Workspace suites. Creator and provider tests use the same test cluster and can race on cluster-global roles if made concurrent there. | Run Workspace ACL, capacity and monthly rehearsal on a separate runner and cluster. Initialize the same three synthetic roles explicitly before the Workspace ACL tests. Run the two Creator test groups on separate clusters in the existing job, then wait for both. Keep each group's internal order. |
| Protected operations | 93 baseline workflows reference an environment. 90 definitions are dispatch-only. Protected staging and production controllers include target/commit admission, isolated host routing, observation or approval boundaries, and dependent write/postflight steps. Recovery environments have configured required reviewers. The production environment has a branch policy and Production deployment also enforces exact Owner identity and commit in source. | Preserve mutation admission, backup/recovery conditions, auth/privacy validations, and ordered preflight/write/rollback/postflight. No protected workflow is dispatched for this change. |
| Release evidence | Production preflight requires exact protected main and the merged PR source checks, plus rejects unexpected failed/pending checks, with one provenance-bound Staging diagnostic exception. The separate monthly release PR #1567 is open. | Preserve both kinds of source evidence and the existing exception boundary. Unrelated check failures would need precise workflow provenance, retained mandatory evidence and focused review before broader exclusion. |
| Manual dispatch | #1559 records ten successful, distinct probe orders, with duplicate orders resolving to the same run. Its setup and credential correction were one-time. The branch refresh workflow already handles opted-in PRs. GitHub returned 403 when listing Actions variables from this integration, so the current variable values were not inferred. | Reuse the pilot receipts. The ten-slot scope is exhausted. No new pilot, App credentials, permission change or additional dispatch is needed. |
| Work handoffs | #1562 defines one executor and the protected grants in one repository policy. The workspace agent changes have a separate access blocker. | Use the existing direct assignment, precise grants and durable sources. Keep workspace agents at the current revision until OpenAI Support resolves the access issue. |
| Exoscale | #874 tracks the active Recovery. | This source-only CI work proceeds independently. |

## PostgreSQL measurement

Use GitHub check-run timestamps for the first start to last completion of the 12 required contexts on each PR final head. Report the individual PostgreSQL jobs and their summed elapsed time separately from the required wall-clock path. Both include GitHub runner variability. A single comparison is an observation, not a latency guarantee.

| Reference | Required check window | Long native job |
| --- | ---: | --- |
| #1560 final head | 408 s | 389 s |
| #1561 final head | 269 s | Backup/ACL/capacity/rehearsal, 264 s |
| #1566 final head | 303 s | Creator and provider isolation, 297 s |

#1566's backup job consumed 271 s. Its test steps took 129 s for the two-container backup proof, 19 s for Workspace ACL, 87 s for capacity, and 14 s for rehearsal. Creator's serial test step took 270 s. Sources are [#1561 timing acceptance](https://github.com/FanMind/FanMind/pull/1561#issuecomment-7225779125) and [#1566 check run](https://github.com/FanMind/FanMind/actions/runs/46309770312). Record the measured follow-up on its PR after all exact-head checks finish.

The required PostgreSQL check requires success from all three jobs. Creator reference publication continues to require the entire Creator job's two test groups to succeed. The monthly rehearsal report retains its existing source SHA, run, artifact name and retention. The checkout versions, digest-pinned PostgreSQL image and test commands are retained.


## Browser critical path and completed pilot

Follow-up to #1570. Its final PostgreSQL path took 177 seconds. The required-check window took 332 seconds, with a 225-second Chromium installation in the synthetic browser job. GitHub's log records more than three minutes fetching Ubuntu packages, including retries against the regional Azure mirror. The Playwright browser downloads completed in about eight seconds. Playwright's npm version is already lockfile-pinned and its dependency tarballs use the existing npm cache. An additional browser binary cache would leave the dominant OS-package cost in place and would carry executable files between runs. This follow-up avoids that cache.

Both hosted Browser E2E jobs use the lockfile-resolved headless shell, their default Chromium execution mode. The helper prioritizes the official HTTPS Ubuntu archive already in the runner mirror list when the known configuration is present. It keeps every existing mirror, signature checks and the full Playwright native dependency installation. The public and synthetic browser checks retain both job names, runs on PR and protected main, source builds, all tests and failure artifacts. Production uses the protected-main browser evidence separately from PR evidence. Protected Staging browser runs stay on their existing install and admission path.

The exhausted issue-comment dispatch pilot is the redundant trigger confirmed in this pass. Twenty-one skipped caller runs were observed after the final slot on 27 November, while all ten successful receipts remain available. Retiring the caller and probe removes that event path. It does not claim paid-minute savings for skipped jobs. The existing native PR refresh and read-only Production audit cover regular low-risk work without adding a dispatch identity. The completed probe grant does not cover an operational write or the creation of a new dispatch credential.

Compare the #1570 and follow-up PR final heads by the first start to last finish of the 12 required contexts, and report completed hosted-job durations, summed runner minutes and GitHub's timing API billable totals separately. Publish the exact run evidence in the follow-up PR. Runner and package-mirror variability affects individual comparisons.

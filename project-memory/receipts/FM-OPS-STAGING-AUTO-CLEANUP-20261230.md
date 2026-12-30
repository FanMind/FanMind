# FM-OPS-STAGING-AUTO-CLEANUP-20261230

- Date: 2026-12-30
- Task: FM-OPS-STAGING-AUTO-CLEANUP-20261230
- Risk: R3 source preparation. The Staging deployment gains an automatic destructive step.
- Scope: cleanup before a new recovery copy; free-space limit before any Staging change (max of 5 GiB and three times the runtime); newest `accepted` copy always kept; copies without `runtime` not counted; lines printed at once, `age_days` in `plan`; `apply` bound to `plan_digest`; rounded report sizes, classes for Production backups; report first attempt only.
- Predecessor: PR 1661, merged as 1ca061af666d561f7796ad7264e9d85ad1b9367c.
- Manual host runs before this change, as reported by the coordinating session (not re-read here): report 52794485932, `plan` 52794699212, `apply` 52794918963, report 52795134241. Reported result: 73 copies, 69 GB, disk at 22 percent afterwards.
- Owner decision (relayed by the coordinating session): automatic cleanup under this rule is approved.
- Verification of the first state: product truth, pinned actions, God Mode preflight, supply-chain, suite coverage and deploy-space tests on an LF checkout under Windows. NOT run: Linux tests of cleanup and report, `test:operations`, actionlint; Docker on the PC returned HTTP 500.
- Draft PR 1662. Linux CI on 8aab76cb, as reported by the coordinating session: full run 2408 passed, 0 failed; CodeQL and project-memory-quality failed.
- First rework after review: CodeQL finding and stale next-best-action fixed; 100 MB rounding of all public sizes; process tests for the start part; 89 percent limit including the need; one new measurement after a vanished file; low priority and 600 second limit; re-run of a manual Staging run refused; half removed copies renamed before removal.
- Evidence for the reworked head: the checks of PR 1662.
- Not done: no merge, workflow dispatch or host access.
- Rollback: revert the commits. Removed copies cannot be restored.
- State: DRAFT_PR_1662_IN_REVIEW; not merged, not executed.

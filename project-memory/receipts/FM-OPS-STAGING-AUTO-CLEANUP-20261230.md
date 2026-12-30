# FM-OPS-STAGING-AUTO-CLEANUP-20261230

- Date: 2026-12-30
- Task: FM-OPS-STAGING-AUTO-CLEANUP-20261230
- Risk: R3 source preparation. The Staging deployment gains an automatic destructive step.
- Scope: cleanup before a new recovery copy; free-space limit before any Staging change (max of 5 GiB and three times the runtime); newest `accepted` copy always kept; copies without `runtime` not counted; lines printed at once, `age_days` in `plan`; `apply` bound to `plan_digest`; rounded report sizes, classes for Production backups; report first attempt only.
- Predecessor: PR 1661, merged as 1ca061af666d561f7796ad7264e9d85ad1b9367c.
- Manual host runs before this change, as reported by the coordinating session (not re-read here): report 52794485932, `plan` 52794699212, `apply` 52794918963, report 52795134241. Reported result: 73 copies, 69 GB, disk at 22 percent afterwards.
- Owner decision (relayed by the coordinating session): automatic cleanup under this rule is approved.
- Verification: product truth, pinned actions, God Mode preflight, supply-chain, suite coverage and deploy-space tests on an LF checkout under Windows. NOT run: Linux tests of cleanup and report, `test:operations`, actionlint; Docker on the PC returned HTTP 500.
- Not done: no PR, merge, workflow dispatch or host access.
- Rollback: revert the commits. Removed copies cannot be restored.
- State: SOURCE_PREPARED_NOT_VERIFIED_ON_LINUX.

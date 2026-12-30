# FM-OPS-STAGING-DISK-20261230

- Date: 2026-12-30
- Task: FM-OPS-STAGING-DISK-20261230
- Risk: R3 source preparation. The cleanup `apply` action is destructive on the Staging host.
- Scope: host-independent audit shell test; manual read-only disk report; manual recovery-copy cleanup with `plan` default.
- Cause: a Deploy Staging run failed in `tests/production-readonly-audit.test.mjs` because the real-shell test read the host `df`. The audit script and its 89 percent limit are unchanged.
- Boundaries in code: owner actor, exact `main` commit, typed confirmation per action, `staging` environment, shared deploy concurrency group. Cleanup keeps the two newest finished copies and every `ready`, unreadable, linked or foreign-owned one. No caller runs it automatically.
- Owner decision (relayed by the coordinating session, 2026-12-30): deletion under this rule is approved, and the disk is measured before `apply`. Automatic cleanup is a separate later change and is not part of this branch.
- Verification: local Linux tests and exact-head CI. No workflow was dispatched and nothing ran on a host.
- Rollback: revert the commits. Removed copies cannot be restored.
- State: SOURCE_PREPARED_NOT_EXECUTED.

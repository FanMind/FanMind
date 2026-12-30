# Staging disk space

Staging and Production share one host. The read-only Production audit rejects a
root filesystem above 89 percent. Each protected Staging rollout stores a full
runtime copy under `~/.fanmind-staging-recovery/<run>` of the runner user, and
the rollout itself never removes one.

Both actions below are manual, owner-bound, exact-`main` and run in the
`fanmind-staging-deploy` concurrency group. Their logs are public and contain
only fixed labels, numbers and run identifiers.

## Order

1. Report (read-only).
2. Cleanup `plan` (read-only). Compare the selected copies with the report.
3. Cleanup `apply`, only after the owner has seen the measurement.
4. Report again.

```bash
SHA="$(gh api repos/FanMind/FanMind/commits/main --jq .sha)"
gh workflow run staging-disk-report.yml --repo FanMind/FanMind --ref main \
  -f reviewed_commit="$SHA" -f confirmation=report-staging-disk
gh workflow run staging-recovery-cleanup.yml --repo FanMind/FanMind --ref main \
  -f action=plan -f reviewed_commit="$SHA" -f confirmation=plan-staging-recovery-cleanup
gh workflow run staging-recovery-cleanup.yml --repo FanMind/FanMind --ref main \
  -f action=apply -f reviewed_commit="$SHA" -f confirmation=apply-staging-recovery-cleanup
```

## Reading the report

`bytes=unavailable` means the runner user may not read the folder.
`bytes_at_least=` is a lower bound because parts were unreadable, on another
filesystem or beyond the time limit. Neither means zero.

## What cleanup removes

Only direct copies with a valid private receipt in state `accepted` or
`restored`, except the two newest by run number. It keeps `ready` copies,
copies without a readable receipt, unexpected content, links, foreign owners
and everything outside the store. A removed copy can no longer be restored.
There is no undo.

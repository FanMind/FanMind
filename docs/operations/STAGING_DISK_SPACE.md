# Staging disk space

Staging and Production share one host. The read-only Production audit rejects a
root filesystem above 89 percent. Each protected Staging rollout stores a full
runtime copy under `~/.fanmind-staging-recovery/<run>` of the runner user.

## Automatic part of a Staging deployment

`staging-deploy-space.mjs` runs inside the deploy step at lowest CPU and disk
priority with a limit of 600 seconds. It does two things:

1. A `main` deployment that will create a new copy first removes old finished
   copies with the rule below.
2. Every deployment then needs, on the filesystems of the runner home, the
   Staging runtime and the runner temp folder:
   - at least 5 GiB free and at least three times the size of the current
     runtime (`space_insufficient`), and
   - a usage that, including that need, stays below 89 percent, counted like
     `df` (`space_over_limit`), so that the Production audit does not start to
     fail because of this deployment.
   If this cannot be measured, it stops with `space_unmeasured`. A file that
   vanishes while the runtime is measured causes exactly one new measurement.

A failed cleanup is only a workflow warning. This is intended: the space check
alone decides whether the deployment continues.

The script itself changes nothing on Staging, but it is not the first action of
the step: the `reconcile` call of an automatic deployment runs before it and may
already have restored an interrupted release. A stop by the space check does not
undo that. A deferred or already current deployment runs neither cleanup nor
check.

A manual Staging run cannot be re-run: with `run_attempt` above 1 it is refused
before checkout and the restore step does nothing, because a re-run keeps the
run id and could otherwise apply the copy of the first attempt. Start a new run.
Automatic runs behave as before.

The manual actions below are owner-bound, exact-`main`, first attempt only and
run in the `fanmind-staging-deploy` concurrency group. All logs are public and
contain only fixed labels, numbers, digests and run identifiers.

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
  -f action=apply -f reviewed_commit="$SHA" -f confirmation=apply-staging-recovery-cleanup \
  -f plan_digest=<plan_digest from the last line of the plan>
```

`apply` stops with `plan_changed` and removes nothing if the selection differs
from the reviewed plan.

## Reading the report

All public sizes of the report, the cleanup and the space check are rounded to
100 MB (100,000,000 bytes): free space down, needed or measured size up.
Production backups are only shown as a class. Comparisons use exact values.
`bytes=unavailable` means the runner user may not read the folder.
`bytes_at_least=` is a lower bound because parts were unreadable, on another
filesystem or beyond the time limit. Neither means zero.

## What cleanup removes

Only direct copies with a valid private receipt in state `accepted` or
`restored`. It keeps the two newest complete ones by run number and in addition
the newest `accepted` one. A copy without `runtime` cannot restore anything: it
never counts and is removed. Cleanup keeps `ready` copies, copies without a
readable receipt, unexpected content, links, foreign owners and everything
outside the store. A removed copy can no longer be restored. There is no undo.

Before removing, `runtime` is renamed to `removing`. A half removed copy can
therefore not be restored, never counts as complete and is finished by a later
cleanup.

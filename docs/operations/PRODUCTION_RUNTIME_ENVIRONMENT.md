# Production runtime environment

Workflow **FanMind Production Runtime Environment**
(`production-runtime-environment.yml`) adds the line
`FANMIND_RUNTIME_ENVIRONMENT=production` to `/var/www/fanmind/.env.production`
when the name is missing. No restart, no build, no value or file content in the
log.

## Start

Manual only, on `main`, by the Owner account, environment `production`, same
concurrency group as `Deploy FanMind`.

| Input | Value |
| --- | --- |
| `action` | `inspect`, `apply` or `rollback` |
| `confirmation` | `production-runtime-environment-<action>` |
| `expected_current_release` | `releaseCommit` from `https://fanmind.ch/api/version` |
| `apply_run_id` | `rollback` only: run id of the `apply` run; otherwise empty |

The operations monitor and server error controls rewrite the same file and share
this concurrency group, so they cannot run at the same time. Waiting
runs of this group, including the scheduled Support control, run one after the
other (`queue: max`); none cancels another. GitHub does not guarantee the order.

## Actions

- `inspect`: `PRODUCTION_RUNTIME_STATE=missing|production|conflict`, no write.
- `apply`: appends the line only when the name appears nowhere outside comments.
  A single plain `production` line is green without a change. Any other value or
  form (`export`, duplicate, reference), a link, a NUL byte, an unexpected owner
  (not root or `ubuntu`) or mode (not 0600 or 0640), or an append that would
  change how another line is read, stops without a change. Before the atomic
  replacement it writes `.env.production.runtime-before-<run id>` with the same
  owner, group and mode, and proves afterwards that these and all previous bytes
  are unchanged. Extended ACLs are not carried over.
- `rollback`: restores that copy, only while the file is exactly the copy plus
  the appended line. After any later change it stops; remove the line by hand
  in an approved session then.

The copy contains the same secrets as the original and stays on the host.
Removing it needs a separate Owner approval.

## Effect of the line

The running application already gets the value from PM2, so nothing changes
until a program reads the file:

- Account deletion processor (installed by `Deploy FanMind`): a missing
  `content_sources` table is accepted, so verification can complete. A request
  left in `processing` for this reason can then be resumed.
- Next.js build during deployment: reads the file, so the build now sees the
  same value as the running application.
- Support and Meta controllers, monthly SQL verification and the one-shot
  migration units already set or assume `production`.
- Backup, monitoring, demo cleanup, webhook retention and audit do not read the
  value. The server configuration backup contains the new line.

## Red runs

A red run is a failed check on that `main` commit and blocks `Deploy FanMind`
for it until a later run of this workflow on the same commit is green, or `main`
moves.

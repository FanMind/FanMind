# Production settings check

Workflow **FanMind Production Settings Check** (`production-settings-check.yml`)
reads `/var/www/fanmind/.env.production` and prints one fixed state per listed
name. It never prints a value and changes nothing.

## Start

Manual only, on `main`, by the Owner account, environment `production`.

| Input | Value |
| --- | --- |
| `confirmation` | `run-production-settings-check` |
| `expected_current_release` | `releaseCommit` from `https://fanmind.ch/api/version` |

It shares the concurrency group `fanmind-production-deploy`. If
another Production run is active or waiting, it waits too (`queue: max`, up to
100 waiting runs); none cancels another. GitHub does not guarantee the order.

## Result

`PRODUCTION_SETTING=<name>|<state>`

| Name | States |
| --- | --- |
| `FANMIND_RUNTIME_ENVIRONMENT` | `production`, `other`, `missing`, `duplicate` |
| All switches | `true`, `not_true`, `missing`, `duplicate` |
| `FANMIND_DAILY_TEST_EMAILS` | `set`, `empty`, `missing`, `duplicate` |
| `FANMIND_ENABLE_ISOLATED_RELEASE_DEPLOY` | `true`, `not_true`, `missing`, `duplicate` |

The run is red (`PRODUCTION_SETTINGS_BLOCKING=<name>|<reason>`) when:

- the runtime name is not `production`;
- one of `FANMIND_FACEBOOK_ENABLED`, `FANMIND_INSTAGRAM_ENABLED`,
  `FANMIND_WHATSAPP_ENABLED`, `FANMIND_META_REPLY_ENABLED`,
  `FANMIND_CREATOR_INTELLIGENCE_ENABLED`,
  `FANMIND_PRODUCTION_CAPACITY_CHECKOUT_READY`,
  `FANMIND_ENABLE_REFERRAL_BILLING`, `FANMIND_ENABLE_GROWTH_AGENCY_BILLING` or
  `FANMIND_ENABLE_TELEGRAM_SEND`
  is effectively `true` (also for a `duplicate`; `missing` is fine).
  The one exception: `FANMIND_INSTAGRAM_ENABLED` may be `true` while
  `FANMIND_INSTAGRAM_WORKSPACE_ID` is set exactly once to one workspace ID or
  exactly to `all` (see `META_PRODUCTION_OAUTH.md`). The run then shows
  `PRODUCTION_SETTINGS_INSTAGRAM=one_workspace` or `all_workspaces`. The ID is
  not printed. Without the variable the app admits nobody in Production, and the
  run is red because the switch is on without a stated scope;
- the review settings `FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID` and
  `FANMIND_INSTAGRAM_REVIEW_UNTIL` are set but unusable
  (`review_workspace|invalid`). Every run shows
  `PRODUCTION_SETTING=review_workspace|active`, `expired` or `none`, never the
  ID. An expired entry is not red;
- a listed name uses a `$` reference, in any quoting, which the check does not
  evaluate.

Information only, never red: `FANMIND_STRIPE_BILLING_WRITE_FREEZE`,
`FANMIND_META_CATCHUP_QUEUE_ENABLED`,
`FANMIND_AI_TIER_STRIPE_PERSISTENCE_ENABLED` and
`FANMIND_STRIPE_BILLING_EVENT_LEDGER_ENABLED`.

`PRODUCTION_SETTING_PAYMENT=<name>|<state>` shows the Stripe setup, also never
red and never a value: secret key `live`, `test`, `other`; webhook secret
`set`; package prices `expected` (the live catalog ID) or
`other`; each also `missing` or `unclear` (duplicate or `$` reference).

A `pass` does not prove that payment is closed. New Starter checkouts are
refused in code unless a Stripe test key is configured. That applies only to a
release containing this change; the write freeze (`true`) also closes them.

Only a regular file of at most 1 MiB is read. A symbolic link, device or larger
file ends with `PRODUCTION_SETTINGS_ERROR=file_unreadable`.

Lines are read like the account deletion processor and like Next.js (quotes,
`export`, last assignment). The processor does not understand `export`, so an
exported runtime name counts as `missing`. The isolated deploy state is `true`
only for the plain line that `Deploy FanMind` accepts.

A red run is a failed check on that `main` commit and blocks `Deploy FanMind`
for it until a later run of this check on the same commit is green, or `main`
moves. This is intended.

## What this does not prove

The check reads the file, not the running application. PM2 sets
`FANMIND_RUNTIME_ENVIRONMENT=production` itself, variables already in the
process override the file, a later file change applies only after a restart, and
a `.env.local` or `.env.production.local` in the release would take precedence.

## Rollback

Nothing to undo on the server. Remove the workflow by reverting its commit.

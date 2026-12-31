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

It shares the concurrency group `fanmind-production-deploy`. Do not start it
while another Production run is queued: GitHub keeps only one pending run per
group and cancels the older one.

## Result

`PRODUCTION_SETTING=<name>|<state>`

| Name | States |
| --- | --- |
| `FANMIND_RUNTIME_ENVIRONMENT` | `production`, `other`, `missing`, `duplicate` |
| Channel, reply, Creator and payment switches, write freeze | `true`, `not_true`, `missing`, `duplicate` |
| `FANMIND_DAILY_TEST_EMAILS` | `set`, `empty`, `missing`, `duplicate` |
| `FANMIND_ENABLE_ISOLATED_RELEASE_DEPLOY` | `true`, `not_true`, `missing`, `duplicate` |

The run is red (`PRODUCTION_SETTINGS_BLOCKING=<name>|<reason>`) when:

- the runtime name is not `production`;
- one of `FANMIND_FACEBOOK_ENABLED`, `FANMIND_INSTAGRAM_ENABLED`,
  `FANMIND_WHATSAPP_ENABLED`, `FANMIND_META_REPLY_ENABLED`,
  `FANMIND_CREATOR_INTELLIGENCE_ENABLED`,
  `FANMIND_PRODUCTION_CAPACITY_CHECKOUT_READY`,
  `FANMIND_ENABLE_REFERRAL_BILLING` or `FANMIND_ENABLE_GROWTH_AGENCY_BILLING`
  is effectively `true` (also for a `duplicate`);
- a listed name uses a `$` reference, which the check does not evaluate.

`FANMIND_STRIPE_BILLING_WRITE_FREEZE` is information only. The Starter checkout
has no on-switch of its own; only this freeze (`true`) closes it by setting.

Lines are read like the account deletion processor and like Next.js (quotes,
`export`, last assignment). The processor does not understand `export`, so an
exported runtime name counts as `missing`. The isolated deploy state is `true`
only for the plain line that `Deploy FanMind` accepts.

## What this does not prove

The check reads the file, not the running application. PM2 sets
`FANMIND_RUNTIME_ENVIRONMENT=production` itself, variables already in the
process override the file, a later file change applies only after a restart, and
a `.env.local` or `.env.production.local` in the release would take precedence.

## Rollback

Nothing to undo on the server. Remove the workflow by reverting its commit.

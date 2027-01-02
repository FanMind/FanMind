# Meta Production OAuth – Facebook/Instagram

## Purpose

This runbook binds the existing FanMind Facebook/Instagram Beta connector to the
real central Meta app without exposing credentials. It does **not** authorize
automatic sending, payment, Mobile work or any unrelated Production mutation.

## Current production finding — 2026-09-19

A real Facebook connection attempt from the already accepted Admin-CRM account
reached Meta with example deployment placeholders instead of the real app
configuration. Meta rejected the request with `Ungültige App-ID`. No
`social_connections` row was created.

FanMind must therefore fail closed whenever example values such as
`replace_with_...` or `*.example` remain in the runtime environment.

## Required protected Production values

Keep all real values only in the protected Production environment file/provider
console. Never paste secrets into chat, GitHub issues, PRs, screenshots or logs.

- `FACEBOOK_APP_ID` — real numeric Meta App ID.
- `FACEBOOK_APP_SECRET` — matching server-side Meta App Secret.
- `FACEBOOK_REDIRECT_URI=https://fanmind.ch/api/integrations/facebook/callback`.
- `FANMIND_TOKEN_ENCRYPTION_KEY` — valid 32-byte base64 or 64-hex server-only key.
- `FACEBOOK_WEBHOOK_VERIFY_TOKEN` — required before real webhook verification.
- Instagram uses its dedicated `INSTAGRAM_APP_ID`,
  `INSTAGRAM_APP_SECRET` and
  `INSTAGRAM_REDIRECT_URI=https://fanmind.ch/api/integrations/instagram/callback`.

Legacy `META_*` fallbacks may exist during migration, but Production must never
rely on example placeholders.

## Required Meta Developer configuration

For the exact central FanMind app:

1. Register the exact Facebook OAuth callback
   `https://fanmind.ch/api/integrations/facebook/callback`.
2. Keep the app/account roles and provider permission state explicit.
3. Messenger connection needs FanMind's bounded Messenger scopes.
4. Facebook comments are a **separate** authorization path. They require the
   comment scopes before FanMind may read/import Page comments.
5. Do not enable content-publishing automation. The FanMind connector remains
   human-send only.

## Expected Facebook flow

1. Existing FanMind user opens `/channels`.
2. FanMind shows Facebook server configuration as `bereit` only when the real
   App ID, App Secret, exact callback and token-encryption key are valid.
3. User clicks `Eigene Facebook-Seite verbinden`.
4. Browser goes to Meta/Facebook.
5. User authenticates only at Meta and grants the requested permissions.
6. If multiple Pages are managed, FanMind requires explicit Page selection.
7. Meta callback returns to FanMind.
8. FanMind saves the workspace-bound encrypted Page token.
9. The existing bounded initial Messenger import runs automatically.
10. For comments, the user separately grants the comment permission; FanMind can
    then synchronize comments into the CRM.

## Acceptance

A successful provider login alone is not enough. Acceptance requires:

- return to FanMind;
- connected Page shown in `/channels`;
- server-side token-present indicator;
- expected granted scopes;
- bounded first Messenger import result;
- comment permission plus comment sync result;
- tenant isolation;
- duplicate/idempotency behavior;
- disconnect/reconnect behavior;
- no automatic sending.

If any provider/runtime setting is missing or still a placeholder, FanMind must
stop before external provider navigation and show configuration as incomplete.

## Owner Creator reception rollout — 13 November 2026, Issue1464

Existing Production App: `2214477125984114` (FanMind). Never reuse the standalone
Staging reception app1547928503809961 or child test app1637976007865045.
Observed baseline: Production3af87d509e8ffdfc33b14b47f2983645c4ecd5b3,
Staging88898c6f2a8bcede12bdad73a608b9c1b2f29b22. Creator Channels confirms
invalid/missing App-ID, callback and encryption; zero contacts remain.
Meta already lists the exact Production OAuth callback. App publication is
currently disabled and the business portfolio is marked unverified. This is
not evidence of general customer eligibility or an approved App Review.

The manual `production-meta-runtime.yml` path is Owner actor-, exact reviewed
main-, protected Production-, exact live ancestor-, runner-, origin-, app- and
Supabase-target-bound. It uses the shared `fanmind-production-deploy` lock and
reuses the existing renderer and transactional rollback helper. Staging control
checks remain unchanged. No schema/CRM/connection writes or token copying occur.
Actions: `inspect`, `configure`, `subscribe-webhook`, with
`production-meta-<action>` confirmation and public app ID2214477125984114.

`inspect` emits booleans only. `configure` preserves an existing valid key and
verification token, rejects conflicting aliases/inherited overrides and refuses
to generate a key when dependent encrypted social-connection data exist. The
existing App secret is preferred; only if absent may the protected Production
secret `FANMIND_PRODUCTION_META_APP_SECRET` supply the matching secret. Neither
secret is a workflow input or command-line argument. A mode0600 durable host
snapshot is saved before the atomic env update. PM2 reload retains the existing
release and Support setting; health/version failure invokes rollback.

`subscribe-webhook` separately checks the exact Production Page app subscription
and requests only `messages` (see "Production takes no Facebook comments"). It first requires the nginx log boundary for
`/api/webhooks/meta` (see below) and otherwise calls Meta not at all. Conflicting callbacks/extra Page fields fail
closed. It does not subscribe a Page or enable a local connection. The normal
Creator OAuth flow performs its own explicit Page selection and Page subscription;
verify that separately after user authorization. Never use a Staging Operator
route as Creator acceptance. Request fresh DM/comments only after both are ready.

Affected boundary: FM-CONTRACT-SOCIAL-CRM-001 and
FM-IGATE-SOCIAL-CRM-001 (see authoritative registries for current identity).
Local controller/negative/recovery policy tests and ordinary green CI are source
checks only. Genuine Creator OAuth, automatic arrival, fan mapping, replay and
logout/re-login acceptance remain pending until actually observed on Production.

Meta's Page webhook UI additionally states that unpublished apps receive no real
production data, even from app admins/developers/testers. Therefore the bounded
Owner reception test also requires publication; permission test readiness does
not bypass that requirement. Controller configuration first authenticates the
secret against the pinned app and rejects inherited runtime target conflicts.
Provider subscription changes also save a private durable prechange inventory.


`subscribe-whatsapp-webhook` requests only the `messages` field of
`whatsapp_business_account` for `https://fanmind.ch/api/webhooks/whatsapp`. It
requires configured WhatsApp and the nginx log boundary; see
`docs/integrations/WHATSAPP_CLOUD_INBOUND.md`.

## Instagram token renewal

Instagram Login tokens expire after 60 days. FanMind renews every connected
account whose token runs out within 30 days (Meta requires an age of at least
24 hours). The server process checks this itself five minutes after its start
and then every twelve hours (`src/instrumentation.ts`); no cron, service or
credential is needed. Workspaces without processing entitlement are skipped
before the token is decrypted, also when the entitlement cannot be read. The new
token is saved only if it lasts longer and the connection was not renewed or
reconnected meanwhile. A refusal keeps the old token and is tried again at the
next check. The channel page shows the expiry date and, from 14 days before the
expiry on, a notice with a button to reconnect. Only one
run at a time; after 30 minutes it stops and the next check continues with the
rest. `FANMIND_INSTAGRAM_WORKSPACE_ID` decides which Workspaces are renewed, as
everywhere else. Logs contain counts only. Not yet tested against Meta.

## Instagram for one own workspace first

**Deploy first, then switch on.** The live release must already contain this
limit. `enable-instagram` checks the two enforcing files of the live release and
stops with `instagram_limit_missing_in_release` before any change. **Before
going back to a release without the limit, run `disable-instagram` first:** such
code ignores the workspace ID but obeys `FANMIND_INSTAGRAM_ENABLED=true`, so
Instagram would be open to every workspace. With the deployment gate (PR 1731,
see `ISOLATED_RELEASE_DEPLOY.md`) in the deployed release, a deployment checks
this while Instagram is on. The automatic rollback and target releases older than
the gate are not checked.

`FANMIND_INSTAGRAM_WORKSPACE_ID` limits Instagram to one workspace: login start,
Meta callback, fetch/synchronise (including the internal catch-up worker and the
first import), reply and incoming messages. Other workspaces see the channel as
not available yet. **In Production a missing variable admits nobody**, even with
`FANMIND_INSTAGRAM_ENABLED=true`; the settings check is red in that state. Staging
and development stay open to every workspace without it. Only the explicit value
`all` (exactly so) opens Production to every workspace. Every other unusable
value, also an empty one, `All` or a list, lets nobody pass. Incoming Instagram events for a
switched-off channel or another workspace are answered with 200 and not stored.
Disconnecting stays possible.

### Order on Production

Each step needs its own Owner approval. Controller actions run with the
confirmation `production-meta-<action>`. Stop at the first step that fails.

| Step | Do | Way back |
| --- | --- | --- |
| 1 | Deploy the release that contains the limit. | Return to the earlier release. Once step 7 ran, only after `disable-instagram`. |
| 2 | `inspect`. Every value of `PRODUCTION_META_READINESS` must be `true`. | Nothing changes. |
| 3 | Only with gaps: `configure`, then `inspect` again. | A failed health check restores the file by itself. Afterwards no action undoes it; the snapshot `.env.production.meta-before-<run>` stays on the host and restoring it is a manual Production change. Never replace the encryption key once tokens are stored. |
| 4 | `configure-instagram-login`. | `remove-instagram-login`. |
| 5 | Webhook log boundary (next section): `inspect`, `apply`, `inspect`. | `rollback` with the `ROLLBACK_BACKUP_RUN` value of `apply`. |
| 6 | Set `FANMIND_PRODUCTION_INSTAGRAM_WORKSPACE_ID` to the own workspace ID. | Remove the variable. |
| 7 | `enable-instagram`. | `disable-instagram`. |
| 8 | `subscribe-instagram-webhook`. | No action removes it. After `disable-instagram` its events are not stored. Removing it in the Meta console is a separate approval; the earlier state is in `.env.production.meta-subscription-before-<run>` on the host. |
| 9 | `inspect`: all values of `PRODUCTION_INSTAGRAM_LOGIN_READINESS` and `PRODUCTION_INSTAGRAM_CHANNEL` are `true`. | Nothing changes. |
| 10 | Make sure the Instagram account is connected in this one workspace only. | Nothing changes. |
| 11 | Connect the account on the Channels page of the own workspace. | Disconnect there. |
| 12 | Send a test message from another Instagram account and check that it arrives. | Delete the test contact in FanMind. |

What the actions require:

- `configure` writes the `FACEBOOK_*` values and, only if no encrypted token is
  stored yet, `FANMIND_TOKEN_ENCRYPTION_KEY`. It needs the matching app secret
  and `SUPABASE_SERVICE_ROLE_KEY` on the host; it never sets the latter.
- `configure-instagram-login` needs a valid `FANMIND_TOKEN_ENCRYPTION_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, the variable
  `FANMIND_PRODUCTION_INSTAGRAM_APP_ID` and the secret
  `FANMIND_PRODUCTION_INSTAGRAM_APP_SECRET`. It never replaces other stored
  Instagram values.
- `enable-instagram` needs `FANMIND_TOKEN_ENCRYPTION_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, the complete Instagram login of step 4, the
  workspace variable and a live release with the limit. It writes
  `FANMIND_INSTAGRAM_ENABLED=true` and the workspace limit and never replaces
  another stored workspace ID. It does not check the log boundary.
- `subscribe-instagram-webhook` needs `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`,
  `FACEBOOK_REDIRECT_URI`, `FACEBOOK_WEBHOOK_VERIFY_TOKEN`,
  `FANMIND_TOKEN_ENCRYPTION_KEY`, the complete Instagram login and the log
  boundary. It stops before any request to Meta unless every HTTPS server block
  of `fanmind.ch` keeps `/api/webhooks/meta` out of the nginx logs. It asks for
  `messages` only. An existing `comments` field is accepted while `messages` is
  active and is never added, removed or overwritten.

`inspect` does not report `SUPABASE_SERVICE_ROLE_KEY`; a missing key stops the
action with `service_key_missing`.

**Step 5:** if the boundary workflow reports
`OLD_VERIFY_TOKEN_LOG_LINES_PRESENT=yes`, stop before step 6. The verify token
is in old logs; replacing it changes Production credentials and needs the
Owner's approval. No controller action replaces it.

**Step 10:** FanMind refuses to connect an account that is still connected in
another workspace. Disconnect it there first.

**Step 12:** while the Meta app is unpublished, Meta may deliver nothing (see the
owner reception rollout above).

**Replying through FanMind stays off.** These steps only receive messages.
Replying needs its own SQL file
(`supabase/controlled/20261231130000_meta_reply_send_requests.sql`) and
`FANMIND_META_REPLY_ENABLED=true`, see `docs/integrations/META_REPLY.md`.

`disable-instagram` removes both values: Instagram is off again on Production.
Login settings, stored connections and the Meta subscription stay; later
incoming events are not stored and existing connections are no longer
synchronised, neither by hand nor by the worker (the sync button is greyed out).
Disconnecting stays possible.
Queued catch-up jobs are then retried and end after their attempts. `inspect` reports
`PRODUCTION_INSTAGRAM_CHANNEL` as booleans.

Comments are not subscribed on Production, so they do not arrive on their own. The
channel page offers no Instagram comment approval there.

### Opening Instagram for every customer

Not open today. Opening needs all of these first:

- Meta has granted advanced access for the Instagram permissions in use, and the
  app is published;
- the data processing agreement covers Instagram messages;
- the privacy text describes the Instagram processing;
- the unique index `social_connections_active_external_account_unique_idx`
  exists in the Production database (migration
  `20260803120000_meta_content_intelligence_foundation.sql`), so one account can
  be connected in one workspace only; checking it is a read-only query with its
  own approval;
- the Owner's explicit yes.

Steps, each with its own Owner approval and the confirmation
`production-meta-<action>`:

1. Instagram is on for exactly one workspace (steps above) and the test worked.
2. Deploy a release that knows the value `all`.
3. `inspect`.
4. `open-instagram-for-all`. It changes only `FANMIND_INSTAGRAM_WORKSPACE_ID` to
   `all`. It stops unless Instagram is on with exactly one workspace ID, the
   Instagram login is complete, the live release has the limit and knows `all`,
   and the webhook log boundary is active. It also stops while
   `FANMIND_META_REPLY_ENABLED=true` has no valid
   `FANMIND_META_REPLY_WORKSPACE_ID`, because replying would open along with it
   (`instagram_open_reply_not_limited`, `instagram_not_limited_to_one_workspace`, `instagram_login_incomplete`,
   `instagram_limit_missing_in_release`,
   `instagram_open_state_missing_in_release`, `nginx_log_boundary_missing`).
5. `inspect` shows `PRODUCTION_INSTAGRAM_CHANNEL` with `allWorkspaces: true` and
   `workspace: false`. The settings check shows
   `PRODUCTION_SETTINGS_INSTAGRAM=all_workspaces`.

**Way back:** `limit-instagram-to-one-workspace` writes the ID from
`FANMIND_PRODUCTION_INSTAGRAM_WORKSPACE_ID` again. It needs the channel to be on
and a live release with the limit; it never switches the channel on.
`disable-instagram` switches Instagram off for everyone, from either state.
Connections that other workspaces made in the meantime stay stored, but they are
no longer synchronised or answered and their incoming messages are not stored.

**Rolling back while `all` is stored:** a release with the limit but without
support for `all` reads it as unusable and admits nobody, so Instagram would be
down for everyone. Run `limit-instagram-to-one-workspace` first, then roll back.
Before going back to a release without the limit, run `disable-instagram` first,
as above.

### One review workspace during Meta's app review

While Meta reviews the app, exactly one further workspace (that of the reviewer
account) may use Instagram next to the own one. `FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID`
names it and `FANMIND_INSTAGRAM_REVIEW_UNTIL` is its last day (`YYYY-MM-DD`,
through the end of that day in UTC, at most 60 days ahead). It works only while
Instagram is on and limited to one other workspace. Missing, unusable, equal to
the own ID or expired means no extra access; the own access is not affected.
With `all` it has no meaning.

Shortly before submitting the review request, each step with its own Owner
approval:

1. Instagram is on for the own workspace (steps above) and the deployed release
   knows the review access.
2. Create the reviewer account and its workspace. It must be an owner of an
   active, non-demo workspace, otherwise connecting or receiving is refused.
3. Set the variables `FANMIND_PRODUCTION_INSTAGRAM_REVIEW_WORKSPACE_ID` and
   `FANMIND_PRODUCTION_INSTAGRAM_REVIEW_UNTIL`.
4. `allow-instagram-review-workspace`. It stops unless Instagram is on with
   exactly one workspace ID, the login is complete, the live release has the
   limit and the review access, the ID differs from the own one and the date is
   usable (`instagram_not_limited_to_one_workspace`,
   `instagram_login_incomplete`, `instagram_limit_missing_in_release`,
   `instagram_review_missing_in_release`, `instagram_review_workspace_is_own`,
   `instagram_review_until_invalid`). It also stops while
   `FANMIND_META_REPLY_ENABLED=true` has no valid
   `FANMIND_META_REPLY_WORKSPACE_ID` (`instagram_review_reply_not_limited`).
   Running it again for the same workspace
   changes the date; another workspace needs the removal first
   (`instagram_review_configuration_conflict`).
5. The settings check shows `review_workspace|active`.

**Way back, as soon as the review has ended:** `remove-instagram-review-workspace`,
then remove the two variables and close the reviewer account. Do not rely on the
date alone. The reviewer's stored connection and messages stay until they are
disconnected or deleted. `disable-instagram`, `open-instagram-for-all` and
`limit-instagram-to-one-workspace` remove the review entry too.

Replying is not part of this access. It stays bound to
`FANMIND_META_REPLY_ENABLED` and `FANMIND_META_REPLY_WORKSPACE_ID`.

## Facebook for one own workspace

`FANMIND_FACEBOOK_WORKSPACE_ID` limits Facebook on Production to exactly one
workspace: channel page, login start, Meta callback, Page selection, fetching
messages (including the internal catch-up worker and the first
import), post texts, Page webhook activation, reply and incoming webhooks.
**Without one valid workspace ID Facebook is closed to everyone on Production.**
There is no `all` and no review access. Staging, test and development ignore the
variable and behave as before. Incoming events for another workspace, or while
Facebook is off, are answered with 200 and not stored. Disconnecting stays
possible. Nothing is sent automatically.

**Before this release goes live:** an existing Facebook connection on Production
is no longer fetched and its incoming messages are not stored until
`enable-facebook` ran for its workspace.

### Order on Production

Each step needs its own Owner approval. Controller actions run with the
confirmation `production-meta-<action>`. Stop at the first step that fails.

| Step | Do | Way back |
| --- | --- | --- |
| 1 | Deploy the release that contains the limit. | Return to the earlier release. After step 4, run `disable-facebook` first. |
| 2 | `inspect`. Every value of `PRODUCTION_META_READINESS` must be `true`; with gaps `configure` first. | Nothing changes. |
| 3 | Set the GitHub variable `FANMIND_PRODUCTION_FACEBOOK_WORKSPACE_ID` to the own workspace ID. | Remove the variable. |
| 4 | `enable-facebook`. | `disable-facebook`. |
| 5 | Webhook log boundary (next section): `inspect`, `apply`, `inspect`. Then `subscribe-webhook` for the app. | See the notes of both actions. |
| 6 | `inspect`: `PRODUCTION_FACEBOOK_CHANNEL` shows `enabled`, `workspace` and `nginxLogBoundary` as `true`. | Nothing changes. |
| 7 | Connect the Page on the Channels page of the own workspace (Messenger), then send a test message from another account. | Disconnect there. |

`enable-facebook` needs `FANMIND_TOKEN_ENCRYPTION_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `FACEBOOK_APP_ID` of the Production app, its
secret, callback and webhook verify token, the workspace variable and a live
release with the limit (`facebook_limit_missing_in_release` otherwise). It
writes `FANMIND_FACEBOOK_ENABLED=true` and the workspace ID, never replaces
another stored ID (`facebook_channel_configuration_conflict`), keeps a snapshot
and restores the file if the health check fails. `disable-facebook` removes both
values; login settings, stored connections and the Meta subscription stay.
`inspect` prints booleans only.

The deployment gate refuses a release while `FANMIND_FACEBOOK_ENABLED=true` and
there is no single valid workspace ID
(`FACEBOOK_LIMIT_GATE=facebook_workspace_missing`) or the release has no limit
(`facebook_limit_missing_in_release`). The settings check is red for Facebook or
WhatsApp switched on without one valid workspace ID.

**Before going back to a release without the limit, run `disable-facebook`
first.** Such code ignores the workspace ID but obeys
`FANMIND_FACEBOOK_ENABLED=true`. The automatic rollback is not checked.

### Production takes no Facebook comments

Production receives Facebook messages only. The channel page offers no comment
approval and no comment fetch, the start address for the approval is refused,
the Page subscription never asks for `feed`, and an incoming comment event
is answered with 200 and not stored. Staging, test and development are
unchanged. Comments imported earlier stay until they are deleted.

A `feed` field set earlier:

- **App subscription:** `subscribe-webhook` saves the earlier inventory, writes
  `messages` only and reads it back. If Meta keeps `feed`, the action fails with
  `subscription_readback_failed`; remove the field in the Meta App Dashboard
  (Webhooks, object Page) and run it again. Any other unexpected field or
  callback stays `subscription_conflict`.
- **Page subscription:** connect the Page again on the Channels page ("Messenger-
  Berechtigung prüfen"). Meta replaces the field list, so `feed` is gone. Until
  then nothing is stored from comments.

How to check:

1. App: the run of `subscribe-webhook` ends with
   `PRODUCTION_META_APP_SUBSCRIPTION=PASS`, which includes that `feed` is absent.
2. Page: in the Meta Graph API Explorer, app `2214477125984114`, with the Page
   access token of the own Page, call `GET /<page-id>/subscribed_apps`.
   `subscribed_fields` of the app must contain `messages` and no `feed`
   (`message_echoes`, copies of own messages, is no comment). Do not paste the
   token anywhere else.

## Replying by click on Production

Replying needs the send log (`docs/integrations/META_REPLY.md`, own approval for
the SQL file), a release with this limit and an open channel. In Production
`FANMIND_META_REPLY_WORKSPACE_ID` must be one valid workspace ID; **empty or
invalid admits nobody, and there is no `all`**, also when Instagram receiving is
opened with `all`: replying sends to real people. A reply goes out only if
replying and the channel of the message are both open for the workspace.

| Step | Do | Way back |
| --- | --- | --- |
| 1 | Apply the SQL file of the send log (own approval). | Its rollback file, after step 4 is undone. |
| 2 | Deploy the release with this limit. | After step 4 only after `disable-meta-reply`. |
| 3 | Set the GitHub variable `FANMIND_PRODUCTION_META_REPLY_WORKSPACE_ID`. | Remove the variable. |
| 4 | `enable-meta-reply`. | `disable-meta-reply`. |
| 5 | `inspect`: `PRODUCTION_META_REPLY_READINESS` shows `enabled` and `workspace` as `true`. | Nothing changes. |

`enable-meta-reply` needs `FANMIND_TOKEN_ENCRYPTION_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, a live release with the limit
(`meta_reply_limit_missing_in_release`) and the table
`meta_reply_send_requests`. It reads the table with the server key that is
already on the host (`select=id&limit=1`, nothing is written) and stops with
`meta_reply_table_unavailable`. It never replaces another stored workspace
(`meta_reply_configuration_conflict`), keeps a snapshot, restores it if the
health check fails and prints booleans and states only.

**Review access for Meta.** Set `FANMIND_PRODUCTION_META_REPLY_REVIEW_WORKSPACE_ID`
and `FANMIND_PRODUCTION_META_REPLY_REVIEW_UNTIL` (`YYYY-MM-DD`, last UTC day, at
most 60 days ahead), then `allow-meta-reply-review-workspace`. It closes by
itself after that day; `remove-meta-reply-review-workspace` closes it earlier.
It works only beside replying limited to one other workspace. The channel still
decides: the reviewer needs `allow-instagram-review-workspace` to reply on
Instagram. **Facebook has no review access, so the reviewer cannot reply on
Facebook.** `disable-meta-reply` clears the entry.

The deployment gate refuses a release while replying is on without one valid
workspace ID (`META_REPLY_LIMIT_GATE=meta_reply_workspace_missing`) or without
the limit (`meta_reply_limit_missing_in_release`). The settings check accepts
replying with one valid ID (`PRODUCTION_SETTINGS_META_REPLY=one_workspace`) and
shows `meta_reply_review_workspace|active`, `expired` or `none`; an unusable
entry is red.

## Workspace IDs and the public run log

The runs of this public repository are public, and GitHub prints the environment
block of a step. **Create every `FANMIND_PRODUCTION_*_WORKSPACE_ID` as an
Environment secret of `production`, not as a variable:** secrets are masked. The
names stay the same. An existing variable of the same name still works, but its
value is printed unmasked and cannot be hidden from inside the step, so create
the secret with the same value and then remove the variable. Where this document
says "set the variable" for a workspace ID, set the secret. A secret wins over a
variable. Log lines of earlier runs stay as they are.

A system without `FANMIND_RUNTIME_ENVIRONMENT`, also a local one, counts as
Production: set it to `development` for local work.

## Webhook log boundary on Production

Meta sends `hub.verify_token` in the query string. The manual workflow
`enable-production-webhook-log-boundary.yml` keeps the webhook routes of
`fanmind.ch` out of the nginx logs. It runs only from `main`, in the
`production` environment, with `reviewed_commit` set to the current `main` SHA
and `confirmation` set to `ACTION-fanmind-production-webhook-log-boundary`.
Every run needs its own Owner approval.

1. `inspect` changes nothing. It sends marked test requests and reports yes/no:
   file supported, boundary in the file, webhook queries logged now.
2. `apply` backs up the one site file that declares `fanmind.ch`, adds the three
   locations (copied from its own `location /`, without logs) and silences its
   plain HTTP redirect server, runs `nginx -t`, reloads and proves with test
   requests that the running nginx no longer logs them. Any failure after the
   install restores the backup. Note `ROLLBACK_BACKUP_RUN`.
3. `rollback` with `backup_run` set to that value restores the backup. It stops
   without changes when the site file was edited after that `apply`.

**Do not cancel a running `apply` or `rollback`.** A cancelled job is killed
after a few seconds. The step restores on an interrupt, but nothing can restore
after a hard kill.

`rollback` also runs while `fanmind.ch` is down or `nginx -t` already fails. It
then only reports this and keeps the restored file. The run still ends red when
nginx was not reloaded or `fanmind.ch` still fails. It does not start a stopped
nginx.

Not covered: a separate HTTPS server for `www.fanmind.ch` is not edited. After
`apply`, `inspect` and `apply` report this as `WWW_HTTPS_STILL_LOGGED=yes`. The
Meta callback address uses `fanmind.ch`.

With `OLD_VERIFY_TOKEN_LOG_LINES_PRESENT=yes` the verify token is already in old
logs and must be replaced after `apply`. Replacing it changes Production
credentials and needs the Owner's approval.

A file of another shape stops the run with `NGINX_BOUNDARY_REASON` and stays
unchanged. The Staging site file is never written; the reload applies to the
whole nginx service. After `apply`, run `inspect` again and expect
`WEBHOOK_QUERIES_LOGGED_NOW=no`.

The controller runs from a partial `git archive`. Every module it imports,
directly or indirectly, must be listed in the workflow;
`tests/runtime-archive-imports.cases.mjs` checks this.

## Workflow registration continuation — 14 November 2026

On Main8db6c86 the source file exists, but GitHub Actions returns “This workflow
 does not exist” and the exact filename filter returns0runs. Local YAML parsing,
existing workflow-environment/supply-chain checks and controller tests pass;
there is no established YAML/permission fault. The server-side indexing cause
remains unproven. The existing workflow now has a path-limited Main push and
PR validation job to exercise registration through a normal event. This hosted,
secret-free job runs only offline boundary tests. It never takes the Production
lock or reaches the host. The original controller now explicitly requires
workflow_dispatch and retains Owner actor, reviewed current Main, exact live
ancestor, protected environment, pinned app and shared deployment lock. No
runtime code or application deployment changes. Registration and target
inspection must be confirmed after the regular checked merge.

Fresh HTTPS baseline: Productionbb799466d2c235195fedcb4d80568f9f0bd56969;
Staging8db6c86d6319c4fd30b22809eece09148faa311b. Meta app2214477125984114
remains unpublished; portfolio1363510325173493 verification for the legal
operator is incomplete/submission pending. The regular Production Creator URL
currently redirects to login, so no signed-in connection acceptance is claimed.
Affected boundary: FM-CONTRACT-SOCIAL-CRM-001 / FM-IGATE-SOCIAL-CRM-001;
registration alone does not close either live acceptance gate.

Protected inspect43603995152 reached fanmind-prod-01 but exited before git fetch
and before the controller. The Meta source remote allowlist omitted the original
Bernds-tech/FanMind repository aliases already accepted by the existing protected
Support controller. Align the exact four aliases, retain current-Main/ancestry
checks, add redacted remote-stage markers, and test accepted/foreign remotes
against the actual shell case block. No remote URL/credential values are logged.
The initial PR validation43603787681 registered the workflow successfully and
exposed Run workflow even before merge; final required CI/merge still pending.


## Production target continuation — 14 November 2026

PR1492 merged as d402b11 after11successful current-head PR workflow groups.
Protected inspect43606345192 now accepts the existing transferred-repository
remote and reaches the controller, which fails closed with target_binding before
readiness output or configuration/provider mutation. Align only the literal
https://fanmind.ch and https://fanmind.ch/ root spellings with the existing
Support target policy. Keep every other path, query, credential, port, origin,
Supabase-project and runtime mismatch blocked. Separate allowlisted origin,
database, file-environment, process-environment and process-release error codes
identify any remaining mismatch without logging target or secret values. The
root-slash hypothesis is not target evidence until the next protected inspect.

Meta verification now shows “Wird überprüft”; Owner submitted the personal step.
Publication remains disabled, required scopes remain Ready for testing only.
Production Creator login is available; Facebook connection remains disabled for
missing/invalid app-ID/callback/encryption. Actual HTTPS Productionbb799466;
Staging95c93bf. No secret value, Staging token or identity document was copied.


## Managed-worker inspection — 14 November 2026

PR1493 merged as c0c1a191 after10successful exact-head workflow groups.
Protected inspect43607939664 accepts the file/project target but rejects the
process environment marker before readiness/configuration. Linux /proc/PID/environ
contains exec-time state, not subsequent process.env changes; PM2-managed worker
markers must instead be required from the exact online cluster worker metadata,
in conjunction with the already pinned symlink, cwd, release and HTTPS runtime.
Startup markers may be absent only with exact managed Production/live markers;
contradictory startup values still block. Compare file/Meta aliases/service-key
bindings against both startup and managed sources; block managed overrides of
new values before writing. After reload and rollback revalidate the appropriate
expected file values against both sources and preserve unrelated managed state.
No target relaxation to Staging, optional managed marker or public-only proof.
Add a real Linux subprocess test for the proc environment premise and negative
managed/startup/alias/database/key cases. Actual target success remains unproven
until the next protected inspect. No configuration, provider or database writes.
Reference: https://man7.org/linux/man-pages/man5/proc_pid_environ.5.html

The reviewed PM2 config deliberately owns Support and Character/Fan flags, so
those two known values need not equal legacy environment-file text. Preserve
their actual managed values explicitly before/after reload and rollback, even
when absent from the file. A dedicated executed helper rejects changed/missing
flags and unrelated Stripe drift. Do not treat those intended overrides as
Meta-file conflicts or use file text to reset the running feature switches.

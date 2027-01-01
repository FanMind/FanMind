# Creator foundation: controlled rollout contract

Status: foundation Apply 34623104141 and PT409 Upgrade 34628886294 are verified on isolated Staging. Real owner/member/foreign JWT, one-style, revisions/approval and PDF acceptance 34629009649 passed on reviewed main f0c7a84e6105752d34b489520fb92d2bb7e5b61a. The controller performed no runtime activation; the deployed process flag is UNVERIFIED. Enabled UI, full account/contact deletion, actual quality/learning and provider acceptance remain open. Historical pending/failed execution notes below are superseded only for this bounded technical foundation. Historical runtime-disabled statements refer to controller inputs, not an independent observation of the deployed process. EV-CREATOR-STAGING-FOUNDATION-20260911 tracks mutable evidence; revalidate after its listed triggers or TTL before relying on current target state.
Decision: FM-DEC-015 / FM-CR-029, 2026-09-10. One Creator per own account and Workspace.

## Reviewed artifact and target boundary

- SQL: `supabase/controlled/creator_intelligence_foundation.sql`
- SHA-256: `8065596853f07feffd419ac1473a34fe727a6152f1f742161af16a909d2f457f`
- Required PostgreSQL major: 17. Real isolated CI checks use the existing pinned PG17 service and a dedicated disposable database only.
- Observed FanMind Staging on 2026-09-10: PostgreSQL 170006; creators, creator_voice_profiles and creator_sales_playbooks absent. This read proves absence, not permission or successful application.
- The original source preparation did not apply a migration. No customer records or provider settings were changed.
- A Supabase CLI scaffold attempt was interrupted during dependency acquisition; an empty scaffold and temporary version marker were removed. The reviewed SQL remains outside the generic migration ledger. No generic db push or ledger repair is authorized by this file.

## Before a target write

Bind the reviewed commit and artifact hash to the explicit isolated Staging target,
current source/release, target schema, existing RLS/ACLs and recovery evidence.
Confirm that the three new profile tables and event table are absent and that
contacts/conversations/contact_ai_profiles have the expected existing parent
columns and the Meta SELECT-only authenticated profile permissions. Verify
constraint/function names are unused, workspace isolation is current, and the
normal application still operates with the Creator flag absent/false. Stop on
drift or an already/partially installed artifact; do not rerun or repair blindly.

The protected, target-bound Apply/Verify path is implemented in `creator-foundation-staging.yml`. Synthetic signed-in owner/member runtime acceptance is still required. This document is not an executable deployment
runner or an automatic authorization for Production. The new SQL contains no
backfill and no real fan or Creator data. Its transaction rolls back on errors;
locks time out after 5 seconds and statements after 60 seconds.

## SQL and API counterchecks

The required CI job applies the actual artifact to its disposable database and
checks one Creator per Workspace, authenticated owner/member/foreign/anonymous
access, composite event parents, explicit approval revisions, duplicate purchase
evidence, server-owned reviewer/time, and atomic rollback after a partial-save
failure. The existing contact_ai_profiles table remains authenticated SELECT-only.
Only `record_creator_fan_review`, a fixed-search-path, explicitly owner- and
contact-scoped SECURITY DEFINER function, updates its commercial_profile column.
It cannot update existing AI-derived profile fields. Profile bundle saving uses a fixed-search-path, explicitly owner-checked
SECURITY DEFINER RPC. All four Creator tables are authenticated SELECT-only:
no direct table INSERT/UPDATE can bypass expected revisions or approval. Trigger
EXECUTE is revoked from PUBLIC/anon/authenticated/service_role. The two RPCs are
executable only by authenticated and their owner; unexpected table, column and
function grantees fail postflight. These controls are not future team approval workflows.

Then verify the same contracts with real Staging JWTs, including the existing
legacy account, two independent synthetic Creator accounts, stale profile changes
while a request is in flight, DSAR export and account/contact deletion. No real
purchase, provider send, scraped text or customer data is needed for this check.

## Activation and recovery

`FANMIND_CREATOR_INTELLIGENCE_ENABLED` is server-only and defaults false. It may
be enabled on a compatible reviewed target only after the target checks above.
With the flag off, the original reply system remains in use; settings show the
extension as being prepared. With a configured Creator, incomplete/unapproved/
paused profiles block Creator generation instead of borrowing the chatter voice.
No Creator profile is invented from signup metadata.

Recovery for a bad application release: disable the target's Creator flag and
revert the reviewed application change through normal release controls. Preserve
all created persona and purchase records. Do not automatically drop tables,
columns or event history. A schema rollback after real writes requires a separate
export/recovery plan. Ordinary deletion follows Workspace/contact cascades;
deleting a historical approving user clears the actor and invalidates that
approval. Contact merging inside Creator accounts is blocked until an atomic
merge can preserve all commercial parent relationships.

## Remaining acceptance

The controlled Staging installation and real JWT/revision/PDF foundation are proven by 34629009649. Actual deployed-flag verification, enabled runtime UI, full account/contact deletion, two-Creator blinded writing quality, complete
purchase/outcome attribution and provider/legal acceptance remain open. A green
code build is not evidence for any of these external gates. Android, paid
activation and the already accepted Restore/Staging sub-gates are unchanged.

## Resumed Staging controller — 11 September 2026

The preserved controller from cd5cac7c is resumed against reviewed main d19254f0.
`npm run db:creator-foundation:check` checks the reviewed SQL checksum offline.
The protected workflow accepts only `main`, the exact reviewed commit and
`verify-creator-foundation` / `apply-creator-foundation` for the respective action.
It reuses the existing isolated Staging session pooler with `verify-full`, a
private password-file snapshot, Production-target exclusion and two write gates.
Verify classifies absence or performs an exact temporary-reference catalog
comparison. Apply is advisory-locked and transactional, compares before COMMIT
and independently verifies afterwards. Indeterminate writes stop for Verify;
no automatic retry, global migration or schema deletion. Runtime stays disabled.

Actual PG17 CI tests include parent RLS prerequisites, rollback after an unsafe
parent, rejection of weakened constraints/policies/column rights/functions and
original single-Creator, stale-revision and cross-account behavior.

The source now excludes both explicit and default legacy reply-profile prompts
from a configured Creator's AI context. When the Creator rollout is enabled,
settings expose business rules and the one Creator style; the reply menu does
not offer legacy profiles. Stored legacy settings are preserved for recovery.

## Real JWT foundation acceptance

The workflow shares `fanmind-staging-core-csv-write` with every other current
consumer of the fixed ephemeral member, so activation, tests and revocation
cannot overlap. API-key headers use the shared Supabase builder: opaque keys
are never presented as Bearer JWTs.

The same protected workflow offers `accept` with `accept-creator-foundation`.
It first requires the exact schema postflight on the reviewed main commit; an
absent schema cannot start the test. It then uses the two existing named, marked,
active synthetic Staging workspaces and the existing ephemeral member controller.
No owner password is changed. The member credential is generated and masked for
this job only, then independently rotated and proven unusable in an always step.

The test refuses preexisting Creator rows. Real owner/member/foreign JWTs verify
one Creator per workspace, denial of direct table writes, separate text contexts,
revocation of approval on edit, stale revisions, simultaneous saves and reapproval.
It uses only synthetic text and no model/provider call. The corrected application conflict must be exactly HTTP 409, SQLSTATE PT409
and creator_revision_conflict; unrelated failures never count as revision evidence.
The previous SQLSTATE 40001 contract is retired through the separate upgrade below. References: PostgREST `/references/errors.html`
and the existing Supabase local-session sign-out contract.

Each created profile contains the exact workflow run ID, attempt and reviewed SHA
as its marker. After normal or indeterminate replies, cleanup rechecks the owner,
workspace identity and marker before deleting only that run's newly created
bundle. A separate always step repeats cleanup and verifies all four Creator
tables are empty for both synthetic workspaces. Another run's data is never
removed by an ordinary test or its always-cleanup. Cleanup failure fails the workflow; inspect the recorded run before any retry. The normal application Creator flag stays off throughout.

This proves only the foundation JWT/approval/bundle-cascade contract when the real
run succeeds. It does not prove a deployed enabled Creator UI, whole-account or
contact deletion, genuine writing quality, learning, provider
approval or Production readiness. Those existing acceptance steps remain open.

## Interrupted acceptance recovery

The protected `cleanup` action requires `cleanup-creator-foundation`, the current
exact reviewed main commit and an explicit `cleanup_receipt` containing the
original `RUN_ID:RUN_ATTEMPT:COMMIT`. Read the failed workflow before selecting
this receipt. The current invocation must not silently substitute its own attempt.
Recovery rechecks the installed schema, both owner sessions and marked fixture
identities, then deletes only bundles matching that original receipt. It refuses
all other data and never provisions or rotates a member credential. Ordinary
`accept` rejects any recovery receipt. A failed cleanup remains failed and must
be independently reconciled before another acceptance.

Fixture provisioning also shares the Core/CSV member lock. All acceptance and
cleanup HTTP response bodies are counted as bytes while streaming and cancelled
at 100 KB, including error responses. Ten behavior tests cover these corrections;
27 targeted acceptance, fixture and workflow-supply-chain tests pass locally.
Fresh independent source review and CI are required before target acceptance.

## Owner data disclosure after Social schema installation

`social_provider_connections` remains service-role-only. The PDF export uses
a server-only metadata reader (called by the private disclosure collector) for
six explicitly selected fields, with an owner check before and after the scoped
read. The PDF adds the status `connected` for each stored row. Unexpected secret
columns are discarded, responses are stream-bounded to 32 KB and only a
recognized missing optional table lets the export continue, with an explicit
notice in the PDF. Every other failure blocks the export. A second reader in
`socialSignInAttemptDisclosure.ts` follows the same rules for the owner's own
`social_provider_oauth_attempts` and discloses only provider, creation, expiry
and consumption time, never the state hash or verifier. Creator datasets
continue to use the owner's JWT and RLS; a failed authorized read blocks export instead of silently omitting data.

The protected `accept` action installs only the pinned dependencies without
lifecycle scripts and requires `/api/version` to match the reviewed Staging
commit before any test login or bundle write. While the two marked test profiles
exist, each owner downloads the actual PDF endpoint with that owner's session.
The bounded in-memory parser requires the owner's Creator ID and writing style
and rejects the other Creator/workspace/style or credentials. Version checks
surround each download. PDF bytes and extracted text are never saved or logged.
A failure still uses the same receipt-bound cleanup and member revocation.
Recovery-only cleanup needs neither the application deployment nor PDF packages.

Four local cases exercise the real PDF generator/parser, foreign records and
credentials, rejected targets/releases/sessions, HTML/error bodies, release
changes and streaming size limits. Four metadata-reader tests cover exact owner
authorization, safe projection, optional schema handling and the actual collector.
These are source checks; only a successful protected target `accept` establishes
real Staging PDF delivery. Whole-account/contact deletion, enabled runtime UI,
real writing quality and provider approval remain separate.

## First real target run and bounded correction

Run 34625034162 on main 0ea87d3c passed the exact installed-schema check, deployed
release check and marked member activation. The combined JWT/PDF/revision step
failed without a specific code. The independent Creator cleanup passed; a fresh
read at 17:00:24 UTC on 11 September 2026 confirms all four tables are empty.
Member password rotation reached its Admin update and identity postflight, but
its final rejection check returned `password_rejection_invalid`. This remains
an incomplete acceptance, not permission to activate or reapply the schema.

The follow-up retains strict rejection proof while requesting the structured
Supabase Auth API version. It supports `invalid_credentials` and, only without a
structured code, the exact legacy OAuth `invalid_grant` / `Invalid login
credentials` pair. CAPTCHA, unconfirmed-email, rate-limit and unrelated errors
cannot pass. See the primary Auth source in
https://github.com/supabase/auth/blob/master/internal/api/errors.go and
https://github.com/supabase/auth/blob/master/internal/api/token.go. The old job
did not expose its response body, so a particular legacy response is not claimed
as an observed fact.

The next run reports only fixed completed-phase and error codes. Intentional
revision-conflict checks allow at most 60 seconds for the server response and
still require the exact HTTP 500 / SQLSTATE 40001 / creator_revision_conflict
triple. There is no client retry and a timeout is a failure. Ordinary requests
keep their 15-second limit. A complete new target receipt is still required.

## Confirmed conflict timeout and forward correction

Run 34626769355 on reviewed main 03ecdc181147b59608288dbb9eb553c95cb74efe
passed authenticated, isolation_verified and disclosure_verified checkpoints.
At 17:18:39 UTC it failed with request_timeout on the stale-revision check.
Independent cleanup and member password rotation/rejection both passed. A fresh
read confirms all four Creator tables empty. The two remaining retry backends
from the 16:59 and 17:17 synthetic runs were identified by exact PID, backend
start, authenticator role and matching Creator-RPC statement fingerprint. Only
those two were terminated, conditional on all four tables being empty; a fresh
check returned zero remaining matching backends. No project restart, unrelated
backend cancellation, table deletion, grant change or Production action occurred.

Supabase documents the SQLSTATE 40001 retry loop in PostgREST 14 and its fix in
16: [official troubleshooting](https://supabase.com/docs/guides/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b).
The actual target symptoms match this failure; no exact target PostgREST release
number is inferred from the PostgreSQL 17 database version.

The original foundation artifact and its checksum stay immutable. The forward
artifact `supabase/controlled/creator_revision_conflict_fix.sql`, SHA-256
`7e1111357bf1b210023fe43913d11247f3fe6eea32d1a7440b8079d988e671ee`,
changes only the two application-conflict raises in save_creator_bundle to
PT409. CREATE OR REPLACE preserves identity, ownership and ACLs; the exact
function/body/ACL and full schema comparator checks before and after the change.

On the new reviewed main, protected Verify returns upgrade_required / NEXT=upgrade
only if the complete old contract still matches. The separate `upgrade` action
requires `upgrade-creator-foundation` and both Staging write gates. Within one
advisory-locked transaction it rechecks the old contract, locks and requires all
four tables empty, replaces only that function and checks the complete new
contract before COMMIT. An independent postflight follows. Absent, partial,
drifted or nonempty schemas cannot upgrade. A current schema is verified and
skipped; an uncertain commit requires Verify before any retry. A fresh absent
installation applies the original foundation plus the correction in one
transaction. Normal deploys never apply either artifact.

Acceptance now requires exact HTTP 409 / PT409 / creator_revision_conflict for
stale and competing saves, with the ordinary 15-second limit restored. The
longer-wait diagnostic was not a fix and is removed. No timeout, HTTP 500 or
generic HTTP 409 can count as success. Source review, native PostgreSQL 17 CI,
controlled upgrade, exact Staging deploy and full real acceptance remain required.

Receipt-bound recovery-only cleanup accepts either an exact current postflight
or the separately named exact legacy postflight. This allows removal of an
interrupted old run's marked fixtures before the empty-foundation upgrade.
Normal acceptance accepts only the current postflight; a legacy result cannot
start authentication, create fixtures or count as the corrected revision proof.

## Accepted technical foundation receipt — 11 September 2026

- Source: #1108, final reviewed head 9a421bc3, merged main f0c7a84e6105752d34b489520fb92d2bb7e5b61a, tree 2e01ad99. All 13 exact-head checks passed, including native PG17; independent review completed 17:34:55 UTC without findings.
- Read-only Verify 34628681395: exact legacy postflight, upgrade_required, no write.
- Upgrade 34628886294: function-only correction committed, full POSTFLIGHT=PASS at 17:39:36 UTC, original Apply not requested, no activation operation. The job-local false flag does not prove the deployed process flag. Independent 17:40:14 UTC check confirms PT409 without 40001, four empty tables and denied browser style updates.
- Staging Deploy 34628740980, normal Web Deploy 34628626636 and public Readiness 34628752787 passed.
- Actual protected acceptance [34629009649](https://github.com/FanMind/FanMind/actions/runs/34629009649): exact deployment and schema; real owner/member/foreign JWTs; one writing style; edit invalidation, stale and concurrent saves, reapproval; both actual PDF exports; exact-run bundle cleanup all PASS. Revisions completed at 17:41:57 UTC and the aggregate PASS at 17:41:59 UTC.
- Independent always-cleanup PASS at 17:42:07 UTC; temporary-member unknown-password rotation and known-password rejection PASS at 17:42:09 UTC. Final independent database read at 17:42:49 UTC: creators/styles/playbooks/events all zero, unfinished Creator RPC count zero.
- No provider/model calls, runtime activation, normal-account deletion or real writing-quality result is claimed. Creator remains IN_PROGRESS for those remaining steps. The separate Backup/Operations finding and owner-deferred paid/Android work are unchanged.

Do not repeat Apply, Upgrade or the already passed foundation acceptance merely
to recreate this receipt. Any later implementation change needs the relevant
new source/target evidence. Revalidate current target claims after a Staging deploy, configuration/target/schema/ACL/workflow change, later credential rotation or 24-hour TTL; the immutable historical run remains valid as history. No rerun is required solely to document that history. This reader closeout changes no executable behavior.

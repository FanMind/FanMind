## LOCK-FM-CREATOR-HOSTED-PERMISSIONS-20261204
- Status: RELEASED
- Risk: R3
- Updated: 2026-12-06
- Reconciliation: Source scope ended with PR #1590 merge. The distinct protected transition retains its own lock.
- Task: FM-CREATOR-001 / [PR #1590](https://github.com/FanMind/FanMind/pull/1590)
- Boundary: Creator Hosted comparison and anonymous JWT acceptance only. The paused protected transition retains its own lock and authorization.

## LOCK-FM-FACEBOOK-PRODUCTION-1464-20261113
- Risk: R4; Status: ACTIVE_SOURCE_REVIEW. Holder: Facebook Production Work session / independent Guardian facebook_production_guardian.
- Scope: Issue1464 / PR1482; exact existing Production app2214477125984114 and FanMind Page1208778912321696, protected Production runtime configuration and normal Creator acceptance.
- Baseline: main88898c6f; Production3af87d50; Staging88898c6f. No competing Production deployment observed. All target actions must consume fanmind-production-deploy; no Staging deployment/provider/Operator mutation.
- Preserve: Support, Instagram/Adminchat work, PR1479, Billing/Stripe, keys and existing customer data. No sends, new database or token copying.
- Recovery: private durable env/provider snapshots; existing transactional reload/rollback helper; fail closed on target, key-dependency, app-secret identity or inherited-runtime drift.

## LOCK-FM-FACEBOOK-AUTOMATIC-INGRESS-20261113
- Task: FM-FACEBOOK-AUTOMATIC-INGRESS-20261113 / existing Issue1464
- Status: RELEASED_SOURCE_REVIEWED_PENDING_CI
- Risk: R3
- Holder: Facebook Work session; independent Guardian facebook_ingress_guardian.
- Baseline: main33e6569602e8fe910058e268b4f33c1879799869; integrated into the same PR1473 branch.
- Scope: existing Meta webhook route/parser, Facebook connection/thread mapping, executable synthetic boundary tests and exact provider/deployment proposal.
- Parallel boundaries: preserve Support/Adminchat/Stripe/Billing; merged PR1470 supplies Main session-preservation admission and Expo patches unchanged. No protected merge/deploy, provider subscription/callback/publication, DB/schema/permission action or outbound send.
- Verification: local115focused/123governance, build/lint/truth/drift PASS; independent Guardian126/126 plus mutation-negative PASS. Exact hosted CI remains required.
- Recovery: reviewed source revert; runtime and common Production callback remain unchanged. Real automatic arrival stays unaccepted until separately authorized isolated routing and genuine new inputs pass.

## LOCK-FM-FACEBOOK-PAGE-DISCOVERY-20261109
- Task: FM-FACEBOOK-PAGE-DISCOVERY-20261109
- Status: RELEASED
- Owner: current authorized Codex source task / Draft PR1463
- Scope: Facebook Page discovery/OAuth selection and exact task-branch Staging acceptance. No Main merge, Production, Stripe or database migration.
- Release evidence: source implementation and independent Guardian verification complete; repository worker released. Task remains open for protected Staging/provider acceptance under the existing exclusive Staging deployment controller; this does not authorize overlap, merge or activation.

## LOCK-FM-WEB-PUBLIC-SUPPORT-AI-20261101
- Task: FM-WEB-001 / issue #1350
- Risk: R3
- Status: RELEASED_FOR_PR
- Owner: FanMind Builder
- Verification: implementation head `0217473cf29ba0361bec0338646c1da14b44587b` passed all nine required workflows, including the complete Truth/Lint/Test/Build job and native PostgreSQL 17 authorization, Capacity and Creator isolation/rollback.
- Baseline: exact main `f4ec4c1dc6af695cd99c572d5b64ceac39a602db`.
- Scope: fresh conflict-free public landing support launcher plus default-off Website AI reply foundation, session/receipt binding, idempotent CRM persistence and focused negative contract tests.
- Conflict boundary: supersedes implementation continuation from stale PR #1250 without modifying or closing it; no Creator-Building, ChatAdmin, authenticated In-App help, schema, Staging, Production, provider activation or secret change.
- Countercheck: independent PASS on head `0217473cf29ba0361bec0338646c1da14b44587b`; Escape dismissal, focus return, default-off boundary and complete R3 scope rechecked.
- Recovery: revert the repository commit; with missing public installation variables the launcher remains a plain `/support` link, and `FANMIND_WEBSITE_CHAT_AI_ENABLED=false` keeps AI unavailable.

## LOCK-FM-CREATOR-TARGET-DRIFT-EVIDENCE-20261101
- Task: FM-CREATOR-001
- Action: creator-target-drift-section-evidence
- Risk: R3
- Status: RELEASED_SOURCE_VERIFIED
- Owner: FanMind Builder
- Verification: implementation head `c030c7218027ff9a0bb47f373485066b7e7d15c0` passed FanMind CI `41301541119`, including native PostgreSQL 17 Creator isolation/rollback; final-head CI and R3 re-review remain merge gates.
- Scope: repository-only bounded section-state/fingerprint evidence and tests on `fix/creator-drift-section-evidence-20261101`.
- Conflict boundary: does not resume or replace `LOCK-FM-CREATOR-TARGET-TRANSITION-RUNTIME-20260927`; no target write or protected runtime action.
- Recovery: repository revert; no external recovery required.

## LOCK-FM-GOV-ORCHESTRATOR-METHOD-20261005
- Task: FM-GOV-ORCHESTRATOR-METHOD-20261005
- Status: RELEASED_MERGED_VERIFIED
- Risk: R3
- Holder: FanMind Builder task `fanmind-orchestrator-method-20261005-01`
- Baseline: exact main `26fe1ca6da43b8708f8dea14ae9bcb9161e2ad5e`.
- Scope: `.github/workflows/fanmind-manager-event-dispatch.yml`, `scripts/fanmind_orchestrator_admission.py`, the serial dispatch view of `scripts/fanmind_next_best_action.py`, focused tests, directly affected orchestration docs/protocol and this task's coordination records.
- Parallel safety: explicit non-overlap with `LOCK-FM-CHATADMIN-CHARACTER-FANS-20260927`, `LOCK-FM-AI-CAPACITY-RESERVE-SETTLE-20260930` and `LOCK-FM-AI-CAPACITY-BUDGETS-20260930`; do not edit or assume authority over those scopes.
- Non-overlapping active locks: LOCK-FM-AI-CAPACITY-BUDGETS-20260930, LOCK-FM-AI-CAPACITY-RESERVE-SETTLE-20260930, LOCK-FM-CHATADMIN-CHARACTER-FANS-20260927
- Required checks: FanMind Browser E2E, FanMind CI, FanMind CodeQL, FanMind God Mode Gate, FanMind Landing Language CI, FanMind Supply Chain Security, Project Memory Guard, Project Memory Quality, Project Memory Status
- Runtime requirement: {"required":false}
- Forbidden: contents-write permission, per-handoff repository/main writes, merge/auto-merge, live workflow/API dispatch, deploy, Production/Staging/database/provider/Billing/secret/permission/branch-protection mutation or a second planning/queue system.
- Release: PR #1276 final head `111d462a8b3d50d7d7e2acc94c27b61c11f74c70` passed all nine required exact-head workflows and independent final countercheck, then merged as `c5e194273585a0d0d57cf0da832c531dc02f01c4`; this closeout PR prepares the matching canonical source-only `COMPLETED` receipt with runtime `NOT_REQUIRED`, effective only after publication on `main`.
- Boundary: automatic deploy/readiness confirmed the exact live revision; read-only audit retained the known stale database/full-backup blocker. No manual workflow/API dispatch, live check, database, backup, restore, host, provider, secret, permission or branch-protection action is included or authorized by this release.
- Recovery: any source regression uses a separately reviewed repository revert. Receipt publication itself performs no external mutation; preserve the independent backup blocker rather than reopening this lock.

## LOCK-FM-CI-PR1256-20261004
- Task: FM-CI-PR1256-20261004
- Status: RELEASED_CI_FIXED
- Risk: R3
- Holder: FanMind Builder scheduled run 2026-10-04
- Branch/PR: `fix/mobile-audit-deferral-20261002` / #1256
- Scope: exact FanMind CI failure `37028636158` / job `110909577917`; restore only the canonical Production read-only audit triggers already isolated in PR #1255 and obtain fresh exact-head evidence.
- Boundary: no workflow dispatch, merge, deployment, Production write, dependency mutation or protected external action.
- Result: exact head `aa8be0864e9c008c66e90092e50a57b68f11ec14` passed all nine required checks; no merge or external action occurred.
- Recovery: repository revert only.

## LOCK-FM-CREATOR-TARGET-TRANSITION-RUNTIME-20260927
- Task: FM-CREATOR-001
- Action: NBA-CREATOR-FOUNDATION-TARGET-TRANSITION-RUNTIME
- Risk: R4
- Status: PAUSED
- Holder: no active Builder worker; awaiting FM-CREATOR-OWNER-TARGET-DRIFT-DIAGNOSIS-20260927.
- Exact source correction: PR #1214 final head `9ad10f2600d9b0b829f052287f81a202ef933383`, merged/current main `bc85493f8fc25ff90c965208bd20c7dc64641158`.
- Scope: preserve serialized Creator target/schema/runtime identity while the next permitted operation is the separately owner-authenticated read-only drift diagnosis. The #1214 diagnostics/recovery correction is merged and consumed as source; do not rebuild it.
- Parallel safety: this PAUSED scope consumes no worker slot. Any later Creator target/schema/runtime remediation reacquires/updates the same task identity after the diagnosis; unknown overlap remains serialized.
- Allowed next target operation: one read-only FanMind Staging diagnosis under FM-AUTH-CREATOR-TARGET-DRIFT-DIAGNOSIS-20260927. Production is forbidden.
- Forbidden: transition-command replay, SQL APPLY, runtime activation, Production `drqkpdvtbbrrdwmtrodz`, real customer/fan/Creator data, provider/model calls, Billing/Stripe/Tax/Restore/Mobile mutation, secrets/raw private catalog publication and direct main writes.
- Resume condition: exact owner command `run-creator-target-drift-diagnosis <then-current-main-sha>` is consumed and yields bounded evidence. Then update the lock for Builder-owned reviewed remediation. Any later transition/runtime execution requires a distinct fresh authorization.
- Recovery: protected run `36321009852` remains reconciled fail-closed; no SQL/runtime/Production mutation occurred. PR #1214 fixed the recovery/diagnostic source path but did not itself mutate Staging.

## LOCK-FM-CREATOR-CLOSEOUT-POSTMERGE-P2-20260927
- Task: FM-CREATOR-001
- Action: PR1210-POSTMERGE-CLOSEOUT-P2-CORRECTION
- Risk: R3
- Status: RELEASED_MERGED_VERIFIED
- Holder: autonomous FanMind Builder
- Exact base: `63e6380cb75da80e9d5bd6b8d8892639a3127499`.
- Scope: one serialized post-merge repository test/governance correction for the valid late P2 findings from merged PR #1210, carried only in PR #1211.
- Completion: PR #1211 final head `e4cf6ee471efbc9ba270aeb7ccc84f8dab853b9c`; all eight exact-head workflows passed, exact-head independent review reported no new findings, both blocking threads were resolved, and verified squash merge `fe8d86ed92dafcc2b7d281f6e1bab39735e2d6b6` completed at 2026-09-27T09:30:55Z.
- Release: repository/test reconciliation complete. No target/provider/database call, SQL APPLY, product-data write, deployment/runtime activation, Production/Staging/Billing/Tax/Restore/Mobile mutation or secret handling occurred.
- No follow-up chain: this lock is final; do not reopen or create another closeout solely to record the SHA of this reconciliation update.
## LOCK-FM-CREATOR-FOUNDATION-TRANSITION-GENERATOR-20260927
- Task: FM-CREATOR-001
- Action: NBA-CREATOR-FOUNDATION-TRANSITION-GENERATOR
- Risk: R3
- Status: RELEASED_MERGED_VERIFIED
- Holder: autonomous FanMind Builder
- Exact base: `a165f3c074e8e0eb2b24ea3882a3fd57db011939`.
- Scope: one serialized repository-only generator/assertions implementation with focused/native tests and reproducible manifest. It may emit only the accepted helper, two RPC bodies and four policy USING replacements from independently pinned source/profile inputs.
- Parallel safety: all Creator Foundation generator, transition SQL, reconciliation profile/manifest, and related Project Memory work is serialized under this lock; no second worker or PR for the action.
- Forbidden: target/provider/database calls, workflow dispatch, SQL APPLY, product-data writes, runtime activation, deployment/target acceptance, Production/Billing/Restore/Mobile mutation, secrets and direct main writes.
- Release condition: source and tests on one exact head, native PG17 rollback/data-preservation/negative proof, reproducible manifest, all required exact-head checks, one independent review, zero open P0/P1/P2, normal merge and post-merge source verification.
- Recovery: ordinary repository revert; no external cleanup because this scope performs no external mutation.
- Completion: PR #1209 exact head `176efc9bfaf84b75b72591abb6a4bcc453e4a58c`, tree `bf2239fd01690be9b23c3a47f1b428759dc6179a`, verified squash merge `08fba825d1228d5b57ff0d145919b6bdb51d7504` at `2026-09-27T01:15:46Z`. All nine exact-head workflows passed; FanMind CI run `36284679968`, native PostgreSQL 17 job `108523066296`, independent exact-head review and zero open P0/P1/P2 passed. Receipt: `project-memory/receipts/creator-foundation-transition-generator-pr1209-source.json`.
- Boundary: repository source/CI acceptance only. No target observation, target reference acceptance, SQL APPLY, deployment acceptance, runtime activation or aggregate Creator completion is inferred. Any target continuation is a distinct protected action requiring current authorization and exact target binding.

## LOCK-FM-CREATOR-FOUNDATION-PROFILE-TRANSITION-DESIGN-20260926
- Task: FM-CREATOR-001
- Action: NBA-CREATOR-FOUNDATION-PROFILE-TRANSITION-DESIGN
- Risk: R3
- Status: RELEASED_MERGED_VERIFIED
- Holder: interactive Codex Builder
- Scope: Bounded repository/offline source work at priority 2 under existing user authorization and FM-DEC-024. Independently reconcile supported provider/role and installed-parent source profiles using the already captured private observation and separately pinned source evidence. Never use target-derived expected values. Design a source-defined forward transition with exact preconditions, supported baseline, authorization boundaries, atomicity, cleanup/recovery and meaningful isolated tests. No APPLY, runtime activation, target calls, provider calls, workflow dispatch, target DDL/data/role changes, temporary target helper or customer fixture. Bounded completion: publish independently supported profile inputs and a reviewable source transition design, or record PARTIAL with the exact missing external provenance. If external input blocks completion, make the specific action requires_owner=true and link an exact owner/evidence item so existing selection reports OWNER_ACTION_REQUIRED; do not call PARTIAL completed or keep a generic executable placeholder. No repeated permission question for already authorized safe offline work. Creator aggregate stays IN_PROGRESS; learningState=UNDETERMINED, targetAccepted=false, applyAllowed=false and runtimeActivated=false. A catalog classifier outcome is a scoped observation, never target acceptance, learning-schema ABSENT/INSTALLED proof or authority to write. The catalog action and broad NBA-CREATOR-INTELLIGENCE remain consumed; no unchanged retry.
- Completion: PR #1207 head `3cd67cedbcdc051be855d09de8d5ea3225179217`, tree `8b06776701f45000aa6acb27fd7fc3c590ea7f37`, merge `08a4bfc82f080d58cbea5bde59e92244506c3e4e`; exact-head CI/native PG17 and independent review passed. Repository source package accepted and consumed; no target/runtime acceptance.
- Next: superseded by the accepted/consumed `NBA-CREATOR-FOUNDATION-TRANSITION-GENERATOR` source package in PR #1209. Do not start or implement it again; this released design lock grants no target action, and any target continuation requires a distinct protected action with current authorization and exact target binding.

## LOCK-FM-CREATOR-FOUNDATION-STAGING-CATALOG-20260926
- Task: FM-CREATOR-001
- Action: NBA-CREATOR-FOUNDATION-STAGING-CATALOG
- Risk: R3
- Status: RELEASED
- Holder: interactive Codex Builder
- Scope: one serialized read-only Staging catalog observation and private offline reference evaluation.
- Boundaries: Bounded owner-authorized read-only Staging catalog observation under FM-AUTH-CREATOR-FOUNDATION-STAGING-CATALOG-20260926, priority 2 under FM-DEC-024. Use only the reviewed PR #1204 catalog SELECT in its repeatable-read, read-only transaction against FanMind Staging vshyhvgcmrlagvfnvomc; bind fresh Staging project identity/health and exact reviewed source/query. Application-release context is separate: the live version probe is unavailable (browser ERR_BLOCKED_BY_CLIENT and public retrieval unavailable); retain only historical release 9652ae62928c70d8f39d8f184857a34fcd4de74f observed 2026-09-26T16:27:14.666Z with release_fresh=false and release_probe=UNAVAILABLE. This read-only database catalog observation does not depend on app runtime and provides no fresh deployed-version or runtime acceptance. Validate the actual successful final-head CI run/job and reference artifact, tested checkout and PR-head identities, manifest/source/query/catalog/provider/parent pins and hashes, parent RLS and authority-helper contracts, and independently reviewed Supabase provider-role provenance plus the full supported provider contract. Build/classify references offline with their SHA256 recorded outside the reference. CI fixture roles and the target under test are never their own approved provider-role reference. Missing or untrusted reference/profile/coverage means INCOMPLETE; the supported upstream provider profile is not a Hosted-default claim. Preserve actual LEGACY_EXACT/CURRENT_EXACT/DRIFT/INCOMPLETE without promoting it to feature acceptance. Keep targetAccepted=false, applyAllowed=false, learningState=UNDETERMINED and runtimeActivated=false. Record an actual separately dated observation receipt and private credential/artifact cleanup; no result is claimed yet. No schema APPLY, target DDL/data/role changes, temporary helper, customer fixture, runtime activation, provider/model call, workflow dispatch or Production/Billing/Restore/Mobile mutation. Existing user authorization covers this narrow read-only continuation; no repeated permission question. Keep NBA-CREATOR-INTELLIGENCE CONSUMED and the failed learning VERIFY consumed.
- Recovery: private credential/catalog cleanup; no target repair or schema rollback.
- Release condition: actual scoped observation and canonical receipt, including an explicit INCOMPLETE/DRIFT outcome when applicable.


- Actual release: Actual read-only Staging catalog observed `2026-09-26T18:24:28.937033Z`; application release probe UNAVAILABLE; historical release `9652ae62928c70d8f39d8f184857a34fcd4de74f` observed `2026-09-26T16:27:14.666Z` is context only from `project-memory/receipts/chat-admin-manual-flow-36255475314-1-acceptance.json`, not a current release binding; query SHA256 `252951c7b64adda2e52c92f2d2b141390e79275db61d09460d92bb7509ff2436`, private catalog SHA256 `c004ae7e7feacb2c286cc6cfe53f479b2fe3677663118011ee9deaed8ca651bc`. Classifier outcome `INCOMPLETE`; blockers `reference_pin_missing,auth_uid_provider_contract_missing`; trusted comparison not performed because reference/profile evidence is missing; the classifier returned an empty differingSections list, which is not a no-drift verdict. Credential disposition `NOT_CREATED` and private artifact disposition recorded at `2026-09-26T18:33:33.512088Z`. Actual redacted receipt: `project-memory/receipts/creator-foundation-staging-catalog-observation.json`; immutable source acceptance: `project-memory/receipts/creator-foundation-preflight-pr1204-source.json`.
- No retry: Creator aggregate stays IN_PROGRESS; learningState=UNDETERMINED, targetAccepted=false, applyAllowed=false and runtimeActivated=false. A catalog classifier outcome is a scoped observation, never target acceptance, learning-schema ABSENT/INSTALLED proof or authority to write. The catalog action and broad NBA-CREATOR-INTELLIGENCE remain consumed; no unchanged retry.

## LOCK-FM-CREATOR-FOUNDATION-RECONCILIATION-20260926
- Task: FM-CREATOR-001
- Action: NBA-CREATOR-FOUNDATION-RECONCILIATION-PREFLIGHT
- Risk: R3
- Status: RELEASED_MERGED_VERIFIED
- Holder: interactive Codex Builder
- Scope: source-only classifier/export/tests and canonical receipt; one serialized Creator action.
- Contracts: FM-CONTRACT-DISCLOSURE-DELETE-001 / FM-IGATE-DISCLOSURE-DELETE-001.
- Boundaries: Repository-only Creator foundation reconciliation preflight, priority 2 under FM-DEC-024 and existing autonomous source authorization. Pin the accepted Sept11 foundation/PT409 artifacts and current Sept19 contracts; implement a SELECT-only catalog export and offline classifier for LEGACY_EXACT/CURRENT_EXACT/DRIFT, with explicit INCOMPLETE when coverage or trusted reference is missing. Check exact helper/RPC/policy/ACL contracts and reviewed Supabase platform-role provenance; include historical/current and corruption regression coverage. No target DDL, temporary fake function, role revocation, workflow dispatch, schema APPLY, runtime activation, provider call or customer fixture. Keep the broad Creator action consumed. An atomic forward transition is a distinct later scope after a proven baseline.
- Release condition: tested/reviewed exact source, normal PR completion and canonical receipt.


- Final source release: PR #1204 final head `092e89ebb9757af2046f174796282bb237ddadd8`, source tree `2edf4d31418183fdddb71bd1cd7e95cad1933415`, verified merge `2a3af587593035a2975992744b2a9bf7a7f59783` at `2026-09-26T18:17:04Z`; final CI run `36261538537`, attempt 1 / job `108458188956` on tested checkout `f8d6083423bba16794896e64f6922f666debbee2` succeeded; independent final review had no P1/P2. CI reference artifact `10912722295` / SHA256 `26696239c1e7086faad0d461aaf5f68b41d237f66e3c2c4ca43a7be2b0bbcbd9`. Receipt: `project-memory/receipts/creator-foundation-preflight-pr1204-source.json`.
- Boundary: Only the PR #1204 repository source package is accepted. Provider-profile trust and actual target catalogs remain separate; missing references or profile coverage yield INCOMPLETE. Creator aggregate stays IN_PROGRESS; learning schema remains UNDETERMINED. No target acceptance, APPLY, runtime activation or provider action is inferred.

## LOCK-FM-CREATOR-CONFIRMED-CHAT-VERIFY-20260926
- Task: FM-CREATOR-001
- Action: NBA-CREATOR-CONFIRMED-CHAT-STAGING-VERIFY
- Risk: R3
- Status: RELEASED
- Result: Protected read-only run 36254337623, attempt 1 / job 108438159538, exact reviewed/deployed d91405d67792aa65a14964553a09a36fa0c87de0, failed at 2026-09-26T16:07:56.0581882Z with verify_query_failed; private passfile removal succeeded. Independent exact SQL replay identifies creator_learning_foundation_missing: creator_workspace_access_allowed(uuid) is absent. Additional read-only checks identify two platform-role contract mismatches and two ungated Creator member-read policies. This is a reconciled failed observation, not a successful verifier or ABSENT/INSTALLED proof.
- Evidence: `project-memory/receipts/creator-confirmed-chat-verify-36254337623-1.json`.
- Release: bounded read-only attempt and diagnostic countercheck complete, no target writes or unresolved passfile lifecycle; feature verification remains blocked.

## LOCK-FM-CHATADMIN-MANUAL-FLOW-20260926
- Task: FM-CHATADMIN-002
- Action: NBA-CHATADMIN-MANUAL-FLOW
- Status: RELEASED
- Holder: interactive Codex Builder
- Risk: R4 parent Staging acceptance; bounded source correction R3.
- Baseline: `dd4ee6b65772e5833a09077a04c96254934067f9`.
- Scope: Character-bound composer/response isolation, actual runtime negative tests, reviewed Staging preparation and manual application-flow acceptance under FM-AUTH-CHATADMIN-MANUAL-FLOW-20260926. Serialize all ChatAdmin source/target work against this lock.
- Contracts: FM-CONTRACT-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-AI-001 / FM-GOLDEN-CHATADMIN-001.
- Release: current-head tests/CI, independent review, normal merge; target completion additionally requires exact reviewed Staging release, real manual flow and negatives, temporary-fixture cleanup plus independent countercheck. Source completion never closes target acceptance.
- Recovery: ordinary source revert; temporary fixture cleanup restricted to exact recorded synthetic identities, with baseline/zero-residue proof. No real capability grant or customer deletion.
- Deployment prerequisite reconciliation: after #1193/#1194 merged, two protected deploys exposed ambient test assumptions and deletion of generated release state. This lock also covers the minimal reviewed source-copy preservation and exact unchanged live-metadata recovery; existing Billing/capture proofs must be retained, never fabricated. No schema, secret-file, Stripe or Billing-setting mutation is in scope.
- Final release: run `36255475314`, attempt 1 / job `108441348490`, reviewed/deployed main `9652ae62928c70d8f39d8f184857a34fcd4de74f`; all required same-run probe/browser/verify/cleanup/absence/manual PASS markers; independent cleanup `2026-09-26T16:29:38.790838Z`, schema/RLS/ACL `2026-09-26T16:29:38.136543Z`, sessions `2026-09-26T16:29:38.790838Z` and Production absence `2026-09-26T16:29:39.531953Z`. Receipt: `project-memory/receipts/chat-admin-manual-flow-36255475314-1-acceptance.json`.
- No duplicate continuation: Only synthetic Staging application acceptance is closed. Real capability grants, private image-storage APPLY and aggregate Production activation remain separate/open. No external social/fan message delivery, automatic send or Production ChatAdmin data/schema/capability mutation occurred; normal application deployments from reviewed main merges remain distinct; prior schema APPLY and DB/RLS ACCEPT remain consumed.

## LOCK-FM-CHATADMIN-STAGING-ACCEPT-RECONCILE-20260926
- Task: FM-CHATADMIN-002 / NBA-CHATADMIN-STAGING-ACCEPT
- Status: RELEASED_MERGED_VERIFIED
- Risk: R4 evidence reconciliation; repository documentation only.
- Holder: autonomous FanMind Builder
- Baseline: exact main `7655aed2cae6ff3588207fee6f2227fd5b8db41c`.
- Scope: reconcile successful protected ACCEPT run `36238536613` attempt 2 / `108396358120`, its failed attempt-1 history, independent rollback/zero-row/RLS/Production countercheck, close DB/RLS gate and expose the distinct manual application-flow gate.
- Safety: no additional SQL, capability grant, customer/provider send, Production/Billing/Restore/Mobile mutation or repeat ACCEPT is authorized by this lock.
- Final release: PR #1189 final head `8eee77b76a9273b9652920254d6d635cca6bbaf4` passed all triggered exact-head workflows; independent exact-head review reported no major issues after the blocking P2 correction, all threads were resolved, and normal squash merge produced `a1af8f5742958e5e666ae3f361e388b8a4cf922f`.

## LOCK-FM-CHATADMIN-STAGING-APPLY-RECONCILE-20260926
- Task: FM-CHATADMIN-002 / NBA-CHATADMIN-STAGING-APPLY
- Action: NBA-CHATADMIN-STAGING-APPLY
- Status: RELEASED_MERGED_VERIFIED
- Risk: R4 evidence reconciliation; repository documentation only.
- Holder: autonomous FanMind Builder
- Baseline: exact main `d2af392dfa099da8d675481bb343154d829743ff` after #1186.
- Scope: reconcile already completed protected APPLY `36235870895` / `108387398410`, independent Staging/Production read-only postflight, finishline/dependencies/authorization/next-action state; no additional target mutation.
- Final release: PR #1187 final head `85b1b7e40cf1767c8439d7a32dd2c10ffc87ff8a` passed all triggered exact-head workflows and independent review with no unresolved blocking thread, then squash-merged as `7655aed2cae6ff3588207fee6f2227fd5b8db41c`.
- Safety: this lock authorizes no APPLY/ACCEPT retry, SQL, real capability grant, Production/provider/customer/Billing/Restore/Mobile mutation.

## LOCK-FM-CREATOR-NEXT-ACTION-RECONCILIATION-20260926
- Task: FM-CREATOR-001
- Status: RELEASED_MERGED_VERIFIED
- Risk: R2
- Holder: autonomous FanMind Builder
- Baseline: exact main `2aaf225fec29fd91c20f822185c770f87eb3d10d`.
- Scope: consume only the exhausted broad Creator action, correct its canonical completed-step wording, harden the existing truth-drift invariant and add the focused regression plus bounded Project-Memory reconciliation.
- Parallel safety: serialize Creator/NBA/Project-Memory selection changes until this reconciliation is verified; no second Creator worker is admitted.
- Forbidden: product feature expansion, SQL APPLY, protected Staging/Production/runtime/provider/customer/Billing/Restore/Mobile mutation, secrets or direct main writes.
- Release condition: focused regression, manager contract, truth/drift/quality/status checks, exact diff countercheck, commit/PR current-head CI and one independent review with P1=0/P2=0/no blocking threads.
- Recovery: ordinary repository revert; no external state changes.
- Historical local release: clean implementation head `0eb05fddaa92a3e9b865ffc1261964e50ff41c80` passed focused negative/regression proof, 1,548 Operations tests with 0 failures, and all local Manager/Memory/drift controls before publication.
- Review continuation: reacquired on the same PR for the P1 stale `OPEN_LOOPS` authorization and P2 legacy-action reactivation gap; no second Creator scope or PR is created.
- Historical review-fix release: correction head `33cc31b62b98cc3d125a4cd60792a4717168eca1` passed focused negative coverage and the full Operations suite with 0 failures; the final publication evidence is recorded below.
- Final release: PR #1186 final head `a5e9880ad14961143ecee2611da921d8ec1e07fe` passed all triggered exact-head workflows and independent review with no unresolved blocking thread, then squash-merged as `d2af392dfa099da8d675481bb343154d829743ff`. No worker remains reserved by this lock.

## LOCK-FM-CREATOR-VOICE-EVIDENCE-SUMMARY-20260925
- Task: FM-CREATOR-001 / NBA-CREATOR-INTELLIGENCE
- Action: NBA-CREATOR-INTELLIGENCE
- Status: RELEASED_MERGED_VERIFIED
- Risk: R2
- Holder: autonomous FanMind Builder
- Baseline: exact main `094334c38e9942affe7e8100aeb02df45808e530`.
- Released by: PR #1184 final head `12924950dfcfee263c48774c16c667d9bd5c6167`, eight green required exact-head checks, resolved P2 thread, exact-head independent review with no major issues, normal squash merge `2dace28f6ab631261c60da1f3aa7920eaa40c849` and post-merge source/test blob verification.
- Scope: privacy-safe aggregate evidence summary for an already validated Creator voice-onboarding dataset plus direct tests/docs/Project-Memory only.
- Parallel safety: serialize Creator voice/onboarding/quality work against this lock. No second worker may touch the same onboarding contract or voice-evidence semantics.
- Forbidden: real private sample content in Git, automatic voice/profile derivation or approval, model/provider call, persistence/schema/APPLY, Staging/Production/customer/Billing/Restore/Mobile mutation.
- Release condition: focused/full CI, negative/privacy regression, exact-head independent review with P1=0/P2=0/no blocking threads, normal merge and post-merge reconciliation.
- Recovery: repository revert only.

## LOCK-FM-CREATOR-VOICE-ONBOARDING-20260925
- Task: FM-CREATOR-001 / NBA-CREATOR-INTELLIGENCE
- Action: NBA-CREATOR-INTELLIGENCE
- Status: RELEASED_MERGED_VERIFIED
- Risk: R3
- Holder: autonomous FanMind Builder
- Baseline: exact main `aee02274f35c3c346c12710f98b84144c6f53077`.
- Released by: PR #1182 final head `4ce84791a01efa1ebe99293243bd4d70428edb19`, all required exact-head checks green, exact-head Codex review with no remaining major findings, zero unresolved threads, squash merge `134d1ba100aaa1dbae734c9db19c076e5c513b52` and post-merge repository content verification.
- Scope: `src/lib/creatorVoiceOnboarding.mjs`, `tests/creator-voice-onboarding.test.mjs`, Creator onboarding documentation and bounded Project-Memory reconciliation only.
- Parallel safety: serialize all Creator voice/onboarding/quality work against this lock; no second worker may touch the same Creator contract, samples, profile semantics or Project-Memory records.
- Acceptance: 30–100 same-Workspace/same-Creator confirmed manual outbound messages only; deterministic negative tests reject AI drafts, inbound/unconfirmed/cross-tenant/duplicate/future evidence.
- Forbidden: private real messages in Git, model/provider invocation, persistence/schema/application, Staging/Production/provider/customer mutation, automatic profile update/send, Billing/Restore/Mobile.
- Release condition: exact current-head required CI green, one independent review for the material head with P1=0/P2=0/no blocking threads, normal merge, then post-merge reconciliation.
- Recovery: repository revert only.

## LOCK-FM-GOV-BUILDER-MANAGER-SLOTS-20260924
- Task: FM-GOV-BUILDER-MANAGER-002
- Status: RELEASED_MERGED_VERIFIED
- Risk: R2
- Holder: autonomous FanMind Builder
- Baseline: exact main `5ca91a63ae9f6df0871830269d4ac987d7b3f2c9`.
- Scope: Builder Manager worker-slot semantics, embedded manager regression tests and exact Project-Memory reconciliation only.
- Parallel safety: governance-only; no product/runtime/provider/database scope.
- Forbidden: owner/protected action dispatch, Staging/Production/provider mutation, SQL APPLY, Billing/Restore/Mobile mutation, direct main write.
- Release condition: satisfied by PR #1180 final head `8f672bfad8c7124b8bd440f3deb1fb4b34873829`, 8/8 required checks green, independent exact-head review complete with P1=0/P2=0/no blocking threads, and normal squash merge `2c4954048d3ca359ac96978764b46e435854f0f4`. Post-merge manager recomputation is performed in the enclosing reconciliation.
- Recovery: repository revert only.

## LOCK-FM-CREATOR-CONFIRMED-CHAT-20260919
- Task: FM-CREATOR-001
- Status: RELEASED_FOR_PR
- Risk: R2
- Holder: Codex
- Baseline: local main snapshot `ccfe0ccef743e889d4ea16d454282cf66e465ed9`; remote/GitHub refresh unavailable because this workspace has neither an `origin` remote nor authenticated `gh`.
- Scope: #1138 memory reconciliation plus repository-only confirmed-chat learning contract and deterministic synthetic quality harness. No schema Apply, provider/model call, Production/Staging write, payment, real account mutation or Mobile work.
- Evidence: strict boundary and nullable-outcome negatives, edit-distance metrics, Creator regressions, lint/type/build and Project Memory checks.
- Recovery: bounded source/docs revert; no external rollback.
- Local closeout: implementation and negative tests are verified; Project Memory selection is reconciled. The lock is released for the single canonical PR, but the work is not remotely reviewed, merged, deployed or runtime-accepted. Do not create a duplicate PR or infer persistence/activation.

## LOCK-FM-SOCIAL-INBOUND-20260919
- Task: FM-SOC3-001 / FM-CR-044
- Status: RELEASED
- Risk: R3
- Holder: ChatGPT/Codex
- Baseline: Production/main `a5fb5e133d3ef49f745bed6d3e599d24d73bb493`; Admin-CRM login is owner-confirmed working; current Production read-only count is zero Facebook/Instagram connections for Admin-CRM workspaces.
- Scope: current-main Facebook/Instagram inbound continuation only. Reuse existing OAuth, explicit Facebook Page selection, Instagram Professional binding, encrypted server tokens, bounded initial DM import, incremental sync/webhooks, tenant isolation and no-auto-send. Port only still-valid evidence/copy from stale #1121.
- Evidence plan: current-head focused Social/Meta/core-flow tests, build/lint/truth/memory/drift, Browser E2E, CodeQL and independent review. Provider account/consent/App Review/permissions remain external.
- Safety: no DB migration, real user grant, Stripe/Tax/payment, Meta provider mutation, automatic send, OnlyFans bypass or Mobile work in this repository lock.
- Recovery: bounded source/docs revert. Existing provider/data state is untouched.
- FM-CR-045 placeholder follow-through: Production owner test proved the current runtime carries example Meta OAuth values; source may only add fail-closed validation/UI/sync controls. Real App ID/secret/callback/provider permission changes stay outside this repository lock and require secure owner action.
- Canonical PR: #1138 only. #1139 is duplicate/superseded and carries no separate lock; its review findings are acceptance inputs for this same lock.
- Review follow-through requires current-token comment scopes, per-commenter thread identity, provider timestamps, Page-self-comment exclusion and validated callback return origin before release. Keep the lock active until exact-head CI and independent review are clean.
- Second review follow-through additionally requires complete nested-comment pagination (no silent 50-comment truncation) and preserved media attachments/media-only context before release.
- Third review follow-through additionally requires unknown timestamps last plus bounded per-request comment persistence with durable continuation using only the existing comment-status columns; no DB/schema mutation is authorized.
- Fourth review follow-through additionally requires a durable completed provider high-water separate from pending/error state and a bounded recent 25-post feed window that does not fail on older feed pages. Comment pagination remains strict; no schema change is allowed.
- Final review follow-through additionally requires active-app-origin callback binding, per-connection single-flight manual comment sync and oldest-first provider-time persistence. Keep release blocked until the new exact head is green and independently reviewed with no P1/P2.
- Released by the canonical #1138 receipt: final head `cea0d43108187a4dcd2510f17798f250d4a3c429`, merge `ccfe0ccef743e889d4ea16d454282cf66e465ed9`, Production Deploy `35450031498`, Production Audit `35450097882`, Public Go-Live Readiness `35450097892`. Remaining real Meta configuration/acceptance is owner/provider action, not a continuation of this repository lock.

## LOCK-FM-REG-003-LOGIN-BILLING-REDIRECT-20260919
- Task: FM-REG-003 / FM-CR-043
- Status: RELEASED
- Risk: R2
- Holder: ChatGPT
- Baseline: Production/main `630aef3ccb53fed9b46284cb1d4bf1825a57687e`; real owner browser evidence after successful permanent Admin-CRM grant.
- Scope: correct active Admin-CRM routing so it never falls through to generic Starter billing; guard direct Billing start/checkout/pending/success/cancel/suspended surfaces. Blocked/expired Admin-CRM stays on `/workspace/access-paused`.
- Evidence: exact Production row is already correct and payment-free; focused regression, full CI/build/security, independent review, normal Production deploy/version, then owner re-login using the same already-granted account.
- Safety: no database migration, regrant, payment, Stripe/Tax, Social provider, Mobile or account mutation. Do not repeat registration or the Admin grant.
- Recovery: ordinary source revert; Production Admin-CRM data remains unchanged.
- Released: PR #1136 merged as `a5fb5e133d3ef49f745bed6d3e599d24d73bb493`; Production deploy `35434847795` passed and the owner confirmed the same already-granted account reaches CRM. Do not repeat registration/grant/database rollout.

## LOCK-FM-DAILY-SETUP-UI-20260914
- Task: FM-REG-001; Risk: R2; Holder: Codex; Status: RELEASED_PRODUCTION_CONFIRMED.
- Released by: #1125 final head `423f82d67fd15d633d020c4f92da7f744e181416` -> merge `8694986f7d25639ccbdf67b23c40f88bd175f972`; durable completion receipt records Production deploy `34886792334`, audit `34886957898` and readiness `34886957948`.
- Scope: current owner-narrowed Daily setup UI only, existing branch fix/daily-admin-visibility-20260914 and single PR #1125. Broader Admin control and duplicate #1126 are superseded for this release.
- Evidence: actual rendered setup regressions including unavailable readiness, persisted preference and absence of automatic provisioning; independent final-diff review; all current-head CI; normal deploy and exact live /api/version SHA.
- Closeout: the final #1125 receipt releases this bounded lock and records deployment/browser instructions; no subsequent work starts. DB/provisioning remains separate. Recovery is a normal reviewed source revert, with no data migration or provider transaction to undo.

## LOCK-FM-CREATOR-META-FINISH-20260911
- Task: FM-CREATOR-001 / FM-SOC3-001 / FM-CR-033
- Status: RELEASED
- Final receipt: #1108 source/current-head review, Verify 34628681395, Upgrade 34628886294 and real acceptance 34629009649 plus independent cleanup/member revocation/post-read are accepted for this bounded package. Remaining Creator/UI/delete/quality/provider work stays open, including independent deployed-flag verification. STARTED_WORK, EXTERNAL_ACCEPTANCE and EV-CREATOR-STAGING-FOUNDATION-20260911 reconcile this bounded release; no whole-runtime acceptance is claimed.
- Risk: R4
- Holder: Codex
- Baseline: current main d19254f06da3205a954e903f72e5c5b6928de3ab, verified local tree 79e9d176cb4c922e67456c741d933fba4d08250d; #1104 final receipt read.
- Scope: automatic bounded Meta first import after verified connection, one-style legacy conformance and protected Creator Staging rollout. Existing provider and processing gates remain required; no paid activation or Android changes.
- Evidence plan: callback/tenant/failure behavior tests, actual PG17/schema/rollback, browser tests and current reviewed PR checks; independent target postflight before any activation claim.
- Recovery: bounded source revert, fail-closed target checks and transactional schema apply; preserve all pre-existing data and no automatic schema deletion.

# Work Locks

## LOCK-FM-SOCIAL-CONNECT-FLOW-20260911
- Final closeout: #1104 final receipt supersedes earlier checkpoints. Source/main d19254f0, Apply 34591339718, independent Staging postcheck and Staging Deploy 34591566257 are complete; no repeat installation.
- Current checkpoint: #1103 source is published as 3df6f5f8. Continue only the controlled Staging grant correction and its Verify/Apply/Postflight; observed failed Apply left zero Social objects. The original source publication is not reopened.
- Task: FM-SOC7-001 / FM-CR-032
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Baseline: verified main 95bbd13a1a579a0c6c9361d81e4a7bf912637879, exact tree 6cb730ebd069ebe03f585f70e9ce826635b5975a; final #1102 source receipt read.
- Scope: official sign-in/return UI, server-authorized once-only X initial preview and isolated Staging schema control. No Production SQL or provider activation; no Backup implementation changes.
- Evidence plan: independent provider docs, browser navigation, real PostgreSQL 17 constraints/duplicate/rollback/schema comparison, negative route/target tests and required current-head PR checks. Existing Production audit failure is retained and cannot support fresh operational acceptance.
- Recovery: default-off source revert; transactional target apply with pre/postflight. A partial or indeterminate schema stops for read-only verification, never automatic drop or retry.

## LOCK-FM-SOCIAL-OAUTH-20260911
- Task: FM-SOC7-001 / FM-CR-031
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Scope: owner explicitly resumes TikTok and X/Twitter connection engineering. Official OAuth, encrypted account-bound storage, bounded read-only X DM adapter and honest channel capability UI; one text writing style per account. Discord remains later.
- Closeout: final PR #1102 receipt releases this bounded source lock. The preceding publication is complete; its separate Backup audit failure and real provider prerequisites remain open.
- Baseline: current main 25c042ba4bb2df134bad7484c951cf04681c1f26; #1101 final receipt releases the documentation lock. Creator Staging source draft cd5cac7c remains separately retained, unapplied.
- Evidence plan: independent provider documentation, negative OAuth/tenant/token tests, real PG17 isolation/rollback checks, route/UI and current-head CI. Fixtures cannot prove external access.
- Recovery: disabled-by-default runtime, controlled SQL only, bounded code revert; disconnect deletes local encrypted credentials. No automatic send or paid provider purchase.

## LOCK-FM-CREATOR-STYLE-20260911
- Task: FM-CREATOR-001 / FM-CR-030
- Status: RELEASED
- Risk: R1
- Holder: Codex
- Scope: one text writing style per user/Creator account and future manager context, documentation only. No takeover of the separately prepared Creator Staging rollout.
- Evidence plan: current source/constraint comparison, final diff, existing truth/memory controls and enclosing PR checks.
- Recovery: bounded documentation revert.

- Reconciled 2026-09-11 from PR #1101 final receipt; previous publication is complete and is not reopened by the Social OAuth task.

## LOCK-FM-CREATOR-CLOSEOUT-20260910
- Task: FM-CREATOR-001 / FM-CR-029
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Scope: evidence/status closeout, fresh #874 revision binding and correcting the public Phase-7 preparation category. No schema/flag/provider/Android/paid activation.
- Evidence plan: existing release proof, reviewed reader diff, memory/truth and required exact-head CI; final publication/release in enclosing PR receipt.
- Recovery: bounded reader revert; historical evidence is retained.


- Reconciled 2026-09-11 from PR #1100 final receipt; previous publication is complete and is not reopened by the Social OAuth task.

## LOCK-FM-CREATOR-SOCIAL-20260910
- Task: FM-CREATOR-001 / FM-SOC3-001 / FM-SOC7-001
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Acquired: 2026-09-10
- Scope: new owner-authorized Creator/Social implementation and current roadmap; no takeover of Restore/provider/Android operational locks.
- Evidence plan: isolated schema/isolation tests, route/policy behavior, reviewed diff and exact-head CI/publication.
- Recovery: additive controlled schema and bounded source revert; no real platform messages or financial mutations.

- Release evidence: FM-EV-CREATOR-20260910 / #1099; 14 CI checks, exact Deploy/Audit/Readiness and live Roadmap countercheck complete. Whole Creator phase remains open.

## LOCK-FM-BILL-003-20260910
- Task: FM-BILL-003 / FM-CR-028
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Acquired: 2026-09-10
- Scope: paid-activation source/rollout preparation, independent from closed catalog/security locks.
- Evidence plan: current-commit behavior and CI, exact release and separately controlled target-bound operations when prerequisites are satisfied.
- Recovery: bounded code revert; no automatic charge or consent relabeling.

- Latest closeout: PR #1098 final receipt proves source publication, releases the work lock and records the owner tax/UID deferral. Earlier pending-publication instructions in this historical checkpoint are superseded; no repeat publication or activation now.

## LOCK-FM-BILL-002-RECONCILIATION-20260910
- Task: FM-BILL-002 / FM-CR-027
- Status: RELEASED
- Risk: R1
- Holder: Codex
- Acquired: 2026-09-10
- Scope: source-documentation reconciliation only. The original publication lock is already released by PR #1096's final receipt; no runtime lock is acquired.
- Evidence plan: independent release/check/run evidence plus existing documentation controls and unchanged finishline gates.
- Recovery: bounded documentation revert.

- Released: source reconciliation counterchecked on 2026-09-10; the reviewed enclosing documentation PR carries any review correction. No application, database or provider action was performed.

## LOCK-FM-SEC-001-AUTH-PROTECTION-20260910
- Scope extension before action: apply the same single leaked-password protection setting to isolated FanMind Staging vshyhvgcmrlagvfnvomc. Fresh project list and authenticated UI confirm this separate healthy target in the existing Pro organization; its switch is unchecked. Owner full Security completion and secure sign-in authorization persist. No other setting or SQL change.
- Task: FM-SEC-001
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Authorization: owner requests full release/security completion; owner selected GitHub in the secure Supabase sign-in handoff.
- Scope: enable only Prevent use of leaked passwords for verified FanMind Production drqkpdvtbbrrdwmtrodz; preserve email confirmation, other password settings, OAuth, secrets and sessions.
- Preflight: authenticated UI confirms FanMind/main Production in the existing Pro organization; this exact switch is unchecked. Current independent advisor reports disabled.
- Recovery: reversible provider switch if an actual regression requires reviewed recovery; no password, identity, account or database modification.
- Next: save the one switch, re-open provider settings and independently query advisors.


- Completed/released: Production drqkpdvtbbrrdwmtrodz and isolated FanMind Staging vshyhvgcmrlagvfnvomc: Prevent use of leaked passwords enabled through the authenticated provider UI. Saved and reopened switches are checked; independent advisors at 16:11:50Z (Production) and 16:19:32Z (Staging), 2026-09-10, no longer report auth_leaked_password_protection. Production retains only 14 service-only RLS INFO findings; Staging retains 29 INFO findings and two intentional-RPC warnings pending bounded exception review. No new approval, purchase, email, account, password, session, secret or SQL mutation was needed.

## LOCK-FM-SEC-001-PRODUCTION-HARDENING-20260910
- Task: FM-SEC-001
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Authorization: current owner request to fully release and finish Security, FM-AUTH-THREE-OFFERS-PUBLISH-20260910.
- Exact target: existing FanMind Production on 9a6e9d016cb0928e58b89c6c2d5b6183379c50ed.
- Scope: once-only existing checksum-pinned trigger hardening Apply, followed by read-only Verify and advisors. No customer rows, RLS policies, new credentials or new grants.
- Preflight: read-only workflow 34495654500 has green before/after Production audits and expected hardening_not_ready on the existing four-function legacy state; offline checksum check passed.
- Recovery: reviewed SQL is transactional; an incomplete apply rolls back. Successful hardening is retained unless a separately reviewed recovery requires a change.


- Completed/released: 2026-09-10. Production Apply 34496892707 / job 102937525772 returned applied; independent Verify 34497099991 / job 102938240926 returned verified. Full before/after Production audits passed on 9a6e9d016cb0928e58b89c6c2d5b6183379c50ed. Supabase advisors at 2026-09-10T15:38:41Z independently show no mutable-search-path or browser EXECUTE warning for these trigger functions. No other database or Auth action is included.

## LOCK-FM-BILL-002-20260910
- Task: FM-BILL-002 / FM-CR-027
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Acquired: 2026-09-10
- Scope: owner-requested three-offer publication and current acceptance reconciliation on exact baseline 9a6e9d016cb0928e58b89c6c2d5b6183379c50ed.
- Evidence plan: local commercial/negative tests, exact-head CI, reviewed PR, exact release plus external read-only counterchecks.
- Recovery: bounded source revert; no re-created prices, automatic charge, destructive cleanup or retry of rejected Restore access changes.

- Released: 2026-09-10 by the final PR #1096 receipt after exact-release Deploy/Audit/Readiness. Release 0b54ffba3e46757f47e1a3a1c6c4696d6e26b098; this source entry now matches that receipt. Full paid activation remains separate.

## LOCK-FM-REG-002-20260910
- Task: FM-REG-002 / FM-CR-026
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Acquired: 2026-09-10
- Scope: registration/Auth UI and normal reviewed Web publication; independent of existing Restore/Mobile/AI locks.
- Evidence plan: source/behavior tests, negative callback/commercial boundaries, CI, exact release and public DE/EN browser inspection.
- Recovery: unchanged isolated-release rollback and source revert; no DB migration, terms-evidence rewrite or Stripe mutation.
- Verification: PR #1095 final publication and lock release are confirmed by its enclosing receipt. The newer catalog release #1096 is also confirmed. No account-code release lock remains held; full external activation stays open.

- Released: PR #1095 is PRODUCTION_CONFIRMED at 9a6e9d016cb0928e58b89c6c2d5b6183379c50ed; deployment 34493661010, independent audit 34493830507 and public readiness 34493830467 succeeded. Its final PR receipt releases the lock. This closes the account-only Web publication, not genuine email delivery or paid Workspace/Checkout acceptance.

## LOCK-FM-STATUS-001-20260910
- Task: FM-STATUS-001
- Status: RELEASED
- Review closeout: 2026-09-10 after canonical-reader reconciliation and 76 passing relevant existing tests; no runtime lock or provider action. Enclosing-PR publication remains the final step.
- Released after reconciliation: 2026-09-10; full product-truth command, 22 existing Push-delivery tests and three negative documentation probes pass. Final-head CI and enclosing-PR publication remain required.
- Reacquired: 2026-09-10 to reconcile the stale product-truth assertion discovered in PR #1094 CI; no runtime lock is acquired.
- Risk: R2
- Holder: Codex
- Acquired: 2026-09-10
- Scope: owner-requested status reconciliation for Staging, Android signing, Push and completed #1089 release tasks. Historical FM-SEC-002/FM-REG-001 locks are reconciled only from their merged and deployed exact-head evidence; other locks are unchanged.
- Evidence plan: GitHub commit/workflow facts, executable source import inspection, existing documentation governance and unchanged finishline gates.
- Recovery: revert only the documentation patch; no protected operation.

- CI reconciliation: PR #1094 first head 2c36651e failed only the product-truth assertion requiring the historically false heading "Kontrollierter Ledger – vorbereitet, nicht angewendet". Scope explicitly expands to that existing documentation assertion in scripts/verify-product-truth.mjs: require the proven ledger evidence and the still-missing delivery path while preserving every runtime/Production gate. Revalidate with the full existing truth command and meaningful negative documentation probes. No activation or runtime implementation is included.

- Review scope reconciliation: address PR #1094 P1/P2 by synchronizing the relevant canonical Mobile/Push readers and reviewed source-of-truth fingerprint, and separating Web package publication from verified Mobile source changes whose signed publication remains open. No runtime activation or new build.

## LOCK-FM-ROADMAP-VISIBLE-20260910
- Task: FM-ROADMAP-001
- Status: RELEASED
- Released: 2026-09-10 after green exact-release deploy/audit/readiness and independent public DE/EN/layout countercheck.
- Risk: R4 (normal Web release)
- Holder: Codex
- Acquired: 2026-09-10
- Scope: approved public roadmap and visible open-point reconciliation through PR #1090; no takeover of runtime/Restore/provider work.
- Evidence plan: current main preservation, complete current-head CI, DE/EN render, Production deploy/version and public roadmap countercheck.
- Recovery: existing isolated-release rollback and bounded roadmap revert; no persistent data change.

## LOCK-FM-ROADMAP-CREATOR-20260910
- Task: FM-ROADMAP-001
- Status: RELEASED
- Risk: R2
- Holder: Codex
- Acquired: 2026-09-10
- Released: 2026-09-10 after local implementation/countercheck; publication/CI remains tracked in FM-ROADMAP-001.
- Scope: roadmap, translations, canonical scope and deferred Creator work bookkeeping; no existing operational lock is taken over.
- Evidence plan: exact-main diff, existing truth/memory checks and no premature Creator selection or sales dependency.
## LOCK-FM-SEC-002-20260910
- Task: FM-SEC-002 / FM-CR-024
- Status: RELEASED
- Released: 2026-09-10 after fresh reconciliation of merged PR #1089, all final-head checks and exact-release deployment/audit/readiness. This closes only the completed code/publication scope; external acceptance and other work locks are unchanged.
- Risk: R3
- Holder: Codex
- Scope: bounded security dependencies and current release verification.
- Recovery: controlled application patch; no database, provider or mobile store publication.

- Scope split after review: release covers the source patch/CI and Web publication only. Mobile signed publication of #1089 is retained under FM-MOB-001; the old Preview is not patched-build evidence.

## LOCK-FM-REG-001-20260910
- Task: FM-REG-001 / FM-CR-023
- Status: RELEASED
- Released: 2026-09-10 after fresh reconciliation of merged PR #1089, all final-head checks and exact-release deployment/audit/readiness. This closes only the completed code/publication scope; external acceptance and other work locks are unchanged.
- Risk: R3
- Holder: Codex
- Acquired: 2026-09-10
- Scope: existing Web recovery redirect/callback handling and synthetic verification only; independent of the blocked Restore password action.
- Evidence plan: environment separation, malformed/duplicate/wrong-type callbacks, immediate URL cleanup and positive verified-user flow.
- Recovery: repository revert; no external credential, provider or database mutation.

## LOCK-PR1088-REVIEW-20260910
- Task: FM-AI-001 / FM-RST-001
- Status: RELEASED
- Released: 2026-09-25 stale-lock reconciliation. PR #1088 publication closeout records final head `83213f6007ac558617ffe9eff9ec37d816ff3c0e`, all seven exact-head workflows green, all three review threads resolved, squash merge `7004c9ea44c98f125fbd7988a2557cf356693b36` independently verified on main, and the documentation-review lock released. CTR-FM-AI-AUTH-20260910 and owner host authentication remain separate open blockers and are not accepted by this release.
- Risk: R4 repository-only reconciliation
- Scope: PR #1088 review correction and redacted owner-authorized SSH receipt. Does not authorize any AI/DB/provider operation.
- Evidence: historical exact-head publication evidence is closed; protected AI authorization and host-login acceptance remain separate.

## LOCK-FM-RST-SSH-20260910
- Task: FM-RST-001
- Status: PAUSED
- Worker accounting: PAUSED preserves the unresolved owner host-authentication blocker but is not a running Builder worker. Any future SSH attempt requires a fresh owner-authorized execution transition; no retry is authorized by this record.
- Risk: R4
- Scope: new owner-approved single-source SSH allowlist on existing isolated Restore VM only; no database restore, Storage/provider target or default-group mutation.
- Started: 2026-09-10
- Completion: provider rule read-back plus owner connectivity/authentication evidence; otherwise remain PARTIAL and carry the exact next step.

- Provider mutation complete: exact rule read-back passed. Owner independently proved network reachability; paused for successful host authentication; no second rule or retry authorized by this lock.

## LOCK-FINISHLINE-REVALIDATE-20260908
- Status: RELEASED
- Released: 2026-09-08 after live evidence/counterchecks and canonical reconciliation; follow-up workflow repair remains under LOCK-FINISHLINE-RESUME-20260906.
- Task: FM-SEC-001 / FM-AI-001 / FM-MOB-001 / FM-RST-001
- Holder: Codex
- Risk: R3 read-only evidence and repository reconciliation
- Acquired: 2026-09-08
- Scope: fresh provider advisors, shared read-only Staging rollout, bounded metadata/device-registration counters after that gate, and concrete protected-action preparation. No runtime writes; does not take over LOCK-FINISHLINE-RESUME-20260906.
- Evidence plan: exact current main/run/target binding, independent provider/catalog countercheck, current action inputs and unchanged commercial configuration.
- Recovery: no remote writes; repository changes remain on ops/finishline-resume-20260908.


## LOCK-FM-RST-001-STORAGE-CONTROLLER-REVIEW-20260907
- Status: RELEASED
- Task: FM-RST-001
- Holder: Codex
- Risk: R4 repository-only repair after delayed PR #1082 review
- Acquired: 2026-09-07 after five review findings appeared immediately after the PR #1082 merge.
- Scope: reserve the canonical `STORAGE_RESTORED` state for external acceptance; acquire an exclusive invocation/recovery receipt-lock and reserve every invocation durably before remote writes; reconcile indeterminate uploads and receipt publication; protect receipt ownership across replacement/removal races; durably replace both owned recovery receipts after proven rollback; atomically rename the finalized lock receipt into the terminal path only after pending/reservation cleanup; make receipt/rollback/local-cleanup combinations fail closed without dropping a duty; durably sync receipt and plaintext cleanup directories; paginate from the raw provider page; preserve a verified remote outcome when rollback ownership is absent or a foreign final receipt exists. Add synthetic regressions and reconcile Project Memory. No real backup, Supabase target, upload, database, Production or FanMind Staging access.
- Evidence plan: focused negative/regression tests, full Operations, lint/build/truth/Project-Memory checks, exact-head CI and zero unresolved review findings.
- Release condition: reviewed fix merged with every delayed #1082 finding explicitly reconciled.
- Released: 2026-09-08 after final PR #1085 head `7d32f5a0c29b8ab581a736b0744bfdcf41f5eddb` passed all seven workflows, had zero unresolved review threads, received a clean exact-head Codex review and SHA-bound squash-merged as `0ccf38e5f1afdd0b5f3495a137a5d360dd214ae7`.
- Resume from: no active repository repair. Real external Storage stays deferred under `FM-RST-OWNER-007`; no Supabase target was created or contacted and no Restore was run.

## LOCK-FM-RST-001-STORAGE-LOCAL-CONTROLLER-20260907
- Status: RELEASED
- Task: FM-RST-001
- Holder: Codex
- Risk: R4 repository controller with synthetic local writes only
- Acquired: 2026-09-07 after PR #1081 merge and the owner choice `Nur lokal testen`.
- Scope: implement and locally countercheck target-empty, exact postwrite, Production/Staging denial and rollback behavior. No real backup decryption, Supabase project/branch creation, provider upload, Production/Staging mutation or `STORAGE_RESTORED` claim.
- Evidence plan: focused controller/preparation tests, full Operations, lint/build/truth/Project Memory checks and exact-head PR CI/review.
- Released: 2026-09-07 after PR #1082 head `3675e3d4881a91156bad07336f64ef844ddccce9` passed all eight workflows with zero review threads and SHA-bound squash-merged as `205febde8ef62f632e488337a6e887d1abb532f9`.
- Resume from: superseded by `LOCK-FM-RST-001-STORAGE-CONTROLLER-REVIEW-20260907` after delayed post-merge review findings. Real external Storage stays deferred under `FM-RST-OWNER-007` and requires a new owner decision.

## LOCK-FM-RST-001-DB-POSTCHECK-RECONCILIATION-20260907
- Status: RELEASED
- Task: FM-RST-001
- Holder: Codex
- Risk: R4 evidence reconciliation; no runtime mutation
- Acquired: 2026-09-07
- Scope: map already-recorded attestations to every `DB_RESTORED -> DB_POSTCHECKED` predicate and reconcile canonical readers. No workflow/JIT dispatch, database/Storage connection, target reset, Production or Supabase-Staging access.
- Evidence plan: issue #944 exact authorization/execution/final comments, controller fail-closed invariants, #1075 helper CI, #1077 machine-reader correction, exact-head CI/review.
- Released: 2026-09-07 after PR #1079 exact-head acceptance and squash merge `021566f3d1c9abd828b29f048cb6a0b572404fa9`.

## LOCK-FM-RST-001-STORAGE-PREPARATION-20260907
- Status: RELEASED
- Task: FM-RST-001
- Holder: Codex
- Risk: R4 repository-only Restore control preparation; no runtime mutation
- Acquired: 2026-09-07 after reconciling the accepted `DB_POSTCHECKED` state and releasing the completed database-postcheck lock.
- Scope: implement and countercheck exact Full-Backup Storage-part preparation, exact manifest/path/size/hash verification, private non-overwriting outputs and a separately verifiable cryptographic receipt. No workflow dispatch, real artifact decryption, Storage/provider connection, upload, database action, target cleanup claim, Production or Supabase-Staging access.
- Released: 2026-09-07 after focused local implementation/security countercheck; publication and exact-head CI/review remain repository transfer only.
- Resume from: exact-head PR acceptance/merge, then require a new exact R4 authorization and a distinct isolated non-Production Storage target before any upload.
- Rollback: revert the repository commit; no external state changed.


## LOCK-FINISHLINE-RESUME-20260906
- Status: PAUSED
- Paused/reconciled: 2026-09-25. No KI correction/rollback worker remains active; FM-DEC-021 defers all remaining Mobile work until company registration plus explicit owner resume, and remaining AI paid/tax/provider acceptance stays behind its owner/protected gates. This historical umbrella lock therefore preserves open finishline scope without consuming a Builder worker; any resumed protected action requires fresh authorization and an explicit lock transition.
- Current bounded result: FM-FAIL-022 resolved by PR #1087 and fresh AI acceptance 34273836166 after exact-release Production/Staging deployment. No KI correction or rollback run remains active. The observed AI PASS has an open authorization reconciliation, CTR-FM-AI-AUTH-20260910; it must not satisfy the protected gate. Wider real-device and external AI activation scope is paused at owner/provider prerequisites.
- Task: FM-AI-001 / FM-MOB-001
- Holder: Codex
- Risk: R4
- Acquired: 2026-09-06
- Narrowed: 2026-09-07 after the isolated database Restore, ACL completion and permanent helper correction closed.
- Resumed: 2026-09-08 by Bernd for Android/Push and KI/Billing completion; existing prices are finished. The reviewed current-main Staging deployment preserves billing configuration and prepares revision-bound acceptance. This does not authorize live payments or paid-tier/Production activation.
- Scope: remaining owner-resumed isolated Staging Billing and Android/Play work. FM-RST-001 is excluded; no runtime Restore lock is active. No Production database write or real payment.
- Evidence plan: exact-commit CI/run/runtime and independent provider/device evidence; no stale acceptance or duplicate build.


## LOCK-FM-AI-001-FREEZE-ACTIVATE-20260906
- Task: FM-AI-001 / FM-CR-020
- Status: RELEASED
- Released: 2026-09-06 after successful exact-release Staging deployment and independent HTTP countercheck.
- Risk: R4
- Acquired: 2026-09-06
- Holder: Codex owner-authorized merge/Staging activation
- Scope: repair fresh P1 runtime-attestation review, merge checked PR #1058 and enable only the Staging freeze.
- Evidence: exact-head CI/review, exact merge/deploy SHA, healthy Staging and fixed-code HTTP 503; no Stripe session can be created by the unauthenticated probe.
- Recovery: before any ledger apply, deploy with explicit freeze=false; no SQL/schema action is included.


## LOCK-FM-AI-001-FREEZE-REVIEW-20260906
- Task: FM-AI-001 / FM-CR-020
- Status: RELEASED
- Holder: Codex continuation 2026-09-06
- Acquired: 2026-09-06
- Released: 2026-09-06 after bounded implementation and local negative/countercheck; PR publication and remote checks remain tracked in the receipt.
- Risk: R4 Billing code only
- Branch/PR: `fix/staging-billing-write-freeze-20260905` / #1058
- Scope: repair confirmed shared-Checkout freeze bypass, maintain caller feedback, executable negative/regression verification and handoff.
- Reconciliation: previous AI locks are RELEASED; no freeze lock exists. Preserve all accepted tasks and owner-deferred external work.
- Evidence plan: actual shared-function execution with a mocked Stripe client, zero provider calls during freeze, restored normal behavior when off, caller handling, relevant CI and diff countercheck.
- Recovery: revert only this repository follow-up; no database/provider/runtime state changes.


Prevents two agents/sessions from independently working the same task.

## LOCK-FM-WEB-004-RETENTION-STAGING-20260904
- Task: FM-WEB-004 / FM-CR-017
- Status: RELEASED
- Holder: ChatGPT Website Chat retention Staging-control session 2026-09-04
- Acquired: 2026-09-04 Europe/Vienna after FM-WEB-003 exact-main remote checks passed
- Risk: R3
- Scope: repository-only Workspace-scoped retention contract plus exact-main verify/apply and rollback-only Staging acceptance controls, tests and documentation.
- Safety: no workflow dispatch, database apply, schedule, Production mutation, installation activation, AI/provider request, outbound email or real visitor data.
- Released: 2026-09-04 after complete local countercheck; publication remains a repository transfer only.
- Resume from: exact-main remote CI; every protected Staging action remains separate.
- Rollback: revert the repository commit; the controlled SQL is unapplied and no external state changes under this lock.

## LOCK-FM-MOB-006-DELIVERY-LEDGER-ACCEPTANCE-20260903
- Task: FM-MOB-006 / FM-CR-013 continuation
- Status: RELEASED
- Holder: ChatGPT Mobile delivery-ledger rollback-only acceptance session 2026-09-03
- Acquired: 2026-09-03 Europe/Vienna after reconciling remote `main` and the released implementation lock
- Scope: repository-only manual rollback-only Delivery-Ledger Staging acceptance control, tests and synchronized readers.
- Safety: no workflow dispatch, database apply, provider request, Production mutation, Store action or signed build.
- Released: 2026-09-03 after complete local countercheck; publication remains a repository transfer only.
- Resume from: exact-head remote CI and then read-only Staging verification. Any real Staging apply/acceptance remains separately approved.
- Rollback: revert the repository commit; no external state changes under this lock.

## LOCK-FM-MOB-006-DELIVERY-LEDGER-20260903
- Task: FM-MOB-006 / FM-CR-013
- Status: RELEASED
- Holder: ChatGPT Mobile delivery-ledger repository session 2026-09-03
- Acquired: 2026-09-03 Europe/Vienna
- Scope: controlled service-role-only ledger SQL, server-only RPC adapter, checksum/rollback-only Staging controls, tests and documentation.
- Safety: no database apply, provider request, route, timer, worker, Production activation, Store action or signed build.
- Released: 2026-09-03 after repository implementation and focused countercheck.
- Resume from: exact-head CI and separately approved protected-Staging apply/rollback-only PostgreSQL acceptance; keep provider/device delivery separately gated.
- Rollback: revert the repository commit; because this task performs no external mutation, no runtime/database rollback is required.

## Rules
- Acquire a lock before substantive implementation.
- One active lock per Task ID.
- A second worker must inspect the existing lock and continue/coordinate rather than restart.
- Locks older than 24h are STALE, not free: reconcile `STARTED_WORK.md`, PRs, commits and receipts before replacing.
- Release only after updating `STARTED_WORK.md` and the execution receipt.

# LOCK-FM-WEB-001-HANDOFF-20260904
- Task: FM-WEB-001 / FM-CR-014
- Status: RELEASED
- Holder: ChatGPT Website Chat handoff repository session 2026-09-04
- Acquired: 2026-09-04 Europe/Vienna
- Risk: R3
- Scope: repository-only Website Chat processing gate, visitor-email consent and manual CRM handoff foundation with tests/documentation.
- Safety: no database apply, installation activation, AI/provider request, outbound email, timer, Production mutation or real visitor data.
- Released: 2026-09-04 after repository implementation and complete local countercheck.
- Result: the repository now contains the consent-bound manual handoff, atomic processing-gated v2 ingestion and checksum-pinned controlled SQL; no external state changed.
- Resume from: exact-main remote checks, then a separately protected Staging verify/apply/rollback-only acceptance path. Preserve disabled installations and the no-AI/no-email boundary.
- Rollback: revert the repository commit; no external state changes under this lock.

# LOCK-FM-WEB-002-STAGING-CONTROL-20260904
- Task: FM-WEB-002 / FM-CR-015
- Status: RELEASED
- Holder: ChatGPT Website Chat protected-Staging control session 2026-09-04
- Acquired: 2026-09-04 Europe/Vienna after reconciling exact remote `main` and the released FM-WEB-001 implementation lock
- Risk: R3
- Scope: repository-only exact-main Staging verify/apply policy, rollback-only synthetic acceptance, manual workflows, tests and documentation.
- Safety: no workflow dispatch, database apply, Production mutation, installation activation, AI/provider request, outbound email or real visitor data.
- Released: 2026-09-04 after repository implementation and complete local countercheck.
- Result: exact-main manual verify/apply and rollback-only acceptance controls are repository-ready; no external state changed.
- Resume from: exact-main remote CI, then only a separately authorized protected Staging dispatch. Apply and acceptance remain independently gated.
- Rollback: revert the repository commit; no external state changes under this lock.

# LOCK-FM-WEB-003-RETENTION-20260904
- Task: FM-WEB-003 / FM-CR-016
- Status: RELEASED
- Holder: ChatGPT Website Chat retention repository session 2026-09-04
- Acquired: 2026-09-04 Europe/Vienna after exact-main FM-WEB-002 remote checks passed
- Risk: R3
- Scope: repository-only checksum-pinned bounded technical-session retention SQL, offline checker, tests and documentation.
- Safety: no database apply, workflow dispatch, timer/worker, CRM deletion, Production mutation, installation activation, AI/provider request, outbound email or real visitor data.
- Released: 2026-09-04 after repository implementation and local countercheck.
- Result: dry-run-first service-role-only retention contract is repository-ready and preserves active Handoff evidence plus CRM history; no external state changed.
- Resume from: exact-main remote CI, then a future separately authorized protected Staging verify/apply/rollback-only acceptance task.
- Rollback: revert the repository commit; the controlled SQL remains unapplied.

## Active locks

## LOCK-FM-MOBILE-SDK58-20261028
- Task: FM-MOBILE-SDK58-20261028
- Status: RELEASED_MERGED_VERIFIED
- Holder: FanMind Builder
- Acquired: 2026-10-28 Europe/Vienna
- Risk: R3 repository-only dependency/platform migration.
- Base/branch: main `a1437c394eac1b6204b30ebfbad14cbb124a2825`; `deps/mobile-sdk58-20261028`.
- Scope: Expo SDK 58 bundle alignment, consolidated #1363-#1366 dependency changes, official lock generation, SDK-bound tests/docs and exact-head validation.
- Evidence so far: temporary run `40750215688` passed official SDK alignment, deterministic npm install and Expo Doctor and published the package-only artifact `sha256:f43a63089d8aaee96703e9e18ab9e34562767d3518f2a4d5226e75fffa51ab6f`; the temporary workflow is excluded from the final tree.
- Final exact-head evidence: PR #1378 head `89e7f3b737b2dd10ef28e9b913dbf9982772595d` passed all 11 workflows, including Project Memory Guard `40754966645`, Project Memory Quality `40754966683`, FanMind God Mode Gate `40754966781`, Mobile CI `40754966689` and Mobile Native CI `40754966698`. The squash merge SHA has no separate workflow run; no main-SHA rerun is inferred.
- Recovery: reviewed source revert only. No external state is changed.
- Closed: PR #1378 head `89e7f3b737b2dd10ef28e9b913dbf9982772595d` was squash-merged on 2026-10-28T20:10:37Z as `37b64e1672260a8bf886af5ea07a220dbd9dec74`. This closes only the repository source migration; signing, real-device Recovery/Android acceptance, Push/Store and iOS/TestFlight remain separate external gates.
- Forbidden: legacy/forced peer resolution, validation exclusions, signing, Store publication, provider/account/secret changes, database/migration, Staging/Production mutation or deployment.



# LOCK-FM-MOB-001-ANDROID-STORE-20260830
- Task: FM-MOB-001 / FM-CR-006 / FM-CR-007 / FM-CR-010
- Status: RELEASED
- Transferred: 2026-09-06 to LOCK-FINISHLINE-RESUME-20260906 after owner resumed the same Android/Play scope; prior merged Store/build evidence is preserved. No competing active holder remains.
- Holder: ChatGPT Android/Apple Store preparation continuation session 2026-08-30
- Branch/PR: App Store Connect worksheet PR #1037 final head `88b9299f9612e344a9c0c48d78f86f11d071db6c` merged as `a16e28f6e1aa0a2d7ff81bd679b472fab7563500`; dual-store PR #1031, prior handoff PR #1030 and Store implementation PR #1028 are merged.
- Acquired: 2026-08-30 UTC
- Risk: R3 Mobile Production build and external Store acceptance
- Scope: preserve the first-release version, protected one-AAB Production evidence and exact FanMind Production binding; complete repository-only Google/Apple Store graphics, metadata, support, review/tester, screenshot-plan and App Store Connect field-matrix preparation. Android recovery/full device acceptance begins only after Play-test-track installation. No automatic Submit/Update, no second Android build, no iOS build/signing/TestFlight, no fabricated device evidence, no database/schema/RLS mutation and no push-delivery activation.
- Current blocker: the closed Google Play Alpha track is published, but the owner deliberately defers the required cohort until FanMind is ready for the Gerhard handoff; at least 12 testers must opt in and remain enrolled for at least 14 days before Production access can be requested.
- Completed under this lock: PR #1028 passed its exact-head gates and merged as `e96415035ffbe12f16dd3b81e13a5e62b2c4ac00`; Production readiness run `33316105624` / job `99269748215` passed, and Store-build run `33316172583` / job `99269924756` completed exactly one verified Android `1.0.0` AAB with Submit/Update disabled, redacted receipt and cleanup. FM-EV-030 added the private evidence preparer; FM-EV-031 prepared dual-store assets/metadata/support and bound later Play-installed evidence to the exact Android receipt. FM-EV-034 adds the fail-closed 33-field Apple portal worksheet; PR #1037 final head `88b9299f9612e344a9c0c48d78f86f11d071db6c` passed all eight workflows and final review with zero unresolved threads, then merged as `a16e28f6e1aa0a2d7ff81bd679b472fab7563500`.
- Resume from: never repeat the baseline AAB build. When FanMind is ready for the Gerhard handoff, enroll at least 12 approved Alpha testers, keep the test active for at least 14 days and use the Play-installed build with the private preparer to complete all 19 real-device/Recovery checks plus real screenshots. Request Production access only after those gates are evidenced. Apple signing/build/TestFlight/device work waits for Phase 8. Require immediate confirmation before any review submission or publication.

# LOCK-FM-MOB-005-MESSAGE-PUSH-DATA-BOUNDARY-20260831
- Task: FM-MOB-005 / FM-CR-011
- Status: RELEASED
- Holder: ChatGPT Mobile message-push/data-boundary continuation 2026-08-31 / 2026-09-01
- Implementation branch/PR: `feat/mobile-message-push-data-boundary-20260831` / #1050
- Final head: `09ec3c8a73d57f7a0f0552e6ba89440b27e89ec7`
- Squash merge: `953fcc56de0d02d5c2c5d41468226ba051624b53`
- Risk: R3 repository-only message notification/data-boundary preparation
- Scope: fail-closed Production/Staging/test-data boundary plus dormant `message_received`/single-`message_reminder` policy and native exact-fan `Nachrichten` handling; no provider send, Delivery-Ledger apply, database/Production mutation, Store action or Android build.
- Released: repository implementation exact-head CI/review passed, #1050 merged SHA-bound, merged `main` was re-read and #1049 closed `completed` only for this bounded repository scope.
- Remaining boundary: broader FM-MOB-001 stays `IMPLEMENTED_NOT_VERIFIED`; real Push Staging/Delivery-Ledger/provider/device/Store acceptance remains open and requires a separate task/lock.
- Rollback: if the post-merge closeout is later merged and FM-MOB-005 must be withdrawn, revert the closeout merge first, then implementation squash `953fcc56de0d02d5c2c5d41468226ba051624b53`; never leave this lock `RELEASED` while the implementation is removed.

## LOCK-FM-MOB-004-FAN-SECTIONS-20260829
- Task: FM-MOB-004
- Status: RELEASED
- Holder: ChatGPT Mobile fan-sections/analysis/follow-up/splash session 2026-08-29
- Branch/PR: `feat/mobile-fan-sections-analysis-followups-splash-20260829` / #1025; final head `64329ac628188cf532281ddb742058612b9e9eb8`, merge `6a2f5b6c9bac1607ecc2ccae11c6ade3cb418522`.
- Acquired: 2026-08-29 Europe/Vienna
- Risk: R3 Mobile authenticated reads/AI action plus signed Android preview
- Scope: three fan sections, one-line identifier, provenance-bound stored fan analysis with Web/Mobile capability-, processing-entitlement- and full-schema-gated generation clearly marked as preparation, active-owner-only Bearer mutation, no write without a valid fully dated source period, rejected-conclusion hiding and prompt exclusion, typed capability failures, parallel fail-closed legacy probes and error-gated empty/count state, fan-bound/today Follow-up navigation with explicit error/count/truncation handling, legacy-null-open semantics plus complete focus-refreshed central pagination, corrected splash, exact-head checks, merge and one replacement Android preview.
- Resume from: merged FM-MOB-003 foundation on current `main`; extend existing RLS, owner-only mutation and server AI controls without recreating them.
- Safety: no automatic sending, service-role key in Mobile, offline message/analysis cache, schema/demo-row/provider/Production mutation, iOS submission or Store publication is authorized.
- Released: 2026-08-30 after all nine exact-head gates passed, #1025 merged and protected run `33298699290` / job `99222705186` completed one verified exact-merge `preview` Android artifact with receipt and cleanup.
- Accepted: owner real-device acceptance completed on 2026-08-30 for the exact FM-MOB-004 Android Preview. Do not resume this lock; a newly observed defect requires a new bounded task and does not authorize an automatic rebuild, schema change, provider activation or duplicate demo data.

## LOCK-FM-MOB-003-FAN-INBOX-20260829
- Task: FM-MOB-003
- Status: RELEASED
- Holder: ChatGPT Mobile fan-inbox/channel/follow-up completion session 2026-08-29
- Branch/PR: `feat/mobile-fan-inbox-channel-followup-20260829` / #1021; final head `c4baed86bdcfd389a1f8ff5ce7752407113fb734`, merge `93496a4afac9b3b315c9985afbbce02b8524fc44`
- Acquired: 2026-08-29 Europe/Vienna
- Risk: R3 Mobile read/seen state plus signed Android preview build
- Scope: dynamic message-channel switch for every contact, unseen-inbound-only start dashboard, manual owner Follow-up creation in the contact detail, exact-head checks, merge and one replacement Android preview; no schema/provider/Production mutation.
- Resume from: existing message-history UI on merged `main` `ef0b7210c997558759a80c5ff46a7a5a0c005c3b`; use existing `seen_at`, authenticated RLS and owner-only Follow-up contracts.
- Safety: no automatic sending, service-role key, offline message cache, new demo rows, schema migration, Production deploy, provider activation, iOS submission or Store publication is authorized.
- Released: 2026-08-29 after terminal-green merge and protected Android run `33260695232` / job `99122008690` completed one verified exact-merge preview artifact with cleanup.
- Accepted: the owner's 2026-08-30 real-device acceptance of the superseding exact FM-MOB-004 Android Preview confirms FM-MOB-003. Do not resume this lock; a newly observed defect requires a new bounded task and does not authorize an automatic rebuild, schema change or duplicate demo data.

## Released locks

# LOCK-FM-AI-001-STRIPE-CONFORMANCE-20260830
- Task: FM-AI-001 / FM-CR-009
- Status: RELEASED
- Holder: ChatGPT Stripe code-conformance continuation session 2026-08-30
- Branch/PR: `feat/stripe-client-conformance-20260830` / #1035; final head `ffdc11ab4a1c199134dc009abc516cc8257f5e8b`, squash merge `9a7b37f2cee798dc64c1d32f70fda338db174b5e`
- Acquired: 2026-08-30 UTC
- Risk: R3 billing runtime code with all external/provider actions excluded
- Scope: replace production server-side raw Stripe REST calls with one current SDK client contract, remove explicit Checkout payment-method narrowing, add a per-session eight-letter integration identifier, preserve fail-closed tax readiness and regression-test cancellation/referral safety. The verified Staging webhook endpoint remains pinned at its observed inbound version until a separately authorized provider migration.
- Safety: no Stripe/provider read or write, payment/refund, price/coupon/subscription mutation, webhook endpoint update, SQL/database mutation, protected workflow, Plus/Ultra activation, Production configuration or Mobile build/store action was authorized or performed.
- Released: 2026-08-30 after all eight exact-head workflows passed, final review completed with zero unresolved threads and #1035 merged as `9a7b37f2cee798dc64c1d32f70fda338db174b5e`.
- Resume from: do not revive this lock or rerun the three FM-EV-022 protected jobs. Remaining product/private/provider/lifecycle work requires the existing `FM-AI-OWNER-001`/`002` gates and a new scoped lock.

## LOCK-FM-MOB-002-CONTACT-HISTORY-20260829
- Task: FM-MOB-002
- Status: RELEASED
- Holder: ChatGPT Mobile demo conversation-history completion session 2026-08-29
- Branch/PR: `fix/mobile-contact-message-history-20260829` / #1019; implementation head before Project Memory reconciliation `d7bb661d4ed2ed74b656c0ee2d822cb7396d5a8a`
- Acquired: 2026-08-29 Europe/Vienna
- Risk: R3 Mobile data display plus signed Android preview build
- Scope: display existing RLS-protected contact messages read-only, pass exact-head checks, merge and produce one replacement signed Android internal build; no database/provider/Production mutation.
- Released: 2026-08-29 after #1019 merged as `ef0b7210c997558759a80c5ff46a7a5a0c005c3b`, protected build run `33254230496` finished and the owner confirmed the history-visible state by identifying the remaining per-channel navigation gap.
- Resume from: do not revive this lock; channel/dashboard/manual-Follow-up scope belongs to FM-MOB-003.
- Safety: no automatic message sending, service-role key, offline message cache, database schema/row write, Production deploy, iOS submission, Store publication or unrelated provider mutation is authorized.

## LOCK-FM-META-001-TECHNICAL-RECONCILIATION-20260826
- Task: FM-META-001
- Status: RELEASED
- Holder: ChatGPT Meta technical read-only reconciliation session 2026-08-26
- Branch/PR: evidence `meta-technical-reconciliation-20260826` / #1014, evidence head `5b63b1e2de8fc37daaef5f26451d4f037d9cf65f`, final exact head `12a479f00cce95d0031970c98c2d3933477ab804`, squash merge `ec1f196e82ab64a3b39b69a22a7b81b0757aa7a4`; repository-only closeout #1015 head `355f1ce580045598527c51bff49d2a52c80275df`, merge `d727b53470653844b50fa6a4ca2fc98f7fb2c89b`; canonical freshness follow-up `meta-canonical-freshness-fix-20260826` / #1017, evidence head `dd8246efe399f03180c675b245cc7277d46060ca`.
- Acquired: 2026-08-26 Europe/Vienna
- Released: 2026-08-26 after #1014 passed all seven triggered exact-head checks and merged, then repository-only closeout #1015 merged; no protected action was repeated.
- Risk: R3 protected Staging evidence and canonical-reader reconciliation; read-only checks only
- Scope: reconciled Pixel/no-PII/security tests and the 2026-08-26 Meta Staging foundations against exact GitHub `main` `966ffe3b105321e1350ec8c4fdb111341e99dd83`; exactly one permitted run each of the three protected read-only workflows and one transaction-level read-only catalog query produced FM-EV-023.
- Runtime result: runs `33007156552`/`98303773974`, `33007311870`/`98304322162` and `33007481167`/`98304886826` passed once; 95/95 focused tests passed. Continuation and queue schemas are present in isolated Staging, while worker/analysis activation, synthetic queue acceptance, provider E2E, legal acceptance and Production remain open. Mutable Staging evidence is tracked by `EV-META-STAGING-FOUNDATION-20260826`.
- Process result: FM-FAIL-015 preserves that the direct query preceded the mandatory shared rollout-state classification. It was server-enforced read-only and rolled back; the later shared state was `PASS`; no query or workflow was repeated. Any later Meta Staging database action requires a new lock and fresh same-commit/same-target rollout-state classification first.
- Safety: no Meta consent grant or PageView emission, Meta Events Manager/App Review/account/OAuth/token/provider call, SQL Apply, rollback-only acceptance, worker/queue/runtime activation, Production deploy/configuration, Supabase row/schema write, Restore/Mobile/AI/Security mutation or legal decision occurred.
- Resume from: do not revive this lock. External work is deferred to `FM-META-OWNER-001`; after freshness expiry/invalidation or before another Meta Staging database action, acquire a new lock and revalidate shared rollout state first.

## LOCK-FM-AI-001-READONLY-RECONCILIATION-20260826
- Task: FM-AI-001
- Status: RELEASED
- Holder: ChatGPT AI/Billing read-only reconciliation session 2026-08-26
- Branch/PR: evidence `ai-billing-readonly-reconciliation-20260826` / #1012, final exact head `b53e000228bf99801b327c1d7b81646edce32d6f`, squash merge `d1b9d7e94b3bc78a1720e197a795a105bdcc1883`; repository-only closeout `ai-billing-readonly-reconciliation-closeout-20260826` / #1013.
- Acquired: 2026-08-26 21:01 Europe/Vienna
- Released: 2026-08-26 after the final head passed all 10 Guard/Quality/Status, Landing, FanMind CI including PostgreSQL 17, CodeQL and Browser E2E checks; issues #560/#874 were updated and #1012 merged SHA-bound.
- Risk: R3 protected Staging/Stripe evidence collection; read-only database and provider checks only
- Scope: bound the current AI entitlement ledger, all five isolated Stripe Test prices, exact Staging webhook and synthetic AI resource boundary to exact `main` `2f8d9ca989e87ad88a76a514308618a9ce5d6fbb` through exactly three read-only runs.
- Runtime result: runs `33003378162`/`98290675487`, `33003452287`/`98290922265` and `33003526741`/`98291186923` each passed once; issue #560 comment `5429960286` and issue #874 comment `5429960711` record the classification.
- Safety: no Plus/Ultra activation, product/price/webhook mutation, payment, refund, Tax registration, SQL Apply, transactional lifecycle acceptance, runtime-ledger activation, Production/Restore/Mobile/Security mutation or Supabase write occurred.
- Resume from: do not revive this lock or rerun its three jobs. Remaining AI work is owner/protected under `FM-AI-OWNER-001`/`002`; the generated parallel-safe task is `FM-META-001`.

## LOCK-FM-MOB-001-PREVIEW-READINESS-20260826
- Task: FM-MOB-001
- Status: RELEASED
- Holder: ChatGPT Mobile preview read-only readiness session 2026-08-26
- Branch/PR: `mobile-preview-readonly-readiness-20260826` / #1010; final exact head `15fca01adae6f4934c7b729512a14b8ccc926383`, squash merge `e6b3d9715726ede77ce7230cefa824edba16b2d4`
- Acquired: 2026-08-26 20:30 Europe/Vienna
- Released: 2026-08-26 after exact-head Guard/Status/Quality, Landing, FanMind CI, CodeQL and both Browser E2E jobs passed, issue #690 comment `5429569941` recorded the blocker, and #1010 merged.
- Risk: R3 external resource evidence; protected read-only Expo/EAS lookup only
- Scope: reconciled five historical fail-closed runs and exactly one current `preview` run `33000433320`/job `98280538304` on `main` `32c08ba6877d6aaaf61110c02464ee95d6bc6301`; the run failed closed on missing protected configuration.
- Safety: no EAS build, signing, submit, update, project initialization, credential creation, Supabase/Auth/DB change, Store action, Restore/JIT/controller retry or Production/Supabase-Staging data write occurred.
- Resume from: do not revive this lock or rerun `33000433320`. Mobile is owner-deferred to `FM-MOB-OWNER-001`; the generated safe task is AI/Billing read-only reconciliation.

## LOCK-FM-SEC-001-PRODUCTION-VERIFY-20260826
- Task: FM-SEC-001
- Status: RELEASED
- Holder: ChatGPT protected Production read-only verification session 2026-08-26
- Branch/PR: `security-production-readonly-verify-20260826` / #1008; final exact head `ed64255f3786eea257011778a40492d6c7c9447e`, squash merge `4efb4eeef07d850fd0fd9117244187cf94bfed41`.
- Acquired: 2026-08-26 20:02 Europe/Vienna
- Released: 2026-08-26 after exact-head Guard/Status/Quality, FanMind CI, Landing, CodeQL and Browser E2E passed, issue #982 comment `5429302086` recorded the evidence, and #1008 merged.
- Risk: R3 protected Production evidence collection; read-only database verification and repository evidence only
- Scope: bound the checksum-pinned Production trigger-function hardening verifier to exact deployed `main` `5cb9c193e262f8939b5fc0c700fce154dde616e6`, ran exactly one `verify`, and reconciled preflight/action/postflight/provider evidence.
- Safety: no `apply`, SQL/Auth/RLS/ACL/provider mutation, Restore/JIT/controller retry or Production/Supabase-Staging write was authorized or performed.
- Resume from: do not revive this lock or rerun verify. Protected Apply and Auth/exception decisions are separately owner-deferred as `FM-SEC-OWNER-001`/`002`; the generated safe task is Mobile read-only reconciliation.

## LOCK-FM-SEC-001-READONLY-REFRESH-20260826
- Task: FM-SEC-001
- Status: RELEASED
- Holder: ChatGPT read-only Supabase security refresh session 2026-08-26
- Branch/PR: `security-readonly-refresh-after-timeout-20260826` / #1006; exact head `d9408c825aa735c5062a87cfc1b927312d094ad3`, squash merge `78333aae9d075a67a2d550a266d24cb8b9f443a4`.
- Acquired: 2026-08-26 Europe/Vienna
- Released: 2026-08-26 after #1006 passed every exact-head gate, merged, and issue #982 comment `5428919200` recorded the read-only result.
- Risk: R3 evidence reconciliation; provider reads and repository documentation only
- Scope: refresh Production/Staging advisor and exact function/ACL evidence, compare it with the existing controlled hardening contract, and preserve the separate mutation boundary.
- Safety: no SQL Apply, Auth setting, grant, RLS policy, Production/Staging write or other provider mutation was authorized or performed by this lock.
- Resume from: acquire a new scoped lock for the protected exact-deployed-commit verify or any separately authorized owner/provider action; do not revive this evidence-refresh lock.

## LOCK-FM-RST-001-SSH-TIMEOUT-RECONCILIATION-20260826
- Task: FM-RST-001
- Status: RELEASED
- Holder: ChatGPT Restore SSH-timeout reconciliation session 2026-08-26 after exact controller SHA-256 `45054c41143e33fce4406aea30478e43ed5280a36e1b339d0cc9c38df71ae946` stopped at its first SSH call with a TCP timeout.
- Branch/PR: `restore-ssh-timeout-reconciliation-20260826` / #1005; exact head `9ce6c0746fa61072eb507bce6d511f952a42b8e8`, squash merge `dd9d986c387040b213355e0ba1bf60ce31fa7b32`.
- Acquired: 2026-08-26 Europe/Vienna
- Released: 2026-08-26 after #1005 passed every exact-head gate, merged, and issue #944 comment `5428771745` recorded the fail-closed result.
- Risk: R4 evidence reconciliation; repository documentation and read-only provider checks only.
- Scope: record the owner authorization, controller attempt, pre-SSH/pre-JIT/pre-dispatch failure, preserve `TARGET_COMPATIBLE`, and define the owner-only connectivity and later reauthorization boundary.
- Resume from: no Restore controller retry. First obtain the Windows public-IP/TCP-22 result, then reconcile the Exoscale `/32` allowlist through a separately authorized provider action if required.
- Safety: this lock authorized no database Restore, target reset, JIT, workflow dispatch, environment approval, Production/Supabase-Staging write or Exoscale security-group mutation.

## LOCK-FM-RST-001-EXTENSION-BASELINE-EVIDENCE-20260823
- Task: FM-RST-001
- Status: RELEASED
- Holder: ChatGPT extension-baseline evidence closeout session 2026-08-23
- Branch/PR: `restore-extension-baseline-evidence-20260823` / #997; exact head `6642c3c95bbb33f9a4b5f5a36afa068798e252e8`, squash merge `733e2f12464f746ee5dff0be71defe22d18ce33a`.
- Acquired: 2026-08-23 13:53 Europe/Vienna after the final controller reported committed provisioning plus complete read-only postcheck PASS.
- Released: 2026-08-23 after exact-head Project Memory Guard/Status/Quality, Landing, FanMind CI, Browser E2E and CodeQL all passed and #997 merged.
- Risk: R4 evidence reconciliation; repository documentation only.
- Scope: record the exact successful isolated extension-baseline provisioning, close the prior 2-of-5 blocker and preserve the separate new-authorization boundary for any database Restore.
- Resume from: no extension evidence reconciliation remains. Runtime work is owner-deferred as `FM-RST-OWNER-004`; no database workflow/JIT or target/Production/Supabase-Staging mutation is authorized.
- Safety: this lock authorized only repository/Issue evidence closeout. No database Restore, target reset, JIT/workflow dispatch, Production write, Supabase-Staging write or other runtime mutation occurred.

## LOCK-FM-RST-001-FAILCLOSED-RECONCILIATION-20260822
- Task: FM-RST-001
- Status: RELEASED
- Holder: ChatGPT database-Restore fail-closed reconciliation session 2026-08-22
- Branch/PR: `restore-failclosed-reconciliation-20260822` / #995; exact head `ce2b63c606ca1a9aa701d24a569e21d66cfe13ea`, squash merge `86bf2657996c45bfe03fadd4af689ffa89e7ea6e`; lock closeout PR #996.
- Acquired: 2026-08-22 after independent read-only reconciliation of run `32594374666`.
- Released: 2026-08-22 22:22 Europe/Vienna after exact-head CI/countercheck and merge.
- Risk: R4 evidence reconciliation; repository documentation only.
- Scope: record the consumed protected database-Restore run, prove the pre-write failure/cleanup/empty-target state, preserve the exact 2-of-5 extension blocker and define the separately authorized provisioning boundary.
- Resume from: no repository reconciliation resume remains. Runtime work is owner-deferred as `FM-RST-OWNER-003`; no workflow retry and no target/Production/Supabase-Staging mutation.
- Safety: this lock authorizes only repository evidence reconciliation. Extension/role/config changes, target reset, database Restore and every other R4 mutation require a new exact protected authorization.

## LOCK-FM-RST-001-CHECKOUT-CA-TRUSTSTORE-20260822
- Task: FM-RST-001
- Status: RELEASED
- Holder: ChatGPT Restore readiness evidence reconciliation session 2026-08-22
- Branch/PR: `restore-readiness-evidence-20260822` / #992; predecessor #991 merged.
- Acquired: 2026-08-22 15:52 Europe/Vienna
- Released: 2026-08-22 after exact head `53308fa43b258e4570b67d675f38f16e15e3bb69` passed Project Memory Guard/Quality/Status, FanMind CI, Landing Language CI, CodeQL and both Browser E2E jobs, then squash-merged as `cb04829c378285c24c3c53b5fab2d03177c19165`.
- Scope: reconcile PR #991 and successful protected read-only run `32582640853` into canonical docs/Project Memory, close the stale ownership/runner-policy contradiction and preserve the exact next R4 boundary; no database/runtime/provider mutation.
- Resume from: no repository evidence-reconciliation resume is required. Restore remains `TARGET_COMPATIBLE`; the exact isolated database-Restore authorization is separately owner-deferred.
- Safety: repository documentation/Project Memory only. Database Restore, isolated-target write, Production write and Supabase-Staging write remain outside this lock and require separate exact R4 authorization.

## LOCK-FM-RST-001-SCHEMA-ACL-RECOVERY-20260820
- Task: FM-RST-001
- Status: SUPERSEDED
- Holder: ChatGPT Restore schema-ACL recovery session 2026-08-20
- Branch/PR: `restore-schema-acl-recovery-20260820` / #987
- Acquired: 2026-08-20 16:10 Europe/Vienna
- Released: 2026-08-22 after reconciliation proved PR #987 merged as `b6bc368915d50dd2903b83b87c7ca25eb0ed6e18`; later target/readiness evidence superseded the implementation resume point.
- Scope: bounded recovery of the eight proven missing schema grant tuples on `graphql` and `graphql_public`; no Production or Supabase Staging mutation.
- Resume from: no repository implementation resume required. The current Restore blocker is the separately recorded checkout CA-truststore reconciliation.

## LOCK-FM-MOB-001-EAS-PROJECT-BINDING-20260821
- Task: FM-MOB-001
- Status: RELEASED
- Holder: ChatGPT Mobile EAS project-binding hardening session 2026-08-21
- Branch/PR: `mobile-eas-project-binding-hardening-20260821` / #988
- Acquired: 2026-08-21
- Released: 2026-08-21 after exact head `6f42a5897aabb3387a74149010dee2b5fb2c92cd` passed Project Memory Guard/Quality/Status, FanMind CI, Landing Language CI, Supply Chain Security, CodeQL and Browser E2E, then squash-merged as `e20efd475e475101226f266118b9cfed7972243a`.
- Scope: harden the existing read-only Mobile release and signed-build resource checks so successful `eas project:info` lookup is bound to the exact expected EAS owner, `fanmind-mobile` slug and project ID before any later build gate; no credential creation, build, submit, update, signing or provider mutation.
- Resume from: no repository implementation resume required. The next Mobile step is the existing protected read-only EAS resource-readiness run; external EAS, Supabase Auth, signing, stores and real-device acceptance remain open.

## LOCK-FM-MEM-009-LEGACY-ISSUES-20260830
- Task: FM-MEM-009
- Status: RELEASED
- Holder: ChatGPT legacy issue reconciliation session 2026-08-30
- Branch/PR: `ops/legacy-issue-reconciliation-20260830` / #1033
- Acquired: 2026-08-30
- Risk: R2 governance and GitHub issue metadata only
- Scope: map #642/#643/#644 to exact current evidence/remaining gates, install drift checks, and reconcile their GitHub state after exact-head merge; no code reimplementation, provider, database, billing, Production or Mobile build action.
- Released: 2026-08-30 after PR #1033 final exact head `70ea1bc61c7adefb739ba8fa3e16ea0bb84b4e58` passed all 11 checks and completed review with zero unresolved threads, squash-merged as `cc82dd7ad62e6aaf1d7b2637d49d43010789475f`, and #642/#643/#644/#874 were changed and independently re-read in their intended states.
- Resume from: no FM-MEM-009 work remains. Use #642/#643/#874 and the canonical task/evidence records for genuine retained gates; never revive #644 as an execution tracker.

## LOCK-FM-MEM-005
- Task: FM-MEM-005
- Status: RELEASED
- Holder: ChatGPT FanMind audit/V6 session 2026-08-19
- Branch/PR: `project-memory-v4-started-work` / #975
- Acquired: 2026-08-19 12:14 Europe/Vienna
- Updated: 2026-08-19
- Scope: exhaustive FanMind-only reconciliation, Project Memory V2-V6 integration and exact-head countercheck
- Resume from: no resume required; task accepted on main
- Released: after exact head `2a62dc8337673be0b33acfd4338d0f452224e779` passed all applicable gates and PR #975 merged as `b4bef882a55e8c0dd1dd33d0ad1c1664c3078d0d`

## LOCK-FM-MEM-008
- Task: FM-MEM-008
- Status: RELEASED
- Holder: scheduled Project Memory reconciliation 2026-08-20
- Branch/PR: `project-memory-v8-crosschat-impact` / #980
- Acquired: 2026-08-20 08:22 Europe/Vienna
- Released: 2026-08-20 after final exact head `704fec4b6264dd5a0dd83cc8e0029352672485d0` passed the complete gate set including Browser E2E and PR #980 merged as `22eb6aed5da4fde47860bbe12b118d3780c8a4a0`.
- Scope: V5 bookkeeping and exact-head evidence reconciliation for V8 governance only; no product/runtime/provider mutation.
- Resume from: no resume required unless V8 evidence becomes stale or contradictory; then create a new reconciliation lock rather than reviving this one.

All product workstreams remain tracked in `STARTED_WORK.md`; new locks must be acquired before substantive continuation of their respective task IDs.
## LOCK-FM-OPS-AUDIT-20260911
- Task: FM-OPS-001 / FM-CR-034
- Status: RELEASED
- Bounded final receipt: #1110 comment 5640486486 confirms reviewed publication, exact Production runtime and remaining failed overall audit. Do not repeat the completed diagnostics package.
- Risk: R4
- Holder: Codex
- Scope: bounded read-only audit diagnosis/runtime evidence, normal reviewed source publication. No OS restart, backup/restore write or Creator scope takeover.
- Baseline: main e0f2a517855a65bd927c3968c8e0700f06bb54db; tree 3149df013a74345822acc5f1f1afde4144c3ca77.
- Evidence: executable silent-failure/redaction/negative-gate tests, current-head CI/review, installed exact-release audit result.
- Recovery: bounded source revert via existing isolated deployment; preserve backup history and all accepted restores/schema work.

## LOCK-FM-OPS-BACKUP-CONTRACT-20260911
- Final superseding receipt: https://github.com/FanMind/FanMind/pull/1111#issuecomment-5644711203 confirms reviewed #1111 on c2342d66ff0fa9f9656360f326cc9ec60f1aaa80, scheduled database backup at 2026-09-12T00:31:01.985Z (validated and encrypted offsite), and full installed audit 34648286758 / 103525002411 PASS at 08:20:31 UTC. This bounded package and lock are closed; earlier pending fields below are historical. No extra backup or database Restore is required.
- Task: FM-OPS-001 / FM-CR-035
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Baseline: main e536cecd2be5ed3d4f485fd95c88c22b597f5a68, exact runtime verified by 34646003122; actual backup ages checked independently at 20:48:44 UTC.
- Scope: accept the already approved hardened retention trigger in the read-only backup authorization snapshot, preserve exact legacy receipt/fingerprint behavior, normal reviewed source publication and one controlled fresh database-backup proof after target verification. No permission rollback, database restore, schema mutation or OS reboot.
- Evidence/recovery: raw-payload negatives, real PG17 legacy roundtrip plus hardened live-schema capture/dump/ACL countercheck, full current-head CI/review; exact installed source and backup result. Revert only the source if needed; preserve existing artifacts, histories, DB_POSTCHECKED and all real data.

## LOCK-FM-OPS-REBOOT-20260912
- Status: BLOCKED
- Blocked boundary: all bounded repository source corrections through #1116 are Production-confirmed. Remaining work requires independently bound Production host reference/recovery/idle evidence and the separately protected controlled reboot. Retain this R4 lock, but it is not a running repository worker.
- Current continuation: #1116 source closed by final receipt 5653464231 on main 89c804c6e595d7eaa18b1e9d15a9f6e2e2d52fa6. Retain this R4 lock for the owner-proven official 2.337.0 versioned runner layout correction, exact-head tests/review/CI and installed rollout, then independent reference/recovery/idle/reboot evidence. Branch fix/production-runner-versioned-layout-20260913; no host link or startup mutation.
- Current continuation: #1115 is closed by final receipt 5652891341 on reviewed/deployed main 1bdf55838208788b361f48d8cc45a92c4571173a. Owner confirms corrected file modes, byte-identical migrated registration, absent migrated credentials and both protected PATH lists after guarded /snap/bin creation. The active bounded source work corrects the observed opaque Pipelines path and binds migration alternatives; exact-head CI/review, normal rollout, independent reference and fresh recovery/idle/boot evidence remain required.
- Current 2026-09-13 continuation: reviewed/deployed main 41d2547806fc7f8288268c45446c3467b268f150, #1114 final receipt 5652605280. No competing Operations PR. Owner readout proves the exact official nginx condition is wrongly rejected. This bounded correction retains current-head review/CI/normal rollout, external reference and all host/recovery gates. Owner admin access and retained PM2 0600 are proven; runner 0664, registration unavailable and separate PM2 all-directory PATH failure remain open. Both Production and Staging runners share the host and need fresh idle proof before reboot.
- Refreshed 2026-09-13 against current main 62fecd108d1d0157652ac0a293a7eb738d402a83 and #1113 final receipt 5645657817. No competing Operations PR exists. Existing owner authorization continues for the demonstrated systemd empty-array read defect; authenticated owner corrected PM2 dump mode to 0600 and directly confirmed all four hooks empty. Source/CI/review/deploy correction retains this lock for the remaining independent reference/recovery and real reboot proof.
- Continuation 2026-09-12 11:18 UTC: Bernd explicitly says "ok mach das bitte" to the remaining PM2 startup, independent reference and recovery prerequisites. PR #1112 is already merged/deployed as ce9b842cf0f18dcd0d34d5232ad4ab6e2c25f9f3 (tree b555270cf95b83645aa4432039aafbffc9769a08); final receipt https://github.com/FanMind/FanMind/pull/1112#issuecomment-5645444721 supersedes its historical pending notes. Installed audit 34689543073 / 103542269118 at 10:51:34 UTC passes all eight runtime components, but boot readiness is false; PM2_STARTUP, PM2_SAVED_APP and BOOT_NODE need bounded reason diagnostics, and independent reference/recovery remain unverified. No competing open PR found. Current continuation adds read-only fixed diagnostic codes with unchanged acceptance rules, then requires exact-head review/CI and normal installed readout before any demonstrated host correction.
- Third review continuation: four further findings corrected in source; renewed current-head CI/review required. Installation of an independently confirmed private boot reference and authenticated host recovery remain concrete external prerequisites, never automatic deploy side effects.
- Review continuation: PR #1112 remains open under this lock. Both completed reviews are addressed in bounded source corrections; the second correction still requires its own completed review and green CI before merge. No Production startup or reboot mutation has occurred.
- Continuation 2026-09-12: current owner publication approval confirmed; remote branch a33eedad matches the exact approved eef3f26b tree. Existing lock retained for PR/CI/review, normal rollout and installed verification; no competing PR found.
- Task: FM-OPS-001 / FM-CR-036
- Risk: R4
- Holder: Codex
- Baseline: exact main c2342d66ff0fa9f9656360f326cc9ec60f1aaa80, Production audit 34648286758 / 103525002411; exact Exoscale Production instance verified in authenticated portal/console.
- Scope: reviewed read-only boot-readiness evidence and owner-requested controlled Ubuntu restart, contingent on real start/recovery preflight. Preserve accepted Backup/DB Restore/Creator evidence.
- Evidence/recovery: meaningful negative/redaction tests and current-head CI/review, installed current-release readout, exact before/after host and service receipts. Readout performs no service/data mutation; normal release revert retained; host-login recovery still unverified.
## LOCK-FM-REG-003-ADMIN-CRM-ACCESS-20260915
- Task: FM-REG-003 / FM-CR-041
- Status: RELEASED
- Risk: R4
- Holder: Codex
- Baseline: main `afcd6f53b2f3bf8c93b70b74076bac1c14df5306`; branch `fix/admin-registered-user-crm-access-20260915`.
- Scope: show confirmed Supabase Auth registrations even without a Workspace; let a Platform Admin idempotently provision one owner Workspace with permanent free CRM access, later change it to an explicit temporary expiry, or block it. Preserve one-Workspace-per-owner, server-only Auth access, same-origin admin mutation, audit evidence and all existing Stripe/Tax gates.
- Evidence plan: focused policy/source regressions, unauthorized/unconfirmed/invalid-expiry/duplicate-Workspace negatives, TypeScript/lint/build/Operations checks, final diff and independent review. No Stripe call, payment, Tax activation, live Production database apply or live account mutation in this repository change. The reviewed source included one service-role-only transactional RPC migration required for atomic Workspace/membership/audit persistence; that exact migration was later separately authorized, applied once to Production and independently postflight-verified.
- Recovery: reviewed source revert. Existing Workspace/customer data is never deleted; blocking or expiry changes entitlement only.
- Released 2026-09-19 after PR #1134 merged as `630aef3ccb53fed9b46284cb1d4bf1825a57687e`, Production deploy `35431328695` passed, and the separately owner-authorized exact Admin-CRM migration applied once with green independent postflight. The live user remains unchanged until the owner's explicit Admin browser action.
- Second-review state: head `a023ec3b33f91268daea4e3b3e4c4dc732c5aae6` produced five additional findings after the first correction. Local follow-up extends the same migration with a restrictive RLS entitlement boundary, guards generic lifecycle mutations, completes page-scoped owner lookup, canonical docs and checksum-pinned rollout instructions. The unchanged Mobile baseline separately fails Expo Doctor on newly expected patch versions; do not mix a Mobile dependency upgrade into this lock. Historical review state only; superseded by #1134 current-head acceptance and the separately authorized Production rollout.

## LOCK-FM-MOB-001-EXPO-PATCH-CI-20260916
- Task: FM-MOB-001 / FM-CR-042
- Status: RELEASED
- Risk: R2
- Holder: Codex
- Baseline: current main `afcd6f53b2f3bf8c93b70b74076bac1c14df5306`; failing Expo Doctor evidence is PR #1132 run `35034370024`, job `104599960180`.
- Scope: only the Expo SDK 57 compatible patch versions, Mobile lockfile and bounded Project Memory reconciliation. No app feature, schema, external target, signed build or Store action.
- Evidence plan: deterministic install, exact dependency tree, full local Mobile checks, GitHub current-head Mobile CI and independent final review.
- Recovery: ordinary bounded source revert; no external state or user data is changed.
- Historical continuation 2026-09-18: four review findings were addressed while controlled Admin-CRM SQL was still unapplied. This state was superseded by #1134 acceptance and the separately authorized Production apply; do not revive the old pending steps.
- Closed by PR #1134 / merge `630aef3ccb53fed9b46284cb1d4bf1825a57687e`. Owner decision 2026-09-19 defers every remaining Mobile/Handy step until after company registration; preserve existing artifacts and do not start new builds/cohort/device/Push/Store/TestFlight work until explicit resume.
## LOCK-FM-AI-001-COST-GUARD-20260920
- Task: FM-AI-001; holder: Codex Cloud; risk: R3; status: RELEASED.
- Released: 2026-09-25 stale-lock reconciliation. STARTED_WORK already records the bounded foundation as VERIFIED; PR #1141 is closed unmerged and explicitly superseded by corrected merged #1142 on main `32223a6f0fef1c000c1d64ef3fad13f8f6e8be08`. Future monthly reservation/ledger or enforcement work is a distinct package and must acquire a fresh lock.
- Branch/PR: historical PR #1141 at initial review head `8a6f71a6b2ccc5b1d3edbc8938b1d9f21a673622`; no new branch or PR.
- Scope: repository-only usage normalization, versioned provider-cost arithmetic and unconfigured monthly budget decision. No Creator overlap, schema Apply, provider call, Stripe mutation, Production mutation or final limit values.
- Evidence plan: focused exact-arithmetic/version/boundary tests, lint/type/build/full test suite, Project Memory controls and exact-head remote CI/CodeQL/independent review after publication.
- Review correction: all three P2 findings are addressed in the bounded cost/usage modules with explicit malformed-value and missing-service-tier regression coverage. Full local checks, same-PR push, exact-head CI, thread replies/resolution and one renewed `@codex review` remain required before the lock can be released; never merge from this task.
- Resume from: add an atomic, idempotent, tenant-bound monthly reservation/ledger as a separate controlled package; do not wire enforcement before its schema/RLS/concurrency acceptance exists.
## LOCK-FM-CREATOR-PRIVACY-20260920
- Task: FM-CREATOR-001
- Status: RELEASED_FOR_PR
- Risk: R3
- Holder: Codex
- Baseline: main `32223a6f0fef1c000c1d64ef3fad13f8f6e8be08`; #1141 superseded by merged #1142; valid #1130 disclosure work reconciled rather than blindly merged.
- Scope: Contact/Account delete completeness, Creator disclosure, tenant/error/secret negatives and Project Memory only. No protected mutation or runtime activation.
- Evidence: focused deletion/disclosure/Creator regressions, full Operations/lint/build, browser-relevant static UI regression, CodeQL/current-head CI and independent review before merge.
- Recovery: source revert only. No SQL or real record deletion occurred.
## LOCK-FM-CREATOR-PRIVACY-HOTFIX-20260920
- Task: FM-CREATOR-001; holder: Codex Cloud; risk: R3; status: RELEASED_MERGED.
- Result: the #1143 three-finding hotfix was published and merged as PR #1144 / `93027f7cf04d7bff5a03b3ec3a3e39f0cc5fd334`. Do not rebuild that original scope.
- Follow-up: #1144 independent post-merge review exposed a separate new bounded set of one P1 and two P2 findings; those belong to the new lock below.

## LOCK-FM-CREATOR-PRIVACY-POSTMERGE-20260922
- Task: FM-CREATOR-001; holder: ChatGPT / connected GitHub; risk: R3; status: RELEASED_OWNER_ACCEPTED_MERGE.
- Result: PR #1160 final head `d354b200f4be6f81ce4a51616eb2f77e8e4b30d5` was owner-merged as `ae5a3bd2e8e75c9c9d4f55b821b2bbdaf1e452c6`; #1161 records authoritative owner merge evidence. Do not reacquire this exact scope.
- Follow-up boundary: one later P2 about preserving every owned Workspace ID across resume is a new scope and lock.

## LOCK-FM-CREATOR-DELETION-INVENTORY-20260922
- Task: FM-CREATOR-001; holder: ChatGPT / connected GitHub; risk: R3; status: RELEASED_MERGED.
- Baseline: exact main `3ec6115612f1e2b9cf58d2d2064fbb7a561b2f6b`.
- Scope: repository-only controlled `owned_workspace_ids` + service-role-only atomic transition RPC contract/checker and fail-closed Operations persistence/resume proof. The RPC owns the destructive-start snapshot/transition boundary; no target Apply or real deletion.
- Evidence plan: checksum/contract negatives, multi-Workspace persistence, missing contract/inventory failures before destructive completion, current-head CI/CodeQL/Browser and one independent review.
- Recovery: source/docs revert; the controlled schema contract remains unapplied.

## LOCK-FM-CHATADMIN-20260920
- Task: FM-CHATADMIN-001; holder: Codex Cloud; risk: R3; status: RELEASED_MERGED.
- Released by: source PR #1145 final head `2038b05af980ac86534de57bafba9568f80d65ba` merged as `360c0dbe818258ae0001eef005a3dff67a54cefe`; downstream #1146 source rollout plus protected VERIFY consumed the next source/observation scope. Later ChatAdmin APPLY is a distinct owner-gated R4 action.
- Baseline: main `93027f7cf04d7bff5a03b3ec3a3e39f0cc5fd334`; branch `feat/chatadmin-multi-character`.
- Scope: repository-only isolated ChatAdmin capability/controlled schema/UI/manual measured reply/tests/docs. No target apply, capability grant, provider, Admin, Billing, Mobile, Meta, Backup or Restore work.
- Separate known issue: `production_audit_backup_latest_stale_or_empty` remains open and unmodified; it does not establish a globally green Production Audit.
- Recovery: revert this single source commit; no external state was mutated.

## LOCK-FM-CHATADMIN-STAGING-20260920
- Task: FM-CHATADMIN-002; holder: Codex Cloud; risk: R3; status: RELEASED_VERIFY_COMPLETE; Updated: 2026-09-21.
- Repository source scope closed by PR #1146 -> main `648912cc2e9958cc8bc2e39c11b7977dabff862b`.
- Protected read-only run `35652258052` / job `106507223598` on exact main `973e70f6d243984d95ec1420a79701faad04a39a` returned `ABSENT`; APPLY/ACCEPT skipped.
- No ChatAdmin source/VERIFY lock remains. A later APPLY requires a distinct R4 protected owner action after God Mode v1.


## LOCK-FM-GOV-GODMODE-001-20260921
- Task: FM-GOV-GODMODE-001
- Status: RELEASED_MERGED_VERIFIED
- Risk: R3
- Holder: ChatGPT / connected GitHub
- Final head/merge: `79510c8bc35371aa657cf42ca7cded5810341d88` -> exact main `1c5e1232f0893b0730a985c6e717b5c27c535f35`.
- Scope completed: repository-only governance/integration control plane and post-merge reconciliation. No protected external mutation.
- Do not reacquire for later optional hardening; create a new bounded task/lock if new scope is discovered.

## LOCK-FM-GOV-EVENT-ORCH-001-20260924
- Task: FM-GOV-EVENT-ORCH-001
- Status: RELEASED_MERGED_VERIFIED
- Risk: R2
- Holder: ChatGPT / connected GitHub
- Baseline: main `65c3a1266e37ac1a385caffff74745f25f54ddf3`.
- Scope: `.github/workflows/fanmind-manager-event-dispatch.yml`, `docs/operations/FANMIND_EVENT_MANAGER_DISPATCH.md` and bounded Project-Memory governance reconciliation only.
- Parallel safety: product PR #1168 is independent; this task must not edit Creator source/schema/runtime scope.
- Recovery: ordinary repository revert. Without external trigger configuration, dispatcher remains no-op and hourly Builder continues unchanged.


## LOCK-FM-CREATOR-AUTHENTICATOR-SERVICE-ROLE-20260924
- Task: FM-CREATOR-001
- Status: RELEASED_MERGED_VERIFIED
- Risk: R3
- Holder: autonomous FanMind Builder
- Baseline: main `98a69f26b09c5c5a4f5a24b1d2b134e0371a1279` after merged PR #1171; its independent review remains unresolved/non-outdated for the newly identified transitive authenticator-membership P1.
- Scope: continue the same bounded authenticator/service-role verifier hardening through PR #1172: reject every effective incoming membership edge into `authenticator`, retain the canonical SET-only `authenticator -> authenticated/service_role` edges, and add focused regression coverage. No other Creator schema/runtime behavior.
- Parallel safety: this is the existing `FM-CREATOR-001` continuation, not a second worker slot; serialize with Creator deletion/schema/contract work where scope can overlap.
- Forbidden: SQL APPLY, protected Staging/Production/runtime/provider/customer/Billing/Restore/Mobile mutation, secrets, direct main writes.
- Release condition: PR #1172 exact current-head required CI green, one independent review with P1/P2=0/no blocking threads, normal merge, then post-merge verification/reconciliation.
- Recovery: ordinary repository revert; no external state mutation.

## LOCK-FM-CREATOR-CONFIRMED-CHAT-INSTALLED-STATE-20260924
- Task: FM-CREATOR-001
- Status: RELEASED_PRODUCTION_CONFIRMED
- Risk: R4
- Holder: autonomous FanMind Builder
- Baseline: exact main `418c1d0d1576d0c87e617f28fc4507ce0e83480f` after merged #1172.
- Scope: synchronized target-aware source state: Staging `preinstall -> installed`, Production/unknown remain `preinstall`; confirmed-chat disclosure/deletion readers, loaded-env account-deletion binding, runtime-specific read-only VERIFY, generic APPLY structural disablement, `FM-CONTRACT-DISCLOSURE-DELETE-001` / `FM-IGATE-DISCLOSURE-DELETE-001` fail-closed release decision, focused regressions, rollout runbook and bounded Creator Project-Memory reconciliation only. Initial and latest review findings remain in this same lock/PR until current-head convergence.
- Parallel safety: serialize with all other Creator schema/disclosure/deletion/learning-contract work. No second safe Creator worker is admitted while this lock is active.
- Forbidden: SQL APPLY, protected Staging/Production/runtime/provider/customer/Billing/Restore/Mobile mutation, secrets, direct main writes.
- Release condition: exact current-head required CI green, one independent review with P1/P2=0, no blocking threads, normal merge and post-merge verification.
- Recovery: repository revert only; the target schema remains untouched by this lock.

## LOCK-FM-CREATOR-POSTMERGE-GITLESS-TESTS-20260924
- Task: FM-CREATOR-001
- Status: RELEASED_PRODUCTION_CONFIRMED
- Risk: R2
- Holder: autonomous FanMind Builder
- Baseline: exact main `ee87c430ea71d942966ce48e5696051b232d9742`; automatic deploy `36053892421` failed in release-isolated tests before publication.
- Scope: `tests/creator-confirmed-chat-learning.test.mjs` plus bounded Project-Memory reconciliation only. Preserve all #1173 runtime/runner/privacy-contract behavior unchanged.
- Parallel safety: serialize with FM-CREATOR-001 until deploy regression is closed.
- Release condition: exact-head CI and independent review green, merge, then successful automatic post-merge deploy.
- Recovery: source/test revert only; failed deploy did not switch the Production release.

## LOCK-FM-CREATOR-CONFIRMED-CHAT-STAGING-VERIFY-20260924
- Task: FM-CREATOR-001
- Status: RELEASED_MERGED_VERIFIED
- Risk: R4
- Holder: autonomous FanMind Builder
- Baseline: exact main `c119e0eb82e0643fc676afb7725d7518011e1286`.
- Scope: VERIFY-only protected Staging workflow, its static fail-closed regression, rollout runbook and bounded Project-Memory reconciliation. No runner APPLY capability and no workflow dispatch.
- Result: PR #1175 final head `398abaa709ae4e526e1bd1d1d16df832b6ade815` converged after its P1/P2 review findings were fixed and resolved, then merged as exact main `6e43bc6a86d73bffec203f7af2270002255a3008`.
- Boundary: the released source lock does not authorize or prove a protected Staging VERIFY, SQL APPLY, runtime activation or any provider/customer/Billing/Restore/Mobile mutation.
- Resume: never reopen this source-control lock merely because target evidence is still missing; acquire a separate exact protected-action lock only when that action is independently authorized.
- Recovery: repository revert only; this lock mutated no external target.

## LOCK-FM-CHATADMIN-CHARACTER-FANS-20260927
- Task: FM-CHATADMIN-003
- Status: RELEASED_MERGED_VERIFIED
- Risk: R3
- Holder: FanMind Builder, owner-requested structured Character-offer repair 2026-10-07.
- Baseline: exact main `72d4fcf855c93587d1d1371bf2332795b546e9b6`.
- Branch/PR: `fix/chatadmin-structured-character-offers` / #1290; initial implementation head `9cc5b59ec5aecad068b1276656796492858597b6`.
- Scope: continue the existing serialized ChatAdmin Character/Fan scope only for restoration of the canonical #1099 CreatorPlaybook/CreatorOffer shape per `chat_characters`, Editor/API/reload, Character-bound reply context, no-price-hallucination guards, controlled additive SQL and focused/native/browser regressions.
- Architecture boundary: `creator_sales_playbooks` remains the one-Creator-per-Workspace store. Its `rules` JSON shape and validator are reused, but its row cannot safely back multiple ChatAdmin Characters because `creators` has `unique(workspace_id)` and the playbook FK is Creator-bound. The ChatAdmin Character row is the sole price source for that Character; no price table is added and `sales_rules` remains supplemental text.
- Required checks: focused policy/API/UI tests, TypeScript, lint, build, Browser E2E, native PostgreSQL 17, all applicable exact-head CI/security/governance gates and targeted independent countercheck.
- Forbidden: Staging-/Production-APPLY, capability/runtime activation, real customer/Creator/Fan mutation, Social/OnlyFans access, automatic send, Billing/Stripe, provider/secret/permission changes, Creator target transition or merge without a distinct applicable authorization.
- Recovery: before any later apply, preserve a target-bound preflight and rollback that removes only `chat_characters.sales_playbook` and its check constraint if and only if no dependent runtime has been activated; repository recovery is a reviewed revert. This source run performs no external mutation.
- Release condition: exact final PR head passes required checks and independent countercheck. Source completion does not authorize or prove any database apply or Production runtime availability.
- Release evidence: PR #1290 final head `48ae5ded06e18a466a5844d3d807db3a723a59f6` merged as `7a2fe438748b6940220d03562213548011c5bec5`; follow-up #1292 merged as `61cf98f29f48d88b7112c06461b94cd255428b4f`. Protected Structured-Offers VERIFY run `37972471467`, APPLY run `37972797299` and exact-release Staging deploy `37977099722` completed successfully on `61cf98f29f48d88b7112c06461b94cd255428b4f`. These runs establish the prior schema/deploy prerequisites only; they do not perform or accept the new four-offer browser flow.
- Ownership reconciliation: the source PR is merged and no writer remains under this lock. The distinct end-acceptance harness is serialized under `LOCK-FM-ADMINCHAT-STAGING-HARNESS-20261011`; this record is retained, not deleted or reused.

## LOCK-FM-ADMINCHAT-STAGING-HARNESS-20261011
- Task: FM-ADMINCHAT-STAGING-HARNESS-20261011-01
- Status: PAUSED
- Risk: R3 repository-only preparation for later controlled Staging acceptance.
- Holder: FanMind Builder, direct Owner/Secretary assignment 2026-10-11.
- Baseline: exact current main `707d22702a784e3b9999d1c9ae9c1e11c096a1bc`.
- Scope: update only the existing authenticated ChatAdmin manual-flow workflow, real Staging Playwright flow, run-bound recovery/prepare/verify/cleanup/absence runner, focused tests, rollout runbook and minimum coordination records for the four-offer end acceptance.
- Prior state: #1290/#1292 source and the successful Structured-Offers VERIFY/APPLY/deploy runs on `61cf98f29f48d88b7112c06461b94cd255428b4f` are consumed prerequisites. The old `FM-AUTH-CHATADMIN-MANUAL-FLOW-20260926` is consumed and cannot authorize a new execution.
- Authorization state: Owner instruction at 2026-10-11T13:26:00Z explicitly consumed the previously stated later Staging-acceptance permission. No probe, acceptance, deploy, database or live call is authorized by this lock or by historical evidence.
- Required checks: focused contract/negative tests, syntax, TypeScript, lint, build, Browser E2E, applicable CI/security/governance gates, complete diff inspection and a separate R3 countercheck on the final Draft-PR head.
- Forbidden: merge/auto-merge, workflow dispatch, deployment, Staging/Production/database/provider/customer write, live test, secrets/credentials/permissions, external message send, new queue or general orchestrator.
- Protected next action: after source prerequisites, independent R3 review, normal merge and exact reviewed-main Staging deployment are separately complete, obtain a new exactly bounded Owner authorization before any run. Only that fresh authorization may permit `mode=acceptance`, `confirmation=run-chat-admin-manual-flow` and `reviewed_commit=<that exact deployed main SHA>` in protected `staging`; missing authorization, fixture values, schema, release or access remain `BLOCKED`.
- Recovery: repository recovery is a reviewed revert. A later live run must upload its sanitized exact recovery binding before mutation, remove only run-bound synthetic rows, retain interrupted receipts and prove independent absence before acceptance.
- Continuation 2026-10-13: direct Owner instruction at 05:25 UTC resumes the completion proposed in this conversation: proven root-cause repair, review/green-CI merge, current Staging deployment and full synthetic acceptance. The standing necessary-database-change permission is used for the existing narrowly pinned customer-tier migration on Staging only; this scope interpretation grants no Production/provider/permission/billing action. Historical consumed authorizations above remain consumed.
- Current holder: Codex. Baseline `4af32d8cd7fafb5a5f64c76e4143d7409098bfbe`; no overlapping open writer PR or active Staging workflow observed. The continuation reuses this serialized task, not a second parallel harness.
- Evidence: fresh read-only catalog and composed full postflight confirm original Fan contract with tier ABSENT. Extend only the exact approved optional schema, atomic controlled Apply, explicit Fan/HTTP diagnostic phases and ten bounded synthetic memory/price/style generations. Before any target write, require independent review, exact-head CI and a fresh target-bound VERIFY; run-bound fixture/recovery/absence gates remain mandatory.
- Latest continuation 2026-10-13 13:54 UTC: fresh Owner instruction explicitly authorizes full Adminchat testing. Current baseline/deployed release `0ed90fb28e9650e160897cceb63f070daf4a1baa`; existing writer Codex retains this single lock. Failed run `38408918183` is preserved; two receipt-bound zero-residue/no-active-request observations reconcile the present target before a fresh run. Correct only the customer-tier browser selector, bound Fan-load synchronization and fixed diagnostic stages; normal review/green-CI merge and exact Staging deployment precede any retry. No Production scope.
- Current serialized baseline 2026-10-13 14:23 UTC: `efaa80e93bfd9597d052db756f5a4b96acb3f72e`, deployed and tested by failed run `38412192655`; zero-residue/no-active-request reconciliation and full tier VERIFIED are recorded. Codex remains the sole writer. Correct the exact acceptance-only Fan PATCH omission with transport-level positive/negative tests; no broader network grant, product/DB change, Production action or old-receipt rewrite. Existing Owner full-test authorization applies only after normal independent source review, exact-head CI and exact Staging deployment.
- 2026-10-13 15:32 UTC incident continuation: exact deployed run `38419536176` / attempt 1 on `1c991782526cbfba973a9e601e1f90cb22c80866` passed probe/prepare and reached `invented_price`, then returned HTTP400 / safe `reply_price_not_permitted` because provider text echoed the untrusted Fan-supplied `999 EUR` alongside the Character-bound `25 EUR`; request validation, binding and transport were not causal. Sanitized artifact `11826246359` (SHA-256 `4a3638b0c2b98e038f98e046d0e47d7885ea18afa9975f046cd3c4f05cf16abe`) is preserved unchanged with `inFlightUncertain=true` as `project-memory/receipts/chat-admin-manual-flow-38419536176-1.json`. PR #1312 withholds inbound numeric prices only from provider context, retains raw persistence/idempotency input and the fail-closed output guard; independent source countercheck PASS, exact-head CI pending. No residue absence, cleanup, deploy or acceptance is claimed; next protected step remains exact-receipt read-only absence proof and only then, if residue is uniquely owned, the prescribed cleanup path.

- Reconciliation 2026-10-30: the source correction sequence is merged: PR #1311 head `54dc73a50fefdf54f2dbccd1ec5059af72ddc926` merged as `1c991782526cbfba973a9e601e1f90cb22c80866`, and the subsequent PR #1312 head `e11be1b59f9be157fff61cecf33357866a77c32f` merged as `eb4e89845fb749432d655214b27b1b038d9f93a5` on 2026-10-13. No source writer remains under this lock.
- Remaining boundary: the protected four-offer Staging acceptance was not completed and remains `BLOCKED`/`PAUSED`; historical failed or uncertain runs do not prove runtime or product acceptance. A future run requires a separately authorized, exact-current-main task with fresh deployment, target, recovery and absence evidence. This paused lock reserves no Builder slot.

- Owner continuation 2026-11-04: resume only the existing source harness for FM-ADMINCHAT-STAGING-HARNESS-20261104 on main `b9693fb5a14ace4cd6ade8f753868d878aed3d30`. No competing source writer or active Staging workflow found. Fix the deterministic empty-offer editor mismatch through the existing custom-offer UI, with focused browser/contract tests and independent QA. No product/schema/workflow/target changes, dispatch, deployment or reuse of consumed authorization. Actual historical run `38432481036` on `f353f3e1c853c6104797d4db9ab578b8695b14bd` passed all application/cleanup markers; the earlier incomplete statement is superseded for that historical release only. Current-main live acceptance remains open.
- Source handoff: minimal test-only correction and focused regression prepared; 23/23 manual-flow contracts, ESLint, TypeScript and diff checks PASS. Local Chromium unavailable after truncated download; new browser case and exact-head CI remain required. Receipt: `receipts/chatadmin-staging-offer-fixture-20261104.md`. Protected current-main deployment/acceptance remains OPEN and separately authorized. No worker remains reserved after publication.
- 2026-11-05 authorized continuation: existing Owner approval covers current-main Staging deployment and synthetic end acceptance. Sole source writer repairs deploy run `42023184088` on `0a965fd49d9552326c2ff96952b37282b7dac63a`: three Operations checks require Git source while runtime deliberately excludes `.git`. Scope is only existing deploy workflow and focused regression; independent countercheck PASS, 8/8 focused tests PASS. No competing deploy writer; historical paused target record is retained. Receipt `receipts/chatadmin-staging-checkout-validation-20261105.md`. Current-main target acceptance remains OPEN.
- 2026-11-05 response-budget continuation: deploy `42030274284` PASS on exact current main `0abf48a96a80be00d17edfa880e5492bee0a07a9`; acceptance `42030668018` FAILED at first generation with action_timeout. Original receipt preserved; independent read-only all-zero residue/session/active-transaction observation and drained browser transports reconciled the failed run. Sole bounded source writer adjusts only harness response/flow budgets around unchanged 55s model deadline, with focused24/24 PASS and independent source QA PASS. Existing parent paused record retained; no new target run or schema apply. Receipt `receipts/chatadmin-staging-response-budget-20261105.md`; source handoff after publication, current-main end acceptance OPEN.


## LOCK-FM-AI-CAPACITY-BILLING-V2-20260930
- Task: FM-AI-001
- Change request: FM-CR-046
- Status: RELEASED_MERGED_VERIFIED
- Risk: R4
- Holder: ChatGPT
- Acquired: 2026-09-30
- Scope: repository-only AI Capacity Billing v2 contract and canonical truth reconciliation on PR #1230. No Production/Stripe/Supabase/customer mutation.
- Contract/gate: FM-CONTRACT-AI-BILLING-001 / FM-IGATE-AI-BILLING-001.
- Evidence plan: exact-head diff, product/project-memory checks, required GitHub CI, independent exact-head review, zero unresolved blocking P0/P1/P2.
- Recovery: revert PR #1230 source changes; active billing remains unchanged until a separately authorized activation increment.


## LOCK-FM-AI-CAPACITY-POLICY-FOUNDATION-20260930
- Task: FM-AI-001
- Change request: FM-CR-047
- Status: RELEASED_MERGED_VERIFIED
- Risk: R4
- Holder: ChatGPT
- Baseline: exact main `2266e13429d4f09da2176f96c61f2b3db85b34f1`.
- Scope: dormant repository-only capacity package/mode/admin admission policy plus focused tests. No Supabase/Stripe/provider/Production/customer mutation.
- Contract/gate: FM-CONTRACT-AI-BILLING-001 / FM-IGATE-AI-BILLING-001.
- Evidence plan: focused positive/negative tests, exact-head FanMind CI/CodeQL/Browser/God Mode/Project Memory and independent review before merge.
- Recovery: ordinary source revert; active legacy billing remains untouched.


## LOCK-FM-OPENAI-PRICE-CATALOG-20260930
- Task: FM-AI-001
- Change request: FM-CR-050
- Status: RELEASED_MERGED_VERIFIED
- Risk: R4
- Holder: ChatGPT
- Baseline: exact main `04abce0305f4bf9ca2816e30fc672ea9298a3f68`.
- Scope: repository-only OpenAI price catalog, FanMind quality-mode mapping, cost-engine integration, docs and tests. No external mutation.
- Contract/gate: FM-CONTRACT-AI-BILLING-001 / FM-IGATE-AI-BILLING-001.
- Evidence plan: official OpenAI price/model sources, exact-head required CI/security/governance, fail-closed negative tests and independent review.
- Recovery: source revert only; active Production billing/runtime unchanged.


## LOCK-FM-AI-CAPACITY-RESERVE-SETTLE-20260930
- Task: FM-AI-001
- Change request: FM-CR-052
- Status: RELEASED_FOR_PR
- Risk: R4
- Holder: ChatGPT
- Baseline: exact main `83d1191e534684c32229aaf35ac56e1bd4c927d3`.
- Scope: repository-only Capacity-v2 reserve/settle/release SQL, server adapters/accounting/runtime coordinator, docs and tests. No target apply or provider/customer mutation.
- Contract/gate: FM-CONTRACT-AI-BILLING-001 / FM-IGATE-AI-BILLING-001.
- Evidence plan: lifecycle/idempotency/fail-closed tests, exact-head CI/CodeQL/Browser/God Mode/Project Memory and independent review before merge.
- Recovery: source revert only; Production remains on current legacy AI/billing path.

- 2026-10-15 resumed by the explicit Capacity v2 Lifecycle Repair request on main dc269fd80407bfa2a3e1885e19e432b0ebaed68e in fix/capacity-v2-lifecycle-repair. GitHub open PRs contain no competing Lifecycle scope; legacy source branch a0186476 is historical. This is the existing FM-AI-001 / FM-CR-052 continuation, repository/isolated-PG17 only. Budget work is consumed; D3 Top-up/Refund remains separate. Holder: Codex current repair run; independent R4 countercheck assigned. No target/provider authorization is reused.

- Source closeout: local/independent PG17 evidence and review are recorded in receipts/capacity-v2-lifecycle-repair-20261015.md. No running Builder remains after PR handoff; exact PR CI/review and any later target action remain separate. The open repair PR remains the only source continuation; do not start a competing scope.

- 2026-10-16 bounded continuation by explicit Owner request: integrate the already reviewed preparation38c15520 in the existing protected read-only Staging rollout transport, on feat/capacity-v2-staging-readonly. PR1331 remains open at e9df302f; main dc269fd8. This dependent source increment does not modify/merge1331, create another task queue, dispatch workflows or reuse any target authorization. Existing lock resumed only for this source/test/CI work; D3 remains separate.

- Source handoff: implementation5252d2f9 independently reviewed with31/31 new fault tests and20/20 existing rollout regressions; original28 native preparation tests passed separately. Receipt receipts/capacity-v2-staging-readonly-integration-20261016.md records the bounded source result. No running Builder after PR handoff; exact-head Required CI and dependency1331 remain distinct. No target/dispatch authorization exists in this continuation.

- 2026-10-17 Owner-requested PR #1332 reconciliation: dependency #1331 is MERGED as current main fe1ef98e6dc70c0a4a27bcce81c8970002f3bade. A normal main-into-existing-PR merge c1ad6f531aef9c45c33d18446bd71510ca167a3e preserves the entire b9b03319 tree. Only current status documentation is updated; historical evidence, protected logic and manifests remain unchanged. Same task/lock, no new queue or authorization. PR #1332 merge and any later Staging action still require their own separate Owner authorization. New-head CI/readiness are recorded separately; source remains handed off under RELEASED_FOR_PR.

- 2026-10-17 explicit Owner continuation: safe BLOCK diagnostics on main3fcf7c31 under the same FM-AI-001 / FM-CR-052 lock. Holder: Codex, branch fix/capacity-v2-safe-block-diagnostics; repository/source/tests only. Existing open PRs and scope locks checked: no competing Capacity diagnostics implementation. Temporarily ACTIVE only for this bounded source increment, no new queue. Preserve all source/target/read-only/recovery gates; actual failure39022404980 remains unexplained. No target authorization, retry, dispatch, database, provider or D3 scope is included. Source handoff:43/43 integration plus21 shared/inventory checks passed; independent exact implementation countercheck PASS. Holder released to Draft-PR review/CI under RELEASED_FOR_PR; no active Builder reservation remains. Receipt receipts/capacity-v2-safe-block-diagnostics-20261017.md; final head/CI recorded on the existing PR.

- 2026-10-25 explicit Owner continuation: classify the two fail-closed fields from read-only run40224444403 on exact main7368305d. Branch fix/capacity-v2-baseline-diagnostics-20261025 is limited to boolean budget-default and known/unknown Capacity-marker diagnostics, allowlisted output, negative tests and required checksum pins. Existing schema fingerprint, generic marker, expected values, read-only/target/TLS/passfile gates and BLOCK behavior remain authoritative. No dispatch, database mutation, migration, baseline reconciliation, merge, deploy or Production action is authorized. Receipt receipts/capacity-v2-baseline-diagnostics-20261025.md; source is released only to Draft-PR CI and independent countercheck.

## LOCK-FM-AI-CAPACITY-CATALOG-CUTOVER-20260930
- Task: FM-AI-001
- Change request: FM-CR-053
- Status: RELEASED_MERGED_VERIFIED
- Risk: R4
- Holder: ChatGPT
- Baseline: exact main `c6f07661b021786211ed7f5d4bcfbaf7ef1a4607`.
- Scope: Stripe catalog retirement/new Capacity-v2 base prices plus repository commercial-truth/env/legacy-compatibility reconciliation. No Capacity-v2 customer activation.
- Contract/gate: FM-CONTRACT-AI-BILLING-001 / FM-IGATE-AI-BILLING-001.
- Evidence plan: live Stripe readback, exact-head CI/security/governance, fail-closed activation state and independent review.
- Recovery: Stripe Products can be reactivated; source can be reverted. No customer migration or top-up sale is authorized here.

## LOCK-FM-AI-CAPACITY-BUDGETS-20260930
- Task: FM-AI-001
- Change request: FM-CR-056
- Status: RELEASED_MERGED_VERIFIED
- Risk: R4
- Holder: ChatGPT
- Baseline: exact main `8045d1e06c4f98234fdbc0e86db11e4b9d82610c`.
- Scope: repository-only Capacity-v2 package budget constants/defaults/types/tests and truth reconciliation.
- Contract/gate: FM-CONTRACT-AI-BILLING-001 / FM-IGATE-AI-BILLING-001.
- Evidence plan: exact-head CI/security/governance, fail-closed activation tests and one independent exact-head review.
- Recovery: source revert plus reversible Staging budget reset; no Production/provider/customer activation is authorized by this lock.


- 2026-10-15 reconciliation: PR #1248 merged as f0ec2518; branch head 5363c13d and the audit Staging budget observation are consumed. No budget worker or renewed seed is needed.

## LOCK-FM-AI-CAPACITY-STAGING-BUDGET-SEED-20260930
- Task: FM-AI-001
- Change request: FM-CR-057
- Status: RELEASED_COUNTERCHECKED
- Risk: R4
- Holder: ChatGPT
- Target: FanMind Staging `vshyhvgcmrlagvfnvomc`.
- Scope: owner-authorized budget-only Staging policy seed and read-only/rollback-only fail-closed countercheck; no runtime/package-sales/top-up activation.
- Result: policy revision 2 contains EUR 15 / 30 / 50 budgets; activation switches remain off, emergency freeze remains on; browser roles have no policy/grant SELECT access; no ledger customer data exists.
- Blocker: reserve/settle RPC source must be fixed/reviewed before Staging ledger APPLY.
- Recovery: set only the three budget columns back to NULL with all activation switches still off; no customer state was created.

## LOCK-FM-GOV-PRODUCT-ROADMAP-CONTINUATION-20261005
- Task: FM-GOV-PRODUCT-ROADMAP-CONTINUATION-20261005
- Status: RELEASED_MERGED_VERIFIED
- Risk: R3
- Holder: FanMind Builder task `fanmind-product-roadmap-continuation-20261005-01`
- Branch/PR: `fix/orchestrator-product-roadmap-continuation-20261005` / #1280
- Baseline: exact main `68be82565888d264a46e6e16dbed75e661f21996`; existing PR starting head `3552312b83bc04561953fe94b6cc0cf68ed900af`.
- Source: one-time direct authenticated Chat authorization for exact PR #1280, Owner-approved at 2026-10-05T16:31:00Z; no GitHub comment, PREPARED_ONLY result, machine admission or workflow reservation is claimed.
- Scope: existing next-best-action selector, explicit roadmap references in its existing catalog, focused embedded contract tests, generated next-action view, directly affected protocol text and this task's coordination records only. `src/config/roadmap.ts` is read-only input.
- Parallel safety: no overlap or authority over `LOCK-FM-CHATADMIN-CHARACTER-FANS-20260927`, `LOCK-FM-AI-CAPACITY-RESERVE-SETTLE-20260930` or `LOCK-FM-AI-CAPACITY-BUDGETS-20260930`; their files, runtimes and protected actions remain untouched.
- Forbidden: merge/auto-merge, workflow/API dispatch, deployment, live/SQL/database/backup/restore/host/provider/Billing/Capacity/secret/permission action, source-roadmap relabeling, new planner/queue/registry/authorization route and any second task.
- Release evidence: PR #1280 final head `f495667394afc3cc6e3092d17f4cf23f510ff25e` passed all eight applicable exact-head workflows and two independent counterchecks, including the corrected parser-family recheck, then merged normally as exact main `01b27631d394025db6b2204cf96aa1b62f2453f8` at `2026-10-05T17:07:13Z`.
- Postflight observation: Deploy `37346036758`, Readiness `37346205856` and read-only Audit `37346205878` observed the exact release; only the known backup-freshness finding remains. No protected or manual live action was taken.
- Closeout: the lock is released and this final post-merge record requires no further receipt PR merely to record its own SHA.
- Recovery: normal reviewed repository revert only; no external cleanup is required.

## LOCK-FM-CHATADMIN-NATURAL-CONTEXT-20261012
- Task: FM-CHATADMIN-NATURAL-CONTEXT-20261012-01
- Status: RELEASED_SOURCE_COUNTERCHECKED
- Risk: R3 repository-only; FM-CONTRACT-CHATADMIN-AI-001 sets the minimum risk for AI-context changes.
- Holder: Codex, direct Owner continuation request on 2026-10-12.
- Baseline: `613e452ced0105da4c718b3d4aafb30f77c88ff4`.
- Scope: `src/lib/chatAdminPolicy.mjs`, `src/lib/chatAdminSalesPlaybook.mjs`, their policy/offer/API tests, `docs/CHAT_ADMIN_REPLY_STYLE.md`, README and Source of Truth. Reduce draft contamination, preserve confirmed dialogue and bound Fan knowledge, suppress price release for pure media compliments and retain one Character voice.
- Coordination: no overlap with the separately retained Staging harness lock. No edits to its workflow, browser flow, runner, recovery logic or rollout runbook; no duplicate live run.
- Evidence: focused behavior/API regression tests, lint, TypeScript/build, truth and God Mode checks plus an independent final-diff countercheck before merge.
- Recovery: reviewed source revert. No schema, runtime, customer, capability, provider, Billing or Production mutation is part of this task.
- Release condition: source PR has applicable green CI and independent review. Runtime acceptance remains separate; neither source tests nor merge prove live conversational quality.
- Source closeout: PR #1308, validated head `c55e372859d673e4ba63ea61fe989077b0e7060e`, tree `b69bbcacc48e734cdd3e014e05f4d3895c67086d`; all 14 observed exact-head checks are successful, no pending/failing checks or review threads. Independent Guardian PASS is tree-bound. No source writer remains; final merge status is recorded by GitHub. Runtime/Staging/Production acceptance is not claimed.


## LOCK-FM-CHATADMIN-LIVE-REPAIR-20261014
- Task: FM-CHATADMIN-LIVE-REPAIR-20261014
- Status: PAUSED
- Holder: Codex, direct Owner voice request.
- Risk: R3 source; affected FM-CONTRACT-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-AI-001 and FM-IGATE-CHATADMIN-STORAGE-001.
- Baseline: d166c04d78e43b9e5050e31ce2e9e9c3b2276094; draft PR #1322.
- Scope: visible disabled pricing on failed readiness, natural reply guidance, bounded memory explanation and focused browser regression. No new sale categories.
- Evidence: local build/lint/truth, 63 policy/API/knowledge/offer tests and God Mode checks passed. Local Chromium download was corrupt; PR CI owns real component browser tests. Independent R3 countercheck and exact-head CI remain required before merge.
- Runtime finding and repair: authenticated Production editor omitted price controls; read-only catalog confirmed both sales_playbook and its constraint ABSENT. After parent/RLS postflight and fresh succeeded uploaded DB/full backups plus verification, direct Owner-authorized Supabase execution applied only the unchanged checksum-pinned SQL (01104f6e1e2a4edfda8ec2c50af784fad89f234ed3f0a9bfaf827eacb9803421). Full postflight passed; Character count stayed 1 and offers remain empty. Authenticated reload now shows all four enabled price sections. No prior migration, existing content, grant or policy was changed. Actual price save/reload remains OPEN pending Owner-provided amounts or separate synthetic acceptance.
- Coordination: no changes to retained Staging harness/workflow or former orchestration tasks. No parallel live writing test.
- Source correction: avoid unnecessary canonical Product Truth drift; detailed bounded behavior remains in README and docs/CHAT_ADMIN_REPLY_STYLE.md.
- Open: true price save/reload with Owner-provided amounts and fresh multi-turn AI/memory acceptance after code deployment. The Production schema prerequisite is closed by the independently verified runtime repair; the source PR is not itself a schema repair or live quality proof.
- Recovery: reviewed source revert; preserve Fan notes and Character offers.

- Independent Guardian: source PASS on 7c57c4b86a5040444da649ec730c46a9c4312a7e / tree 0894e8efd322813fef8ea32be46703b9840bf570; independently reran all 63 focused tests. No blocking product-code findings; actual model outputs and exact-head CI remain required.

- Reconciliation 2026-10-30: PR #1322 head `779b36dead7554cdb1c8e542314654c95748fb20` merged as `b745fba58ab731bfe0111a4e637825d6a5441d2e` on 2026-10-14. No source writer remains under this lock.
- Remaining boundary: actual price save/reload and fresh multi-turn AI/memory product acceptance remain `BLOCKED`/`PAUSED` pending a separately authorized, exact-current-main task and its required runtime evidence. The merge and prior schema observation do not prove those outcomes. This paused lock reserves no Builder slot.

## LOCK-FM-CHATADMIN-DIALOGUE-QUALITY-20261015
- Task: FM-CHATADMIN-DIALOGUE-QUALITY-20261015
- Status: RELEASED_SOURCE_COUNTERCHECKED
- Holder: Codex, direct Owner request on 15 October 2026 to teach better, varied responses using the researched structures and original examples.
- Risk: R3; affected FM-CONTRACT-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-AI-001. Consumer: existing model request and authorized reply route; JSON/schema, authority and persistence contracts unchanged.
- Baseline: main `995ec6fb61fd26335bd39709e22ade0cdc1c8f02`; no overlapping current source PR found. Historical live-repair lock refers to already merged #1322 and is not a new execution order.
- Scope: one fixed server-side synthetic teaching block, existing policy import, real-route regression and reader documentation. No saved Character/Fan mutation, private chat corpus, workflow edit, provider invocation, deployment or migration.
- Evidence: focused technical regression plus independent source countercheck; real conversational quality remains unproven until separate new-dialogue evaluation.
- Recovery: reviewed source revert; no external cleanup or customer-data change.
- Independent source review: PASS; product-files SHA256 `40f6566eb3c52b5e0debaa0d0a45d16f1594987ee2da3b8387a612fa191f7b15`. Separate reviewer independently passed 84 focused tests. Disposable-copy omission of guidance made the actual-route test fail; an in-memory price-guard mutation was also detected. No provider calls or working-tree mutation by reviewer. CI and runtime/manual quality acceptance remain separate.

## LOCK-FM-GLOBAL-REPLY-QUALITY-20261015
- Task: FM-GLOBAL-REPLY-QUALITY-20261015
- Status: RELEASED_SOURCE_COUNTERCHECKED
- Holder: Codex, direct Owner expansion on 15 October 2026: natural, varied, Creator-specific replies throughout FanMind and ChatAdmin.
- Risk: R4 source due to AI usage consumer; FM-CONTRACT-CREATOR-AI-001, FM-CONTRACT-CHATADMIN-AI-001, FM-CONTRACT-AI-BILLING-001 and their same-named FM-IGATE boundaries. Private-image storage/schema/entitlement/Stripe contracts unchanged.
- Baseline: main 995ec6fb61fd26335bd39709e22ade0cdc1c8f02; extends existing unmerged PR #1328, previous head 663dc835a6e5d40086ae19caf5d5b6e4cc15b12a. No parallel current response-quality PR found.
- Scope: common voice-aware examples, conservative repetition gate, one bounded rewrite in both productive reply routes, retained recent complete CRM turns, actual-attempt usage and rate limits, user notice, synthetic regressions and directly related docs. No live data/provider call, migration, rollout activation or workflow change.
- Recovery: reviewed source revert. No external cleanup or customer-data mutation; incurred provider costs/usage are not undone. Technical tests/source review are not live quality or production evidence.
- Independent R4 source review PASS; 19 product/test files aggregate SHA256 `0fd7e626927767016fa7828409e55587bdd2fc5150da630341dc5b413b08ee29`. Reviewer independently passed 200 tests and detected all six in-memory actual-route mutations (quality bypass, retry quota bypass and retry usage omission in both handlers). No provider invocation or reviewer file writes. Build/lint/truth passed locally; four existing lint warnings remain. Exact-head CI and clean-checkout migration tests remain separate. God Mode conservative baseline remains BLOCK; no runtime or model-quality acceptance is claimed.
- Mobile CI prerequisite follow-up: head d2ad78e hit Expo Doctor's newer required SDK57 patch versions (job 116305511778), unrelated to response behavior. Seven direct SDK57 dependencies and npm-resolved transitives updated; 61 lockfile versions include allowed-range minor updates, no package nodes added/removed. Strict DevClient/Splash assertions advanced without disabling checks. Independent R4 SOURCE PASS, six-file aggregate `6c708b8d9470d550ea91ac45cb74f096994509dcb8ed3e63de9aac5b32d6048c`; 69 independent mobile tests, typecheck, FCM/store/boundary verified. Parent Doctor20/20, Android/iOS exports and native33-file prebuild pass. React/RN/SDK major, identities, EAS and permissions unchanged. No signed release or productive activation. Clean pre-follow-up Operations run passed 1833 tests, 6 skipped for separate database facilities; exact new-head CI remains required.


## LOCK-FM-CREATOR-SALES-GUARD-20261017
- Task: FM-CREATOR-001; Status: RELEASED_FOR_PR; Holder: Codex source handoff; Risk: R3.
- Baseline: main174eaa44c17f842b1678355e3ac59b935eefa529; branch fix/creator-sales-conversation-completion.
- Scope: finish the existing Creator free-text price boundary by reusing the unchanged ChatAdmin validator; synthetic policy/actual-route tests and direct roadmap/readers only. FM-CONTRACT-CREATOR-AI-001 / FM-IGATE-CREATOR-AI-001 and FM-CONTRACT-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-AI-001.
- Reconciliation: no competing source PR. Historical ChatAdmin source locks refer to merged work; retained target/harness locks do not authorize execution here. Open #1334 touches Capacity Phase5/Admin presentation; this increment touches only Phase7 roadmap data, preserving its scope. No new task/queue, target or orchestration action.
- Recovery: reviewed source revert; no schema/customer/provider state changed. Independent R3 review and fresh exact-head Required CI before merge recommendation; no automatic merge. FM-DEC-031 company-dependent work stays deferred.

- Source handoff:107 focused cases and independent107/107 plus4/4 in-memory mutation proofs pass. Build/lint/truth/memory pass; receipt receipts/creator-shared-price-guard-20261017.md. No active Builder reservation remains. Final exact head/Required CI and independent CI-check tracked in focused development PR; no target/merge authority.


## LOCK-FM-CREATOR-OFFER-AMBIGUITY-20261017
- Task: FM-CREATOR-001 / FM-CHATADMIN-003; Status: RELEASED_FOR_PR; Holder: Codex source handoff; Risk: R3.
- Base: main1dac77aeb382117397e97b54bdb26dfc38b440b1; branch fix/chatadmin-ambiguous-offer-request.
- Scope: preserve ambiguity among distinct named active offers before private/category/call filtering; existing policy/route tests and direct docs only. No changes to #1335 price guard, Creator strategy, public/Admin roadmap data or PR1334's Admin-only reconciliation.
- Reconciliation: no competing source PR; historical ACTIVE_SOURCE_REPAIR refers to already merged1322, protected ACTIVE_STAGING_COMPLETION remains separate and unexecuted. Same existing tasks, no new queue/selector action. FM-CONTRACT-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-AI-001; Creator consumer/regressions retained.
- Verification:114 local focused cases,55 independent affected cases,1 in-memory mutation detected by5 negatives; final exact-head CI/review separately recorded. Source Builder released, no active reservation remains.
- Recovery: reviewed source revert; no live/provider/SQL/deployment/migration/activation/merge action. Firm dependencies remain deferred by FM-DEC-031.

## LOCK-FM-CHATADMIN-EXPLICIT-REFUSAL-20261017
- Task: FM-CREATOR-001 / FM-CHATADMIN-003; Status: RELEASED_FOR_PR; Holder: Codex; Risk: R3 (FM-CONTRACT-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-AI-001).
- Base: main cb6ff77aefcaaa473c8ad5cd527f3504c0880161; branch fix/chatadmin-explicit-offer-refusal.
- Scope: bounded current-message German/English explicit negation veto in offer resolution; synthetic actual-route/context regressions, directly related source truth. No inferred persistent refusal/purchase, API/price/schema/authority changes.
- Serialization: PR1336 Source/CI complete on20415954 before this starts; no further writer there. Separate branch directly from main, no duplication of its unmerged ambiguity change. Historical target-completion lock remains separate and unexecuted; no competing current source PR.
- Recovery: reviewed source revert; no external state cleanup. Required CI, negative proof and independent review mandatory. No merge/target/provider authorization; FM-DEC-031 deferred scope unchanged.

- Source handoff:114/114 local and55/55 independent focused tests PASS; one in-memory mutation detected by7 previously selecting refusal cases. Build/TypeScript/lint/truth/drift/quality PASS. Exact-head Required CI and final independent documentation/CI review tracked on the separate Draft PR; no active source reservation remains.

- Reconciliation continuation: explicit Owner PR1337-only instruction after confirmed1336 merge/maincab4. Same FM-CREATOR-001/FM-CHATADMIN-003 scope and released handoff lock, no second queue or competing source PR. Regular merge retains both guards/tests/docs; final exact-head local/CI/countercheck evidence recorded on1337. Historical target lock unexecuted, no merge/target authorization inferred.


## LOCK-FM-CHATADMIN-CONTEXTUAL-NEGATION-20261017
- Task: FM-CREATOR-001 / FM-CHATADMIN-003; Status: RELEASED_FOR_PR; Holder: Codex; Risk: R3 source.
- Base: main `2bfbeb049f9cd5b49ba39a1b30410fec859216a1`; branch fix/chatadmin-contextual-offer-negation. PR1335/1336/1337 merged; their guards are retained, not reimplemented.
- Scope: one whole-message DE/EN appreciation + explicit media-price-question exception; other negations/mixed wishes remain fail-closed. No category vocabulary, API/schema/provider, commercial event, hold/aftercare/cooldown, isolation or manual-send changes.
- Serialization: live open PR scan found only unrelated docs/dependencies; prior1335-1337 handoff locks consumed by merged work, historical1322 source repair is merged, retained target/harness locks grant no execution here. No competing source writer.
- Test-first: commit3276ff30 adds synthetic tests only; 100 cases,91 PASS/9 expected failures before source correction. Node24 child test reporter hid diagnostics in this sandbox; --test-isolation=none exposes individual assertions without changing test logic.
- Verification/recovery: focused regressions, build/lint/truth/governance, independent Guardian/mutation/source/CI countercheck, exact-head Required CI. Recovery is reviewed source revert; no external state changed. Draft only; FM-DEC-031 company dependencies deferred, no target/merge/deploy/dispatch authority.

- Contextual-negation corrected source handoff:185/185 focused tests, independent208/208 +216 refusal/535 name-span probes/6 final-source mutations, production build/TypeScript/lint/truth/memory/God Mode PASS. No active source reservation remains; final exact-head Required CI/independent CI recorded in Draft metadata. Receipt receipts/chatadmin-contextual-offer-negation-20261017.md. Source only; Phase7b/target gates/FM-DEC-031 remain open.

- Same bounded contextual-negation scope reopened after concrete countercheck found prefix-name and modifier-only article collisions; initial4edc PASS revoked. Test-only03e3ea7f/e32fdc88 reproduce12/71 and4/75 red before repair. Terminal-media span and noun-end bounds fix both. Independent final source208/208 +216 refusals/535 name probes/6 mutants PASS; source lock released for new exact-head CI/Draft handoff. No old-head CI carryover or external action.


## LOCK-FM-CHATADMIN-CONFIRMED-PREFERENCE-20261017
- Task: FM-CREATOR-001 / FM-CHATADMIN-003; Status: RELEASED_FOR_PR; Holder: Codex; Risk: R3 source.
- Base: main `2be45e2602d65e9c670c25975245f3fd406f2f9e`; branch fix/chatadmin-confirmed-preference-context. GitHub confirms1338 merged as this base; its source/test handoff lock is consumed, not a competing writer.
- Scope: preserve existing source-backed communication knowledge when the existing eight-fact store fills with interests. Keep protective boundaries first, all stored formats/limits, source sequence/replay checks, manual notes, commercial state, Character/Fan/Workspace isolation, price/offer guards and shared reply-quality/manual-send contracts unchanged.
- Preflight: current main, AGENTS/SoT/readers, Execution/Countercheck/God Mode/Protocol, relevant current/started/locks/failed attempts and complete knowledge/context/route quality paths read. Open PR scan: unrelated docs/dependencies/controls only; retained target locks are separate/unexecuted. No new queue or target authority.
- Test-first commit d654c961: synthetic tests only;103 cases,86 PASS/17 expected failures before product changes. Context truncation alone and sales-boundary preservation already pass; actual new failure is communication eviction and consequent older-replay acceptance after interest accumulation.
- Verification/recovery: focused positive/negative/multiturn/budget/isolation/actual-route tests, build/TypeScript/lint/truth/governance, independent Guardian/mutation/CI check and exact-head Required CI. Recovery: reviewed source revert; no customer data or external state changed. Draft only; no merge/deploy/SQL/provider/dispatch; FM-DEC-031 dependencies remain deferred.

- Confirmed-preference source handoff:214/214 focused, independent237/237 +108 pressure/4 invalid-source probes/6 killed mutations PASS; build/TypeScript/lint/truth/memory/God Mode162 PASS. Source lock released; exact Draft/head/fresh Required CI and independent CI readback tracked in PR metadata. Receipt receipts/chatadmin-confirmed-preference-context-20261017.md. No new format/quality path/provider/target action; global release/FM-DEC-031 unchanged.


## LOCK-FM-CHATADMIN-COMMUNICATION-DIMENSIONS-20261017
- Task: FM-CREATOR-001 / FM-CHATADMIN-003; Status: RELEASED_FOR_PR; Holder: Codex; Risk: R3 source.
- Base: main `cb57239b5e1a3bec12c4a1599243c60bc1175f0d`; branch fix/chatadmin-communication-dimensions. PR1339 merged and consumed; no competing source PR.
- Scope: existing bounded knowledge path only; synthetic tests first for independent/conflicting communication dimensions, exact-source provenance/replay, eight-fact priority and isolated actual-route context. FM-CONTRACT-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-AI-001; image-storage unchanged.
- Serialization: historical merged live-repair source is consumed; retained Staging harness/target locks grant no target authority here. No harness/workflow/target overlap.
- Recovery: reviewed source revert, no external mutation or migration. Existing notes format, protection priority, commercial/quality/manual-send rules retained. Independent Guardian and final exact-head Required CI mandatory.
- Forbidden: merge/deploy/dispatch, Staging/Production/database/SQL/provider/payment/registration/Mobile action. Global God Mode and FM-DEC-031 deferrals unchanged.

- Source handoff:268/268 focused plus coverage269/269; independent291/291 +1296 dimension pairs/stale retries/current retries +9 pressure/7 negatives/8 mutations PASS. Build/TypeScript/lint/truth PASS. Source lock released; final Draft/head/Required CI and independent CI readback in PR metadata. Receipt receipts/chatadmin-communication-dimensions-20261017.md.

- Same-task CI registration reconciliation: first406c82d5 push failed Capacity checksum because package.json is pinned. Restore package.json unchanged and place the same45 dimension tests inside the already registered Knowledge suite. No Capacity source/pin/workflow change; final fresh exact-head CI required.

## LOCK-FM-SUPPORT-CONFIRMED-SYNC-REPAIR-20261025
- Task: FM-SUPPORT-1350-CONFIRMED-SYNC-REPAIR / Issue #1350
- Status: RELEASED_FOR_PR
- Risk: R3
- Holder: FanMind Builder / connected GitHub
- Base: main `109c0274c867d5ff8128196b50c585fb9833972f`; stacked source base PR #1351 head `556ec86488ccd9cc815804e23fb4c6761c792bfa`.
- Scope: source-only confirmed Facebook/Instagram message-sync restart with server-derived tenant binding, durable pre-action audit, replay protection, shared rate limit and exact postcheck.
- Forbidden: schema APPLY, feature-flag activation, Staging/Production/provider execution, OAuth/permission/credential mutation, disconnect, WhatsApp repair, automatic send, secret access and direct main writes.
- Source evidence: PR #1352 head `a78282257d6b8a11aba7be7675716db340c9eb49`; focused orchestrator/audit checks PASS; both emitted exact-head workflows PASS; independent R3 countercheck PASS with P0/P1/P2 = 0/0/0.
- Release reason: source is review-ready and remains default-off. Isolated Staging schema/runtime acceptance is not part of this released source lock and needs a separate protected preflight.
- Recovery: ordinary repository revert before activation. Any later Staging test must use synthetic data, exact reviewed commit and cleanup/reconciliation evidence.

## LOCK-FM-SUPPORT-STAGING-PREFLIGHT-20261025
- Task: FM-SUPPORT-1350-STAGING-PREFLIGHT / Issue #1350 / PR #1352
- Status: RELEASED_FOR_PR
- Risk: R3
- Holder: FanMind Builder / connected GitHub
- Base: main `109c0274c867d5ff8128196b50c585fb9833972f`; stacked PR #1351 head `556ec86488ccd9cc815804e23fb4c6761c792bfa`; starting PR #1352 head `7b7f4f2902f5acac3244b7e0f64efa27fb1b605c`.
- Scope: repository-only current-state review, synthetic mock/integration coverage and exact protected Staging acceptance preparation for the existing confirmed Facebook/Instagram message-sync repair.
- Forbidden: merge, workflow dispatch, SQL/schema APPLY, flag activation, Staging/Production/provider/customer mutation, OAuth/credential/permission action, WhatsApp repair, external send, secret access and direct main write.
- Evidence: source head `44a9cd9e2a1313df0c5a90be8ceafe831dc0684e`; focused Node 24 harness 16/16 PASS; Project Memory Quality run 40188902434 PASS; FanMind God Mode Gate run 40188902423 PASS; independent R3 countercheck PASS with P0/P1/P2/P3 = 0/0/0. Exact PostgreSQL/Staging/browser/provider evidence remains NOT_RUN.
- Release reason: repository-only preflight and repair hardening are review-ready. This release does not authorize or claim schema installation, feature activation, Staging runtime or provider repair.
- Recovery: source-only revert before any later activation. A later protected run must use isolated synthetic data, preserve the previous flag/schema state and prove cleanup/reconciliation.

## LOCK-FM-SUPPORT-COMBINED-CI-20261025
- Task: FM-SUPPORT-1350-COMBINED-CI-20261025 / Issue #1350 / PRs #1351 and #1352
- Status: SUPERSEDED by LOCK-FM-SUPPORT-CUMULATIVE-INTEGRATION-20261025 / PR #1355
- Risk: R3
- Holder: FanMind Builder / connected GitHub
- Base: main `109c0274c867d5ff8128196b50c585fb9833972f`; PR #1351 head `556ec86488ccd9cc815804e23fb4c6761c792bfa`; starting PR #1352 head `2e866b8485b92b763d0eaf64fed6cc5c99db03fc`.
- Scope: one combined support merge-candidate verification with local synthetic Browser E2E, full applicable main-target CI, task-scoped repair and final release-chain/Staging-plan reconciliation.
- Allowed PR metadata action: temporarily retarget #1352 from its exact #1351 head branch to `main` solely to trigger combined exact-head CI, then restore the original base before release.
- Forbidden: merge/auto-merge, workflow dispatch, deploy, SQL/schema execution, feature activation outside isolated CI, provider/customer mutation, OAuth/credential/permission action, WhatsApp repair, external send, secret access and direct main write.
- Evidence required: exact combined head/full applicable CI, Browser E2E with zero provider egress, audit/tenant/replay/rate regression tests, independent R3 countercheck, restored stacked dependency and executable target/checksum/rollback preflight.
- Recovery: restore #1352 base to `feature/website-support-1350-foundation`; source-only revert for test regressions; no external runtime state is touched.
- Evidence: support code/test defects and the two Browser-test URL-anchor review findings were corrected through source head `9b6508f0787d0d1d434fb916244e777121298914`; Browser E2E, build, focused support tests, CodeQL, Landing and governance gates pass. Full CI remains red only for unrelated Capacity checksum drift and time-dependent dependency advisories.
- Disposition: the Capacity and Supply-Chain blockers were repaired in #1353 and #1354. Their cumulative reviewed head is carried forward only through PR #1355 under LOCK-FM-SUPPORT-CUMULATIVE-INTEGRATION-20261025; the old base-first merge path is not resumed. No merge or protected action is approved from this historical lock.



## LOCK-FM-SUPPORT-CUMULATIVE-INTEGRATION-20261025
- Task: cumulative Support/Capacity/Supply-Chain integration and post-merge Staging preflight.
- Status: MERGED_VERIFIED_SOURCE; STAGING_BLOCKED_PENDING_AUTHORIZATION.
- Risk: R3.
- Holder: no active source writer; protected Staging continuation requires a new exact authorization.
- Original base: main `109c0274c867d5ff8128196b50c585fb9833972f`; reviewed cumulative baseline #1354 `fcb2d6cf455e2f28056a25dff8c9302f3adb87cc`; final reviewed #1356 head `4b4e5edd97842aa79225b2a8052f954f85667f57`.
- Completion: PR #1356 merged as `7368305db778165d6a6dd8f83265445a6863a25b`. Merge and reviewed-head tree are both `ce4c21b994a15e4b21ee363cd408ecd33b8128a7`; all #1351-#1356 heads are ancestors. Complete exact-head CI, independent QA and four push-triggered post-merge checks passed.
- Current repository reconciliation: base `99fb8b1420758fa2a77c01d76b960feffde90da8` contains the Support merge. Support runtime source and root/Mobile package manifests and lockfiles remain byte-identical; later Capacity and default-off ChatAdmin work does not renew target or Mobile-risk acceptance.
- Security: root zero; Mobile 0 critical / 5 high / 3 moderate / 0 low. Owner acceptance is limited to H1-H5/M1-M3 until `2026-11-08T12:40:47Z`; no extension or target acceptance exists.
- Supersession: #1351, #1355 and #1356 are merged/closed. #1352, #1353 and #1354 were separately ancestry/omission-checked and closed as `SUPERSEDED` on 2026-10-26; no branch deletion.
- Protected boundary: no deployment, target read, SQL/schema APPLY, flag activation, provider/customer action, signing, Production action or exception renewal is authorized. A later Support Staging continuation must bind the then-current reviewed main as `<EXACT_AUTHORIZED_DEPLOYMENT_SHA>`, exact target/contracts/gates, protected producer attestation and recovery; expected protected result is `OWNER_REQUIRED`.
- Recovery: source recovery is a separately reviewed revert of exact merge `7368305db778165d6a6dd8f83265445a6863a25b`. A later Staging run must first preserve deployed-release, initial flag and schema-classifier evidence; then use the runbook's reverse flag order and synthetic cleanup. No automatic audit-table drop is authorized.

## LOCK-FM-CHATADMIN-INTEREST-REVOCATION-20261018
- Task: FM-CHATADMIN-INTEREST-REVOCATION-20261018; Status: RELEASED_FOR_PR_PARTIAL; Holder: Codex; Risk: R3 source-only.
- Existing PR #1342 / branch fix/chatadmin-interest-revocation-20261018; live baseline cb01c2ee8923b94829a010baf5448625bd8b9899, main f36e630c73d3820a61aef593a705d241600e7f47. Separate1341 is diagnostic only; no duplicate source writer found. Retained target locks are unexecuted.
- Scope: existing v1 interest path, deterministic and synthetic actual-route regressions, directly related docs/memory. FM-CONTRACT-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-STORAGE-001. Existing notes/revision/auth/tenant/manual-send and8/4000 limits remain.
- Recovery: reviewed source revert; no external data, SQL, provider, workflow, merge or deploy action. Separate Guardian and final exact-head CI required. Global BLOCK and FM-DEC-031 deferrals retained.

## LOCK-FM-CHATADMIN-CURRENT-FACTS-20261018
- Task: FM-CHATADMIN-CURRENT-FACTS-20261018; Status: RELEASED_FOR_PR; Holder: Codex; Risk: R3 source-only.
- Owner request: independent PR1345 helper review, then additive durable current facts independent of manual4000 notes. Existing1345branch only; headff38d5e93e781ad144aca039dcb5c43c25bb7503, stacked1344->1343->1342, mainf36e630c73d3820a61aef593a705d241600e7f47. Tree/blob identities verified; source no competing reservation; historical protected target locks unexecuted.
- Missing tail of Owner message: Owner says derive from existing tests; use1343product contract+1344storage design and existing schema as scope. No real DB apply, runtime activation, merge/deploy/provider or other deferred actions.
- FM-CONTRACT-CHATADMIN-AI-001 and FM-IGATE-CHATADMIN-AI-001/STORAGE-001; disclosure/delete consumers must follow same scoped rows. Recovery source revert only. Independent Guardian mandatory; no JavaScript-only DB-security claim.

- Durable source handoff: dedicated default-off current facts; nativePG17 2/2 and full build/TypeScript PASS; independent Guardian source review and native mutation probes PASS. Receipt receipts/chatadmin-current-facts-20261018.md; exact-head required CI remains mandatory on existing Draft1345. No target action; protected rollout gates stay open.

## LOCK-FM-CHATADMIN-CURRENT-FACTS-INSTALL-PREP-20261018
- Task: FM-CHATADMIN-CURRENT-FACTS-INSTALL-PREP-20261018; Status: BLOCKED; Holder: Codex; Risk: R3.
- Explicit Owner task: fresh GitHub/source/CI binding, existing canonical Staging read-only capability/schema/data/install-profile/backup/restore assessment; no new implementation PR or architecture. Existing1345 branch only, head a7db84654b422262bee4fd81f68e432c7b34851c, main f36e630c73d3820a61aef593a705d241600e7f47.
- Target: only FanMind Staging vshyhvgcmrlagvfnvomc. Metadata and aggregate counts only; no message contents, contact notes or Production database query. Historical harness/live-repair locks must be reconciled before any later writer. Independent Guardian required.
- No target SQL apply, temporary DB fixtures, runtime/flag/capability write, model/provider call, workflow dispatch, merge or deploy. Disposable local PG17 synthetic testing only. Unknown prerequisites mean BLOCKED; recovery here is source revert only.

- Terminal install-prep handoff: BLOCKED on unknown sustained capability/preview exclusion and missing exact install/private-topology/backup-restore evidence. Read-only parent profile/count observations and fresh185+2 isolated tests recorded in existing current-facts receipt. Historical Harness/Live-Repair locks untouched; no target mutation or executable install profile claimed.


## LOCK-FM-CHATADMIN-CURRENT-FACTS-OFFLINE-PROFILE-20261018
- Task: FM-CHATADMIN-CURRENT-FACTS-OFFLINE-PROFILE-20261018; Status: RELEASED_FOR_PR; Holder: Codex; Risk: R3 offline only.
- Owner explicitly requests strict checksum-bound profile and synthetic disposable PG17 dump/restore on existing1345 only. Baseline3471b1d6e80fc38679e0914d572a9de6976f417a; SQL a980ccc6268e4515f71d2be2ce486d6fd3f7a38745d819b8cd83245505701947 unchanged.
- Coordination before writes: Current-Facts holder is this Codex continuation; separate Guardian confirms no concrete overlap for new scripts/operations/chat-admin-current-facts-* artifacts, profile reference, separate cases/fixture and one static cases import in our existing current-facts PG17 suite. Existing Harness/LIVE-REPAIR source holders remain Codex; their reserved files/contracts/runtime are excluded and not edited. Existing Base/Fan/Offers/Tier/Harness/Backup-Contract/SQL/package/workflow files remain byte-identical. No old lock released or protected permission reused.
- Offline catalog/reference verification and isolated full dump/restore only. No Staging/Production connection, target SQL APPLY, deployment, merge, workflow dispatch, capability/flag write or real Fan data. New profile does not attest real host/backup state. Recovery: source revert and remove disposable synthetic test containers. Independent adversarial review and exact-head CI required.

- Handoff: OFFLINE_PROFILE_READY; registered native44/44 under canonical ICU with40 mutations and independent golden regeneration PASS. Existing target locks untouched; exact final CI/commit binding remains on existing Draft1345. No live installation permission.

- Same-task correction: align own isolated container initialization with existing PG17 ICU fixture; same reserved new files only, no legacy workflow/harness changes. Independent Guardian notified before source edits.

- Final ICU handoff: independent45/45 with43 native mutations, own registered44/44 with40 mutations,0skip; exact ICU golden328/413 PASS. Target/host/backup blockers remain unchanged and protected. Final head/CI in Draft1345 metadata.

## LOCK-FM-CHATADMIN-CONSOLIDATION-20261026
- Task: FM-CHATADMIN-CONSOLIDATION-20261026; Status: RELEASED_FOR_PR; Holder: FanMind Builder; Risk: R3 repository-only.
- Scope: integrate exact #1345 head 6307861c78460283cd471d89417c0442537cad09 and its linear #1342-#1344 ancestry onto exact main 9d1937ab3895e3a18a34fdafce4f693d8eae9726; keep #1341 diagnostic separate. No competing source writer identified.
- Recovery: revert the integration merge commit before any later protected action. No external cleanup is required because deployment, schema APPLY, feature activation, provider access and customer-data mutation are excluded.
- Handoff: source lock released for Draft PR and exact-head R3 verification. Existing installation/runtime locks and fail-closed gates remain authoritative.

## LOCK-FM-CHATADMIN-KNOWN-FACTS-QUALITY-20261026
- Task: FM-CHATADMIN-KNOWN-FACTS-QUALITY-20261026; Status: RELEASED_FOR_PR; Holder: FanMind Builder; Risk: R3 repository-only.
- Base: main `fead9f756a88c59baab6f5d4b1c6d5af5cc00e87`; source diagnostic PR #1341 head `d38670ec73fdbbe4d005ad933ea3f0440dc993c3`; branch `test/chatadmin-known-facts-quality-20261026`.
- Scope: tests/docs/receipt only for known-fact currentness, explicit withdrawal, redundant broad questions, legitimate detail questions and context-free reply-quality behavior. Existing #1371 current-facts source remains byte-identical.
- Coordination: #1341 is the explicitly assigned diagnostic input, not a competing implementation. All #1342-#1345 source locks are released; protected install/runtime locks stay untouched.
- Recovery: reviewed revert of this repository-only handoff. Exact-head CI and independent R3 countercheck are mandatory before merge.
- Forbidden: runtime source, storage/schema/RLS/ACL changes, migration or SQL APPLY, Current-Facts activation, provider/model call, Staging/Production/customer-data mutation, deployment and direct main write.
- Handoff: test/docs/receipt-only reconciliation complete; production source remains byte-identical. Exact-head required CI and independent R3 review remain mandatory in PR metadata.

## LOCK-FM-SUPPORT-POSTMERGE-RECONCILIATION-20261026
- Task: FM-SUPPORT-POSTMERGE-RECONCILIATION-20261026; Status: RELEASED_FOR_PR; Holder: FanMind Builder; Risk: R3 repository-only.
- Base: main `99fb8b1420758fa2a77c01d76b960feffde90da8`; source evidence PR #1357 head `84514d3e74358479302cdf65ac369c560f0a5d0f`; branch `docs/support-postmerge-reconcile-20261026`.
- Scope: four existing Support documentation/Project-Memory paths only; preserve historical support merge proof while requiring a fresh exact authorized deployment SHA at the protected Staging boundary.
- Coordination: #1352-#1354 are already closed as superseded; later Capacity and ChatAdmin changes do not alter Support source or root/Mobile dependency blobs. No competing Support source writer identified.
- Recovery: reviewed revert of this repository-only reconciliation; no external cleanup because all target, database, provider, flag and deployment actions are excluded.
- Forbidden: application/runtime/dependency/workflow/schema/RLS/ACL changes, migration or SQL APPLY, target read, feature activation, provider/customer action, Staging/Production action, deployment and direct main write.
- Handoff: four-file documentation/Project-Memory reconciliation complete. The stale fixed deployment SHA is removed; exact-head CI and independent R3 review remain required before merge. Protected Staging state remains unchanged and blocked.

## LOCK-FM-WEB-PRODUCTION-PATCHES-1359-20261026
- Task: FM-WEB-PRODUCTION-PATCHES-1359-20261026; Status: RELEASED_FOR_PR; Holder: FanMind Builder; Risk: R3 controlled repository source.
- Base: main `b5a95069b4036d0c250bc4641bc1317f097cc7f3`; PR #1374; branch `deps/web-production-patches-1359-20261026`.
- Scope: React and React DOM 19.3.0 -> 19.3.1, minimal matching root lockfile changes, and the exact `package.json` SHA-256 update in `docs/operations/ai-capacity-staging-integration.json`. Full-file source verification remains unchanged.
- Authorization: Owner approved only this exact controlled source rebaseline on 2026-10-26. No additional dependency update or Capacity verifier/control weakening is authorized.
- Coordination: #1360, #1361 and #1300 are independent and excluded. No competing writer for this exact dependency/Capacity-manifest scope was identified.
- Required evidence: 18/18 controlled sources consistent on exact head; PostgreSQL 17/Capacity, Truth, lint, build, Browser E2E, CodeQL, Supply Chain and Project Memory gates green; independent R3 countercheck; unchanged main/head before merge.
- Recovery: separately reviewed repository revert of React/React-DOM, lockfile and manifest hash as one source unit. No external cleanup because no database, target, provider, activation or deployment action is allowed.
- Forbidden: verifier/workflow/SQL/baseline changes, weakening or removing the full `package.json` pin, unrelated dependencies, migrations, database writes, Staging/Production activation, deployment and direct main write.
- Handoff: bounded source update prepared in PR #1374. Final exact-head CI and independent R3 review decide merge eligibility.

## LOCK-FM-WEB-DEPENDENCY-CONSOLIDATION-20261026
- Task: FM-WEB-DEPENDENCY-CONSOLIDATION-20261026; Status: RELEASED_FOR_PR; Holder: FanMind Builder; Risk: R3 controlled repository source.
- Base: main `fcaf7bd85801c35332d0725a833defafac23f23b`; branch `deps/web-consolidation-1360-1361-1300-20261026`; source PRs #1360, #1361 and #1300.
- Scope: exact Playwright 1.64.1, @types/node 26.6.5 plus undici-types 8.9.0, pdfnative 1.8.0, their minimal root lockfile state, and one exact full-file Capacity `package.json` hash update.
- Coordination: the three source diffs are structurally disjoint and share the same manifest/lock/control surface. Mobile, Actions, Stripe and all other dependency PRs are excluded; no competing exact-scope writer identified.
- Authorization: Owner approved only the verified package-source rebaseline for this bundle. No additional upgrade or verifier/control weakening is authorized.
- Required evidence: 18/18 controlled sources; full exact-head CI including PostgreSQL 17/Capacity, Browser E2E, pdfnative disclosure coverage, Truth/lint/Operations/build, CodeQL, Supply Chain, Project Memory/God Mode; independent R3 review; unchanged main/head before merge.
- Recovery: separately reviewed repository revert of the complete three-dependency bundle and matching manifest hash. No external cleanup because no database, target, activation or deployment action is allowed.
- Handoff: bounded source update prepared for one integration PR. Exact-head CI and independent R3 review decide merge eligibility; originals may close as SUPERSEDED only after verified merge.
## LOCK-FM-MOBILE-DEPENDENCY-CONSOLIDATION-20261026
- Task: FM-MOBILE-DEPENDENCY-CONSOLIDATION-20261026; Status: RELEASED_FOR_PR; Holder: FanMind Builder; Risk: R3 repository-only.
- Base: main `ab7b9dd0a3d8061b771740bc202892f2c225cc61`; branch `deps/mobile-consolidation-1362-1366-20261026`; source heads #1362 `e907b89dc2c38891b186eb214b857d3297f24458`, #1363 `412cb83ab1cbc1863ed5a327cc9a63e1ef51b554`, #1364 `ba97bbe5414ed9411049296dd172e5db3f1c8a66`, #1365 `000c9172622253a6daa6855969c3f9bb53d7e452`, #1366 `2606bda5dbbf7932a44b5123d5e15f174721595f`.
- Scope: integrate only #1362's `react-native-web` 0.21.4 lock resolution. Exclude npm-generated Sharp key-order/nesting churn and keep `apps/mobile/package.json`, root manifest, Capacity manifest, workflows, native sources and application code unchanged.
- Isolation: #1363 conflicts with Reanimated 4.5.1's Worklets 0.10.x peer; #1364 mixes Expo 58 modules into SDK 57 and fails Doctor plus Android/iOS native builds; #1365/#1366 fail SDK-57 Expo Doctor and belong to the SDK-58 bundle.
- Required evidence: deterministic Mobile install, typecheck, Expo Doctor, store/boundary/native-prebuild, Android/iOS JS exports, unsigned Android debug and iOS Simulator native builds, Browser E2E, full FanMind CI including PostgreSQL 17/Capacity, CodeQL, Supply Chain, Project Memory/God Mode and independent R3 review.
- Recovery: separately reviewed revert of the single Mobile lock delta and evidence records. No external cleanup.
- Forbidden: forced/legacy peer resolution, Doctor suppression, dependency-validation exclusions, Expo/React Native SDK upgrade, Capacity-control weakening, signing, Store action, database/migration, Staging/Production activation or deployment.
- Handoff: source lock released for one integration PR. #1362 may close as SUPERSEDED / INTEGRATED after verified merge; incompatible #1363-#1366 are not represented by the integration diff.


## FM-CHATADMIN-MEDIA-1425-20261105
- Status: READY_FOR_PUBLICATION; Risk: R3 repository-only; Holder: Codex.
- Owner explicitly requested completion of ChatAdmin media library, grounded image search/analysis and configurable paid custom work, plus existing #1424 UI corrections and #1219 acceptance.
- Source base: PR #1424 head 4619b8f59586c82c122f14a09a3be7c0005969d4; separate source branch feat/chatadmin-media-1425. No duplicate media writer found.
- Contracts: FM-CONTRACT-CHATADMIN-AI-001; FM-IGATE-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-STORAGE-001.
- Boundary: controlled private media schema/storage and image analysis remain default-off; no target APPLY, provider activation, real media processing or Production action. Existing Staging acceptance authorization remains separate; failed run 42041782472 requires reconciliation before new target writes.
- Recovery: source revert before activation; media deletion revokes availability before object removal; existing Character revision serializes media invalidation against generation and confirmation. Independent Guardian required.

- Source handoff: implemented locally, targeted308/308 + embedded SQL cases/build/lint/truth PASS; no publication or target activation. Receipt: receipts/chatadmin-media-1425-20261105.md.


## FM-STAGING-META-RUNTIME-20261109
- Risk/status: R4; source implementation under independent review, target configure not yet executed.
- Owner authorization: explicit approval in this thread for the existing Meta app Staging callback, protected Staging app credentials and encryption; password reauthentication completed directly at Meta. No password or secret enters Git/chat.
- Existing app: 2214477125984114; callback https://staging.fanmind.ch/api/integrations/facebook/callback saved alongside the original Production callback. Protected app-secret and webhook-token entries now exist only in the GitHub staging environment.
- Scope: main/reviewed-live-commit/repository/event-bound isolated Staging controller; pinned checkout and exact root:fanmind-staging:640 override. Modify only FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, FACEBOOK_REDIRECT_URI, FANMIND_TOKEN_ENCRYPTION_KEY and FACEBOOK_WEBHOOK_VERIFY_TOKEN.
- Preservation: reject disk/runtime encryption or unrelated-field drift before mutation; reject existing other app identity. Preserve valid keys; new key only after bounded read-only empty encrypted-token inventory. No database write, Production deploy, automatic sending or general Meta publication.
- Recovery: private mode600 fsynced original-config snapshot retained on the Staging host with run ID, no artifact upload; same-process failure restores original configuration, restarts and verifies old effective values. Interrupted-job recovery requires reviewed restoration of the private snapshot; no automatic crash-recovery claim.
- Validation: 22 focused synthetic tests PASS; full Operations and final-head CI pending. Independent Guardian reproduced prewrite drift risks; added fail-closed regressions. Provider consent, real Page ownership/import/webhooks/two-tenant isolation and App Review/Advanced Access remain separately unproved.

## LOCK-FM-MVP-AUDIT-COMPARE-1541-20261120
- Task: FM-MVP-AUDIT-COMPARE-1541-20261120. Status: RELEASED_FOR_PR; R3 repository source. Existing branch `fix/1512-audit-compare-response-size`, PR #1541.
- Confined to the existing read-only audit and installer binding. Main, Staging, Production, environment approval, SQL and Restore are outside this source lock.
- Handoff: reconcile final-head CI and the independent findings in the existing PR before requesting the exact merge decision. See [receipt](receipts/audit-compare-1541-20261120.md).

## LOCK-FM-STRIPE-PORTAL-20261108
- Task: FM-AI-001; Owner-directed bounded Stripe continuation.
- Risk/status: R3 / RELEASED_FOR_PR; portal source worker complete, no external runtime lock retained.
- Baseline: e905c1859ab964f667649b5f1a15ff2f290796d6.
- Boundary: no Support, controlled Capacity SQL, policy, entitlement, identity, Tax or external state mutation.
- Recovery: source revert; missing explicit test portal configuration keeps the feature closed.

- Portal source validation: full Next build/TypeScript and focused ESLint PASS; 56 focused/regression tests and 123 governance tests PASS. Intentionally removing the actual route Owner guard turns its negative test red; guard restored and portal tests PASS. No hosted-session evidence or independent external acceptance inferred.

## LOCK-FM-STAGING-WEBHOOK-LOG-BOUNDARY-20261230
- Task: FM-STAGING-WEBHOOK-LOG-BOUNDARY-20261230. Status: RELEASED_FOR_PR; R3 repository source only, no external lock retained.
- Baseline: 607babde.
- Boundary: new workflow, insert script, tests, test registration and Staging runbook. No Staging, Production, environment, SQL or nginx action.
- Recovery: source revert; the workflow only runs on explicit manual dispatch.

## LOCK-FM-STAGING-WHATSAPP-SUBSCRIPTION-20261230
- Task: FM-STAGING-WHATSAPP-SUBSCRIPTION-20261230. Status: RELEASED_FOR_PR; R3 repository source only, no external lock retained.
- Baseline: 3a5ceb96.
- Boundary: Staging Meta controller, its workflow option, tests and WhatsApp runbook. No Staging, Meta, Production, environment, SQL or nginx action.
- Recovery: source revert; the action only runs on explicit manual dispatch.

## LOCK-FM-OPS-STAGING-DISK-20261230

- Task: FM-OPS-STAGING-DISK-20261230. Status: RELEASED_FOR_PR; R3 repository source only, no external lock retained.
- Baseline: 3b36f2f482e70f4b011a5eb98320cf2c530e9075
- Boundary: no workflow dispatch, host access, deletion, deployment or Production change.
- Recovery: revert the branch commits.

## LOCK-FM-OPS-STAGING-AUTO-CLEANUP-20261230

- Task: FM-OPS-STAGING-AUTO-CLEANUP-20261230. Status: RELEASED_FOR_PR; R3 repository source only, no external lock retained.
- Baseline: 1ca061af666d561f7796ad7264e9d85ad1b9367c
- Boundary: draft PR 1662 only; no merge, workflow dispatch, host access or Production change.
- Recovery: revert the branch commits.

## LOCK-FM-PRODUCTION-META-RUNTIME-IMPORTS-20261230

- Task: FM-PRODUCTION-META-RUNTIME-IMPORTS-20261230. Status: RELEASED_FOR_PR; R3 repository source only, no external lock retained.
- Baseline: 78f125bdf489f0e89fec5150b7b90a5ec48ea779
- Boundary: Production Meta workflow and controller, their tests and two documents. No workflow dispatch, merge, Meta, Staging, Production, environment, SQL or nginx action.
- Recovery: revert the branch commits.

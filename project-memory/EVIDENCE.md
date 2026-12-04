## EV-PRODUCTION-BACKUP-RECOVERY-20261129
- Status: VERIFIED for Production backup freshness. Protected [installation 46302328844](https://github.com/FanMind/FanMind/actions/runs/46302328844) reported INSTALLED. The [20:09 UTC Production audit](https://github.com/FanMind/FanMind/actions/runs/46304909456/job/141477934486) passed runtime and backup freshness, including Database and Full, with 13 local complete pairs and 404 complete Offsite pairs. The published audit reports aggregate Offsite inventory. The isolated Restore and release admission remain independent.
- [Protected renewal 46301984829](https://github.com/FanMind/FanMind/actions/runs/46301984829) completed on exact Main. The renewed scope was used for the module-only install.

## EV-CREATOR-REFERENCE-CANDIDATE-20261129
- Status: replacement archive verified for the repository workflow pins. The former private artifact `13079301340` is expired. [The successful PostgreSQL 17 job](https://github.com/FanMind/FanMind/actions/runs/46301157262/job/141466172185) on reviewed head `bf91ebdc445acc00d3a3b521826c5fa57903d5ed` and tested checkout `a36219bc30479ca4220b33225b89516139c26fed` produced artifact `15326326330`, which expires on 2027-02-27 at 19:29 UTC. The tested checkout and reviewed head have identical Git trees.
- The downloaded archive matched SHA-256 `570be511881b39ea9b4ba8f21a1468f4e8c4c55a424b8409219ffe4f06cc524a`. Its manifest matched the source, provider and parent contracts and both catalog file hashes matched the manifest. The existing runner rebuilt the original trusted reference with SHA-256 `0543eacab3872c71ec289100d62204fb2fd1660be242b14ae55bf007701b456c`.
- All five existing downloads across diagnosis, transition/runtime and admission recovery use the same replacement pin in this source change. The previous drift diagnosis is consumed. After required source checks, independent review and merge, a new exact-Main diagnosis still requires its own authorization. Any transition or runtime activation remains separately gated.

## Creator reference loading — 2026-12-04
- R3 source continuation for the Creator workflows in Pilot Finishline #1258. The active source lock is scoped to the shared reference loader and its five callers.
- Reference rotation updates `CREATOR_REFERENCE_ARTIFACT` in `scripts/operations/load-creator-reference.mjs`, then follows the existing review and source verification. The pinned November 29 archive and the separately pinned catalog bytes are reused.
- The private reference is published to each existing runner-local directory only after the archive hash matches. The GitHub token is scoped to the GitHub API requests. Verify load failures before using the protected workflows. Source changes do not constitute Hosted acceptance.

## Creator read-only transition preflight — 2026-12-04
- The [first Hosted loader run](https://github.com/FanMind/FanMind/actions/runs/47391813913/job/145246987398) verified the archive and cleanup. Exact Provider diagnosis reported DRIFT, and the FanMind Creator functions and policies matched Legacy.
- The diagnostic workflow now reports a separate read-only result from the same verifier used by the protected transition. Exact Provider diagnostics remain available. This result is an observation at the time of the query. The independently authorized transition still rechecks the target and its write prerequisites.
- [Hosted run 47397361057](https://github.com/FanMind/FanMind/actions/runs/47397361057/job/145266599137) reported DRIFT in both checks. The next bounded source change reports only fixed dimension names against Legacy and Current, distinguishing the four protected membership scopes from auth function, namespace, role attributes and FanMind catalog differences. It reuses the verifier projection and does not change write admission.
- [Hosted run 47405405702](https://github.com/FanMind/FanMind/actions/runs/47405405702/job/145294617675) isolated the Legacy difference to API memberships. The [versioned Supabase Realtime PG17 tenant bootstrap](https://github.com/supabase/realtime/blob/d9a1eccd22b720fd008bb969f46fa353942ca55a/priv/repo/tenant_db_dump_17.sql#L13-L24) documents the three observed grants. A scoped read-only check on FanMind Staging confirmed the grantee, grantor, flags and role attributes. The Hosted comparison pins this exact role and its three grants and retains incoming and outgoing checks. The original verified reference checksum, schema and runtime are unchanged. The follow-up in SU-580331 remains open.

## EV-PRODUCTION-DATABASE-BACKUP-20261123 (historical)
- Status: PARTIAL. [Read-only audit 45197669139 / job 137772374685](https://github.com/FanMind/FanMind/actions/runs/45197669139/job/137772374685) ran at 14:45 UTC against live app `bb799466d2c235195fedcb4d80568f9f0bd56969`. Database 61.26h exceeded 36h. Storage, server config and Full were within their separate thresholds. Runtime login and calculated boot/runner checks passed. The overall verifier failed.
- A separate READ ONLY Production query at 20:02 UTC confirmed database jobs on 22/23 November and the Full job on 22 November were enqueued and claimed, then failed with `authorization_core_grant_matrix_invalid`. Latest validated DB backup finished 21 November 01:30:28 UTC, 2,560,586 bytes; local checksum and encrypted suffix, upload status and Offsite pair metadata recorded. Fresh local/Offsite acceptance remains open.
- Read-only direct catalog comparison found 116 core app table grants and no grant options. All differences from the 120-grant backup contract are the four expected Workspace table-level browser INSERT/UPDATE revocations. Effective column restrictions and the restrictive owner RLS policy still match the [field-protection verification](https://github.com/FanMind/FanMind/actions/runs/44949859428).
- Repair scope for the existing controller: retain historical 120-grant receipts and fingerprint/restore compatibility. Admit the 116-grant capture profile only when the exact expected tuple identities and Workspace field-protection postconditions match, including the ten effective authenticated UPDATE columns, no browser INSERT, no anonymous UPDATE, no grant options, preserved service grants and restrictive owner RLS. Test the legacy and hardened PostgreSQL 17 archive/restore round-trips and reject wrong tuples with the same total, inherited browser rights, extra column grants and missing owner RLS. Reuse the existing protected same-host installation path with pinned old/new bytes, rollback copy and runtime-lock coordination. Earlier one-time approval for runs 43875082156/43880856868 was consumed. Once this source is reviewed and the host preimage matched, seek exact authorization for the install and one database-only backup; read back the corresponding encrypted artifact, checksum and Offsite object/sidecar separately.

## EV-CREATOR-FOUNDATION-PROFILE-TRANSITION-PR1207
- Status: ACCEPTED; immutable repository source package, consumed.
- Evidence: PR #1207 final head `3cd67cedbcdc051be855d09de8d5ea3225179217`, source tree `8b06776701f45000aa6acb27fd7fc3c590ea7f37`, verified squash merge `08a4bfc82f080d58cbea5bde59e92244506c3e4e` at `2026-09-26T21:38:04Z`; all eight exact-head workflows passed, including FanMind CI run `36273161074` / native PG17 job `108490997482` on tested checkout `b323361cafc3829e470f6da611c7ab7d8c8664f6`. Reference artifact `10916053961`, archive SHA256 `c570ffde509a3c90f7a451aec06a2463c84ac84a82bdfceaaae3a1f4aef6776c`, manifest SHA256 `f21e3fbdb01fe136e3a1b3924e86f6982423cfca57f3e845baf037e89a6d87bb`; independent exact-head review reported no P0/P1/P2/P3. Receipt: `project-memory/receipts/creator-foundation-profile-transition-pr1207-source.json`.
- Boundary: Accepts only the auth-owner transition, Daily parent constraints, Hosted role profile and repository transition design. The transition generator is ACCEPTED/CONSUMED by PR #1209 and its separate receipt; neither source package adds target/provider, SQL APPLY, target reference acceptance, deployment or runtime evidence. Creator aggregate remains IN_PROGRESS.

## EV-CREATOR-FOUNDATION-STAGING-CATALOG-20260926
- Independent diagnostic: Diagnostic comparison against isolated CI only, independently counterchecked: all seven legacy Creator core sections match. Current core differs by the missing workspace helper, both RPC bodies and all four policy USING clauses. Other differences are three workspace constraints, one auth.uid direct ACL entry and the Hosted role graph. This does not change INCOMPLETE or approve a target/reference. Safe diagnostic receipt: `project-memory/receipts/creator-foundation-staging-catalog-diagnostic.json`; raw catalog is private.
- Status: RECONCILED; scoped mutable observation.
- Evidence: Actual read-only Staging catalog observed `2026-09-26T18:24:28.937033Z`; application release probe UNAVAILABLE; historical release `9652ae62928c70d8f39d8f184857a34fcd4de74f` observed `2026-09-26T16:27:14.666Z` is context only from `project-memory/receipts/chat-admin-manual-flow-36255475314-1-acceptance.json`, not a current release binding; query SHA256 `252951c7b64adda2e52c92f2d2b141390e79275db61d09460d92bb7509ff2436`, private catalog SHA256 `c004ae7e7feacb2c286cc6cfe53f479b2fe3677663118011ee9deaed8ca651bc`. Classifier outcome `INCOMPLETE`; blockers `reference_pin_missing,auth_uid_provider_contract_missing`; trusted comparison not performed because reference/profile evidence is missing; the classifier returned an empty differingSections list, which is not a no-drift verdict. Credential disposition `NOT_CREATED` and private artifact disposition recorded at `2026-09-26T18:33:33.512088Z`. Actual redacted receipt: `project-memory/receipts/creator-foundation-staging-catalog-observation.json`; immutable source acceptance: `project-memory/receipts/creator-foundation-preflight-pr1204-source.json`.
- Boundary: Creator aggregate stays IN_PROGRESS; learningState=UNDETERMINED, targetAccepted=false, applyAllowed=false and runtimeActivated=false. A catalog classifier outcome is a scoped observation, never target acceptance, learning-schema ABSENT/INSTALLED proof or authority to write. The catalog action and broad NBA-CREATOR-INTELLIGENCE remain consumed; no unchanged retry.

## EV-CREATOR-FOUNDATION-PREFLIGHT-PR1204
- Status: ACCEPTED; repository source only.
- Evidence: PR #1204 final head `092e89ebb9757af2046f174796282bb237ddadd8`, source tree `2edf4d31418183fdddb71bd1cd7e95cad1933415`, verified merge `2a3af587593035a2975992744b2a9bf7a7f59783` at `2026-09-26T18:17:04Z`; final CI run `36261538537`, attempt 1 / job `108458188956` on tested checkout `f8d6083423bba16794896e64f6922f666debbee2` succeeded; independent final review had no P1/P2. CI reference artifact `10912722295` / SHA256 `26696239c1e7086faad0d461aaf5f68b41d237f66e3c2c4ca43a7be2b0bbcbd9`. Receipt: `project-memory/receipts/creator-foundation-preflight-pr1204-source.json`.
- Boundary: Only the PR #1204 repository source package is accepted. Provider-profile trust and actual target catalogs remain separate; missing references or profile coverage yield INCOMPLETE. Creator aggregate stays IN_PROGRESS; learning schema remains UNDETERMINED. No target acceptance, APPLY, runtime activation or provider action is inferred.

## EV-CHATADMIN-MANUAL-OLD-RUN-SUPERSESSION-20260926
- Status: RECONCILED. Original run36253850844 and cleanup remain historical successful execution; PR1202 required stronger write-attempt diagnostics. Actual revalidation36255475314 now establishes final acceptance. Both original recovery receipts remain unchanged; separate completion/supersession receipts preserve the distinction.

## EV-CHATADMIN-MANUAL-ACCEPT-36255475314-1
- Status: ACCEPTED; bounded synthetic Staging manual application flow only.
- Evidence: run `36255475314`, attempt 1 / job `108441348490`, reviewed/deployed main `9652ae62928c70d8f39d8f184857a34fcd4de74f`; all required same-run probe/browser/verify/cleanup/absence/manual PASS markers; independent cleanup `2026-09-26T16:29:38.790838Z`, schema/RLS/ACL `2026-09-26T16:29:38.136543Z`, sessions `2026-09-26T16:29:38.790838Z` and Production absence `2026-09-26T16:29:39.531953Z`. Receipt: `project-memory/receipts/chat-admin-manual-flow-36255475314-1-acceptance.json`.
- Boundary: Only synthetic Staging application acceptance is closed. Real capability grants, private image-storage APPLY and aggregate Production activation remain separate/open. No external social/fan message delivery, automatic send or Production ChatAdmin data/schema/capability mutation occurred; normal application deployments from reviewed main merges remain distinct; prior schema APPLY and DB/RLS ACCEPT remain consumed.

## FM-EV-CHATADMIN-PROBE-COLLECTION-20260926
- Historical status: FAILED_BEFORE_FIXTURE; manual acceptance was IN_PROGRESS at this observation and is now completed by EV-CHATADMIN-MANUAL-ACCEPT-36255475314-1.
- Source: PR #1199 final head `6c61af151632a2ee2c977e24d51b4ce9a10031f6`, exact tree `c4f5914d33c8fe5d80cac5cf722ff39501737fce`, all nine CI checks and final independent review clear; merge `3b3570df2b1ff85080e6bc9b4cf4e284d5fea558`.
- Deployment: Staging run `36251864810` / job `108431281545` success; independent public version at `2026-09-26T15:30:56.077Z` matches exact release and runtimeEnvironment=staging.
- Failed probe: run `36252027247`, attempt1 / job `108431733948`; browser_launch/failed, HTTP/network none, session cleanup not_started, all DB/reservation/artifact/fixture steps skipped.
- Independent reproduction: two actual Playwright CLI collection executions with synthetic environment report zero collected tests and import.meta/CommonJS syntax failure before the test callback. The source correction must pass actual CLI collection, followed by reviewed deployment and a fresh protected acceptance. This evidence is not a runtime PASS.

## FM-EV-ADMIN-CRM-PRODUCTION-20260919
- Task: FM-REG-003 / FM-CR-041
- Status: VERIFIED
- Risk: R4
- Target: Production Supabase `drqkpdvtbbrrdwmtrodz`, PostgreSQL 17.
- Release: `630aef3ccb53fed9b46284cb1d4bf1825a57687e`; deploy `35431328695` PASS.
- Migration: `20260919081945 admin_crm_access`; source SHA-256 `7d1201fc5b45b571d2944b301eb1f5f197ea4f25ad643c8e8010d9d0ba3c1efd`.
- Preflight: all three Admin-CRM functions absent.
- Postflight: all three present; mutation RPC service-role-only; 19 restrictive Admin-CRM policies including workspaces.
- Read-only grant evidence after rollout: first real Workspace is permanent 0-EUR Admin-CRM, manual/no-payment, no Stripe customer/subscription.
- Limitation: synthetic lifecycle acceptance missing before first real grant; therefore no further real grants until that acceptance is completed.
- Receipt: `project-memory/receipts/FM-REG-003-ADMIN-CRM-PRODUCTION-APPLY-20260919.md`.

## FM-EV-CREATOR-FOUNDATION-20260911
- Status: COUNTERCHECKED; bounded source/schema/JWT/revision/PDF foundation accepted, overall Creator/Social gates remain open.
- Source: #1105-#1108, executable main f0c7a84e, tree 2e01ad99, 13 green exact-head checks and independent review; Staging Deploy 34628740980, Verify 34628681395, PT409 Upgrade 34628886294 and real acceptance 34629009649 passed.
- Independent proof: real owner/member/foreign JWTs, one style, stale/concurrent revisions and approvals, both PDF exports; independent cleanup and temporary-member password rotation/rejection; database post-read 2026-09-11T17:42:49.476978Z confirms four empty tables and zero unfinished Creator RPCs.
- Limits: no runtime activation action or model/provider call; the job-local false flag does not prove the actual deployed process flag. Enabled UI, full account/contact deletion, actual quality/learning/provider acceptance remain open.
- Freshness: EV-CREATOR-STAGING-FOUNDATION-20260911, staging_smoke TTL 24 hours plus deploy/config/target/schema/ACL/workflow/later-credential-rotation triggers. Preserve immutable run history; revalidate current target claims as needed without repeating a successful installation.

# FanMind Evidence and Acceptance

## FM-EV-CREATOR-20260910 — first source package published
- Date: 2026-09-10
- Status: COUNTERCHECKED
- Task: FM-CREATOR-001 / FM-SOC3-001 / FM-SOC7-001
- Scope: source/application publication only; whole Creator and external gates remain open.
- Proof: PR #1099 merged as 0e5ec0a2e8bfa3cb0c7e46248cdbbda83dedc16c; exact tree cb4a979ed9aa4daf8e49740c9ae222024bbcbde4 matches all 14 successful checks on d0798960374bc69811db0c21c922a405818c1f1a. Deploy 34529647457, independent Production audit 34529903547 and public readiness 34529903536 all passed for that release.
- Database countercheck: real PG17 job 103045962829 applied the actual controlled artifact in an isolated disposable database, tested ownership/RLS/FK/duplicates/atomic rollback and completed one Creator test with zero skips/failures.
- Browser countercheck: job 103045963302 completed the Creator edit/reapproval/confirmed-purchase and existing CRM journeys, two passed. No real provider or purchase was used.
- Runtime countercheck: audit job 103047813569 at 2026-09-10T21:02:37Z reports PRODUCTION_AUDIT_VERIFIED=true and exact release 0e5ec0a2e8bfa3cb0c7e46248cdbbda83dedc16c; readiness job 103047813324 verifies the same release. Live public Roadmap read confirms current Creator/account/status content.
- Limitation: no Creator target migration/flag, real voice-quality approval, full learning loop or external Meta/OnlyFans approval. Read-only live category mismatch is handled by the bounded closeout.
- Recovery: feature remains opt-in after target verification; code rollback preserves data. No listed whole-phase milestone is newly accepted, so no milestone snapshot is fabricated.


## FM-EV-042 — completed three-offer publication
- Date: 2026-09-10
- Status: COUNTERCHECKED
- Related: FM-BILL-002 / FM-REG-002
- Type: immutable commit/workflow evidence, with dated live browser countercheck in the final PR receipt.
- Evidence: PR #1096 merged as 0b54ffba3e46757f47e1a3a1c6c4696d6e26b098; tree 10700d47c0c139c50643c40b69c8a6c59138cafe matches the reviewed source. All 13 checks on final head 637e72790e651ba84c7a6c4868768410f9da8378 succeeded.
- Independent countercheck: Deploy 34502092289, audit 34502241951 and public readiness 34502241927 all succeeded on that exact release. Audit job 102955612165 confirms PRODUCTION_AUDIT_VERIFIED=true and that exact SHA at 16:27:53Z. These run/check facts were independently reread during the source-status reconciliation.
- Boundary: confirms public offers/account code only. No real signup/email/charge, customer consent, tax registration, Production provisioning or complete external acceptance inferred. No immutable receipt expires merely because another session asks about it; mutable live settings still need checking before later activation.
- Receipt: RECEIPT-FM-BILL-002-20260910; original lock released. Four overall gates retain their precise open steps.

## FM-EV-041 — Auth leaked-password protection
- Date: 2026-09-10
- Status: COUNTERCHECKED
- Task: FM-SEC-001
- Evidence: Production drqkpdvtbbrrdwmtrodz and isolated FanMind Staging vshyhvgcmrlagvfnvomc: Prevent use of leaked passwords enabled through the authenticated provider UI. Saved and reopened switches are checked; independent advisors at 16:11:50Z (Production) and 16:19:32Z (Staging), 2026-09-10, no longer report auth_leaked_password_protection. Production retains only 14 service-only RLS INFO findings; Staging retains 29 INFO findings and two intentional-RPC warnings pending bounded exception review.
- Receipt: RECEIPT-FM-SEC-001-AUTH-PROTECTION-20260910; lock released. This is dated provider evidence, to revalidate after a configuration change; no password or token values recorded.

## FM-EV-040 — approved catalog, previous registration publication and Production hardening
- Date: 2026-09-10
- Status: COUNTERCHECKED
- Related: FM-BILL-002, FM-REG-002, FM-SEC-001
- PR #1095 is PRODUCTION_CONFIRMED at 9a6e9d016cb0928e58b89c6c2d5b6183379c50ed; deployment 34493661010, independent audit 34493830507 and public readiness 34493830467 succeeded. Its final PR receipt releases the lock. This closes the account-only Web publication, not genuine email delivery or paid Workspace/Checkout acceptance.
- Production Apply 34496892707 / job 102937525772 returned applied; independent Verify 34497099991 / job 102938240926 returned verified. Full before/after Production audits passed on 9a6e9d016cb0928e58b89c6c2d5b6183379c50ed. Supabase advisors at 2026-09-10T15:38:41Z independently show no mutable-search-path or browser EXECUTE warning for these trigger functions.
- Independent reads: existing Stripe Live EUR exclusive prices 99000/setup, 31200/month and 100/day; Tax registrations empty with has_more=false. Production provisioning RPC counts zero; Workspace browser INSERT contract not applied.
- Boundary: immutable receipts establish exact actions; provider configuration is a dated mutable observation to revalidate before later activation. No whole-gate, tax/legal or real customer/payment acceptance inferred.
- Detail: docs/operations/RELEASE_ACCEPTANCE_20260910.md and RECEIPT-FM-SEC-001-PRODUCTION-HARDENING-20260910.

Implementation status and acceptance status are deliberately separate.

## Status model
- `IMPLEMENTED`: code/configuration exists.
- `IMPLEMENTED_NOT_VERIFIED`: implementation exists but required verification is missing or incomplete.
- `VERIFIED`: defined technical checks passed with evidence.
- `COUNTERCHECKED`: independent countercheck passed for the current commit/target.
- `ACCEPTED`: required real-world/staging/device/operator acceptance is complete.
- `PRODUCTION_CONFIRMED`: production state has been independently confirmed where applicable.

`DONE` is retained only for historical v1 entries. New work should use the status model above.

## FM-EV-001
- Related: FM-MEM-001
- Date: 2026-08-19
- Target: repository governance
- Type: merged repository controls
- Reference: Project Memory Protocol v1 files and guard workflow on `main`; PR #972
- Result: repository-level project memory established
- Limitations: v1 did not yet separate open loops, dependencies, acceptance levels or stale scanning
- Acceptance: VERIFIED

## FM-EV-002
- Related: FM-STG-001
- Date: through 2026-08-19
- Target: isolated FanMind Staging
- Type: Staging infrastructure + functional acceptance
- Reference: central finishline #874 Gate 1 and run/commit evidence recorded there
- Result: separate Supabase/Web Staging, DNS/TLS, required test resources, isolated synthetic users/workspaces, Workspace/Daily contract and rollback-protected Referral/Billing Staging lifecycle are recorded complete
- Limitations: does not prove Mobile signing, Plus/Ultra Production readiness, Meta external E2E or Social connectors
- Acceptance: ACCEPTED

## FM-EV-003
- Related: FM-RST-001
- Date: 2026-08-15 to 2026-08-19
- Target: backup/recovery contract
- Type: code + CI + Production backup evidence
- Reference: PR #943 merge `14a1e2d0e100f2ec8cfa14486c96f128fb431878`; issue #944 comments
- Result: ACL/default-ACL/Owner/Role/DB-container/Extension contract implemented, deployed and proven in real two-cluster PG17 CI
- Limitations: not a real artifact restore into the operator target
- Acceptance: VERIFIED

## FM-EV-004
- Related: FM-RST-001
- Date: 2026-08-15+
- Target: Production backup pipeline, read-only verification
- Type: encrypted Full Backup + checksum verification
- Reference: Full Backup `b74c1c60-1d61-4a39-9f0d-648ec003a12c`; Verification `006e6ab8-8f5c-43c1-ac68-6570e992a7a1`
- Result: succeeded/validation passed/offsite uploaded; Schema 2 authorization contract; checksum verification succeeded without restore
- Limitations: no decryption/real restore acceptance
- Acceptance: VERIFIED

## FM-EV-005
- Related: FM-RST-001
- Date: 2026-08-17 to 2026-08-19
- Target: isolated Restore operator environment
- Type: operator-session infrastructure evidence
- Reference: restore-session record summarized in `FANMIND_DEEP_AUDIT_2026-08-19.md`
- Result: isolated VM, Ubuntu 24.04, PostgreSQL 17.11, Node 24.19.0, target DB `fanmind_restore`, bootstrap login, local PostgreSQL, TLS verify-full, non-sudo restore user, environment/age/runner-group setup were established in the working session
- Limitations: live state may drift and the current connector cannot independently attest the complete GitHub runner-group Admin policy; mandatory revalidation before R4 write
- Acceptance: VERIFIED_NOT_ACCEPTED

## FM-EV-006
- Related: FM-MOB-001
- Date: through 2026-08-19
- Target: repository/mobile CI
- Type: implementation + CI/build controls
- Reference: issues #584/#690; mobile source/docs/tests
- Result: native app core and technical build/control foundation implemented
- Limitations: no signed real-device Android/iOS/Store acceptance
- Acceptance: VERIFIED

## FM-EV-007
- Related: FM-META-001
- Date: through 2026-08-19
- Target: Production Meta Pixel technical path
- Type: code/Production behavior
- Reference: issue #714 and Source of Truth
- Result: consent-gated parameterless PageView-only path with protected-route/PII/Advanced-Matching/CAPI boundaries
- Limitations: Meta Events Manager normal-browser reception and legal final acceptance remain external
- Acceptance: PRODUCTION_CONFIRMED

## FM-EV-008
- Related: FM-AI-001
- Date: through 2026-08-19
- Target: AI policy/Staging foundation
- Type: code/config/Staging
- Reference: `src/config/aiTiers.mjs`, issue #560, #874, Source of Truth
- Result: Standard active; Plus/Ultra fail-closed technical foundation, test-catalog/storage/lifecycle/eval/monitoring controls exist
- Limitations: final models/quotas/quality/cost/lifecycle/legal/Production activation incomplete
- Acceptance: VERIFIED_NOT_ACCEPTED

## FM-EV-009
- Related: FM-SOC3-001 / FM-SOC7-001
- Date: 2026-08-19 audit
- Target: Social finishline
- Type: source/issue/code reconciliation
- Reference: #874, Source of Truth, Meta/WhatsApp foundations
- Result: Facebook/Instagram foundation advanced; WhatsApp dormant foundation exists; Phase 7 feasibility notes exist
- Limitations: required real Phase-3/Phase-7 E2E acceptance absent
- Acceptance: IMPLEMENTED_NOT_VERIFIED

## FM-EV-010
- Related: FM-SALES-001
- Date: 2026-08-19
- Target: sales handoff truth
- Type: canonical roadmap/sales alignment
- Reference: Source of Truth, #874, commit `74c3a6aa357215c52d3a4d9b01ba8513bba1b57f`
- Result: canonical decision is sales handoff only after required Phase-3/Phase-7 technical acceptance; sales materials exist
- Limitations: handoff itself not yet performed
- Acceptance: VERIFIED

## FM-EV-011
- Related: all finishline tasks
- Date: 2026-08-19
- Target: repository + issues + project memory
- Type: exhaustive reconciliation
- Reference: `project-memory/FANMIND_DEEP_AUDIT_2026-08-19.md`
- Result: current built/open/stale/blocked/do-not-repeat state reconciled across product, Production, Staging, Restore, Mobile, AI/Billing, Meta, Social, Security, Legal and Sales
- Limitations: external/live mutable resources must still be revalidated at execution time
- Acceptance: COUNTERCHECKED

## FM-EV-012
- Related: FM-MEM-005
- Date: 2026-08-19
- Target: FanMind repository governance / finishline controls
- Type: exact-head CI + merged V6 governance
- Reference: PR #975 exact head `2a62dc8337673be0b33acfd4338d0f452224e779`; merge commit `b4bef882a55e8c0dd1dd33d0ad1c1664c3078d0d`
- Result: Project Memory Guard, Project Memory Status, Project Memory Quality V6 including Sales Readiness and Canonical Truth Drift, FanMind CI including PG17/Operations/Stripe policies/Production build, Landing Language CI, Supply Chain Security, CodeQL and both Browser E2E jobs all passed before merge
- Limitations: acceptance covers the V6 memory/finishline governance system only; it does not close Restore, Mobile, AI/Billing, Meta/Security, Social or Sales Handoff gates
- Acceptance: ACCEPTED

## FM-EV-013
- Related: FM-MEM-008
- Date: 2026-08-20
- Target: PR #980 / merged Project Memory V8
- Type: implementation evidence + independent exact-head CI countercheck
- Reference: final exact head `704fec4b6264dd5a0dd83cc8e0029352672485d0`; Browser E2E run #915; merge `22eb6aed5da4fde47860bbe12b118d3780c8a4a0`
- Result: after rejecting an earlier cancelled Browser E2E as insufficient, the final head passed Project Memory Guard, Quality, Status, FanMind CI, Supply Chain Security, Landing Language CI, CodeQL and Browser E2E before merge.
- Independent evidence: repository/CI checks and Browser E2E are separate from the implementation diff; merge commit is bound to the accepted head.
- Limitations: V8 acceptance covers governance/memory behavior only and does not close product/runtime/provider/device finishline gates.
- Status path: IMPLEMENTED -> VERIFIED -> COUNTERCHECKED -> ACCEPTED.
- Acceptance: ACCEPTED

## FM-EV-014
- Related: FM-SEC-001 / issue #982
- Date: 2026-08-20
- Target: live FanMind Production Supabase `drqkpdvtbbrrdwmtrodz` and FanMind Staging `vshyhvgcmrlagvfnvomc`
- Type: independent provider advisor + direct read-only catalog/ACL evidence
- Reference: fresh Supabase project health/security advisor scans; direct read-only `pg_catalog` function/privilege queries; current repository controlled hardening SQL/runbook and workspace-provisioning migration
- Result: both projects are `ACTIVE_HEALTHY`. Production direct catalog evidence confirms `set_social_connections_updated_at()`, `set_referral_updated_at()` and `set_demo_start_session_updated_at()` have no pinned function config/search path and are executable by both `anon` and `authenticated`; `trim_conversation_messages_to_latest_50()` remains `SECURITY DEFINER`, has `search_path=public, pg_temp`, and is executable by both `anon` and `authenticated`. Production advisors independently report the matching warnings plus leaked-password protection disabled. Staging direct catalog evidence confirms `ensure_current_user_workspace(text,text,boolean)` is `SECURITY DEFINER`, pinned to `search_path=pg_catalog, public, pg_temp`, not executable by `anon`, and executable by `authenticated`/`service_role`, matching the explicit migration design; leaked-password protection remains disabled.
- Repository crosscheck: the Production state is exactly the pre-hardening state the existing controlled SQL/runbook is designed to remediate; merge/deploy intentionally does not auto-apply it. The Staging workspace RPC warning is an intentional-exposure review item rather than unexplained ACL drift.
- RLS INFO posture: service-only/internal tables with RLS enabled/no policy are not automatically defects; current Production hardening documentation explicitly forbids inventing browser policies only to silence the linter.
- Limitations: read-only catalog/advisor evidence proves current state but does not authorize a Production DB/Auth mutation. No state-changing provider action was performed.
- Falsification: a later exact catalog/ACL/advisor read showing a different state or a mismatch between controlled migration and deployed target invalidates this baseline.
- Acceptance: COUNTERCHECKED_NOT_ACCEPTED

## FM-EV-015
- Related: FM-RST-001 / issue #944
- Date: 2026-08-22
- Target: exact `main` `b75f68ecc7999a9b492051aecc2421b9b597dd18`, organization runner policy, isolated Restore host, accepted encrypted Full Backup and empty PostgreSQL-17 target
- Type: protected read-only GitHub workflow + independent job-log/TLS/JIT-cleanup countercheck
- Reference: run `32582640853`; jobs `97054217701`, `97054234003`, `97054248185`; one-job runner IDs `41` and `42`; PR #991; issue #944 comment `5381530143`; evidence PR #992 exact head `53308fa43b258e4570b67d675f38f16e15e3bb69`, merge `cb04829c378285c24c3c53b5fab2d03177c19165`
- Result: all jobs succeeded. Checkout used the pinned root-owned Ubuntu truststore, negotiated TLS 1.3 and reported `server certificate verification OK`; resource readiness verified the Full Backup checksum without decryption/DB access/write; target compatibility verified PostgreSQL 17, all required roles, `pgcrypto`, dedicated restore superuser and TLS `verify-full` through a read-only catalog session. Both one-job runners cleaned credentials/configuration; Host-2 exit and API removal were controller-verified.
- Negative evidence: no dangerous `server certificate verification SKIPPED`, no CA-file error, no decryption, no restore, no target reset, no Production write, no Supabase-Staging write and no secret output.
- Limitations: `FM-RST-001` is not complete. Database, postcheck, Storage, config, cleanup and final countercheck remain open; mutable host/runner/target/TLS evidence must be refreshed before the separately authorized write.
- State-machine result: `TARGET_COMPATIBLE`.
- Acceptance: COUNTERCHECKED_READ_ONLY

## FM-EV-019
- Related: FM-SEC-001 / issue #982
- Date: 2026-08-26
- Target: live FanMind Production Supabase `drqkpdvtbbrrdwmtrodz` and FanMind Staging `vshyhvgcmrlagvfnvomc`
- Type: refreshed independent provider advisor + direct read-only catalog/ACL evidence
- Reference: current Supabase security advisors; direct read-only `pg_proc`/ACL queries; local offline contract check for `trigger-function-hardening-production-runner.mjs --check`; PR #1006 exact head `d9408c825aa735c5062a87cfc1b927312d094ad3`, squash merge `78333aae9d075a67a2d550a266d24cb8b9f443a4`, issue #982 comment `5428919200`
- Result: the 2026-08-20 security baseline has not drifted. Production still has no function-level `search_path` on the three ordinary trigger helpers and their ACL still grants `EXECUTE` to `PUBLIC`, `anon` and `authenticated`. The retired `trim_conversation_messages_to_latest_50()` remains `SECURITY DEFINER`, pinned only to `search_path=public, pg_temp`, and directly executable by those browser roles. Staging `ensure_current_user_workspace(text,text,boolean)` remains `SECURITY DEFINER`, pinned to `search_path=pg_catalog, public, pg_temp`, executable by `authenticated` and `service_role`, and not executable by `PUBLIC`/`anon`.
- Advisor countercheck: Production reports the same three mutable-search-path warnings, browser execution of the retired definer function and leaked-password protection disabled. Staging reports the authenticated workspace RPC and leaked-password protection disabled. RLS-enabled/no-policy INFO findings remain informational until table ownership/use is classified; no artificial policies are inferred.
- Repository countercheck: the existing Production controlled SQL remains checksum/contract valid and the offline runner check returned `status=ready`; no new hardening implementation is needed. The current provider state is still the exact pre-apply state, not accepted post-apply evidence.
- Limitations: the protected exact-deployed-commit Production workflow verify was not dispatched. No SQL Apply, Auth setting, grant, RLS policy or other Production/Staging/provider mutation was performed or authorized.
- Falsification: a later exact catalog/ACL/advisor read, deployed-commit mismatch or protected verify result inconsistent with this state reopens reconciliation before any mutation.
- Acceptance: COUNTERCHECKED_READ_ONLY_NOT_REMEDIATED

## FM-EV-020
- Related: FM-SEC-001 / issue #982
- Date: 2026-08-26
- Target: exact GitHub `main` and Production release `5cb9c193e262f8939b5fc0c700fce154dde616e6`; Production Supabase `drqkpdvtbbrrdwmtrodz`
- Type: protected exact-release read-only database verify + independent pre/post Production audits and post-run provider advisor countercheck
- Reference: `trigger-function-hardening-production-control.yml` run `32997946812`, job `98271985321`; deploy run `32996396550`, job `98266724400`; PR #1008 final exact head `ed64255f3786eea257011778a40492d6c7c9447e`, squash merge `4efb4eeef07d850fd0fd9117244187cf94bfed41`; issue #982 comment `5429302086`; checksum-pinned Production runner/log verifier; fresh post-run Production security advisors
- Result: workflow input and runtime environment were exactly `HARDENING_ACTION=verify`, `EXPECTED_COMMIT=REVIEWED_COMMIT=5cb9c193e262f8939b5fc0c700fce154dde616e6`. The preflight Production audit passed, the installed database verifier returned the fixed diagnostic `TRIGGER_FUNCTION_HARDENING_PRODUCTION_ERROR=hardening_not_ready`, and the always-run postflight Production audit passed again on the same release with eight healthy components. The workflow conclusion is intentionally `failure` because the verified live state is the allowed pre-hardening state, not because the diagnostic was unavailable.
- Read-only/negative proof: `verify` runs only the bounded base/postflight SQL under `SET TRANSACTION READ ONLY` and exits before the migration branch. No `apply` confirmation, migration execution, SQL/Auth/RLS/ACL/provider mutation, Restore/JIT/controller action, Production data write or Supabase-Staging write occurred.
- Independent countercheck: the fresh post-run Production advisor set is unchanged and still reports the three mutable-search-path helpers, browser execution of the retired `trim_conversation_messages_to_latest_50()` definer and leaked-password protection disabled. Focused Staging provisioning tests passed 24/24 and reconfirm that `ensure_current_user_workspace(...)` is an authenticated-only, identity-bound, server-priced, search-path-pinned intentional exposure; this is a constrained exception candidate, not automatic policy acceptance.
- Classification: Production trigger hardening is implemented but not applied; a separately authorized protected `apply` remains required for remediation. Staging RPC exposure is technically constrained and intentional but remains pending explicit exception acceptance. Disabled leaked-password protection is a real separate Auth-control gap on both targets and requires a separately authorized provider-setting action.
- Falsification: a later exact log, catalog/ACL/advisor read or release mismatch inconsistent with these results reopens reconciliation before any mutation.
- Acceptance: COUNTERCHECKED_READ_ONLY_PRESTATE_CONFIRMED

## FM-EV-021
- Related: FM-MOB-001 / issues #584 and #690
- Date: 2026-08-26
- Target: exact GitHub `main` `32c08ba6877d6aaaf61110c02464ee95d6bc6301`; protected GitHub Environment `mobile-preview`; Expo/EAS read-only resource path
- Type: protected exact-main read-only resource-readiness workflow + independent job/log countercheck
- Reference: `mobile-release-resource-readiness.yml` run `33000433320`, job `98280538304`; PR #988 binding verifier; issue #690 comment `5429569941`; evidence PR #1010 final exact head `15fca01adae6f4934c7b729512a14b8ccc926383`, squash merge `e6b3d9715726ede77ce7230cefa824edba16b2d4`.
- Result: checkout, Node setup and Mobile dependency installation passed. The exact EAS project lookup failed closed with the runtime-emitted marker `MOBILE_RELEASE_READINESS_ERROR=eas_project_lookup_failed`; the selected release environment was `preview` and the public EAS environment step was skipped.
- Root-cause evidence: the job environment supplied blank `EXPO_TOKEN`, expected EAS owner/project ID, expected Mobile/Production Supabase refs and expected Mobile API origin. No project-info report reached the exact binding verifier, so no owner/slug/project ID was accepted.
- Negative evidence: workflow source has no build/sign/submit/update/init path and all release-write gates remain fixed false. No EAS build, credential creation, Store action, Supabase/Auth/DB mutation, Restore/JIT/controller action or Production/Supabase-Staging data write occurred; no secret value was copied into Project Memory.
- Classification: current external Mobile preview resources are `BLOCKED`, not an application-code regression. `FM-MOB-OWNER-001` must configure the protected exact values and redirect acceptance before a new one-shot read-only check.
- Falsification: a later fresh exact-main protected run with nonblank but mismatched bindings, project-info mismatch or Production crossover reopens the classification; only a complete read-only PASS may advance external EAS readiness.
- Acceptance: COUNTERCHECKED_FAIL_CLOSED_EXTERNAL_BLOCKER

## FM-EV-022
- Related: FM-AI-001 / issues #560 and #874 Gate 4
- Date: 2026-08-26
- Target: exact GitHub `main` `2f8d9ca989e87ad88a76a514308618a9ce5d6fbb`; protected GitHub Environment `staging`; isolated Stripe Test Mode and Staging Supabase project
- Type: three protected exact-main read-only workflows + direct read-only Supabase catalog query + focused local regression set
- Reference: AI resource run `33003378162`, job `98290675487`; five-price catalog run `33003452287`, job `98290922265`; webhook-readiness run `33003526741`, job `98291186923`; issue #560 comment `5429960286`; issue #874 comment `5429960711`; `AI_BILLING_READONLY_RECONCILIATION_2026-08-26.md`; evidence PR #1012 exact head `b53e000228bf99801b327c1d7b81646edce32d6f`, squash merge `d1b9d7e94b3bc78a1720e197a795a105bdcc1883`.
- Result: AI resource readiness passed with exact database binding, offline lifecycle contract, both Plus/Ultra Test prices and the dedicated synthetic workspace; the catalog independently passed for all five isolated Test prices; the enabled Staging webhook passed for the exact URL, Test Mode, configured signing secret and 22 handled events at its pinned API version. All three jobs used the exact reviewed commit.
- Database boundary: explicit `BEGIN; SET TRANSACTION READ ONLY` catalog evidence confirms the AI entitlement/event/reconciliation tables and both atomic security-definer functions are installed; ledger tables use forced RLS with no policies/direct runtime-table rights, browser roles cannot execute the functions, service role has only the required entitlement read and function execute boundary, and the fixed search path is present. There are 0 AI ledger events and 0 unresolved reconciliations.
- Historical limitation at this 2026-08-26 snapshot: the successful historical transactional lifecycle run `31735315959` predated the applied AI ledger and used legacy service-role CRUD; AI ledger apply run `32038152382` occurred later. At this observation the separately controlled general Billing ledger tables/functions were absent and its workflow had never run. **That ledger-absence/workflow-never-run claim is superseded by FM-EV-035 and the 2026-09-06 Billing installation/capture/canonical rollback evidence. Do not use this historical limitation to repeat the completed Billing Staging sub-gate.** Remaining provider-side current lifecycle/downstream reconciliation evidence is still open.
- Product/quality classification: 50/100/150 context limits are already approved, server-owned and tested; they are not an open decision. Models/fallbacks, request/token quotas, usage/overage rules, commercial switching/refund decisions, representative cost evidence and the real private blinded quality result remain open.
- Stripe conformance observations at the 2026-08-26 read-only snapshot: the internal daily-test Checkout fixed card-only `payment_method_types`, the endpoint was pinned to `2026-06-24.dahlia`, and server calls used raw REST rather than the current client pattern. Accepted FM-EV-033 supersedes the productive code observations through PR #1035 and merge `9a7b37f2cee798dc64c1d32f70fda338db174b5e`; the provider endpoint observation remains current and separately gated. No automatic provider change is implied.
- Negative evidence: write flags stayed false/blank, no SQL Apply or transactional acceptance ran during this 2026-08-26 snapshot, and no Stripe product/price/webhook/payment/refund, Supabase row/schema, paid-tier, Production, Restore, Mobile or Security mutation occurred. Focused local policies passed 175/175 and all offline control checks passed.
- Classification: synthetic resource, Test prices, webhook configuration and AI-ledger installation are read-only `PASS` for this snapshot; FM-EV-035 supplies the later bounded Billing Staging acceptance. Overall FM-AI-001 remains `PARTIAL` and is deferred to `FM-AI-OWNER-001`/the narrowed `002` plus private/external evidence.
- Falsification: any later catalog drift, ledger schema/ACL drift, nonzero unresolved reconciliation, changed price/webhook contract, or lifecycle run inconsistent with the current evidence reopens reconciliation before activation.
- Acceptance: COUNTERCHECKED_READ_ONLY_FOUNDATION

## FM-EV-023
- Related: FM-META-001 / issue #714
- Date: 2026-08-26
- Target: exact GitHub `main` `966ffe3b105321e1350ec8c4fdb111341e99dd83`; protected GitHub Environment `staging`; isolated Staging Supabase project `vshyhvgcmrlagvfnvomc`
- Type: three protected exact-main read-only workflows + direct transaction-level read-only Supabase catalog query + focused local regression set
- Reference: Meta content run `33007156552`, job `98303773974`; conversation-continuation run `33007311870`, job `98304322162`; catch-up-queue run `33007481167`, job `98304886826`; `META_TECHNICAL_READONLY_RECONCILIATION_2026-08-26.md`; evidence PR #1014 head `5b63b1e2de8fc37daaef5f26451d4f037d9cf65f`, final exact head `12a479f00cce95d0031970c98c2d3933477ab804`, squash merge `ec1f196e82ab64a3b39b69a22a7b81b0757aa7a4`; closeout #1015 head `355f1ce580045598527c51bff49d2a52c80275df`, merge `d727b53470653844b50fa6a4ca2fc98f7fb2c89b`; canonical freshness follow-up #1017 evidence head `dd8246efe399f03180c675b245cc7277d46060ca`; issue #714 comment `5430454777`.
- Result: all three protected jobs succeeded on the exact reviewed commit with non-Production writes disabled. Content metadata is current with postflight `PASS`, Apply not requested and analysis activation disabled. Conversation continuation passed shared read-only rollout state and postflight, rolled back, denies browser access and remains disabled. Catch-up queue postflight passed, rolled back and did not request Apply.
- Database boundary: explicit `BEGIN; SET TRANSACTION READ ONLY` catalog evidence confirmed all nine expected managed tables with RLS, forced RLS on the queue, no browser table-write privilege, both continuation columns, both Meta idempotency indexes, the catch-up coalescing index and all three server-only catch-up functions with fixed `search_path`; the transaction was rolled back. No application rows, contacts, content, tokens, messages or event payloads were selected.
- Process boundary: the direct catalog query preceded the mandatory shared rollout-state classification, contrary to the required order in `AGENTS.md`. FM-FAIL-015 preserves this sequencing finding. The later exact-main workflow returned `STAGING_DATABASE_ROLLOUT_STATE=PASS`; the earlier query was server-enforced read-only and rolled back, so no state changed. Neither the query nor any workflow was repeated. Future Meta Staging database actions must consume a fresh same-commit/same-target shared rollout-state decision first.
- Freshness boundary: mutable Staging schema/ACL/function evidence is registered as `EV-META-STAGING-FOUNDATION-20260826`, class `provider_console`, observed at `2026-08-26T19:49:00Z`, with a 24-hour TTL and explicit schema/privilege/target/workflow/action revalidation triggers. After expiry or invalidation it remains historical point-in-time evidence, not a current-state claim.
- Repository countercheck: the focused Meta/privacy/RLS/webhook/security set passed 95/95. FM-EV-007 and issue #714 already prove the consent-gated parameterless PageView-only Production path; the stale pre-activation wording in `docs/analytics/META_PIXEL.md` was reconciled so Production ENV/build/deploy are not repeated.
- Remaining boundary: Meta Events Manager/Test Events positive/negative evidence, provider-side no-PII/no-unexpected-conversion confirmation, legal/privacy acceptance, Meta Business/App Review and real Facebook/Instagram provider E2E remain external. Before any later Staging migration action, a fresh same-commit/same-target shared rollout state must combine the ledger-managed continuation timestamp with its objects as `verify`, `skip`, `apply` or `block`; the controlled catch-up queue remains intentionally ledger-free and is classified through its complete object/ACL/index/function postflight. The current object observation alone proves no historical Apply. Synthetic acceptance, worker/runtime activation and every Production/provider mutation require separate exact authorization.
- Negative evidence: no Meta consent grant or PageView, provider/account/OAuth/App Review call, SQL Apply, acceptance write, worker/queue activation, Production deploy/configuration, Supabase row/schema write, Restore, Mobile, AI or Security mutation occurred.
- Falsification: later schema/ACL/index/function drift, exact-main mismatch, unexpected write marker or provider evidence inconsistent with the technical boundary reopens reconciliation.
- Acceptance: COUNTERCHECKED_READ_ONLY_FOUNDATION

## FM-EV-016
- Related: FM-RST-001 / issue #944
- Date: 2026-08-22
- Target: exact `main` `8bc8855a6de928cf38ef2e8fb9e9e0860fc477db`, run `32594374666`, isolated `fanmind-restore-01` PostgreSQL 17.11 database `fanmind_restore`
- Type: protected R4 workflow evidence + independent read-only host/target reconciliation
- Reference: run `32594374666`; jobs `97082934347`, `97082943319`, `97082992861`; one-job runner IDs `43` and `44`; issue #944 comments `5382274967` and `5382336892`; PR #995 exact head `ce2b63c606ca1a9aa701d24a569e21d66cfe13ea`, merge `86bf2657996c45bfe03fadd4af689ffa89e7ea6e`; target reset receipt `/home/fanmind-restore/secure/target-reset-receipt-20260821_193331.json`.
- Result: gate and Host-1 succeeded. Host-2 passed exact checkout, checksum-only Resource Readiness, baseline PostgreSQL compatibility and positive TLS certificate verification, then failed at `database_authorization_preflight_failed` before backup decryption/first target write. The target has 2/5 receipt-bound extensions; `pg_stat_statements`, `supabase_vault` and `uuid-ossp` are missing, with trusted control files present.
- Independent evidence: follow-up read-only controller returned `READ_ONLY_RECONCILIATION=PASS`, listener/credentials/JIT/plaintext absent, Host-2 exit receipt 0, TLS `verify-full`, server-enforced read-only transaction, empty baseline target, 2/2 baseline extensions, 3/3 baseline roles and retained connection-disabled quarantine.
- Negative evidence: no `RESTORE_DRILL_DATABASE=PASS`, no applied Restore, no target reset, no Production write, no Supabase-Staging write, no certificate-verification skip and no private artifact upload.
- Prior accepted repair path: exact five-extension state requires fingerprint `6704956613ca8e58a527336d67b622a043e48a568858873ca5a6fa6b8bd08012` over 97 records, including the proven 36-`pgcrypto` and 10-`uuid-ossp` member-owner correction; recreating `uuid-ossp` alone previously produced the wrong fingerprint.
- Limitations at observation time: the extension baseline was not yet provisioned and the unchanged full receipt-bound role/container authorization still had to run after provisioning. FM-EV-017 now supersedes that blocker; database/Storage/config/cleanup/final acceptance remain open.
- State-machine result at observation time: highest accepted progression `TARGET_COMPATIBLE`; side state `RECONCILIATION_REQUIRED`, later cleared by FM-EV-017.
- Acceptance: COUNTERCHECKED_FAIL_CLOSED

## FM-EV-017
- Related: FM-RST-001 / issue #944
- Date: 2026-08-23
- Target: exact `main` `c627fc2d8956768091c88e3a3baaf0b882b8d2d6`, isolated Exoscale `fanmind-restore-01` PostgreSQL 17.11 database `fanmind_restore`
- Type: separately authorized R4 extension-only mutation + receipt-bound precommit/postcommit and independent read-only postchecks
- Reference: Full Backup `b74c1c60-1d61-4a39-9f0d-648ec003a12c`; Verification `006e6ab8-8f5c-43c1-ac68-6570e992a7a1`; Source commit `14a1e2d0e100f2ec8cfa14486c96f128fb431878`; reset receipt `/home/fanmind-restore/secure/target-reset-receipt-20260821_193331.json`; issue #944 comment `5385843508`; final controller SHA-256 `4f5afa39c6f8b25ded4593d1dfac9f31f4347e11187ebfa0c0d2e55e957f9880`.
- Result: GitHub/auth/active-workflow preflights passed. The controller started from the proven 42-record baseline, passed the precommit receipt contract, committed only the three missing extensions plus proven member-owner correction, then passed the full receipt contract, canonical schema-ACL postcheck and postcommit read-only postcheck.
- Exact post-state: five required extensions; 97 extension records; extension fingerprint `6704956613ca8e58a527336d67b622a043e48a568858873ca5a6fa6b8bd08012`; schema-ACL fingerprint `abedaf76740b6a7fc1e53433a41337a2f8248d79abfac4ac22c9cf835a1373e3`.
- Rollback evidence: every earlier candidate provisioning mismatch emitted `AUTOMATIC_ROLLBACK=PASS`; the successful candidate committed only after the exact bound predicates passed. Separate rollback-only predicate and ACL diagnostics proved candidate semantics without committing.
- Negative evidence: `DATABASE_RESTORE=NOT_DISPATCHED`, `TARGET_RESET=NOT_ATTEMPTED`, `JIT_WORKFLOW_DISPATCH=NOT_ATTEMPTED`, `PRODUCTION_WRITE=NOT_ATTEMPTED`, `SUPABASE_STAGING_WRITE=NOT_ATTEMPTED`.
- Limitations: this evidence satisfies only the receipt-bound extension prerequisite. It does not prove `DB_RESTORED` or authorize a database workflow. Mutable runner-policy/host/target/backup/TLS evidence must be refreshed for a new exact R4 database authorization.
- State-machine result: highest accepted progression remains `TARGET_COMPATIBLE`; extension prerequisite satisfied.
- Acceptance: COUNTERCHECKED_EXTENSION_BASELINE

## FM-EV-018
- Related: FM-RST-001 / issue #944
- Date: 2026-08-26
- Target: exact reviewed `main` `618bce9bc00fe4722c91d5fcf5fed3657a3d8372`; controller SHA-256 `45054c41143e33fce4406aea30478e43ed5280a36e1b339d0cc9c38df71ae946`; SSH endpoint `138.124.213.66:22`
- Type: owner-supplied controller terminal output + controller source-order countercheck + current GitHub absence evidence
- Reference: owner authorization issue #944 comment `5385992305`; prepared-controller comment `5386014235`; accepted read-only run `32582640853` and Host-2 job `97054248185` referenced by the controller.
- Result: the controller emitted `ACCEPTED_READINESS_EVIDENCE=PASS` and `READINESS_TO_AUTHORIZED_MAIN_RUNTIME_DRIFT=NONE`, then failed with `ssh: connect to host 138.124.213.66 port 22: Connection timed out` and `DATABASE_RESTORE_CONTROLLER=FAIL`.
- Independent/source-order evidence: the exact controller bytes hash correctly and call the first restricted remote SSH preflight before JIT generation, protected-environment approval and database workflow dispatch. Current issue/run evidence shows no later Restore workflow run after the last recorded extension closeout.
- Negative evidence: no remote R4 preflight marker, no JIT, no environment approval, no workflow dispatch, no PostgreSQL connection, no database Restore, no target reset and no Production/Supabase-Staging mutation.
- Limitations: this does not prove whether the root cause is public-IP/allowlist drift, host firewall, VM/network state or another connectivity fault. Owner-PC public-IP/TCP-22 evidence and exact Exoscale security-group comparison remain required.
- State-machine result: highest accepted progression remains `TARGET_COMPATIBLE`; side state `RECONCILIATION_REQUIRED`. Controller `45054c41...` and authorization `5385992305` are non-reusable; automatic retry forbidden.
- Acceptance: COUNTERCHECKED_PRE_DISPATCH_FAIL_CLOSED

## FM-EV-024
- Related: FM-MOB-002 / FM-MOB-001 / FM-CR-002
- Date: 2026-08-29
- Target: branch `fix/mobile-contact-message-history-20260829`, PR #1019, implementation head before Project Memory reconciliation `d7bb661d4ed2ed74b656c0ee2d822cb7396d5a8a`; isolated Mobile/Staging demo account
- Type: authenticated bounded data observation + source inspection + implementation diff + local automated/native-build counterchecks
- Reference: `apps/mobile/app/(app)/contacts/[id].tsx`; `apps/mobile/src/lib/data.ts`; `apps/mobile/src/types.ts`; `tests/mobile-recovery-contact-crud.test.mjs`; owner Android screenshots.
- Result: the demo workspace contains 13 demo contacts and 37 stored conversation messages. The prior Mobile contact screen did not load them. The new implementation selects at most 100 recent rows with exact `workspace_id` and `contact_id` filters, keeps the latest inbound context immediately visible through newest-first rendering, offers an explicit refresh with a message-specific failure state, visually separates inbound/outbound/note messages and keeps the history read-only with explicit no-auto-send disclosure.
- Security/privacy boundary: the query uses the authenticated Supabase client and existing RLS; no service-role key, message write, automatic send or offline message cache was added. The implementation changes no database schema or rows.
- Checks: Mobile `npm run check` passed including TypeScript, Expo Doctor 20/20, boundary/store checks and Android/iOS prebuild; Android and iOS Expo exports passed; root truth/lint passed; focused Mobile/security tests passed 40/40; full operations suite passed 1052/1052; `git diff --check` passed. Later exact-head run `33252615878` exposed only mutable Expo SDK 57 patch drift after all functional/native bundle checks had passed. Temporary contents-read generation run `33252966832` produced the current official patch-level package and lock contract; FM-FAIL-017 records the fail-closed handling. Fresh exact-head verification remains required after committing that contract and removing the temporary workflow.
- Current limitation: repository/local evidence does not prove the replacement UI on a signed real device. Exact-head PR checks, merge, a new signed Android internal build and owner visual confirmation are still required.
- Rollback/recovery: revert the bounded data-query/UI change; no provider/database rollback is required. The previous APK remains usable until replacement acceptance.
- Falsification: a same-account, same-workspace, same-contact authenticated query returning messages while the exact replacement build renders none would invalidate the current presentation-only classification and require runtime binding/model-mapping reconciliation.
- Acceptance: IMPLEMENTED_NOT_VERIFIED

## FM-EV-025
- Related: FM-MOB-003 / FM-MOB-001 / FM-CR-003
- Date: 2026-08-29
- Target: PR #1021 final head `c4baed86bdcfd389a1f8ff5ce7752407113fb734`, merge `93496a4afac9b3b315c9985afbbce02b8524fc44`, protected Android run `33260695232` / job `99122008690`; isolated Mobile/Staging demo Workspace; no Production target
- Type: implementation diff + pure policy tests + authenticated data-boundary source checks + read-only Staging aggregate observation + native Mobile builds + complete repository regression
- Reference: `apps/mobile/app/(app)/index.tsx`; `apps/mobile/app/(app)/contacts/[id].tsx`; `apps/mobile/src/components/ui.tsx`; `apps/mobile/src/lib/data.ts`; `apps/mobile/src/lib/contactMessageChannelPolicy.mjs`; `apps/mobile/src/lib/manualFollowupPolicy.mjs`; `tests/mobile-recovery-contact-crud.test.mjs`.
- Result: Start now contains only fans backed by inbound `seen_at is null` rows and refreshes on focus; opening a fan marks only that Workspace/contact's unseen inbound rows seen for an Owner; every fan gets `Alle` plus tabs derived from its own stored platforms while message order remains newest-first; an Owner can create a validated reason/date/priority Follow-up directly on the fan; the rejected decorative node symbol is absent from both Start and the shared wordmark.
- Database countercheck: a bounded read-only aggregate in isolated Staging returned unseen inbound counts for Lena and Sandra and three stored platforms for Lena. No message bodies, credentials or unrelated Workspace data were selected. Existing `seen_at`, RLS and `followups` contracts are sufficient; no migration or permission change is present.
- Checks: Mobile `npm run check` passed with TypeScript, Expo Doctor 20/20, Store/boundary checks and Android/iOS native prebuild; Android and iOS Expo exports passed; focused Mobile/security tests passed 48/48; root truth/lint passed; full operations suite passed 1054/1054; Project Memory quality, evidence-freshness and reconciled drift controls passed; diff whitespace check passed. GitHub comparison from current `main` reported exactly 27 intended files, and an independent fetch/hash countercheck matched all 27 remote blobs to the locally tested bytes.
- Negative evidence: no service-role key, message send, message-content offline cache, Member mutation, schema/RLS/provider/Production change, demo-row creation, iOS submission or Store publication. The fake icon style/component names are absent and the dashboard does not render `BrandMark`.
- Rollback/recovery: revert the bounded Mobile application/docs/tests commit. Follow-ups remain normal user-created records. Already marked-seen rows use the existing product behavior and are not automatically reversible; no message content or schema is deleted.
- Signed-build countercheck: all eight exact-head PR workflows passed before merge. The protected workflow completed one `preview` Android internal build on the exact merge, verified the artifact contract, stored only the redacted receipt and purged temporary state. Submit, Update, iOS, Store and Production actions remained disabled/not attempted.
- Current limitation: this historical record proves the FM-MOB-003 implementation and its own signed build, but not later owner acceptance. The superseding exact FM-MOB-004 build and bounded owner observation are recorded separately in FM-EV-026/FM-EV-027.
- Falsification: an exact replacement build showing the decorative symbol, displaying a fan without an unseen inbound row, mixing messages after a channel tab selection, allowing a Member write, or failing to persist a valid Owner Follow-up invalidates acceptance and reopens FM-MOB-003.
- Acceptance: VERIFIED_NOT_ACCEPTED

## FM-EV-026
- Related: FM-MOB-004 / FM-MOB-001 / FM-CR-005
- Date: 2026-08-30
- Target: PR #1025 final head `64329ac628188cf532281ddb742058612b9e9eb8`, merge `6a2f5b6c9bac1607ecc2ccae11c6ade3cb418522`, protected Android run `33298699290` / job `99222705186`; no Production, database, provider or Store target
- Type: implementation diff + repeated exact-head review/countercheck + complete repository/native verification + protected signed Android internal build + bounded owner real-device UI/runtime acceptance
- Reference: `apps/mobile/app/(app)/contacts/[id].tsx`; `apps/mobile/app/(app)/followups.tsx`; `apps/mobile/app/(app)/index.tsx`; `apps/mobile/assets/branding/fanmind-splash-source.svg`; `apps/mobile/src/lib/data.ts`; `src/app/api/ai/fan-analysis/route.ts`; `tests/mobile-recovery-contact-crud.test.mjs`.
- Result: every fan has `Nachrichten`, `Follow-ups` and `Kontaktwissen`; the identifier is one-line; contact profile/tags and provenance-valid saved analysis live under contact knowledge while new analysis generation stays honestly `In Vorbereitung`; global Follow-ups navigate to their fan; today's open Follow-ups are selected completely, counted exactly and sorted by semantic priority; the native splash is a square `FM`-over-`FanMind` composition.
- Review/countercheck: eleven superseded exact-head review rounds found thirty-five valid authorization, provenance, error-state, compatibility, pagination, counting and entitlement cases. All were corrected rather than bypassed. Final head `64329ac628188cf532281ddb742058612b9e9eb8` passed all nine GitHub gates with no unresolved review thread before merge.
- Checks: 42 focused security/Mobile checks, 1055/1055 operations tests, root TypeScript/lint/Production build, Mobile TypeScript/Expo Doctor 20/20/Store/boundary/native prebuild, Android/iOS exports and Project Memory/truth/drift controls passed. Protected run `33298699290` verified exact EAS project/public Preview binding, authorized exactly one `preview` Android internal build, verified exact commit/platform/profile/internal distribution/HTTPS artifact, stored the redacted receipt and cleaned temporary state.
- Negative evidence: no schema/demo-row/provider/Production mutation, automatic send, service-role/OpenAI secret in Mobile, message/analysis offline cache, iOS submission, Store publication, EAS Submit or EAS Update. No private build ID or artifact URL is retained here.
- Bounded device acceptance: on 2026-08-30 the owner installed and inspected the exact-merge Android Preview on a real device and confirmed the requested FM-MOB-004 presentation/workflow as finished. The complete private 19-check Android runbook/validator, Recovery redirect and applicable Push/Store acceptance remain separately open under FM-MOB-001 and do not reopen FM-MOB-004.
- Falsification: the exact merge build showing a cropped/wrong splash, wrapping the identifier, missing or misrouting fan sections/Follow-ups, falsely enabling analysis generation, or omitting today's valid Follow-ups invalidates device acceptance and reopens only the bounded runtime/UI observation.
- Acceptance: ACCEPTED

## FM-EV-027
- Related: FM-MOB-003 / FM-MOB-004 / FM-MOB-001
- Date: 2026-08-30
- Target: superseding FM-MOB-004 exact merge `6a2f5b6c9bac1607ecc2ccae11c6ade3cb418522`, protected Android run `33298699290` / job `99222705186`, and append-only `RECEIPT-FM-MOB-004-DEVICE-ACCEPTANCE-20260830`; no Production, database, provider or Store target
- Type: bounded owner real-device UI/runtime observation on the exact latest signed Android Preview
- Result: the owner installed and inspected the exact latest Android build and confirmed the requested current Mobile presentation/workflow as finished. The accepted observation covers the FM-MOB-003 unseen inbox, per-fan channel selection, direct manual Follow-up and rejected-symbol removal plus the FM-MOB-004 square splash, one-line identifier, fan sections, Follow-up navigation/today list and honest analysis-preparation state.
- Boundary: this does not claim the complete private receipt-bound 19-check FM-MOB-001 runbook/validator, recovery positive/negative flows, cache-failure boundaries, logout purge, Push/Store, iOS/TestFlight, Production or legal acceptance. `EXT-MOBILE-ANDROID` remains OPEN for that broader control.
- Negative evidence: no rebuild, app/code/schema/data/provider/Production mutation, Submit, Update, Store action, private build identifier, artifact URL, screenshot or device data was produced or retained.
- Falsification: a newly observed defect in one of the bounded accepted behaviors requires a new scoped task; failure of a separate 19-check runbook item does not rewrite the historical UI observation but keeps FM-MOB-001/EXT-MOBILE-ANDROID open.
- Acceptance: ACCEPTED for the bounded FM-MOB-003/FM-MOB-004 UI/runtime scope only

## FM-EV-028
- Related: FM-MOB-001 / FM-CR-006
- Date: 2026-08-30
- Target: exact `main` `e96415035ffbe12f16dd3b81e13a5e62b2c4ac00`, protected `mobile-production` environment and existing FanMind EAS project; no Play app record or publication target
- Type: exact-head repository gates + protected read-only Production binding + signed Android Production AAB completion + live external-blocker observation
- Result: PR #1028 final head `58b851658679de2c625ce19b7710ecdf0ab5cc08` passed Project Memory Guard/Status/Quality, FanMind CI, Landing Language CI, Supply Chain Security, Browser E2E, CodeQL, Mobile CI and Mobile Native CI before merge `e96415035ffbe12f16dd3b81e13a5e62b2c4ac00`. Protected readiness run `33316105624` / job `99269748215` reverified exact EAS project and public FanMind Production binding without writes. Protected Store-build run `33316172583` / job `99269924756` passed Store metadata/branding/version/native identity, repeated the binding checks, authorized exactly one Android `production` store build, verified a terminal AAB for the exact commit and stored a five-day redacted receipt before purging the runner copy.
- Negative evidence: EAS Submit and Update remained disabled. No credential creation/rotation, Play app creation, AAB upload, Store form submission, review request, publication, database/schema/RLS write, push activation or iOS/TestFlight Phase-8 action occurred. No private build ID or artifact URL is retained here.
- External countercheck: live Google Play Console inspection after the build showed developer identity/document review still pending, contact-phone verification locked and `App erstellen` disabled. Live Supabase Production URL Configuration showed `fanmind://reset-password` absent; the value was prepared in the Add-URL dialog but not saved, so Auth configuration remained unchanged.
- Limitations: the AAB is verified build evidence only. EXT-MOBILE-REDIRECT, the complete private 19-check Android runbook and EXT-MOBILE-PUSH-STORE/Play acceptance remain open. Google account review is provider-controlled.
- Falsification: a Store artifact not bound to the exact commit/platform/production profile/store class, changed signing identity/app config, or a Play record/upload claimed without portal evidence invalidates reliance on this build/store state and requires reconciliation before continuation.
- Acceptance: VERIFIED for the exact Android Production AAB only; FM-MOB-001 remains IMPLEMENTED_NOT_VERIFIED

## FM-EV-029
- Related: FM-MOB-001 / EXT-MOBILE-REDIRECT
- Date: 2026-08-30
- Target: exact confirmed FanMind Production Supabase Auth URL Configuration; only `fanmind://reset-password`
- Type: action-time owner-confirmed provider configuration write + immediate post-write browser re-read
- Result: after the separate owner confirmation, the prepared `fanmind://reset-password` entry was saved. The exact Production redirect list was re-read after completion and contained the three prior Web/local URLs plus `fanmind://reset-password`, with `Total URLs: 4`.
- Negative evidence: Site URL and all three existing redirects were unchanged. No additional redirect, Auth provider, user, database/schema/RLS, EAS, signing, Play, push or iOS setting was changed.
- Limitations: this proves only the exact Production allowlist entry. No Recovery mail was requested and no positive, expired/reused-link or wrong-route signed-device flow was executed; EXT-MOBILE-REDIRECT therefore remains OPEN.
- Falsification: a fresh exact Production URL Configuration read without `fanmind://reset-password`, a changed Site URL/existing redirect set, or a signed-device Recovery callback rejected despite the exact current link would reopen provider configuration diagnosis before any repeated write.
- Acceptance: VERIFIED for the exact Production redirect setting only; real Recovery acceptance remains open

## FM-EV-030
- Related: FM-MOB-001 / FM-CR-006 / EXT-MOBILE-ANDROID / EXT-MOBILE-PUSH-STORE
- Date: 2026-08-30
- Target: repository-only Android device/Google Play handoff on `mobile/android-play-handoff-20260830`; existing Preview merge `6a2f5b6c9bac1607ecc2ccae11c6ade3cb418522` and existing Production AAB commit `e96415035ffbe12f16dd3b81e13a5e62b2c4ac00`; no provider or Store write target
- Type: fail-closed private evidence-template preparation, public Store-policy availability read and local repository regression/countercheck
- Result: `mobile:device:acceptance:prepare` initially validated a private mode-0600 redacted Preview receipt, rejected duplicate or drifted receipt fields and created exactly one mode-0600 pending-only evidence template bound to the receipt hash, exact commit and build timestamp. It refused overwrite, unsafe directories, invalid normalized calendar timestamps and any pre-passed check or safety observation. `GOOGLE_PLAY_HANDOFF.md` bound the remaining portal sequence to the already verified Android `1.0.0` AAB and prohibited a new build. The focused Mobile set passed 29/29, Store readiness passed, the full operations suite passed 1062/1062, focused ESLint passed and Product Truth/Project Memory/drift controls passed. FM-EV-031 subsequently extends the schema to bind the exact Android Production/Store receipt after installation from Play; the earlier Preview-only boundary is historical, not the current Store procedure.
- Negative evidence: no build was queued, no private receipt or device evidence was generated inside the repository, no check was marked passed, and no EAS, Supabase, Google Play, push, database, Submit/Update, review, publication or iOS/TestFlight action occurred.
- Limitations: the 19 real-device checks, real Recovery flow, actual Store screenshots/legal confirmation, Google phone verification/app record/test-track/AAB upload and Play review remain external. Google developer identity review is still pending.
- Falsification: any generated template that exposes receipt values, pre-passes a check, accepts an unsupported receipt class, overwrites evidence, is not bound to the exact receipt or survives a failed validator invalidates this preparation. For the current Store path, anything other than the existing Android `production`/`store` receipt is invalid. A changed Google status requires fresh portal reconciliation before continuing.
- Acceptance: COUNTERCHECKED for the repository handoff/preparation only; FM-MOB-001 and the external Android/Play controls remain OPEN/IMPLEMENTED_NOT_VERIFIED

## FM-EV-031
- Related: FM-MOB-001 / FM-CR-007 / FM-DEC-010 / EXT-MOBILE-ANDROID / EXT-MOBILE-IOS / EXT-MOBILE-PUSH-STORE
- Date: 2026-08-30
- Target: PR #1031 final head `a963ab598eeb0a7ab84110e55cb4043d4230e550`, merge/Production commit `3082490451dd45b5127bdf9d9ae55b4712255b72`; existing Android AAB commit `e96415035ffbe12f16dd3b81e13a5e62b2c4ac00`; no EAS, Google Play or Apple portal write target
- Type: deterministic Store-asset generation, public Support implementation, Apple/Google metadata/review/tester handoff and fail-closed local regression
- Result: the repository now contains a reproducible 32-bit RGBA 512×512 Google Play icon and language-neutral 24-bit RGB 1024×500 feature graphic from existing FanMind vector branding, a public `/support` route, complete iPhone-only App Store metadata/screenshot/review handoff, reusable-review-account safety guidance and a conditional Play tester plan. Store readiness verifies both graphics, the separate HTTPS Support URL and mandatory Google Play support e-mail, separate length-checked DE/EN Apple keyword sets, Apple metadata lengths, 6.9-inch `1320 × 2868` screenshot plan, iPhone-only identity and explicit no-iOS-build/TestFlight boundary. Sharp is declared and locked inside the isolated Mobile package, and SVG source hashing normalizes line endings. Device-evidence schema version 2 accepts only the historical Preview/Internal class or Android Production/Store class and binds environment, receipt SHA, exact commit, platform, profile, distribution and timestamp. The current Android handoff and canonical architecture require the exact Production/Store receipt from `33316172583` / `99269924756` and begin the complete 19-check/Recovery/screenshot acceptance only after download from the Play test track; the old Preview receipt cannot certify that run. All 14 exact-head check runs on PR #1031 completed successfully before merge; post-merge deploy, Browser E2E, Supply Chain, CodeQL, Final Go-Live Readiness and read-only Production Audit succeeded on exact `3082490451dd45b5127bdf9d9ae55b4712255b72`. The live `/support` page returned the required contact and recovery/account-deletion/privacy guidance.
- Negative evidence: no Android or iOS build was queued; no EAS Submit/Update, Play/App-Store record, upload, review, publication, device PASS, real screenshot, signing credential, tester identity, review password, provider or database write occurred. The existing Android AAB remains unchanged.
- Limitations: Google identity review still blocks phone verification/app creation. Play-track install/device acceptance, Apple Developer/App Store Connect, signed iOS build, TestFlight, actual screenshots, accessibility/age/privacy portal answers and real-device evidence remain external.
- Falsification: wrong PNG dimensions/color contract, non-reproducible or externally embedded feature art, unreachable Support URL after deployment, Store metadata outside portal limits, any premature device/portal acceptance claim or any new Android build invalidates reliance on this preparation.
- Acceptance: ACCEPTED for the repository preparation and deployed public Support scope only; external Android/Apple Store controls remain OPEN

## FM-EV-032
- Related: FM-MEM-009 / FM-CR-008 / FM-LOOP-011 / issues #642/#643/#644/#874
- Date: 2026-08-30
- Target: repository-only legacy issue reconciliation on `ops/legacy-issue-reconciliation-20260830` plus bounded post-merge GitHub issue metadata; no runtime/provider/database/billing/Mobile build target
- Type: immutable workflow-run crosscheck + machine-readable checkbox map + deterministic human rendering + fail-closed negative tests
- Result: all 23 formerly unchecked #642 items, 9 formerly unchecked #643 items and 14 formerly unchecked #644 items are classified as accepted, partial, retained, transferred or procedural-superseded. #642/#643 retain explicit genuine gates; #644 is eligible for deliberate supersession by #874. The accepted Staging milestone and current successful runs `31837057323`/`31895476403` are bound to exact commits.
- Checks: 10/10 focused reconciliation tests and 1073/1073 full Operations tests passed; Product Truth across 253 files, Referral truth, legal evidence schema, immutable Action policy, focused ESLint, Project Memory Quality/NBA/V8/drift/freshness/milestone/status and diff whitespace checks passed locally.
- Negative evidence: the validator rejects unknown or mutated evidence references/commits, missing retained gates, an open #644 target, missing or count-coordinated historical checkbox mappings, coordinated status/evidence/gate reclassification and machine/human rendering drift. The ordered historical source lists and each complete ordered classification tuple are bound to independently fixed SHA-256 digests; evidence records remain exact immutable contracts. No issue is closed merely because later umbrella evidence exists; no Production/Stripe/database/provider/payment/signing/build/legal action is authorized.
- Exact-head/merge evidence: PR #1033 final head `70ea1bc61c7adefb739ba8fa3e16ea0bb84b4e58` passed all 11 checks and completed review with zero unresolved threads, then squash-merged as `cc82dd7ad62e6aaf1d7b2637d49d43010789475f`.
- Post-merge evidence: exact-main deploy run `33332571325`, Browser E2E `33332571190`, Supply Chain `33332571180`, CodeQL `33332571188`, public readiness `33332629364` and installed Production read-only verification `33332629383` all completed successfully.
- Issue metadata evidence: independent post-write reads on 2026-08-30 confirmed #642/#643 open, #644 closed with reason `not_planned` as superseded by #874, and #874 open with the verified `e96415035ffbe12f16dd3b81e13a5e62b2c4ac00` Android AAB reuse/no-new-build rule plus Google-pending and Phase-8 iOS boundaries.
- Freshness boundary: mutable issue-state snapshot `EV-LEGACY-ISSUE-SNAPSHOT-20260830` records each issue's observation-time `updated_at`, state/reason and body SHA-256. Every GitHub Actions Project Memory Quality run reads #642/#643/#644/#874 through a read-only token and fails when body, state or state reason drifts; comment-, label- or assignment-only timestamp changes do not block unrelated work. A separate seven-day TTL reminder is scoped to `legacy_issue_reconciliation`, not the immutable V6 acceptance gate; revalidation is also mandatory before relying on or reopening reconciled work.
- Limitations: the retained #642/#643/#874 gates are not accepted by this governance closeout.
- Falsification: a current issue body with a historical unchecked item absent from the map, a referenced run not successful on its bound commit, #642/#643 closed without their retained evidence, #644 remaining an active execution source after the closeout, or generated/rendered drift invalidates acceptance.
- Acceptance: ACCEPTED

## FM-EV-033
- Related: FM-AI-001 / FM-CR-009 / FM-LOOP-004
- Date: 2026-08-30
- Target: repository-only Stripe runtime conformance on PR #1035 final head `ffdc11ab4a1c199134dc009abc516cc8257f5e8b`, merged as `9a7b37f2cee798dc64c1d32f70fda338db174b5e`; no Stripe/provider, payment, database, tax-registration, tier-activation, Production-config or Mobile target
- Type: SDK/API contract implementation + runtime-format check + source-level fail-closed regression + complete local repository countercheck
- Result: all four productive server-side Stripe call sites now use one cached Stripe Node SDK `22.4.0` client pinned to outbound API `2026-07-29.dahlia`, two bounded automatic network retries and a 12-second timeout. Checkout no longer sends `payment_method_types`; eligible methods are managed by Stripe. Every Session receives `fanmind_checkout_` plus a cryptographically selected eight-letter suffix. Invoice reads prefer the current `total_taxes` response while retaining bounded transition compatibility for `total_tax_amounts`; checkout create/expire/reconcile, period-end cancellation and Referral coupon/subscription operations use typed SDK resources; a coupon-creation race is accepted only after the resulting coupon is re-read and matches the exact Starter-Core contract.
- Version boundary: the separately observed isolated Staging webhook endpoint remains verified and checked at inbound `2026-06-24.dahlia`. This code change does not rewrite or claim migration of that provider resource; migration and fresh signed/lifecycle acceptance remain owner/protected work under FM-AI-OWNER-002.
- Checks: Stripe conformance 5/5; focused Billing/Referral/cancellation 47/47; full Operations 1074/1074; TypeScript, focused ESLint, Next Production build, dependency audit, Product/Referral/Legal/Actions truth, Project Memory Quality/NBA/freshness/drift/status and diff whitespace passed. The final exact head passed Project Memory Guard `33336153230`, Status `33336153349`, Quality `33336153377`, Landing `33336153631`, FanMind CI `33336153351`, Supply Chain `33336153455`, CodeQL `33336153327` and Browser E2E `33336153341`; final Codex review completed with no new suggestion and all three earlier threads were resolved. Root dependency audit remains zero findings; the pre-existing time-bounded Mobile-only review exception is unchanged.
- Negative evidence: no Stripe API or Dashboard call, payment/refund, price/coupon/subscription mutation, webhook endpoint update, SQL/database write, protected workflow, tax-registration claim, Plus/Ultra activation, Production configuration, Mobile build, Submit or Store action occurred.
- Limitations: FM-AI-001 stays PARTIAL; a newer outbound SDK version is not evidence that the older inbound provider endpoint has migrated, and the merge does not authorize provider/product/lifecycle activation.
- Falsification: a productive raw `api.stripe.com` call, explicit Checkout `payment_method_types`, SDK/lock/API pin drift, an identifier outside `fanmind_checkout_[A-Za-z]{8}`, an unverified coupon race, disabled tax fail-closed behavior or a provider-side version claim without fresh evidence invalidates this result.
- Acceptance: ACCEPTED

## FM-EV-034
- Related: FM-MOB-001 / FM-CR-010 / FM-DEC-010 / EXT-MOBILE-IOS
- Date: 2026-08-30
- Target: repository-only App Store Connect preparation on PR #1037 final head `88b9299f9612e344a9c0c48d78f86f11d071db6c`, squash-merged as `a16e28f6e1aa0a2d7ff81bd679b472fab7563500`; no Apple portal, EAS, signing, TestFlight, device, Google Play, database, provider or Production target
- Type: current official-field reconciliation + deterministic Markdown contract + fail-closed Store-readiness regression
- Result: `APP_STORE_CONNECT_WORKSHEET.md` consolidates 33 first-release portal controls into exactly thirteen `READY`, twelve `OWNER_REQUIRED` and eight `PHASE8_REQUIRED` fields. The prepared identity, localized subtitle/description/keywords/promotional text, categories, URLs and version are checked against the existing Store/App config. SKU, Content Rights, DSA, regulated-medical-device status, copyright, release settings, availability, price, tax, Privacy Choices URL, Accessibility URL and Mac/Vision Pro availability remain explicit owner/legal/account decisions. Age rating, review information, privacy data types, Accessibility Support, screenshots, icon rendering, export compliance and signed build remain bound to Phase 8.
- Checks: Store readiness passes with `33/13/12/8`; focused Mobile Store/native/boundary tests pass 36/36; Mobile TypeScript, Expo Doctor 20/20, boundary and Android/iOS native prebuild pass; full Operations pass 1074/1074; root ESLint and clean Next Production build pass; Product/Referral/Legal/Actions truth plus Project Memory Quality/NBA/V8/freshness/drift/milestone/status pass. The final exact head passed all eight workflows: Project Memory Status `33339507449`, Guard `33339507459`, Quality `33339507448`, Landing `33339507454`, Mobile `33339507457`, FanMind CI `33339507450`, Browser E2E `33339507465` and CodeQL `33339507444`. Final Codex review completed for `88b9299` with no major issue and zero unresolved threads.
- Negative evidence: no iOS or Android build, EAS command, TestFlight action, App Store Connect record/write, device claim, screenshot claim, signing credential, password, tax/legal decision, database/provider mutation or public release occurred. The verified Android `1.0.0` AAB remains unchanged and must be reused.
- Limitations: the worksheet is an operational repository handoff, not an Apple, legal, tax, accessibility, privacy, binary or device acceptance. Apple requirements must be re-read immediately before later portal transfer.
- Falsification: a missing/reordered field, changed status or count, drifted FanMind identity/URL/version, inferred owner/legal value, stored credential, premature Phase-8 acceptance or untracked Apple-field change invalidates readiness.
- Acceptance: ACCEPTED for the bounded repository/App Store Connect preparation; external Apple account/legal/portal, signed-binary and device controls remain OPEN

## FM-EV-035
- Related: FM-AI-001 / FM-CR-022 / EXT-AI-STAGING-LIFECYCLE
- Date: 2026-09-06
- Target: isolated FanMind Staging on exact `main` `62e6a11858e85996af03f6740819b0fc6194b4a4`; no Production or live Stripe target
- Type: controlled general Billing ledger installation/capture history + exact isolated-Staging deployment + rollback-only canonical Billing acceptance + independent read-only Supabase countercheck
- Reference: general Billing Apply `34040107219`; durable signed capture `34043010578`; unfreeze `34043148548`; `Deploy FanMind Staging` run `34058028839`; `FanMind Canonical Billing Staging Acceptance` run `34058118450`, job `101553652111`; `project-memory/receipts/FM-AI-001-CANONICAL-BILLING-STAGING-ACCEPTED-20260906.md`.
- Result: the general Billing ledger is installed on isolated Staging. The exact deployment and rollback-only canonical acceptance passed on the same reviewed commit. Shared rollout returned `STAGING_DATABASE_ROLLOUT_STATE=PASS` and `STAGING_DATABASE_ROLLOUT_STRIPE_BILLING_LEDGER=verify`; Billing postflight returned `PASS`, cutover pending `0` and uninventoried `0`; the canonical fixture returned `PASS`; both postflight/canonical transactions rolled back and cleanup returned `PASS`.
- Independent countercheck: after acceptance, read-only Staging state remained unchanged at one previously durable capture event, zero Billing reconciliations/streams, zero AI entitlement/event/reconciliation rows and zero Mobile Push registrations. This is consistent with complete rollback and no accidental runtime/provider activation.
- Supersession: FM-EV-022 and `AI_BILLING_READONLY_RECONCILIATION_2026-08-26.md` remain valid historical 2026-08-26 snapshots, but their old statements that the general Billing ledger was absent/unapplied or its workflow had never run are superseded by this evidence. Do not repeat the completed general Billing Apply/capture/canonical Staging acceptance merely to resume work.
- Negative evidence: no Production database write, no live Stripe/provider call, no real payment/refund, no canonical Production runtime projection activation, no Plus/Ultra activation, no Mobile provider send and no Restore mutation occurred.
- Limitations: this closes only the bounded technical canonical Billing Staging sub-gate. `FM-AI-001` and `ai_billing` remain `PARTIAL`; `sales_ready=false`; Plus/Ultra and canonical Production projection remain disabled. Product/private quality-cost, provider-side inbound webhook/current lifecycle and downstream AI/referral reconciliation, Legal/Tax, Production runtime integration and explicit activation remain open.
- Falsification: a later exact log/target read showing missing/drifted ledger state, nonzero unresolved cutover/reconciliation state, incomplete rollback, unexpected provider/live-mode activity or Production projection activation invalidates reliance on this bounded acceptance.
- Acceptance: ACCEPTED for the isolated-Staging canonical Billing rollback-only sub-gate only

Never store secrets, private credentials, plaintext sensitive payloads, or unsafe diagnostic material here.
## FM-EV-036
- Related: FM-RST-001 / `DB_POSTCHECKED`.
- Date: 2026-09-07.
- Evidence classes: issue #944 immutable owner authorization/execution/final comments; workflow/job ordering and logs; fail-closed completion-controller contract; permanent helper correction #1075; machine-reader correction #1077.
- Immutable binding: Full Backup `b74c1c60-1d61-4a39-9f0d-648ec003a12c`, Verification `006e6ab8-8f5c-43c1-ac68-6570e992a7a1`, source commit `14a1e2d0e100f2ec8cfa14486c96f128fb431878`, isolated `fanmind-restore-01` / PostgreSQL 17.11 / `fanmind_restore`, workflow `33178878764`, job `98874745740`.
- Restore proof: `pg_restore --single-transaction` committed before the helper boundary failure; no repeat occurred.
- Authorization proof: projected expected/actual fingerprint `0604dac8562a601e2d582f76aee4203825b826b302b9b0b93a92bdd2ca603052`; exactly eight schema-USAGE grants; 2463 expected grant tuples; source role contract 23 roles / 44 records; only the target-only bootstrap login is excluded; database-container and five-extension/97-record fingerprints match.
- Functional/security proof: 66 tables / 71 relations / 117 functions; core `5|5|5|5` table/RLS/policy postcheck; 120 core application grants; 12 restricted SECURITY DEFINER functions; completion receipt SHA-256 `08e871ecc104d31b354851317d8075d1e7d3e250269f0aeae8be20e491a8b4c2`.
- Cleanup/safety: plaintext cleanup PASS; no completion workflow or repeat Restore; no active Restore workflows afterwards; Production/Supabase Staging untouched.
- Classification: every canonical `DB_RESTORED -> DB_POSTCHECKED` predicate is explicit; accepted progression advances to `DB_POSTCHECKED`. Overall `FM-RST-001` remains PARTIAL.
- Falsification: any mismatch in binding, projected contract, core counts, application grants, privileged-function boundary, or proof of repeat/Production/Staging action invalidates this transition.

## FM-EV-037
- Related: FM-RST-001 / `DB_POSTCHECKED -> STORAGE_RESTORED` preparation.
- Date: 2026-09-07.
- Target: repository-only branch `feat/restore-storage-preparation-20260907`; no workflow dispatch, real backup, age identity, Supabase project/bucket, database, provider or Production target.
- Type: fail-closed Full-Backup Storage-part preparation + exact receipt validator + focused synthetic countercheck.
- Result: the verifier selects the Storage part only through the validated central Full Backup manifest, rejects unsafe, linked, special or duplicate archive entries, requires the actual regular-file path set to equal the manifest exactly, and verifies every object size/SHA plus aggregate count/size. Only then may it publish a new non-overwriting mode-`0600` plaintext archive and receipt. The receipt binds the exact Full-Backup basename/outer SHA, Production commit, encrypted Storage-part SHA, plaintext archive SHA, manifest SHA, fixed bucket and aggregate counts; a separate streaming validator rechecks those exact expected bindings.
- Checks: Node syntax checks passed; focused backup/Storage suite passed 15/15; full Operations passed 1193/1193; root build passed; focused ESLint passed; repository-wide ESLint has only one pre-existing unrelated unused-variable warning; Product/Referral/Legal/Actions truth passed; full exact-head CI/review remains required before merge.
- Negative evidence: synthetic unlisted objects fail before output publication; partial output pairs and mixed database/Storage output modes fail; no real artifact was decrypted, no Storage endpoint was contacted, no upload/delete ran, no workflow/provider/database/Production/Supabase-Staging mutation occurred, and `STORAGE_RESTORED` is not claimed.
- Limitations: a dedicated isolated Storage write controller, target-empty/prewrite proof, postwrite equality evidence, rollback/cleanup behavior, current target/environment validation and new exact R4 authorization remain open.
- Falsification: any path-set mismatch, unsafe/duplicate archive member, hash/count/commit/artifact/part binding mismatch, permissive/overwritten output, provider call in preparation mode or premature state advancement invalidates this preparation.
- Acceptance: COUNTERCHECKED for repository preparation only; overall `FM-RST-001` remains `PARTIAL` at `DB_POSTCHECKED`.

## FM-EV-038
- Related: FM-AI-001 / FM-MOB-001 / FM-SEC-001 / FM-META-001 / FM-RST-001.
- Date: 2026-09-08.
- Status: VERIFIED
- Scope: bounded live reconciliation; no full finishline acceptance.
- Baseline: exact reviewed main/Production a1bde3877b8f233004cb6e903f4c0b4fb68cdf3e; read-only Production audit 34266289342 and go-live 34266289377 passed.
- Staging: shared read-only rollout 34267504075 / 102200475242 PASS; workspace-member boundary, AI, both ledgers, Push, Meta content/catch-up and trigger hardening verify. Exact-main deployment 34267819029 / 102201553389 PASS with preserved billing_write_freeze=false, 14 public routes and seven required health components; optional email unknown.
- Provider: Stripe Test webhook readiness 34268317761 / 102203246459 PASS; exact endpoint, 22 events, configured signing secret, inbound API 2026-06-24.dahlia. No provider/catalog write or actual event delivery is inferred.
- Failed acceptance: 34268214078 / 102202884497 rejected environment_invalid before DB/fixture; cleanup PASS. FM-FAIL-022 records the two missing origin bindings and local 31/31 regression proof. Runtime KI acceptance is not complete.
- Independent evidence: fresh advisors on both confirmed FanMind targets; read-only post-attempt counts 0 Push registrations, 0 delivery attempts, 0 AI entitlements/events and 1 existing Billing event; current safe-dashboard RPC source hash matches canonical SQL.
- Security classification: Production three mutable search paths, two legacy retention EXECUTE warnings and leaked-password protection disabled; Staging two constrained authenticated RPC warnings and leaked-password protection disabled. Service-only no-policy INFO findings are not remediated with invented browser policies.
- Remaining: exact protected Production hardening/Auth controls, two RPC exception decisions, actual handset/Recovery/Push evidence, real isolated Storage target/postcheck/cleanup, KI product/private/provider/Legal/Production gates and Meta consent-positive/negative Events Manager evidence. Meta browser requires login. Existing prices, DB Restore and accepted build/controller work stay closed.
- Falsification: any schema/target/config/release change invalidates the corresponding mutable observation; nonzero/new counters or accepted provider/device receipts replace the current blockers. Gates remain partial and sales_ready=false.

## FM-EV-039
- Related: FM-AI-001 / FM-SEC-001 / FM-RST-001
- Date: 2026-09-08
- Target: reviewed repository, Production Web and isolated Staging; Restore provider access read-only
- Type: exact-head CI/review, immutable merge/deployment, protected rollback acceptance and independent read-only countercheck
- Reference: PR #1087 final head 6b5194ac96aa5e297f68aaffaa8bed3d433e58c9; merge 7f681d26fa0e3c30e743c6a8ef1cd4fef6004e59; Production deploy 34273495406, audit 34273656946 and go-live 34273656942; Staging deploy 34273614070; AI acceptance 34273836166 / 102221843980.
- Result: eight PR workflows and all release checks PASS; the origin-binding failure is resolved. AI shared rollout, three ledger verifies, Test catalog, lifecycle, browser boundary and service-role ledger PASS; full transaction rollback and password cleanup PASS. Independent read-only counts remain 0 Push registrations, 0 deliveries, 0 AI entitlements/events and 1 retained Billing event.
- Restore access: authenticated Exoscale FanMind and exact running fanmind-restore-01 observed. The encrypted console is connected but requires a separate Linux login; no host/artifact/Storage acceptance is inferred.
- Limitations: no new SQL apply, price/provider change, actual payment, paid-tier activation, new build, database Restore or Storage target. Android real-device, AI private/product/Legal/Production and Meta/security external evidence remain open.
- Acceptance: COUNTERCHECKED for the bounded workflow correction and release only. The observed Staging rollback result is RECONCILIATION_REQUIRED for its unverified separate authorization under CTR-FM-AI-AUTH-20260910; no protected-gate acceptance is claimed. Overall gates remain partial and sales_ready=false.


## FM-EV-043
- Related: FM-CHATADMIN-002 / FM-GOV-GODMODE-001.
- Date: 2026-09-21.
- Target: protected FanMind Staging / Supabase project `vshyhvgcmrlagvfnvomc`; exact reviewed main `973e70f6d243984d95ec1420a79701faad04a39a`.
- Type: protected read-only target-bound schema verification.
- Reference: GitHub Actions run `35652258052`, job `106507223598`, workflow `FanMind ChatAdmin Staging Rollout`.
- Input: `mode=VERIFY`, `confirmation=verify-chat-admin-schema`, reviewed commit exactly equal to dispatched main.
- Result: workflow/job PASS; offline ChatAdmin migration contract PASS with SHA-256 `9dd3674a3848303cd707aa89ad4b808c5bd9a12bfe3ff4b367e2c99121ad1e7b`; target verifier returned `CHAT_ADMIN_SCHEMA_STATE=ABSENT`.
- Negative/safety evidence: APPLY skipped, pre-ACCEPT verify skipped, ACCEPT skipped, non-production writes disabled, no write acknowledgement, private database password file removed.
- Interpretation: the schema is absent on Staging. This proves observation only, not apply/accept/runtime/capability/Production acceptance.
- Downstream: FM-GOV-GODMODE-001 repository-only, then a distinct owner-gated APPLY request may be prepared.
- Freshness: mutable Staging observation; revalidate after target/schema binding changes or immediately before a later protected ChatAdmin Staging write.
## EV-CREATOR-FOUNDATION-TRANSITION-GENERATOR-PR1209
- Status: ACCEPTED; immutable repository source package, consumed.
- Evidence: PR #1209 exact head `176efc9bfaf84b75b72591abb6a4bcc453e4a58c`, source tree `bf2239fd01690be9b23c3a47f1b428759dc6179a`, verified merge `08fba825d1228d5b57ff0d145919b6bdb51d7504` at `2026-09-27T01:15:46Z`; all nine exact-head workflows passed, including FanMind CI `36284679968` and native PG17 job `108523066296`; independent exact-head review found no new blocking issue and zero review threads remain open. Artifact `10919937178`, archive SHA256 `4c23bc1f8ad4d0b2acae4090db8b775cc1e14926bb485c540629708f223a0035`, manifest SHA256 `c04f8d7a3ccdc2432a3d1576c6c9874674339b781a87debbfea5462139d4a722`. Receipt: `project-memory/receipts/creator-foundation-transition-generator-pr1209-source.json`.
- Boundary: repository source/CI acceptance only. No target observation/reference acceptance, SQL APPLY, deployment acceptance, runtime activation or aggregate Creator completion. Any target continuation is a distinct protected action requiring current authorization and exact target binding.

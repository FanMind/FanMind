
## FM-CR-RELEASED-PURCHASE-RETENTION-20270102 — Stripe IDs of released purchases end with the account
- Date: 2027-01-02
- Status: SOURCE_DRAFT_PERIODS_OPEN
- Source: events of a released purchase keep their Stripe IDs when the Workspace is deleted.
- Risk: R4 (billing data, privacy); source only.
- Scope: `20270102140000_released_purchase_retention.sql` remembers the Workspace of a released purchase, deletes its events with the Workspace and clears expired events without a Workspace, foreign-discount alerts and invoice numbers in the audit log. Periods are one settings row (90 and 365 days proposed).
- Boundary: not applied anywhere; no reviewed install path yet; the repurchase file is unchanged. The periods need the owner's decision and the tax adviser before sales start.
- Recovery: the rollback file, only while no purchase was released.

## FM-CR-DATA-EXPORT-SOCIAL-CONNECTIONS-20270101 — Own X, TikTok and Threads connections in the data export
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: the PDF data export omitted `social_provider_connections`; the existing metadata reader was never called.
- Risk: R3 (personal data export, service-role read).
- Scope: the private disclosure collector calls the existing reader for the authorized Workspace only; provider, account id, display name, status `connected`, connection and expiry time. No token or encrypted column is selected. A missing table is stated in the PDF; any other failure blocks the export.
- Follow-up after the permission and privacy review: plain-language section titles and missing-table notice; the connection expiry is labelled as access key expiry; the owner's own started sign-ins (`social_provider_oauth_attempts`: provider, creation, expiry, consumption) are disclosed by a separate reader with the same failure behaviour, never state hash or verifier.
- Boundary: no database, permission, grant, flag or `package.json` change; `socialConnectionDisclosure.ts` unchanged here (Threads support comes from PR 1708, merged first); no deployment.
- Recovery: revert the merge commit.

## FM-CR-DEPLOY-INSTAGRAM-LIMIT-GATE-20270101 — Deploy refuses a release without the Instagram workspace limit
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: PR #1723 limits Instagram on fanmind.ch to one Workspace. Reverting and deploying it while Instagram is on would open Instagram to every Workspace.
- Risk: R4 (deployment, Production).
- Scope: `deploy-isolated-release.sh` aborts before the switch when the runtime setting has Instagram on and the new release lacks the markers of `assertProductionInstagramLimit` in both enforcing files. Fixed codes `INSTAGRAM_LIMIT_GATE=instagram_limit_missing_in_release` / `instagram_limit_check_failed`; no setting value is printed. Instagram off or unset: unchanged. The automatic rollback never runs the check.
- Boundary: merged on its own so that it survives a revert of #1723. No setting, workflow, package, database or Staging change; no deployment.
- Known gaps: the workflow runs the script of the target commit, so a target from before this change is not checked; a manual switch of the release link is not checked; switching Instagram on is not covered here.
- Recovery: revert the merge commit (removes the check only).

## FM-CR-CONTACT-DELETE-ALL-ENTRIES-20261231 — "Delete contact and data" removes every linked entry of a fan
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: privacy finding of the acceptance on the Staging site: after deleting a merged fan the fan stayed listed and the data export still held the archived merge source.
- Risk: R4 (deletion, personal data).
- Scope: the action deletes all rows of the Workspace that stored links connect with the contact (archive line of a merge, channel-entry note), each with the unchanged RPC/legacy path and learning verification; the requested contact goes last; success only when all are gone; the confirmation names count and channels and the action refuses more than confirmed. New channel entries (create, edit, step-by-step merge) store the link in `internal_notes`. The Fans list opens the merge target instead of a channel entry.
- Boundary: equal names or handles are never a link. No database change, no data cleanup, no permission change, no deployment.
- Follow-up of the security review: a confirmed entry that is still stored but no longer linked stops the deletion; contacts are paged by id; success needs a second read; the confirmation lists the entries and marks other names; unconfirmed learning checks are repeated by the next attempt as long as the page address carries them; channel-entry lines are not sent to the AI provider; the contact page loads the list in parallel with a time limit.
- Second review: look-alikes are counted by same name or same handle (FanMind placeholder names are ignored); a switched-off channel entry follows the rest of its fan into a later merge when no channel entry is active and all merged ones share one target.
- Known gaps: entries created as further channel before this change (and by earlier step-by-step merges) carry no link; they are reported, not deleted. Links live in the editable note field; a durable column is only proposed. Archived rows whose merge target was deleted earlier stay until a separately approved cleanup.
- Recovery: revert the merge commit; deleted rows cannot be restored from source.

## FM-CR-UI-ACCEPTANCE-FINDINGS-20261231 — Plain wording and last contact after the surface check
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: findings of the surface acceptance on the Staging site.
- Risk: R2 (user interface and wording); no database, permission, send check, channel switch, legal or consent text change.
- Scope: connected Facebook and Instagram dialogs show account, last fetch with new messages and comment approval; developer wording removed; the instruction and the login note name the own click where it is enabled; "Letzter Kontakt" on the fan page is the newest stored message instead of the last change of the contact row; plain wording for the unconfirmed learning deletion; small usability items.
- Boundary: source only; no deployment or provider action.
- Recovery: revert the merge commit.

## FM-CR-CHATADMIN-USABILITY-20261105 — Fan scrolling, contextual curiosity and editable replies
- Source: Bernd confirmed natural interested follow-ups, requested editing one of three suggestions before use, and removal of the permanently reserved bottom status area.
- Scope/status: R2 repository-only implementation in PR #1424; exact final CI/browser acceptance pending. No runtime acceptance claimed.
- Behavior: Fan create/profile/knowledge form has independent desktop scroll; mobile page flow retained. Personal conversation may use a relevant interested question or grounded thought without question quotas, known-fact repetition or chasing unanswered questions. New/stored suggestions seed an editable draft; only the final copied/confirmed text enters the existing authorized, revision-bound persistence path. Drafts clear on discard/Fan/Character change. Status overlay is dismissible and reserves no lower row.
- Evidence: focused API/policy/layout/quality tests 180/180; local ESLint/truth/build passed before the final UI expansion. Actual-client Chromium scroll/edit/keyboard/retry/isolation coverage runs in required CI; local browser download failed. Initial PR CI exposed a missing full-page wrapper in the new scroll fixture and stale Source-of-Truth fingerprint; corrected with the actual page container and this reviewed documentation/decision update. Existing checks were not weakened.
- Contracts/consumers: FM-CONTRACT-CHATADMIN-AI-001 / FM-IGATE-CHATADMIN-AI-001; ChatAdmin UI and shared reply guidance (CRM/Creator/Copilot/Mobile consumers) retain schema, rate/quality/price, context-isolation and manual-send contracts. No new provider calls, model configuration, stored persona, schema, storage, secrets, billing, deployment or target changes.
- Recovery: revert the bounded source change. Issue #1219 live acceptance remains separate/open.
- Follow-up requested: private Character media inventory with image analysis/search and grounded existing-vs-custom availability. Separate controlled storage/provider scope; only configured/approved prices and delivery windows may support custom-order promises. No media uploaded/analyzed or storage/provider activated by this PR.

## FM-CR-PURCHASE-STAGE-INSTALL-20270102 — Production install path for the purchase stage
- Date: 2027-01-02. Status: IN_REVIEW. Risk R4.
- Scope: a manual, owner-only workflow installs `ai_capacity_sandbox_customer_chain.sql` on top of the exact credit tables, empty and with every switch off. Besides the existing checks it needs a restore drill and a green read-only Staging proof of two paid test purchases (99 and 49.90 EUR) for the same package, both from the last 30 days.
- Scope, continued: the proof also reads the payments at Stripe and refuses refunded or disputed ones. `ai_capacity_sandbox_customer_chain_rollback.sql` removes the unused stage and stops once it is in use. `verify` names a missing credit stage.
- Open: the release control still expects this stage to be absent in Production; the repurchase file and the retention file have no install path yet.
- Boundary: repository only; neither workflow has run, no Staging or Production apply, sales stay locked.

## FM-CR-CARD-PAYMENT-RULE-20270102 — Allow card payments before the first purchase
- Date: 2027-01-02. Status: IN_REVIEW. Risk R4.
- Finding: Production accepts only none, manual_invoice and sepa_direct_debit in `workspaces.payment_collection_method`; the purchase stage stores card, so the first purchase would fail. Staging already accepts card.
- Scope: `20270102130000_workspace_card_payment_method.sql` widens this one rule inside the reviewed Production install path for the credit tables. Its check accepts only the two known rules before and only the widened one after the install. The purchase chain test now carries the value rules Production has.
- Boundary: repository only; no Staging or Production apply, no row changes, sales stay locked.

## FM-CR-BACKUP-CONTRACT-CAPACITY-20270102 — Backup contract for billing ledger, AI credit and purchase
- Date: 2027-01-02. Status: IN_REVIEW. Risk R4.
- Finding: the Stripe billing ledger and the capacity SQL add 20 public SECURITY DEFINER functions the backup contract did not know; after an apply every database backup would have stopped.
- Scope: the contract accepts these functions and the two of the repurchase file only as nothing or as complete stages in install order (ledger, credit, checkout contract, purchase, repurchase), each function exactly as reviewed. The restore receipts take the accepted function counts from the contract module instead of their own copies. `20270102120000_capacity_repurchase.sql` and its rollback are added as unapplied files; the code that uses them follows separately.
- Scope, continued: from the purchase stage the contract also requires the trigger `guard_capacity_sandbox_billing`, from the repurchase stage `settle_released_capacity_event`, each enabled and exactly as reviewed. The repurchase file settles late Stripe events of a released purchase inside the database and releases only after the recorded end of exactly that subscription and without another lock. A rejection logs the affected part. Receipt verifier and restore script take their accepted counts from the contract module.
- Order: the normal deployment installs this module and restarts the backup worker; then one backup, then the SQL with its own approval, then a second backup.
- Boundary: repository only; no Staging or Production apply, installation or deployment.

## FM-CR-BACKUP-CONTRACT-MEMBER-20270102 — Backup contract for the member data boundary
- Date: 2027-01-02. Status: IN_REVIEW. Risk R4.
- Scope: the backup/restore authorization contract accepts `get_current_workspace_member_safe_dashboard()` from 20260816120000 absent or exactly as reviewed. The restricted function count does not change.
- Order: after the normal deployment of this module run one backup, then apply 20260816120000, then run a second backup. The SQL itself needs its own approval.
- Blocked in Production: `workspace_analysis_settings` is missing there, and the migration that creates it (20260803120000) adds `create_default_workspace_analysis_settings()`, which the contract does not know yet.
- Boundary: repository only; no Staging or Production apply, installation or deployment.

## FM-CR-BACKUP-CONTRACT-WORKSPACE-20261231 — Backup contract for the pending production SQL
- Date: 2026-12-31. Status: IN_REVIEW. Risk R4.
- Scope: the backup/restore authorization contract accepts the exact WhatsApp, account-deletion and account-workspace function sets (complete or absent only); read-only precheck, postcheck and rollback for 20261228220000.
- Boundary: repository only; no Staging or Production query, apply or deployment.

## FM-CR-MISSING-QUEUE-POSTGREST12-20261231 — Contact deletion and export with PostgREST 12
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R3 (contact deletion and data export); no data, schema or permission change.
- Scope: PostgREST 12 answers a missing table with `42P01`, PostgREST 13 with `PGRST205`. Contact deletion (absent Meta catch-up queue) and the optional datasets of the data export accept `42P01` only with HTTP 404 and only when the message names exactly the requested table. Other errors still abort. Regression tests added.
- Boundary: source only; no SQL, backup contract change, deployment or database query. The Production PostgREST version is not known.
- Recovery: revert the merge commit.

## FM-CR-034 — Harden the merged ChatAdmin fan postflight
- Date: 2026-09-27
- Status: IN_PROGRESS
- Related task: FM-CHATADMIN-003 / issue #1219.
- Source: owner requested complete merge-readiness/security review; PR #1221 merged before its unresolved inline contract findings were reconciled.
- Scope: repository-only read-only verification hardening for parent ChatAdmin authority and the controlled fan SQL catalog contract (RLS, grants, policies, indexes, constraints, triggers, RPC identities/source and idempotent boundaries).
- Acceptance: exact-head required CI and PostgreSQL 17 contract execution pass; exact review threads/findings reconciled; no staging/production mutation.
- Boundary: staging APPLY, runtime activation, fan/provider/customer mutation, production schema/data mutation and auto-send remain outside scope.

## FM-CR-033 — Finish Meta initial import and Creator Staging
- Bounded source/schema/JWT/revision/PDF package ACCEPTED by #1105-#1108 / 34629009649; full Creator/Social remains open for actual deployed flag, enabled UI, full deletion, real quality/learning and provider acceptance. See FM-EV-CREATOR-FOUNDATION-20260911 and its mutable freshness entry.
- CI follow-through includes the compatible Expo SDK57 patch alignment required by the current Mobile gate and the Creator approval/ACL review corrections before Staging Apply; no Android/store feature activation.
- Task: FM-CREATOR-001 / FM-SOC3-001; Risk R4.
- Source: owner says to finish all listed Social/Creator steps after the verified status report.
- Scope: automatic first import for verified Meta messaging connections; controlled existing Creator Staging rollout and one-text-style conformance. Central provider resources and real consent are checked separately.
- Preserve: #1099–#1104 completed source, empty Social Staging foundation, original send/processing/tenant rules, deferred paid activation and Android-after-Creator/Social order.

## FM-CR-032 — Complete the connection return and initial-read journey
- Date: 2026-09-11
- Status: IN_PROGRESS
- Task: FM-SOC7-001 / FM-DEC-018
- Scope: provider-hosted sign-in explanation, return to the selected channel, one atomic initial X preview and controlled isolated-Staging schema Verify/Apply/Postflight. Reuse the existing account boundaries; preserve the separate Creator rollout draft.
- Acceptance: browser return/first-load proof, duplicate/foreign/missing-consent rejection, real PG17 atomicity and controlled schema checks, current PR security/CI. Source work does not establish actual provider access or a clean Production-operations gate.

## FM-CR-031 — Resume TikTok and X/Twitter integration
- Date: 2026-09-11
- Status: IN_PROGRESS
- Source: Bernd: TikTok and X/Twitter should also be connected now; continue working.
- Decision: FM-DEC-017, retaining FM-DEC-016.
- Task: FM-SOC7-001
- Scope: official account connection and supported read capability, isolated by own Creator account. No scraping, auto-send, account style selector or manager expansion.
- Acceptance: concrete code/CI and honest capability UI; external activation remains separately evidenced.

# FanMind Change Requests

## FM-CR-030
- Date: 2026-09-11
- Status: ACCEPTED
- Related task/decision: FM-CREATOR-001 / FM-DEC-016.
- Source: owner clarification: normal user = Creator; one writing style per account; a manager may supervise several separate users/Creators and channels. No generated sound or real voices.
- Classification: R1 documentation/account-semantics clarification for the existing Creator workstream.
- Scope: canonical terminology and single-style contract, same-style reply variants and future manager context. Retain the open legacy prompt/UI and actual Staging acceptance checks. No code, SQL, permission, provider, billing or mobile change.
- Acceptance: current source/cardinality comparison, synchronized readers and existing documentation/truth/memory controls. No runtime capability is accepted through this change.

## FM-CR-029
- Date: 2026-09-10
- Classification: explicit owner reprioritization and bounded Creator/Social implementation.
- Related tasks: FM-CREATOR-001 / FM-SOC3-001 / FM-SOC7-001.
- Decision: FM-DEC-015 resumes Creator and selected Social/handoff development before Android. Implement the data model before wiring the existing reply engine; keep all actual external acceptance visible.
- Risk: R4 (database boundaries and reviewed source publication).
- Expected scope: one Creator per independent account/Workspace (owner follow-up), structured profile and scoped context, manual Social workflow, tests and canonical roadmap/memory. Existing workspace_id is the fan/conversation boundary; do not build multi-Creator tenancy or later Team/roles/approval/multi-workspace features. Controlled SQL is prepared and verified before target-bound rollout.

## FM-CR-028
- Date: 2026-09-10
- Status: ACCEPTED
- Related task: FM-BILL-003
- Source: repeated explicit owner request to continue and activate all three approved paid plans.
- Scope: paid-registration/Workspace/contract/Billing implementation and validated controlled rollout; retain catalog prices and successful prior acceptance.
- Initial finding: setup/API submit only an acceptance boolean, so a stale form cannot prove which revision the customer saw. Bind the exact submitted revision before creating trusted provisioning metadata or any Workspace.
- Boundary: deployment does not imply tax/legal/customer consent or automatically execute SQL/Stripe mutations.

## FM-CR-027
- Date: 2026-09-10
- Status: ACCEPTED
- Related task: FM-BILL-002
- Source: owner explicitly requests EUR 990 setup + EUR 312/month, EUR 0 setup + EUR 312/month, EUR 0 setup + EUR 1/day and full publication.
- Decision: Daily becomes the third permanent public offer. This supersedes the former catalog-only/timed-beta product restriction; retain existing Flex/12-month terms and Daily daily cancellation/no referral unless separately changed.
- Boundary: reuse existing engine/Prices; price/publication approval is not evidence of tax registration, verified email receipt, Meta review or actual Storage restore. Protected readiness and customer consent remain necessary.

## FM-CR-026
- Date: 2026-09-10
- Source: owner requests registration completion and immediate publication.
- Related task: FM-REG-002
- Classification: R4 Web Auth flow/publication; no commercial or provider activation.
- Existing work checked: FM-REG-001, current /register, custom Supabase client, /workspace/setup and protected terms/Checkout policy on main 52b2b888.
- Decision: permit a non-commercial login account and verified-email continuation independently from paid Workspace provisioning. Keep fresh authenticated consent and all existing terms/Tax/billing checks at activation. No previous consent or external approval is invented.

## FM-CR-025
- Follow-up: owner reports the approved addition missing on the live roadmap and asks for retained open points. Complete this same PR through corrected DE/EN rendering, current-main reconciliation, green CI/review and normal Web publication. Reconcile only documented Staging/build facts; preserve all unresolved acceptance. This supersedes the initial preparation-only publication boundary, without authorizing Creator implementation or unrelated protected operations.
- Date: 2026-09-10
- Status: ACCEPTED
- Source: owner explicitly places the reviewed Creator Intelligence & Sales Assistance proposal in Phase 7 after Sales Handoff and before Phase 8.
- Classification: roadmap/scheduling decision only; implementation remains deferred until FM-SALES-001 is accepted.
- Existing work checked: main 7004c9ea, FM-SOC7-001, FM-SALES-001, FM-DEC-011 and the Creator architecture review; FM-CR-023/024 are already used by open PR #1089.
- Decision: Phase 7a = required Social channels; then technical Sales Handoff; Phase 7b = Creator Intelligence. Further Phase 8 work follows Phase 7b. The historical disabled Website-AI foundation remains started.
- Related tasks: FM-ROADMAP-001 (this recording), FM-CREATOR-001 (future implementation).
- Boundary: no new pre-sales requirement, pricing change, additional database, provider activation, feature implementation or Production release.

## FM-CR-024
- Date: 2026-09-10
- Status: ACCEPTED
- Related task: FM-SEC-002
- Risk: R3
- Source: current PR #1089 dependency audit failure blocks the requested normal release.
- Decision: bounded security patch updates for Next.js, Sharp and affected browser/YAML/XML tooling, including lockfiles and existing version-contract tests. Keep zero root vulnerabilities and the unchanged Mobile exception limits/expiry; no bypass or broader feature upgrade.

## FM-CR-023
- Date: 2026-09-10
- Status: ACCEPTED
- Source: owner continuation toward Social implementation and real registrations; observed existing Web recovery defects.
- Classification: bounded authentication correction, Risk R3.
- Related task: FM-REG-001
- Decision: preserve the current FanMind environment in password-reset redirects and validate/scrub existing implicit recovery callbacks. Keep registration, payment terms, provider configuration and Ubuntu recovery permissions unchanged.

Capture new ideas before changing active scope. Classify each as ACCEPTED, DEFERRED, REJECTED, DUPLICATE or merged into an existing task.

## FM-CR-001
- Date: 2026-08-19
- Status: ACCEPTED
- Source: owner
- Idea: Introduce a durable project-memory, duplicate-check and change-intake mechanism for ongoing development.
- Classification: New governance capability.
- Affected areas: repository governance, PR workflow, engineering execution.
- Related task: FM-MEM-001
- Decision: Implement Project Memory Protocol v1 across active FanMind/WellFit repositories.

## FM-CR-002
- Date: 2026-08-29
- Status: ACCEPTED
- Source: owner
- Idea: The authenticated demo account must show the already stored sample messages for all demo contacts directly in the Mobile contact detail.
- Classification: Bounded Mobile product correction and replacement Android preview build.
- Affected areas: `apps/mobile` contact detail/data access, Mobile documentation, regression tests and signed Android preview evidence.
- Existing task/decision checked: FM-MOB-001, FM-DEC-003, FM-DEP-002, ASM-FM-005 and FM-LOOP-003.
- Dependencies: Existing RLS-protected `conversation_messages` rows, current Mobile Supabase binding, exact-head repository checks and a new exact-commit Android internal build.
- Decision: Track the implementation and replacement build as FM-MOB-002 without reopening or replacing the native Mobile foundation.
- Related task: FM-MOB-002

## FM-CR-003
- Date: 2026-08-29
- Status: ACCEPTED
- Source: owner
- Idea: Mobile must let every fan switch among all stored message platforms, use the account start screen as a dashboard containing only fans with unseen inbound messages, remove the owner's explicitly rejected placeholder logo symbol, and let an owner create a manual Follow-up directly on a fan from the phone.
- Classification: Bounded Mobile core-demo workflow correction and replacement Android preview build.
- Affected areas: Mobile dashboard, contact detail, authenticated Supabase reads/seen update, Follow-up form, policy tests, Mobile documentation and signed Android preview evidence.
- Existing task/decision checked: FM-MOB-001/002, FM-DEC-003, FM-DEP-002, FM-LOOP-003, existing web `seen_at` semantics and owner-only Mobile mutation boundary.
- Dependencies: current RLS-protected `conversation_messages`/`contacts`/`followups` contracts, exact-head CI and one new exact-commit Android preview.
- Decision: implement together as FM-MOB-003 because the three changes form one phone demo loop: unseen fan -> channel-specific history -> manual Follow-up.
- Related task: FM-MOB-003

## FM-CR-004
- Date: 2026-08-29
- Status: ACCEPTED
- Source: owner
- Idea: Move `iOS-TestFlight` out of Phase 6 and into Phase 8.
- Classification: Roadmap and current-finishline scope reclassification; no runtime or provider mutation.
- Affected areas: canonical roadmap, Mobile finishline/dependencies, external acceptance wording and central reader/tests.
- Existing task/decision checked: FM-MOB-001, FM-DEP-002, FM-LOOP-003, EXT-MOBILE-IOS, `FINISHLINE_STATE.json`, `FANMIND_FINISHLINE.md` and the current Phase-8 boundary.
- Dependencies: Phase 8 must remain not started during the current finishline; existing iOS code/build foundations remain untouched.
- Decision: Phase 6 no longer requires iOS/TestFlight acceptance. `iOS-TestFlight` becomes a Phase-8 roadmap item and is not a blocker for the current through-Phase-7 finishline. This reclassification does not start Phase 8 and does not remove native iOS support or CI/build foundations.
- Related task: FM-MOB-001

## FM-CR-005
- Date: 2026-08-29
- Status: ACCEPTED
- Source: owner
- Idea: Refine the Mobile fan detail into three consistent sections for every fan, keep the identifier on one line, expose safe fan analysis under contact knowledge, make Follow-ups navigate back to their fan, show today's Follow-ups on Start and replace the cropped startup asset with `FM` above `FanMind`.
- Classification: Bounded Mobile usability correction and replacement Android preview build.
- Affected areas: Mobile contact detail/dashboard/follow-up navigation, authenticated AI route, RLS data reads, native splash branding, documentation and tests.
- Existing task/decision checked: FM-MOB-001/002/003, FM-CR-004, existing Web fan-analysis action, RLS-protected `fan_analysis_reports`/`followups`, no-auto-send and owner-only mutation boundaries.
- Dependencies: exact-head CI, existing Mobile Bearer session, server-side analysis capability/retention gates, one merged-commit Android preview and owner device confirmation.
- Decision: implement as FM-MOB-004 without schema, demo-row, provider,
  Production or automatic-send changes. PR review tightened the decision:
  stored analysis is provenance-bound and generation remains visibly in
  preparation without an active Mobile control until the separate Production
  capability/privacy contract is truly activated and verified.
- Related task: FM-MOB-004

## FM-CR-006
- Date: 2026-08-30
- Status: ACCEPTED
- Source: owner
- Idea: Finish the accepted Android app, bind its release build to FanMind Production and bring it through Google Play.
- Classification: Android Production/Store continuation of the existing Mobile release task; no iOS Phase-8 start and no automatic public release.
- Affected areas: Mobile version, Production EAS/AAB control, Supabase Auth redirect acceptance, Android private device runbook, Google Play listing/data-safety/testing/submission evidence and Project Memory.
- Existing task/decision checked: FM-MOB-001, FM-MOB-003/004 acceptance, FM-DEC-009, EXT-MOBILE-REDIRECT, EXT-MOBILE-ANDROID and EXT-MOBILE-PUSH-STORE.
- Dependencies: exact reviewed `main`, verified `mobile-production`/EAS/FanMind targets, existing frozen Android signing credentials, complete private Android acceptance, live Supabase recovery redirect, Google developer identity/phone verification, Play app record and applicable test-program eligibility.
- Decision: Resume FM-MOB-001 at Risk R3. Prepare a separate main-only Production Android AAB workflow with Submit/Update disabled, then perform external Supabase/device/Play controls separately. Publishing remains an action-time-confirmed external step and cannot be claimed while Google account review blocks app creation.
- Related task: FM-MOB-001

## FM-CR-007
- Date: 2026-08-30
- Status: ACCEPTED
- Source: owner
- Idea: Continue the blocked Store work now, prepare the iPhone App Store in parallel without an available iPhone, and defer the complete Android device acceptance until FanMind can be downloaded from Google Play.
- Classification: Repository-only dual-store preparation and Android acceptance-sequence correction; no new Mobile binary or portal submission.
- Affected areas: public Support route, Google Play graphics, Apple/Google metadata and review/tester handoffs, Mobile Store checks, canonical readers and Project Memory.
- Existing task/decision checked: FM-MOB-001, FM-CR-006, FM-DEC-009, EXT-MOBILE-ANDROID, EXT-MOBILE-IOS and EXT-MOBILE-PUSH-STORE.
- Dependencies: unchanged verified Android `1.0.0` AAB, pending Google account review, later Play test-track download, Apple Developer/App Store Connect and later signed iOS/TestFlight/device evidence.
- Decision: Prepare both Store packages now. Android full 19-check acceptance and final screenshots begin only after installation from the Play test track. Apple metadata/support/review/screenshot planning is allowed now, but iOS signing, build, TestFlight and device acceptance remain Phase 8 and unverified.
- Related task: FM-MOB-001

## FM-CR-008
- Date: 2026-08-30
- Status: ACCEPTED
- Source: owner
- Idea: Continue autonomously with safe work while Google Play approval is pending and ensure the known project state is fully incorporated rather than leaving stale trackers that trigger duplicate work.
- Classification: Repository/issue governance reconciliation; no product runtime, provider, database, payment, signing or release mutation.
- Affected areas: Project Memory issue reconciliation, quality controls, #642/#643/#644 and bounded current-status wording in #874.
- Existing task/decision checked: FM-STG-001, FM-LOOP-011, FM-AI-001, #642/#643/#644/#874, STAGING_ACCEPTED and the current Mobile/Restore/AI owner-deferred boundaries.
- Dependencies: exact immutable Staging evidence and successful exact-head repository review before external issue metadata is changed.
- Decision: keep genuine #642/#643 gates open, supersede only the historical #644 umbrella, and make the mapping machine-checkable so later work cannot mistake stale checkboxes for missing implementation.
- Related task: FM-MEM-009

## FM-CR-009
- Date: 2026-08-30
- Status: ACCEPTED
- Source: owner
- Idea: Continue autonomously with the next safe FanMind completion work while Google Play approval remains pending.
- Classification: Bounded repository-only Stripe runtime conformance correction; no provider, price, webhook-endpoint, database, payment, refund, tax-registration or tier-activation mutation.
- Affected areas: server-side Stripe client construction, outbound API-version pin, Checkout dynamic payment-method contract, request integration identifier, billing/referral Stripe calls, focused regression tests and AI/Billing Project Memory.
- Existing task/decision checked: FM-AI-001, FM-LOOP-004, FM-AI-OWNER-001/002, FM-EV-022 and the accepted 2026-08-26 AI/Billing read-only reconciliation.
- Dependencies: exact reviewed main, Stripe SDK/API contract, fail-closed tax readiness, existing disabled Plus/Ultra/runtime gates, and later owner/protected action for any provider-side webhook-version migration or transactional acceptance.
- Decision: complete only the explicitly listed code conformance review. Keep eligible Checkout payment methods Dashboard-managed, pin outbound SDK requests independently from the verified older inbound Staging webhook endpoint, and leave all provider/runtime activation work blocked.
- Related task: FM-AI-001

## FM-CR-010
- Date: 2026-08-30
- Status: ACCEPTED
- Source: owner
- Idea: Continue autonomously with all safe App-Store preparation that can be completed while Google Play account approval remains pending.
- Classification: Repository-only App Store Connect field reconciliation and fail-closed release worksheet; no Mobile binary, signing, portal or provider mutation.
- Affected areas: Apple portal handoff, Mobile Store readiness validator, regression tests, canonical Mobile readers and Project Memory.
- Existing task/decision checked: FM-MOB-001, FM-CR-006/007, FM-DEC-010, EXT-MOBILE-ANDROID, EXT-MOBILE-IOS, EXT-MOBILE-PUSH-STORE and the existing verified Android `1.0.0` AAB.
- Dependencies: unchanged Mobile identity and prepared metadata, current Apple App Store Connect field requirements, later owner/legal/account decisions and Phase-8 signed-build/device evidence.
- Decision: Add one machine-checked 33-field App Store Connect worksheet that separates thirteen repository-ready values, twelve owner/legal/account decisions and eight Phase-8 binary/device controls. Keep all unresolved values explicit; do not start iOS signing/build/TestFlight, create a portal record or rebuild Android.
- Related task: FM-MOB-001

## FM-CR-011
- Date: 2026-08-31
- Closed: 2026-09-01
- Status: ACCEPTED
- Source: owner
- Idea: During the Google Play approval wait, make Production/Staging/test-data separation machine-checkable and prepare privacy-minimal incoming-message push plus at most one delayed reminder.
- Classification: Bounded repository-only Mobile Push/data-boundary hardening; no provider, database, Production, Store or build mutation.
- Affected areas: message-push policy, native notification routing/seen semantics, data-environment guard, Mobile/root product readers, tests and Project Memory.
- Existing task/decision checked: FM-MOB-001/003/004, FM-DEC-009/010, FM-DEP-002, FM-LOOP-003, existing dormant Follow-up Push foundation and external Push/Store acceptance boundaries.
- Dependencies: exact reviewed repository state, fail-closed CI/review, later separate Push Staging/Delivery-Ledger/provider/device gates for real delivery.
- Decision: Accepted for repository scope through PR #1050 final head `09ec3c8a73d57f7a0f0552e6ba89440b27e89ec7`, squash merge `953fcc56de0d02d5c2c5d41468226ba051624b53`, eight green exact-head workflows, completed Codex review and zero unresolved threads. Real provider delivery, Delivery-Ledger apply, Production push, Google Play/build/device acceptance remain open under FM-MOB-001/external acceptance.
- Related task: FM-MOB-005

## Intake template

```text

## FM-CR-XXX
- Date: YYYY-MM-DD
- Status: NEW
- Source: owner/team/agent
- Idea:
- Classification:
- Affected areas:
- Existing task/decision checked:
- Dependencies:
- Decision:
- Related task:
```

## FM-CR-012
- Date: 2026-09-03
- Status: ACCEPTED
- Source: owner
- Idea: Assign the already-started embeddable Website AI assistant to Phase 8. Users receive an embed code; visitor conversations are visible in FanMind; when AI cannot continue reliably it hands the conversation to the FanMind user; a visitor who explicitly provides an email address can receive the user's later reply.
- Classification: Roadmap correction and product-scope clarification. Existing disabled Website Chat security, session, widget and ingestion work counts as started foundation; this decision does not authorize Production activation, provider sending or personal-data collection without consent/legal acceptance.
- Affected areas: canonical roadmap, Website Chat foundation, public project summary and roadmap invariants.
- Decision: Phase 8 now explicitly includes the Website AI assistant. Foundation is `partial`; AI dialogue, escalation, full conversation UX, email capture/verification and reply delivery remain open.

## FM-CR-013
- Date: 2026-09-03
- Status: ACCEPTED
- Source: owner
- Idea: Continue autonomously with the next safe Mobile completion block after the closed Play Alpha publication.
- Classification: Repository-only atomic Mobile Push Delivery-Ledger foundation. No database apply, provider send, route, timer, worker, Production activation or Android build.
- Affected areas: controlled Supabase SQL, server-only ledger adapter, checksum control, rollback-only Staging acceptance preparation, Mobile Push documentation/tests and Project Memory.
- Existing task/decision checked: FM-MOB-001, closed FM-MOB-005, FM-CR-011, EXT-MOBILE-PUSH-STORE and the published Android `1.0.0` Alpha baseline.
- Dependencies: exact reviewed `main`, existing service-role-only registration schema, transactionally revalidated target binding, fail-closed tests and later separate protected Staging apply/acceptance.
- Decision: Implement as FM-MOB-006 at R3 while keeping all external mutation and provider/device acceptance open.
- Related task: FM-MOB-006

## FM-CR-014
- Date: 2026-09-04
- Status: ACCEPTED
- Source: owner
- Idea: Continue Phase 8 autonomously toward the Website AI assistant handoff: keep complete visitor conversations visible in FanMind, let a visitor explicitly leave an email address, and raise a manual human handoff when automation cannot continue.
- Classification: Repository-only, dormant Website Chat handoff and processing-boundary preparation. No database apply, installation activation, AI/provider request or outbound email.
- Affected areas: Website Chat policy, public API/widget contract, controlled Supabase SQL, CRM inbox linkage, retention/runbook documentation and tests.
- Existing task/decision checked: FM-CR-012, the disabled Website Chat session/message foundation, canonical Workspace processing policy and the existing RLS-protected contact/conversation timeline.
- Dependencies: exact reviewed `main`, active Workspace processing entitlement, separately approved controlled Staging apply/acceptance, legal/privacy acceptance and a later separately gated email transport.
- Decision: Implement as FM-WEB-001 at R3. The repository may prepare one explicit consent-bound handoff per visitor session and mark the linked CRM conversation urgent, but must remain fail-closed and must not send email or invoke AI.
- Related task: FM-WEB-001

## FM-CR-015
- Date: 2026-09-04
- Status: ACCEPTED
- Source: owner continuation authorization
- Idea: Continue the Website Chat Phase-8 handoff work autonomously toward the Gerhard handoff without activating the feature or changing external state.
- Classification: Repository-only protected Staging control preparation for the existing checksum-pinned Website Chat handoff SQL.
- Affected areas: exact-main Staging policy, schema/apply runner, rollback-only synthetic acceptance, manual GitHub workflows, tests, runbook and Project Memory.
- Existing task/decision checked: FM-CR-012/FM-CR-014, FM-WEB-001 and the unapplied controlled Website Chat handoff SQL.
- Dependencies: exact reviewed `main`, dedicated isolated-Staging Supabase/DB bindings, protected Staging environment, separate confirmations for read-only verify, apply and rollback-only acceptance.
- Decision: Implement as FM-WEB-002 at R3. Repository publication is authorized; no workflow dispatch, database apply, Production mutation, installation activation, AI/provider request, outbound email or real visitor data is authorized.
- Related task: FM-WEB-002

## FM-CR-016
- Date: 2026-09-04
- Status: ACCEPTED
- Source: owner continuation authorization
- Idea: Continue autonomously with the next safe Phase-8 Website Chat prerequisite after publishing the protected handoff controls.
- Classification: Repository-only, dormant and bounded retention contract for technical Website Chat session/evidence rows. No database apply, timer, Production mutation, CRM deletion, AI/provider request or outbound email.
- Affected areas: controlled Supabase SQL, checksum/offline verification, Website Chat tests, retention runbook and Project Memory.
- Existing task/decision checked: FM-CR-012/FM-CR-014/FM-CR-015, FM-WEB-001/FM-WEB-002, existing session/message/handoff foreign-key lifecycle and the requirement to preserve the CRM conversation history.
- Dependencies: exact reviewed `main`, applied Website Chat handoff schema, later separately protected Staging verify/apply/rollback-only acceptance and legal/privacy acceptance before any operational schedule.
- Decision: Implement as FM-WEB-003 at R3. Deletion may target only expired/revoked technical sessions after any Handoff evidence also expires; contacts, Conversations and messages remain outside the deletion boundary.
- Related task: FM-WEB-003

## FM-CR-017
- Date: 2026-09-04
- Status: ACCEPTED
- Source: owner continuation authorization
- Idea: Continue autonomously with the next safe Website Chat prerequisite toward handoff readiness after the bounded retention contract passed exact-main checks.
- Classification: Repository-only protected Staging controls for the checksum-pinned Website Chat retention SQL. No workflow dispatch, database apply, schedule, Production mutation, installation activation, AI/provider request, outbound email or real visitor data.
- Affected areas: retention SQL workspace scope, exact-main Staging policy, schema/apply runner, rollback-only synthetic acceptance, manual workflows, tests, runbook and Project Memory.
- Existing task/decision checked: FM-CR-012/FM-CR-014/FM-CR-015/FM-CR-016 and FM-WEB-001/FM-WEB-002/FM-WEB-003.
- Dependencies: exact reviewed `main`, isolated Staging bindings, marked synthetic Workspace, applied handoff schema, protected Staging environment and independent confirmations for verify, apply and acceptance.
- Decision: Implement as FM-WEB-004 at R3. Repository publication is authorized; every workflow dispatch and database action remains separately authorized. Acceptance must be Workspace-scoped, rollback-only, browser-denied and preserve CRM history.
- Related task: FM-WEB-004

## FM-CR-022
- Date: 2026-09-06
- Closed: 2026-09-07
- Status: ACCEPTED
- Source: owner-resumed `FM-AI-001` finishline work
- Idea: Reconcile Project Memory after the exact isolated-Staging deploy `34058028839` and rollback-only canonical Billing acceptance `34058118450` / job `101553652111` succeeded on `62e6a11858e85996af03f6740819b0fc6194b4a4`.
- Classification: R4 evidence/reconciliation closeout only; no new runtime, provider, database, payment or paid-tier activation.
- Affected areas: canonical AI/Billing and Mobile restart readers, evidence/freshness register, next-action bookkeeping and do-not-repeat boundaries.
- Existing task/decision checked: FM-AI-001, FM-CR-020, `LOCK-FINISHLINE-RESUME-20260906`, FM-EV-035, AI-tier acceptance `34039968946`, general Billing Apply/capture/unfreeze and canonical Billing acceptance.
- Dependencies: exact immutable workflow/run evidence, independent read-only counterchecks, complete rollback/cleanup evidence and exact-head CI/review before merge.
- Decision: Accept only the bounded documentation/evidence closeout. Preserve `FM-AI-001=PARTIAL`, `ai_billing=PARTIAL`, `sales_ready=false`, disabled canonical Production projection and disabled Plus/Ultra. Product/private/provider/Legal/Tax/Production gates, Mobile real-device/Play and Restore remain open under their existing controls.
- Related task: FM-AI-001

## FM-CR-034 — expose safe Production audit failure evidence
- Final receipt: #1110 comment 5640486486 closes this bounded Production-confirmed diagnostic package; the overall Operations and reboot gates remain open.
- Date: 2026-09-11; Status: PRODUCTION_CONFIRMED; Task FM-OPS-001; Risk R4.
- Source: Bernd requests continuing the open reboot/Creator/Restore work after the verified status report.
- Scope: preserve the failed probe and exit code through the private-output workflow, report validated runtime/host measurements, keep every existing Operations acceptance rule. No backup redesign, repeated database restore, SQL, runtime activation or OS reboot.
- Acceptance: executable failure/redaction/gate tests, reviewed exact-head CI and an installed current-release audit diagnostic. Whole Operations acceptance remains separate until the real fault and reboot evidence are closed.

## FM-CR-035 — accept the approved hardened trigger in backup capture
- Final superseding receipt: https://github.com/FanMind/FanMind/pull/1111#issuecomment-5644711203 confirms reviewed #1111 on c2342d66ff0fa9f9656360f326cc9ec60f1aaa80, scheduled database backup at 2026-09-12T00:31:01.985Z (validated and encrypted offsite), and full installed audit 34648286758 / 103525002411 PASS at 08:20:31 UTC. This bounded package and lock are closed; earlier pending fields below are historical. No extra backup or database Restore is required.
- Date: 2026-09-11
- Status: PRODUCTION_CONFIRMED
- Task: FM-OPS-001
- Risk: R4
- Source: continue the owner's requested Operations completion using the newly proven blocker.
- Observation: Production catalog at 20:50:08 UTC has the 13 public SECURITY DEFINER functions and the retained trigger is now browser-denied with the approved fixed search path. The backup source snapshot still requires that exact trigger to be browser-executable, so the hardened state is deterministically rejected. No historical job stack is available; this is a proven current blocker, not a claim that no other failure exists.
- Scope: support the precise approved hardened state while preserving the historical legacy tuple and immutable Restore receipt schema/fingerprints; current source/PG17/security proof, reviewed publication, one controlled fresh database-backup proof. No rights change, database restore or weakening of the overall audit.

## FM-CR-036 — Production boot-readiness and controlled reboot
- Date: 2026-09-12
- Status: IN_PROGRESS
- Task: FM-OPS-001
- Risk: R4
- Source: Bernd explicitly requested controlled Ubuntu reboot and pre/post documentation; latest continuation resumes that accepted request after the completed backup blocker.
- Scope: read-only installed boot-readiness collector/verifier and normal reviewed publication; then exact-target controlled reboot only after concrete start/recovery facts, with pre/post evidence. No generic remote command, migration, backup or restore repetition.
- Acceptance: negative/redaction tests, current-head CI/security/review, installed target-bound readout and changed host boot ID plus exact release/nginx/PM2/process Node/eight health postchecks. Source-only proof cannot accept a reboot.
# FM-CR-037 — manual Daily beta admission
- Status: IN_PROGRESS
- Decision: implement FM-DEC-019 as a server-owned, Platform-Admin-controlled manual Daily beta without countdown. Disabled means no public visibility or new admission/checkout; existing Daily subscriptions continue unchanged.
- Scope: source, readers and tests only in this change. No Production database migration, payment, Price creation, account mutation or unrelated product work.

## FM-CR-038 — Daily PR merge and review closeout
- Date: 2026-09-15
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Task: FM-CR-037
- Risk: R4
- Scope: merge current `main` into the existing Daily branch; close the open-session, lock-ownership, workflow-validation, CI-ownership and Admin-explanation findings. No Production apply, activation, payment or account deletion.
- Acceptance: current-main ancestry, focused Daily/security/workflow regression tests, Product Truth, lint, TypeScript and production build; GitHub Current-Head CI/review remain publication gates.

## FM-CR-039 — Daily post-merge security closeout
- Date: 2026-09-15
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Task: FM-CR-037
- Risk: R4
- Scope: close the remaining CodeQL lock race, expose and retry incomplete open-Checkout cleanup, and make Production apply structurally unreachable below the verify-only workflow. No Production action or data mutation.

## FM-CR-040 — durable Daily disable cleanup
- Date: 2026-09-15
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Task: FM-CR-037
- Risk: R4
- Scope: persist and revision-bind incomplete open-Checkout cleanup, block re-enable until cleanup completes, and reconcile PR #1131 with current main. No Production action.
# FM-CR-041 — confirmed-user Admin CRM access
- Date: 2026-09-15
- Status: PRODUCTION_CONFIRMED
- Task: FM-REG-003
- Risk: R4
- Source: Bernd approved the Admin-CRM design and later explicitly authorized the exact Production DB rollout.
- Decision/result: confirmed Supabase Auth registrations can be listed before Workspace creation; Platform Admin can provision exactly one 0-EUR Admin-CRM Workspace, later temporary or blocked, with atomic membership/audit and no Stripe coupling.
- Source acceptance: PR #1134 passed current-head CI/review and merged as `630aef3ccb53fed9b46284cb1d4bf1825a57687e`; Production deploy `35431328695` passed exact release/version/health smoke.
- Production apply: exact migration `supabase/migrations/20260915221500_admin_crm_access.sql`, SHA-256 `7d1201fc5b45b571d2944b301eb1f5f197ea4f25ad643c8e8010d9d0ba3c1efd`, applied once to exact Production Supabase `drqkpdvtbbrrdwmtrodz` as `20260919081945 admin_crm_access` after explicit owner authorization. Independent postflight proves the three functions, service-role-only mutation RPC, 19 restrictive entitlement policies and Workspace boundary.
- Safety: no Stripe/Tax/Checkout/payment/provider/Mobile mutation was part of the rollout. The first real permanent grant later succeeded and created a correct 0-EUR/no-Stripe Workspace.
- Acceptance gap: the runbook-required synthetic permanent -> future temporary -> blocked -> login/direct-read lifecycle was not completed before the first real grant. This sequencing deviation is recorded separately; no further real Admin-CRM grants are permitted until that synthetic lifecycle is accepted. The existing real Workspace is retained and must not be regranted or deleted.
- Follow-up: FM-CR-043 is a separate Web routing defect found by the first real login; it does not reopen or repeat the completed R4 database rollout.

## FM-CR-042 — Expo SDK 57 patch compatibility
- Date: 2026-09-16
- Status: ACCEPTED
- Task: FM-MOB-001
- Risk: R2
- Source: PR #1132 exposed compatible Expo SDK 57 patch drift; the bounded correction was later incorporated into PR #1134.
- Result: Expo/Constants/Notifications/Router were aligned to the then-current SDK-57 Doctor contract with deterministic lockfile and renewed bounded Mobile dependency review; PR #1134 current-head checks/review passed and merged as `630aef3ccb53fed9b46284cb1d4bf1825a57687e`.
- Boundary: this accepts only the repository source/CI compatibility patch. It does not prove a newer signed binary, device acceptance, Push, Store, cohort or TestFlight.
- Current owner timing: FM-DEC-021 defers all remaining Mobile/Handy work until company registration is complete and the owner explicitly resumes Mobile. Do not create another Expo patch PR for the already accepted #1134 correction.

## FM-CR-043 — Admin-CRM active login must bypass paid Billing
- Date: 2026-09-19
- Status: PRODUCTION_CONFIRMED
- Task: FM-REG-003
- Risk: R2
- Source: real Production owner browser acceptance after the separately authorized Admin-CRM rollout.
- Observation: registration, email confirmation and permanent Admin grant succeed; exact Production Workspace is `admin_crm_access=true`, permanent, 0 EUR, manual/no-payment and has no Stripe binding, but login renders `/billing/start`.
- Root cause: `getPreActivationRedirect()` handles only the denied Admin-CRM case and then lets an allowed Admin-CRM Workspace fall through to the generic `plan_id=starter` paid pre-activation branch.
- Scope: active Admin-CRM returns no paid pre-activation redirect; blocked/expired remains `/workspace/access-paused`; direct Billing start/checkout/pending/success/cancel/suspended surfaces redirect Admin-CRM before any payment path.
- Acceptance/result: PR #1136 final head `40da6a14e05ee977d6ebadc94d34f9db648a8343` passed all current-head checks and independent/security review, merged as `a5fb5e133d3ef49f745bed6d3e599d24d73bb493`, and Production deploy `35434847795` passed exact `/api/version` plus 7-component health. Owner then re-used the same already-granted account and confirmed normal CRM access instead of `/billing/start`. No DB/user/payment/Stripe/Tax/provider/Mobile mutation was part of this hotfix.

## FM-CR-044 — Facebook/Instagram inbound continuation after Admin-CRM login acceptance
- Date: 2026-09-19
- Status: IN_PROGRESS
- Task: FM-SOC3-001
- Risk: R3
- Source: Bernd confirmed the same permanently free Admin-CRM account now reaches FanMind CRM successfully and explicitly requested continuing with Facebook/Instagram connection and permitted message import.
- Baseline: current Production/main `a5fb5e133d3ef49f745bed6d3e599d24d73bb493`; Production read-only countercheck shows zero Facebook/Instagram `social_connections` for Admin-CRM workspaces.
- Scope: preserve the existing Facebook/Instagram OAuth, explicit Facebook Page selection, Instagram Professional binding, encrypted server token handling, bounded initial DM import, incremental sync/webhook, tenant isolation and no-auto-send boundaries; port only still-valid current-main clarification/evidence from stale PR #1121.
- Current source change: show a specific `workspace_inactive` explanation for Facebook/Instagram without weakening authorization or provider checks.
- External boundary: no provider login/consent/App Review/permission/webhook activation is inferred from repository work. No passwords or tokens in chat. No DB, Stripe/Tax/payment, user-grant or Mobile mutation in this change.
- Acceptance: current-head Social/Meta/core-flow tests, TypeScript/lint/build, Project Memory/Truth/Drift, Browser E2E, CodeQL and independent review. After publication, owner uses the already granted account in `/channels` for the real Facebook connection first, then Instagram.

## FM-CR-045 — Production Meta OAuth placeholder configuration must fail closed
- Date: 2026-09-19
- Status: IN_PROGRESS
- Task: FM-SOC3-001
- Risk: R2
- Source: real Production owner test after PR #1137. FanMind displayed Facebook “Serverkonfiguration: bereit”, but the generated Meta OAuth URL visibly contained the deploy placeholders `client_id=replace_with_facebook_app_id` and callback host `your-domain.example`; Meta therefore returned “Ungültige App-ID”.
- Root cause: readiness and OAuth helpers treated any non-empty ENV string as configured, so example placeholders were accepted as live Production configuration.
- Scope: reject placeholder App IDs/secrets/callbacks before provider navigation; show fail-closed configuration status in `/channels`; suppress misleading Coming-Soon/reservation UI for the actual Facebook/Instagram Beta controls; expose the existing Facebook comment-sync action after the separate comment permission is granted.
- Expected real flow after external configuration: existing FanMind account -> Facebook connect -> official Meta consent -> explicit Page selection when needed -> callback back to FanMind -> saved connection -> bounded automatic initial Messenger import; comments remain a separate Meta permission and can then be synchronized into FanMind.
- External boundary: repository code cannot invent the real central Meta App ID/secret or change the owner-controlled Meta Developer configuration. Production ENV must later receive the real server-side values securely, and the exact `https://fanmind.ch/api/integrations/facebook/callback` URI must be allowed in Meta. No secret may enter chat, Git, screenshots or logs.
- No DB migration, user grant, Stripe/Tax/payment, automatic send or Mobile work.
- Consolidation: PR #1138 is the sole canonical FM-CR-045 implementation. PR #1139 is closed as duplicate/superseded; its P1/P2 findings are folded into #1138 and must not create a second lock or merge path.
- Final-review follow-through: the reviewed current-token scope, validated callback-origin fallback, comment-contact isolation, provider timestamp preservation and Page-authored-comment filtering are part of the same #1138 scope. No provider/DB schema/payment/Mobile mutation is added.
- Second review follow-through: nested Facebook comment pagination is completed (or fails closed at an explicit safety cap) instead of silently truncating after 50; comment attachments are normalized and media-only comments receive bounded fallback text/message-kind metadata. These remain repository-only corrections under #1138.
- Third review follow-through: timestamp-less comments sort after provider-timestamped history, and each manual comment-sync request is bounded to 100 processed comments / 8 seconds of persistence work. Partial progress stores an opaque, non-secret continuation marker in the existing server-written comment-status field and the UI renders only a friendly continuation state; no schema/DB migration is introduced.
- Fourth review follow-through: completed comment sync retains a provider-timestamp high-water in existing `last_comment_fetch_at` while pending/error state remains separate in `last_comment_fetch_error`; later syncs start at the high-water (inclusive for same-timestamp dedupe safety) instead of replaying the full history. Top-level Page feed reads are bounded to the 25 most recent posts without failing merely because older feed pages exist; comment-edge pagination remains strict and separately capped.
- Final current-head review follow-through: Facebook callback origin must match the configured active FanMind app outside the explicit local fixture; manual comment syncs are connection-scoped single-flight; imported comments are ordered oldest-first so provider timestamps cannot regress conversation recency.

## FM-CR-046 — AI Capacity Billing v2
- Date: 2026-09-30
- Status: ACCEPTED_FOR_IMPLEMENTATION
- Risk: R4
- Contract: FM-CONTRACT-AI-BILLING-001
- Integration gate: FM-IGATE-AI-BILLING-001
- Source: Owner replaces the customer-facing KI Plus/Ultra add-on model with package-bound AI capacity.
- Contract: EUR 99/199/312 base packages; monthly included AI cost budget per package (exact values deliberately open); Fast/Balanced/Premium quality modes; actual provider/model/token cost accounting; included capacity expires monthly; purchased capacity survives reset with explicit validity; included bucket consumed before purchased bucket; top-ups target about 33% gross margin.
- Boundary: no Production payment/top-up activation, no invented package budgets, no automatic customer migration, and no Legal/Tax acceptance is implied.
- Implementation: reuse existing cost/usage infrastructure and replace Plus/Ultra product semantics with an atomic workspace/month capacity ledger, reset and top-up lifecycle. Canonical design: docs/operations/AI_CAPACITY_BILLING_V2.md.

## FM-CR-047 — AI Capacity policy foundation
- Date: 2026-09-30
- Status: ACCEPTED
- Task: FM-AI-001
- Risk: R4
- Source: owner requested continued implementation after PR #1230 established the accepted Capacity-v2 contract.
- Scope: dormant repository-only capacity package/mode/admin admission policy with exact 99/199/312 EUR package identities, Fast/Balanced/Premium modes, legacy-v1/capacity-v2 discrimination and default-off fail-closed controls.
- Boundaries: no Supabase schema/apply, no Stripe/provider call, no Production activation, no real customer migration and no invented included AI budget.
- Acceptance: focused positive/negative tests plus exact-head CI/CodeQL/Browser/God Mode/Project Memory and independent review.

## FM-CR-048 — AI Capacity ledger/Admin persistence
- Date: 2026-09-30
- Status: ACCEPTED
- Task: FM-AI-001
- Risk: R4
- Scope: repository-only source for default-off AI Capacity persistence and Platform-Admin controls; no database apply or external activation.

## FM-CR-049 — Creator-Building collapsible AI suggestions
- Date: 2026-09-30
- Status: IMPLEMENTED_PENDING_PR_CI
- Risk: R2
- Task: FM-CHATADMIN-002
- Scope: rename the Owner-only ChatAdmin page heading to `Creator-Building`; group each stored suggestion sequence under its preceding inbound Fan message; place one accessible `▼`/`▲` control directly left of that message; keep stored suggestions collapsed when a Fan is opened and open the newest group once immediately after generation.
- Acceptance: Fan and confirmed messages remain visible; the toggle exposes and hides exactly the associated AI suggestions; actionable copies follow the newest expanded group; Character/Fan/workspace authority, persistence, manual confirmation and no-auto-send boundaries remain unchanged.
- Evidence: focused ChatAdmin/API suite 31/31, ESLint 0 errors, production build and diff check passed locally. PR #1240 exact-head Browser E2E, CI, CodeQL and Project Memory checks remain the publication gates.
- Preflight: accepted-state drift passed. Evidence freshness passed with only unrelated already-open Restore, Mobile, Meta/Security, AI/Billing and older ChatAdmin/Creator evidence revalidation notices; none is used to support this bounded UI conclusion.

## FM-CR-050 — Versioned OpenAI price catalog
- Date: 2026-09-30
- Status: ACCEPTED
- Task: FM-AI-001
- Risk: R4
- Source: owner requested official OpenAI pricing as the cost basis and clarified the FanMind modes: Premium uses the strongest suitable approved model, Ausgewogen a middle model, Schnell the fastest/lower-cost model for communication analysis and replies.
- Scope: versioned provider-price catalog, stable mode-to-model policy, exact cost-engine resolver, canonical docs and tests.
- Current mapping: Schnell = `gpt-6-luna`/low, Ausgewogen = `gpt-6.1-sol`/medium, Premium = `gpt-6-astra`/max; Standard processing only.
- Boundaries: no external activation, no runtime provider switching yet, no package-budget decision, no Stripe/Tax/customer mutation.
- Acceptance: official source snapshot, integer provider prices, long-context treatment, fail-closed unsupported price paths, required CI/security/governance and independent review.

## FM-CR-051 — Fan row action menu and compact conversation
- Date: 2026-09-30
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R2
- Task: FM-CHATADMIN-002
- Scope: remove the selected-Fan header, edit button and permanently visible facts/notes cards from the conversation pane; add a three-dot action menu to each Fan row with profile editing, focused notes/facts editing, activation/deactivation and revision-bound deletion.
- Deletion contract: the authorized same-origin DELETE targets one workspace/Character/Fan/revision tuple; the existing database cascade removes that Fan's conversation and messages. A browser confirmation is required before the request.
- Acceptance: the conversation starts at the top of the right pane; all Fan controls remain reachable from the row menu; inactive state remains visible and blocks new generation; no Character, workspace, manual-send or external-platform boundary changes.
- Evidence: focused ChatAdmin/API suite 32/32, ESLint 0 errors, production build and diff check passed locally. PR current-head Browser E2E, CI, CodeQL and Project Memory checks remain publication gates.

## FM-CR-052 — AI Capacity reserve/settle runtime foundation
- Date: 2026-09-30
- Status: IN_PROGRESS
- Task: FM-AI-001
- Risk: R4
- Source: owner requested continuation immediately after merged versioned OpenAI price catalog #1242.
- Scope: atomic included/purchased grant allocation, reserve, actual-usage settle, release, indeterminate/reconciliation handling, explicit versioned FX conversion, server-only adapter/runtime coordinator and required tests.
- Boundaries: repository-only; no Staging/Production APPLY, productive route switch, provider call, customer migration, package-budget decision or Stripe/top-up activation.
- Acceptance: exact-head CI/security/governance, independent review and fail-closed evidence for missing usage/FX, insufficient balance, idempotency conflicts and actual cost above reserve.
- No-free-reserve owner clarification: customer capacity is displayed as remaining percent; both analysis and reply generation use the same pool; 0% blocks all new Capacity-v2 AI reservations until paid additional capacity or the next billing-period grant. No free/throttled fallback and no automatic downgrade.

## FM-CR-053 — Capacity-v2 Stripe catalog cutover and setup-fee retirement
- Date: 2026-09-30
- Status: ACCEPTED
- Task: FM-AI-001
- Risk: R4
- Source: Owner requested the old 312-EUR and one-time setup/pilot catalog to be retired and confirmed that FanMind will no longer charge any one-time setup fee.
- Stripe evidence: live Capacity-v2 prices exist for EUR 99, 199 and 312; legacy Starter 312 and both 990-EUR setup/pilot Products were marked inactive for new sale. Existing references remain migration/audit evidence.
- Repository scope: introduce Capacity-v2 Stripe env slots, remove setup-fee dependency from legacy checkout compatibility, set legacy setup terms to zero, and reconcile canonical product truth.
- Boundary: no package AI-budget invention, no automatic customer migration, no Capacity-v2 sales activation, no top-up activation and no Legal/Tax acceptance.
- Acceptance: exact-head CI/security/governance and independent review; public/product truth contains no new setup-fee promise; remaining activation gates continue fail-closed.

## FM-CR-054 — Creator-Building taller conversation pane
- Date: 2026-09-30
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R1
- Task: FM-CHATADMIN-002
- Source: Owner requested that the unused vertical space in the desktop Creator-Building be used for the conversation instead of ending the chat at the previous 39vh cap.
- Scope: make the desktop Creator-Building workspace consume the available viewport height and let the conversation history flex into that space while leaving the composer/actions below it; keep the existing compact mobile history cap.
- Boundary: layout-only CSS change; no chat persistence, AI generation, Fan/Character authority, billing, provider, database or external-platform behavior changes.
- Acceptance: desktop conversation history is materially taller on large screens, retains its own scroll when needed, composer remains reachable below it, and mobile retains the bounded layout.

## FM-CR-055 — Creator-Building auto-scroll to latest message
- Date: 2026-09-30
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R1
- Task: FM-CHATADMIN-002
- Source: Follow-up to the taller conversation pane: a long conversation should open at the newest message rather than forcing the creator to scroll down manually.
- Scope: keep a local reference to the Creator-Building conversation history and scroll that container to its current bottom whenever the selected Fan changes or freshly loaded conversation messages change.
- Boundary: client-side navigation behavior only; no persistence, message ordering, AI generation, Fan/Character authority, billing, database or external-platform behavior changes.
- Acceptance: opening another Fan or reloading the conversation after generation/confirmation presents the newest conversation content; expanding or collapsing stored AI suggestions alone does not trigger a forced jump.

## FM-CR-056 — Apply owner-approved Capacity-v2 package budgets
- Date: 2026-09-30
- Status: IN_PROGRESS
- Task: FM-AI-001
- Risk: R4
- Source: Owner approved 15 / 30 / 50 EUR included AI cost budgets for the 99 / 199 / 312 EUR Capacity-v2 packages.
- Scope: encode canonical package budgets in server policy, seed the controlled policy schema with those values, update reader/admin surfaces, types/tests and canonical truth.
- Boundary: no Production activation, no customer migration and no top-up sale.
- Acceptance: exact-head CI/security/governance, independent exact-head review, and fail-closed runtime/package-sales/top-up switches remain off.

## FM-CR-057 — Staging Capacity-v2 budget seed and fail-closed countercheck
- Date: 2026-09-30
- Status: COUNTERCHECKED
- Task: FM-AI-001
- Risk: R4
- Source: Owner explicitly requested continuing with the isolated-Staging Capacity-v2 budget/RLS/negative acceptance step.
- Target: FanMind Staging `vshyhvgcmrlagvfnvomc`.
- Result: policy revision advanced 1 -> 2 with EUR 15 / 30 / 50 budgets; one audit row `ai_capacity_staging_budget_seed` / `FM-DEC-027`; global runtime, all package-sales switches, all quality modes, top-ups and all three activation-ready flags remained false, emergency freeze remained true.
- Negative evidence: runtime/package-sales/top-up activation attempts were transactionally rejected by their activation guards; anon/authenticated have no SELECT privilege on policy/grants; grants/reservations/ledger-events remained 0.
- Open blocker: reserve/settle RPCs are not installed on Staging. The current controlled reserve/settle SQL on main contains an actual source defect in `ai_capacity_grant_credit` (policy variables referenced there without declarations) and cannot be applied unchanged. Fix and review that source separately before any Staging ledger APPLY.
- Boundary: no Production mutation, no AI runtime activation, no package-sale activation, no top-up sale, no customer migration.

## FM-CR-058 — Creator-Building fixed shell with three scroll panes
- Date: 2026-10-04
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R1
- Task: FM-CHATADMIN-002
- Source: continuation of open PR #1251 after integrating current main; the earlier branch-local FM-CR-056 identifier now belongs to the accepted Capacity-v2 budget task on main and is not reused.
- Scope: fix the desktop Creator-Building to the viewport and give Character list, Fan list and conversation pane independent vertical scrolling; retain the flowing mobile layout and latest-message positioning.
- Boundary: layout and client-side scroll targeting only; no persistence, AI generation, Fan/Character authority, billing, database, provider or external-platform behavior changes.
- Acceptance: desktop has no outer page scrollbar from Creator-Building content; all three panes scroll independently; conversation opens at newest content; mobile remains responsive; exact-head relevant CI passes.

## Root React dependency coupling — 2026-10-05
- Risk: R2. Root Web requires exact `react`/`react-dom` 19.3.0 with matching `@types/react`/`@types/react-dom` 19.3.0 and `scheduler` 0.28.0; existing PR #1119 is the sole carrier, while #1120 remains open and unmodified pending separate disposition. Evidence: the coupled #1119 source removes the npm peer conflict and the split-version React 527 condition; exact-head CI remains the acceptance gate.

2026-10-05 — Orchestrator authorization: New Owner-direct manual preparations bind an unchanged authenticated existing Owner-comment snapshot and the complete fresh-main task contract; the authorized Parent remains responsible for confirming that the original prose semantically covers that bounded contract, while the accepted historical COMPLETED receipt remains valid. Evidence: the first post-acceptance reuse exposed the circular new-task main-registration requirement; bounded correction PR #1278 final head `0bdb2e1de89307b47564da76d67e2b75c9c4111f` passed all eight applicable exact-head workflows and two independent counterchecks, then merged normally as `f7c1606c07006d95884fb81992c0a30f28b47904` at `2026-10-05T14:57:52Z`; automatic deploy, readiness and audit confirmed that live revision, with only the pre-existing stale database/full-backup evidence still open.

## FM-CR-059 — ChatAdmin manual customer color tier
- Date: 2026-10-06
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R2
- Task: FM-CHATADMIN-002
- Source: Owner requested a manual customer classification in ChatAdmin, visually represented by red/new customer, blue/regular customer, yellow/premium customer and green/VIP while keeping technical active/inactive status separate.
- Scope: persist and validate the customer tier on ChatAdmin Fan records, expose the selector in Fan profile editing, render the corresponding color dot in the Fan list, and cover the contract with regression tests.
- Boundary: ChatAdmin Fan classification only; no automatic tier inference, billing/entitlement change, external-platform send, provider action, Production activation or unrelated customer migration.
- Acceptance: exact-head CI/security/governance pass, customer tier remains independent from technical active/inactive status, existing Fan behavior stays compatible, and the Project Memory guard recognizes this bounded change.

## FM-CR-WEBSITE-HANDOFF-MERGE-20261230 — Website-chat handoff after a contact merge
- Date: 2026-12-30
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 source (controlled SQL, contact data); nothing applied.
- Scope: controlled SQL `20261230160000_website_chat_handoff_after_merge.sql` with rollback replaces only `request_website_chat_handoff`: the conversation's current contact is used and an existing handle stays, the new address going to the internal notes. PostgreSQL 17 proof added to CI; website-chat operations document updated.
- Boundary: controlled SQL, not applied. No migration, Staging or Production SQL, deployment, data change or message. Every apply needs its own exact authorization.
- Recovery: revert the merge commit; after an apply, run the `_rollback.sql` file only with its own approval.

## FM-CR-060 — Website support confirmed message-sync repair
- Date: 2026-10-22; Updated: 2026-10-25
- Status: IMPLEMENTED_NOT_VERIFIED; repository preflight complete, protected Staging runtime not executed
- Risk: R3 (Auth/workspace/provider-read and audit-schema source)
- Scope: Issue #1350 / stacked continuation of PR #1351 adds one default-off, explicitly confirmed Facebook/Instagram message-sync restart. The server binds actor, workspace and exact connection, writes durable audit state before execution, enforces shared rate limiting and replay protection, and requires a fresh postcheck before success.
- Excluded: OAuth login, permission or credential changes, disconnects, WhatsApp repair, automatic sends, schema APPLY, feature activation, Staging/Production execution and provider configuration.
- Evidence: PR #1351 exact head 556ec86488ccd9cc815804e23fb4c6761c792bfa passed all emitted workflows. PR #1352 source head 44a9cd9e2a1313df0c5a90be8ceafe831dc0684e passed its two emitted governance workflows, a 16/16 focused Node 24 harness and independent R3 countercheck with P0/P1/P2/P3 = 0/0/0. No full stacked-PR CI, PostgreSQL, browser, Staging or provider run was available; the audit schema remains unapplied and both flags remain off.
- Acceptance: source preflight is complete but runtime acceptance remains open. Merge #1351 then #1352 normally, deploy the resulting exact main, classify the isolated Staging schema read-only, and obtain separate target/commit/checksum-bound approvals for schema APPLY, temporary no-provider runtime-negative acceptance and any later provider-positive test.

## FM-CR-PUBLIC-PAGES-MOBILE-20261230 — Public page layout on phones and channel wording
- Date: 2026-12-30
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R2
- Scope: phone layout of the legal pages, their header and the English/German landing page (phone capture below 480px, 320px button and FAQ widths); single-column password reset page without the decorative side panel; landing channel list without the YouTube Live-Chat, Discord Server and Reddit Communities entries; roadmap title "Facebook & Instagram" (WhatsApp stays described as planned); English footer heading "Legal (German only)".
- Boundary: presentation and public wording only; no change to legal texts, auth logic, SQL, provider, billing or Production.
- Recovery: revert the merge commit.

## FM-CR-ACCOUNT-DELETION-20261230 — Release blocking references before account deletion
- Date: 2026-12-30
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 source (account deletion, controlled SQL); nothing applied.
- Scope: PR #1664. The deletion processor reports blocking database rows and removes the own-Workspace Character images before Auth deletion. Controlled, unapplied SQL `20261230120000_account_deletion_restrict_release.sql` and `20261230130000_chat_characters_folder_rule_lowercase.sql`, each with rollback; the latter only after `20260920231000_chat_admin_profile_image_storage.sql`.
- Boundary: no Staging or Production SQL, deployment, data deletion or message. No protected workflow or runner exists for these files yet; every apply needs its own exact authorization.
- Recovery: revert the merge commit.

## FM-CR-STAGING-E2E-LOG-REDACTION-20261230 — Keep passwords and tokens out of Staging test failure output
- Date: 2026-12-30
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R3 (credential exposure in CI logs; test code only)
- Scope: the Staging write and authenticated read-only specs run with a redacting test fixture that removes call logs, page snapshots, passwords (including the admin password) and session tokens from failure records; token response parse errors no longer quote the body. Contract tests updated.
- Boundary: test code only; assertions unchanged. No Staging run, workflow dispatch, SQL, deployment or credential change.
- Recovery: revert the merge commit.

## FM-CR-FOOTER-EN-20261231 — English footer and contact links on the English landing page
- Date: 2026-12-30
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R2
- Scope: `src/app/landing-v2/page.tsx` and `tests/english-landing-copy.test.mjs`: English support link and translated advice-request mail subject on the English landing page; redundant register-link remapping removed.
- Boundary: presentation links only; no SQL, provider, billing or Production action.
- Recovery: revert the merge commit.

## FM-CR-ADMIN-CRM-STAGING-20261230 — Free Admin CRM access on Staging
- Date: 2026-12-30
- Status: STAGING_APPLIED (PR #1669, ledger 20261230215526); Production acceptance open
- Risk: R4 source (access boundary, controlled SQL)
- Related task: FM-REG-003.
- Scope: Staging-only variant of the Admin-CRM migration with rollback and a PostgreSQL 17 lifecycle and isolation proof; the unchanged original would break exact policy postflights of later Staging tables and touch ChatAdmin tables. Go-live list extended.
- Evidence search: project memory and docs contain no synthetic lifecycle acceptance; the Production audit (read-only) holds exactly one grant, 2026-09-19. The Production acceptance stays open.
- Boundary: no Production SQL, grant, Stripe or ChatAdmin change. Staging apply is a separate step after merge.
- Staging evidence: rollback-only synthetic permanent/temporary/blocked database reads and isolation of the four existing owners passed; read-only runs 52850594920 and 52850598269 passed on `ba74d72a`. Browser login, member writes/deletes and expiry are not accepted on Staging.
- Recovery: `20261230220000_admin_crm_access_staging_rollback.sql`, then revert the merge commit.

## FM-CR-CONTACT-REFERENCE-BINDING-20261230 — Bind contact and conversation references to their Workspace
- Date: 2026-12-30
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 source (database integrity, controlled SQL); nothing applied.
- Scope: controlled SQL `20261230140000_contact_reference_workspace_binding.sql` with rollback, not applied: composite foreign keys for `conversations`, `conversation_messages`, `memories`, `followups` and, where present, `website_chat_message_receipts`. PostgreSQL 17 proof `tests/contact-reference-binding-pg17.cases.mjs` added to CI; schema document updated.
- Boundary: controlled SQL, not applied. No Staging or Production SQL, deployment or data change; RLS policies unchanged. Every apply needs its own exact authorization.
- Recovery: revert the merge commit; after an apply, run the `_rollback.sql` file only with its own approval.

## FM-CR-ANALYSIS-DISABLED-NOTICE-20261231 — Tell the Workspace owner that analyses were switched off
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 source (database, controlled SQL, data export); nothing applied.
- Scope: controlled SQL `20261231120000_analysis_disabled_notice.sql` with rollback: when an account deletion switches another Workspace's analyses off, its owner gets an in-app notice on the dashboard (German and English), dismissible by the owner. The row holds Workspace and time only and is part of the data export. PostgreSQL 17 proof added to CI.
- Boundary: the SQL is not applied. Apply together with `20261230120000` and before the first account deletion; earlier switch-offs are not recorded. No Staging or Production SQL, deployment, data change or message; every apply needs its own exact authorization.
- Recovery: revert the merge commit; after an apply, run the `_rollback.sql` file only with its own approval.

## FM-CR-BACKUP-CONTRACT-SQL-GUARD-20261231 — Keep controlled SQL inside the backup authorization contract
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 source (database, controlled SQL); nothing applied.
- Finding: the unapplied `20261231120000_analysis_disabled_notice.sql` added three SECURITY DEFINER functions in public (39 to 42). Reproduced on disposable PostgreSQL 17: the backup authorization contract then fails with `authorization_security_definer_boundary_invalid`, which stops the database backup and the restore drill. `20261231130000_meta_reply_send_requests.sql` passes.
- Scope: the three notice functions are SECURITY INVOKER. The record trigger runs before the settings row update, cleanup before the settings row delete (both inside the foreign key action as table owner); `service_role` gets `select (workspace_id), delete` on the notice table so that switching analyses on still clears it. New static CI test reads all repository SQL against the reviewed contract profile. The contract itself is unchanged.
- Open: the test lists existing files with public SECURITY DEFINER functions outside the reviewed profile. Before any of them is applied to a backed-up database, check it against the contract.
- Boundary: no Staging or Production SQL, deployment, data change or message.
- Recovery: revert the merge commit; after an apply, run the `_rollback.sql` file only with its own approval.

## FM-CR-PUBLIC-PAGES-PHONE-20261231 — Public pages on phones
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R2
- Scope: landing, login, register and forgot-password presentation: larger DE/EN click area with a focus outline, swipeable roadmap with a visible next card on small screens, two feature cards per row on phones, and the forgot-password button text kept together.
- Boundary: presentation only; no auth logic, SQL, provider, billing or Production action.
- Recovery: revert the merge commit.

## FM-CR-FORM-REDIRECT-ORIGIN-20261231 — Redirects must not expose the internal proxy origin
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R3 (integration and admin redirects); no data or permission change.
- Scope: Facebook Page selection and signed-out data export send a relative Location; the two admin settings routes use getSafeAdminRedirectUrl. Cause: request.url behind the proxy is the internal address, which CSP form-action blocked after the Page selection POST. Regression tests added.
- Boundary: source only; no deployment, Staging run, SQL or provider action. Staging acceptance of the Facebook connection is still open.
- Recovery: revert the merge commit.

## FM-CR-MONTHLY-SQL-PROOFS-20261231 — Monthly SQL evidence for contact binding and handoff merge
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 source (release gate); nothing applied.
- Scope: read-only `SQL_PROOFS` adapters for the four controlled SQL files of PR 1668 and PR 1672, including a `NOT_IN_EFFECT` decision for the two rollback files; workflow allowlist, tests and PostgreSQL 17 proofs. The pinned checksums of `monthly-release-control.mjs` and `monthly-release-sql-verify.mjs` in `docs/operations/capacity-sandbox-schema-staging.json` are updated, so a later Staging capacity-schema run needs the new manifest SHA256.
- Boundary: no Staging or Production SQL, workflow run or deployment. Other controlled SQL files without an adapter still block the monthly release.
- Recovery: revert the merge commit.

## FM-CR-ACCOUNT-DELETION-SERIALIZE-20261231 — Serialize Auth user deletions
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 source (database trigger on `auth.users`); nothing applied.
- Scope: controlled SQL `20261231140000_account_deletion_serialize.sql` with rollback. Two concurrent Auth user deletions can deadlock (cascade of own Workspaces against `ON DELETE SET NULL` in the other's rows). A statement-level trigger takes a transaction advisory lock. No data, grant, key or RLS policy changes. Read-only `SQL_PROOFS` adapters, PostgreSQL 17 proof `tests/account-deletion-serialize-pg17.cases.mjs` added to CI. The pinned checksums in `docs/operations/capacity-sandbox-schema-staging.json` are updated, so a later Staging capacity-schema run needs the new manifest SHA256.
- Boundary: not applied to Staging or Production; no workflow run or deployment. A direct concurrent write to `workspace_analysis_settings` is not covered. A deletion waiting longer than 8s aborts with SQLSTATE 55P03 and must be repeated. Every apply needs its own exact authorization.
- Recovery: revert the merge commit; after an apply, run the `_rollback.sql` file only with its own approval.

## FM-CR-WINDOWS-TESTS-20261231 — Repository tests on Windows checkouts
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R1 (tests only).
- Scope: the Production Meta remote guard test uses the bash shipped with Git on Windows; three test files normalize CRLF to LF while reading. Assertions and patterns are unchanged.
- Boundary: no source, workflow, SQL, deployment or target change.
- Recovery: revert the merge commit.

## FM-CR-CONTACT-MERGE-ATOMIC-20261231 — Contact merge as one database transaction
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 source (customer data); nothing applied.
- Scope: controlled SQL `20261231160000_merge_workspace_contacts.sql` with rollback adds `merge_workspace_contacts()` (service-role only, invoker). The app calls it and keeps the previous step-by-step merge only while the function does not exist. Archived targets are refused, a repeat writes nothing, existing AI profile, report and reply target of the target are kept and the source rows stay on the archived contact. No trigger or definer function. Busy rows end the merge with `contact_merge_busy`; late rows stay on the archived contact until a repeat. Known limits: see the pull request. Monthly read-only evidence adapters and PostgreSQL 17 proof included.
- Boundary: no Staging or Production SQL, workflow run or deployment. Applying the SQL needs a separate approval.
- Recovery: run the rollback SQL and revert the merge commit.

## FM-CR-META-REPLY-20261231 — Click-only Facebook and Instagram replies, post text for comments
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner approval of 2026-12-31 to build both, needed for Meta App Review.
- Risk: R4 source (message sending, controlled SQL, privacy text); nothing applied or enabled.
- Scope: the owner can answer Facebook and Instagram direct messages from the contact page by clicking send, within 24 hours; comments are not answered. Post texts of commented Facebook posts are read on demand. Send log `meta_reply_send_requests` as controlled SQL `20261231130000` with rollback; account deletion verifies it. Two passages of the privacy page changed. Connect permissions unchanged.
- Boundary: off unless `FANMIND_META_REPLY_ENABLED=true`; without the table nothing is sent. No SQL applied, no deployment, no Meta request. Privacy wording needs legal review; every apply and activation needs its own authorization.
- Recovery: set the switch to false or revert the merge commit; after an apply, run the `_rollback.sql` file only with its own approval.

## FM-CR-PRODUCTION-WEBHOOK-LOG-BOUNDARY-20261231 — Keep Production webhook queries out of nginx logs
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R3 source (Production web server); not executed.
- Scope: manual workflow `enable-production-webhook-log-boundary.yml` (inspect, apply, rollback) with its transformation script, tests and runbook section in `docs/operations/META_PRODUCTION_OAUTH.md`. Staging workflow and scripts are unchanged.
- Boundary: no workflow run, host, nginx or environment change. The real Production site file is not versioned and was not read. Every run needs its own Owner approval.
- Recovery: before any run, revert the merge commit; after an apply, run `rollback`.

## FM-CR-APPROVED-LEGAL-TEXTS-20261231 — Carry the Owner-approved legal wording onto current main
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 (public privacy, terms and imprint wording); no code path, data or permission change.
- Source: Owner approved the channel privacy additions (30.12. proposal A-G as pre-reviewed) and, on 31.12., removing "Coming Soon" from imprint and terms and marking WhatsApp as not generally available.
- Scope: `datenschutz`, `account-deletion`, `agb`, `impressum` pages; "Stand" dates of privacy policy and terms set to 2026-12-31 (recheck against the actual release day).
- Not included: WhatsApp send-log retention sentence (only valid once the send log is applied to Production), terms sentence on the Facebook/Instagram send button, Facebook/Instagram send-log retention, Creator sales-strategy disclosure.
- Boundary: source only; no legal advice, deployment, SQL or provider action. Not merged.
- Recovery: revert the merge commit.

## FM-CR-CHANNEL-RELEASE-20261231 — Only tested channels in Production, old landing images removed
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner rule that only channels with a passed test are switched on at launch; owner approval to remove three old landing images (backup taken before).
- Risk: R3 source (channel access, message sending); nothing deployed or configured.
- Scope: Facebook and Instagram take new or renewed connections and click replies only with `FANMIND_FACEBOOK_ENABLED=true` or `FANMIND_INSTAGRAM_ENABLED=true`. Unset means off, except in the staging, test and development runtimes. Server routes enforce it; receiving, syncing and disconnecting stay. WhatsApp keeps `FANMIND_WHATSAPP_ENABLED`; a stored number stays removable while it is off. Unused `Landingpage-dashboard.png`, `-Fans.png` and `-KI.png` deleted.
- Recovery: set the switch or revert the merge commit.

## FM-CR-STAGING-CHAT-LEARNING-PREINSTALL-20261231 — Staging learning state back to preinstall
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 (deletion verification and data export, FM-CONTRACT-DISCLOSURE-DELETE-001); no data, schema or permission change.
- Source: Staging write E2E run 53006518343 reported `contact_delete_verification_failed` after a successful contact deletion. The source said `installed` since #1173, but the Staging database has no `creator_confirmed_chat_learning` table.
- Scope: Staging rollout state back to `preinstall` in both readers, parity and ordering tests, runbook. Only a missing table is tolerated; surviving rows and other errors still fail. Before any APPLY the state must be `installed` again.
- Boundary: source only; no SQL, database query, workflow dispatch or deployment. The controlled SQL stays unapplied.
- Recovery: revert the merge commit.

## FM-CR-LEGAL-GO-LIVE-20270101 — Meta recipient paragraph and "Stand" date for go-live
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 (public privacy and terms wording); no code path, data or permission change.
- Source: Owner approved the content on 31.12.; basis is the legal pre-review of PR #1687 (recipient paragraph and "before Production" list).
- Scope: the Meta channel recipient item in `datenschutz` now also names replies to Facebook and Instagram direct messages where enabled; "Stand" of privacy policy and terms set to 1 January 2027. Supersedes the 2026-12-31 date of `FM-CR-APPROVED-LEGAL-TEXTS-20261231`. The previous fanmind.ch wording (commit bb799466) is retained as text outside the repository.
- Not included: any other sentence. The terms still mention the send button for WhatsApp only.
- Boundary: source only; no legal advice, deployment, SQL or provider action. Not merged.
- Recovery: revert the merge commit.

## FM-CR-PRODUCTION-CONTENT-SOURCES-DELETION-20261231 — Account deletion without the Production content table
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 (account deletion verification, FM-CONTRACT-DISCLOSURE-DELETE-001); no data, schema or permission change.
- Source: Production has no `content_sources` table (confirmed read-only on 2026-12-31), but the deletion processor required it. The account was deleted, verification ended with `deletion_verification_failed`, the request stayed `processing` and no completion mail was sent.
- Scope: the processor accepts a missing `content_sources` only with `FANMIND_RUNTIME_ENVIRONMENT=production` while the source state is `preinstall`, and only for HTTP 404 with `PGRST205` or `42P01` naming exactly this table. Parity test with `dataDisclosureMetaExport.ts`. Staging, unknown and unset runtimes still require the table.
- Boundary: source only; no SQL, database write, workflow dispatch or deployment. The host needs the new processor and `FANMIND_RUNTIME_ENVIRONMENT=production` in its env file.
- Recovery: revert the merge commit.

## FM-CR-PRODUCTION-SETTINGS-CHECK-20261231 — Value-free Production settings check
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R3 (new read-only Production workflow); no data, schema, permission or server change.
- Source: preparation of the fanmind.ch switch-over; the Owner needs the state of the channel, reply, Creator and payment switches without reading values.
- Scope: manual, main-only workflow `production-settings-check.yml` on the Production runner, bound to the live release and the deployment concurrency group. Prints fixed states only; red when the runtime name is not `production` or a listed release switch is `true`. Tests with invented files; runbook `docs/operations/PRODUCTION_SETTINGS_CHECK.md`.
- Boundary: source only; no workflow dispatch, SSH, deployment or setting change. The running process is not inspected.
- Recovery: revert the merge commit.

## FM-CR-PRODUCTION-RUNTIME-ENVIRONMENT-20261231 — Add the missing Production runtime name
- Date: 2026-12-31
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 (writes the Production environment file as root; account deletion verification depends on the line).
- Source: settings check run 53028597195 reported `FANMIND_RUNTIME_ENVIRONMENT|missing`.
- Scope: manual, main-only workflow `production-runtime-environment.yml` (inspect, apply, rollback) that appends exactly this line, keeps owner, mode and all other bytes, and refuses every other state. Tests with invented files; runbook `docs/operations/PRODUCTION_RUNTIME_ENVIRONMENT.md`.
- Boundary: source only; no workflow dispatch, SSH, restart, build or deployment. Starting `apply` needs the Owner's approval.
- Recovery: `rollback` with the apply run id; revert the merge commit for the workflow.

## FM-CR-PRODUCTION-ACCOUNT-DELETION-WORKFLOW-20270101 — Protected manual start of the account deletion processor
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 (irreversible deletion of personal data in Production, root execution, public logs).
- Source: the reviewed processor is installed on the Production host, but no workflow starts it there.
- Scope: manual, main-only, owner-only workflow `production-account-deletion.yml` (check, dry-run, execute, resume; first run attempt only), bound to the live release, the checksums of the installed processor and its imports, and the deployment concurrency group. The processor's own gates stay unchanged; execute/resume need an extra confirmation naming the request and a clear dry run in the same run. The request id and unexpected input values are masked; only fixed codes are printed, so no list action. A lock held by the processor itself blocks a parallel run after a cancel; execute/resume need a numeric foreign Workspace count. Tests with invented data run in FanMind CI; runbook in `docs/mobile/ACCOUNT_DELETION.md`.
- Boundary: source only; no workflow dispatch, SSH, deployment, setting or database change. Setting the execution gate and hash secret is a separate workflow (next entry).
- Recovery: revert the merge commit; an executed deletion cannot be restored from source.

## FM-CR-FAN-VIEW-COMMENTS-VISIBLE-20270101 — Comments in the fan view are not overlooked
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner on the Staging site: a Facebook comment of a fan looked lost because the fan page opens the private chat and the comment sat behind a filter labelled "Post: <comment text>".
- Risk: R2 (user interface and wording); no database, permission, API, AI context or reply target change.
- Scope: source filters show their message count (with an accessible name); a comment is labelled "Kommentar:"/"Comment:" (filter, history badge, dashboard); below the filters a hint links to messages of the same channel that the chosen filter leaves out. The website shows the Creator labels Recommended/Softer/Stronger in German with the words of the app, display only.
- Boundary: filter keys, existing links and the private chat as start view are unchanged. No deployment.
- Recovery: revert the merge commit.

## FM-CR-PRODUCTION-ACCOUNT-DELETION-SETTINGS-20270101 — Switch account deletion on for one deletion and off again
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R4 (writes the Production environment file as root, creates a secret).
- Source: the processor needs the execution gate and a hash secret on the host.
- Scope: manual, main-only, owner-only workflow `production-account-deletion-settings.yml` (check, enable, disable). Creates a missing secret on the host and never replaces one; switches only the gate otherwise; atomic replacement with unchanged owner, mode and other lines; one root-only backup before the first change; no value in output or arguments; no restart. Tests with invented files; runbook in `docs/mobile/ACCOUNT_DELETION.md`.
- Boundary: source only; no workflow dispatch, SSH, deployment or setting change. Starting enable or disable needs the Owner's approval.
- Recovery: `disable`; revert the merge commit. The backup is only for a manual restore before the first deletion.

## FM-CR-FANS-OPEN-AND-REFRESH-20270101 — "Ersten Fan anlegen" opens the form; the list follows every change
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: two faults seen on the live Fans page with a test account.
- Risk: R2 (user interface and redirect addresses); no database, permission or data change.
- Cause of the stale list: a release builds with `NEXT_DEPLOYMENT_ID`, the running server does not have it. The browser therefore discards the data of a Server Action redirect and loads the address; an unchanged address with a hash loads nothing.
- Scope: Server Action redirects of the Fans pages with a hash (create, edit, archive, merge, delete notices, top-fan mark, contact page entries) carry a random meaningless `r` parameter (`src/lib/freshAddress.ts`). The empty-list button and the onboarding link are plain anchors. Browser spec `fans-create`; the core-flow job runs it a second time on a release-like build.
- Open, do not fix yet: the differing deployment ID stays on purpose. It may only be corrected once signing out through `/logout` clears the client cache, the Meta Pixel stays blocked without a page load, and the Dashboard is current after "Back".
- Open: with the same mismatch an action that only calls `refresh()` on the contact page reloads it, so unsaved drafts in its other tabs are lost (`contact-context-tabs` fails on such a build, also on main).
- Boundary: source only; no deployment, no server setting read or changed.
- Recovery: revert the commits.

## FM-CR-MOBILE-DEVICE-TEST-FINDINGS-20270101 — Understandable AI access message and reminder status after the first device test
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner device test of Android 1.0.1; PR #1703.
- Risk: R2 (wording, mobile user interface); authorization checks unchanged.
- Scope: `/api/ai/reply-suggestions` names a paused or archived Workspace as "not enabled" (403) instead of the generic contact error (404); `/api/ai/fan-analysis` uses matching plain wording; English copy added. Mobile: opaque tab bar; the reminder card no longer shows "Unbekannt", and `pushReminderStore.mjs` keeps late status replies and a previous account from overwriting the current state.
- Boundary: no access granted, no database, billing, consent or legal text change, no new app version, no build, no deployment. The mobile part reaches devices only with the next app version.
- Evidence: tests run the real routes and the store; independent review passed. Not checked on a device yet.
- Recovery: revert the merge commit.

## FM-CR-GERMAN-REPLY-LABELS-20270101 — German labels on reply suggestions
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner device test of Android 1.0.1 (badges "friendly", "warm", "helpful").
- Risk: R2 (wording); no change to reply text rules, permissions, data sent or schema.
- Scope: the reply prompt asks for German `label` and `tone`; the mobile app translates known English labels, including the three Creator labels, and hides a badge that repeats the headline.
- Boundary: the API labels of Creator replies stay unchanged; the website still shows them in English. No app build, no deployment.
- Recovery: revert the merge commit.

## FM-CR-THREADS-READ-PREVIEW-20270101 — Threads as a switched-off, Staging-only read preview
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner request of 2027-01-01 to add Threads next to Instagram.
- Risk: R3 (provider login, encrypted tokens, controlled schema file); nothing applied or activated.
- Scope: third provider in the existing TikTok/X connection path: official login, 60-day token with renewal, disconnect, and an ephemeral preview of replies below the five latest own posts plus mentions. Meta-signed deauthorize and data-deletion callbacks remove the stored connection. The protected Social schema workflow gains separate `verify-threads`/`apply-threads` actions. The card appears only while the switch is on or an account is connected. Contract: `docs/integrations/THREADS.md`.
- Follow-up (separate PR): hint to remove FanMind in Threads during account deletion, German date on the status page, bounded log lines for unsigned calls, and the app-secret rule in the TikTok/X contract.
- Runtime settings: `staging-meta-runtime.yml` gains the Staging-only actions `configure-threads` and `disable-threads`; not run yet, Production does not offer them.
- Boundary: no send scope, no direct messages (not offered by Meta's Threads API), no CRM records, no AI processing, no Meta app change, no App Review, no SQL applied, Production structurally blocked.
- Evidence: source tests with synthetic provider replies; no request to Meta was made.
- Open: Meta app setup, running the protected `apply-threads` action on Staging, server values, a real test with the Owner's account, then durable import into fans and inbox.
- Recovery: revert the merge commit.

## FM-CR-INBOX-COMMENTS-EASY-20270101 — Fan comments are easy to find in the inbox
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner finds direct messages in the inbox but not the comments of his fans under posts.
- Risk: R2 (user interface and wording); no database, permission, AI request, send or data change.
- Scope: views are named All, Direct messages, Comments and show the number of entries under the active channel, filter and search; comments are listed newest first; a message is shown once when preview and excerpt are the same; rows wrap instead of overlapping where the table does not fit (desktop and phone); in the comment view the row action is "Suggest AI reply" and opens the same fan page as before.
- Boundary: source only; no deployment. The AI request still needs the own click on the fan page.
- Recovery: revert the merge commit.

## FM-CR-FIRST-STEPS-20270101 — Simple start and plain help for new users
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner asks that new users, above all private testers, find their way without help, and that the help on the landing page and after login is reviewed separately.
- Risk: R2 (user interface and wording, two additional read-only queries under the existing row security); no database, permission, send, channel or price change.
- Scope: three first steps (add a fan, add a message, get a suggested reply) on the dashboard and fan list of Workspace owners with at most five contact entries, derived from saved data, gone when done or unknown; `/onboarding` shows the same steps; in-app help starts with short answers and moves connection diagnostics into one collapsed entry; the landing help shows fixed answers before the AI chat; the mobile start screen shows the same three steps and plain texts for accounts without a Workspace.
- Boundary: source only; no deployment, no app build. The steps name no channel because channels are switched off in Production.
- Recovery: revert the merge commit.

## FM-CR-META-SYNC-COUNTS-20270101 — Counts-only server log entry per Meta message fetch
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: a message request accepted late on Instagram did not appear; the stored counter shows 0 whether Meta delivered nothing, FanMind skipped by time or a message had no sender id.
- Risk: R2 (server diagnostics); no database, permission, import, send or interface change.
- Scope: each Facebook and Instagram conversation fetch writes one server log entry `Meta conversation sync counts` with channel, conversations returned, skipped by the time limit, checked and imported, messages imported and without fan sender id, whether a further page waits and whether the run completed. No names, ids, texts or tokens.
- Boundary: import behaviour unchanged. Late-accepted old conversations are still skipped: importing them needs a deletion block first, otherwise old conversations of deleted fans would return; separate item with a controlled database change. The channel view is unchanged, the server action returns no result to it. Source only; no deployment.
- Recovery: revert the commit.

## FM-CR-FAN-EDIT-MERGE-20270101 — Edit, merge, archive and bring back fans
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner asks to close the gaps in roadmap points 1 and 2 before the launch. The form to edit, merge and archive a fan existed but nothing led to it, and similar fans were not pointed out.
- Risk: R2 (user interface, existing contact writes of the Workspace owner, one additional read and one status write under the existing Workspace scope); no migration, permission, send or channel change.
- Scope: the fan list and the contact page link to the edit form; merging and archiving ask first; fans with the same name or readable handle are listed as possible duplicates and nothing is merged without the user; archived fans have their own view and can be brought back; archiving covers all channels of the fan. Editing now changes exactly the entries the list shows as one fan, keeps the sender ids that incoming messages are matched by and the note of each channel entry. The in-app help no longer swallows taps beside its button. A chat longer than the row cap of the server shows its newest messages instead of its oldest.
- Review follow-up: merging runs only through the database function merge_workspace_contacts(); where it is missing the merge is not offered and the former step-by-step path is removed. New messages and comments of a merged sender go to the fan that stays, each sender in an own chat. An archived or merged contact is never archived again. Archiving keeps the previous status and bringing back restores it, conversations first. Editing keeps the exact source channel, and selecting a channel again brings its entry back.
- Boundary: source only; no deployment. Follow-ups closed by archiving stay closed. Merging cannot be undone.
- Recovery: revert the merge commit.

## FM-CR-STAGING-META-SYNC-REPORT-20270101 — Read-only Staging report of Meta fetch errors
- Date: 2027-01-01
- Status: WITHDRAWN (2027-01-01): the Staging runner may not read the journal (run 53187362958, JOURNAL=blocked). Workflow, script, tests and list entry were removed again; replaced by FM-CR-META-SYNC-ERROR-CODE-20270101.
- Source: the Instagram fetch on Staging reports an error; the Meta error code is only in the server journal.
- Risk: R2 (server diagnostics); no database, permission, host change or application behaviour change.
- Scope: manual workflow `staging-meta-sync-report.yml` (main, owner actor, first attempt, exact commit, confirmation, Staging environment, 1/3/24 hours). It prints time, the counts of `Meta conversation sync counts` and, for a fixed list of fetch error titles, numeric code and the type from a fixed list (otherwise `other` or `none`). Entries that are not exactly the logged shape are reported as unparsed. Everything else in the journal is discarded; at most 100 entries.
- Boundary: source only; the workflow was not run. Errors thrown without a log entry (network, time budget, database) appear only through the counts.
- Recovery: revert the commit.

## FM-CR-META-SYNC-ERROR-CODE-20270101 — Short reason on a failed Instagram fetch
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: the Instagram fetch on Staging fails at Meta; only a general sentence was stored and shown, the reason stayed in the server journal.
- Risk: R2 (stored status text and channel view); no database, permission or provider request change.
- Scope: the stored Instagram sync error gets a suffix with the step (Gesprächsliste, Nachrichten or FanMind), HTTP status and only Meta's numeric code and error_subcode, or a fixed word for timeout and connection error. The channel view shows it in German and English next to the general sentence. No provider text, type, trace id, ids, URLs, names or tokens.
- Boundary: Facebook fetch unchanged. Older stored errors have no suffix and show as before. Source only; no deployment.
- Recovery: revert the commit.

## FM-CR-BACKUP-RECIPIENT-COMPARE-20270101 — Read-only comparison of the Production backup recipient
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: the owner approved on 2027-01-01 to compare the installed public age recipient with the one he confirmed, read-only and without printing it.
- Risk: R2 (backup configuration diagnostics); no database, permission, host change or application behaviour change.
- Scope: manual workflow `production-backup-recipient-compare.yml` (main, owner actor, first attempt, exact commit, confirmation, Production environment, no checkout, no sudo). It reads `/etc/fanmind-backup/recipient.txt` only and prints one of `RESULT=match`, `RESULT=different`, `RESULT=invalid_format`, `RESULT=not_readable`. Green only for `match`.
- Boundary: the repository holds only a digest of the beginning and end of the confirmed recipient, so `match` confirms those parts and the key format, not every character. `not_readable` also covers a failed or timed-out check. Source only; the workflow was not run.
- Recovery: revert the commit.

## FM-CR-BACKUP-RECIPIENT-COMPARE-READ-20270101 — Read the public recipient with sudo -n
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: the first run (53190136441) returned `RESULT=not_readable` because the runner user cannot read the file; the owner approved reading this one public key on the server.
- Risk: R3 (privileged read on the Production host); no database, permission, host change or application behaviour change.
- Scope: `sudo -n` only for the file type (`stat`) and at most 4097 bytes (`dd`, no link following) of `/etc/fanmind-backup/recipient.txt`, piped into node without sudo. Results add `RESULT=missing` and `RESULT=sudo_denied`; messages of sudo and stat are never printed.
- Boundary: no sudoers change, nothing written by the workflow, no other file. Source only; the changed workflow was not run.
- Recovery: revert the commit.

## FM-CR-INSTAGRAM-SYNC-THROTTLE-20270101 — Fewer Instagram calls and a pause after throttling
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: on Staging the conversation list arrived, the message fetch ended once in a timeout and once in Meta error 4/1349210 (HTTP 403) although the app quota showed 0 %.
- Risk: R2 (provider requests and stored status text); no database, permission or environment change.
- Scope: Instagram only. One call per conversation for at most 20 messages, no paging (Meta gives details only for the newest 20). At least 600 ms between the calls of one account. On throttle codes 4, 17, 32, 613, 80002, 80006 or HTTP 429 the fetch stops without retry, keeps time and cursor and pauses the connection for 60 minutes (or a short Meta wait hint, at most 24 hours); channel view, fan view, single fan fetch and catch-up respect it. The pause end is stored as a fixed marker in the existing sync error and kept in the server process; `updated_at` is not used because every row change moves it. A refused single conversation no longer stops the others; time and cursor stay unchanged then.
- Boundary: Facebook unchanged. A pause from a single fan or catch-up fetch lives only in the server process and ends with a restart. During a pause the internal catch-up route answers `retry` with the remaining seconds and the worker sets them plus 30 s (at most 86400) as the retry time, so a job uses one attempt per pause. The queue SQL is unchanged and still dead-letters at the fifth attempt: a pause met there, or a new throttle after every pause, ends the job. This needs the new worker file on the host; an older installed worker ignores the field. A pause end on another day names the date. Messages older than the newest 20 of a conversation are not imported. Source only; no deployment.
- Recovery: revert the commit.

## FM-CR-FAN-NAMESAKES-MERGE-STATUS-20270101 — Keep namesakes apart and choose the status of a merge
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: the acceptance of the contact merge on Staging showed two fans of the same name without handle as one fan, and a merge that lost the status of the source without a word.
- Risk: R2 (grouping of contacts in list, dashboard, inbox and the edit, archive, restore and merge actions); no database, permission or environment change.
- Scope: a name alone no longer joins two contacts. Entries belong together through the stored channel link, whatever their handles are and also over several entries, or through the same name with the same handle. Namesakes are suggested under "Mögliche Doppelte". Editing the internal notes of a channel entry keeps its link. Editing a fan changes only what was changed in the form, so a linked channel keeps its own handle, name, language, status and tags otherwise. The merge form shows the status that stays and asks when the two differ; without a valid choice nothing is merged. The status of the source is written to the target after the merge, a failure of this step is reported, and sending the form again completes it. A source archived meanwhile counts with its status before.
- Boundary: the merge SQL is unchanged, so merge and status are two steps. Older channel entries without handle and without a stored link are listed on their own and suggested as possible duplicates. No stored data is changed by this release.
- Recovery: revert the commit.

## FM-CR-CONTACT-MERGE-WITHOUT-WEBSITE-CHAT-20270101 — Install the merge function without website chat
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: a read-only check of Production found no `website_chat_message_receipts` (migration `20260808234500` not applied), so the script would have stopped with `contact_merge_function_table_missing`.
- Risk: R4 source (customer data); nothing applied.
- Scope: `20261231160000_merge_workspace_contacts.sql` no longer requires the table and uses it only when it exists. Same file, because it was never applied to Production. Forward and rollback accept the previous body `6d19358332af793df41b4e9185f9ea72` and the new `9c328366288d93c4b9ab1b52d58cea79`; script checksums and the evidence adapter follow. PostgreSQL 17 proof covers with and without the table and the upgrade.
- Boundary: no Staging or Production SQL, workflow run or deployment. Replacing the installed test version needs a separate approval.
- Recovery: revert the commit; where the new body was installed, run the new rollback script first.

## FM-CR-INSTAGRAM-SINGLE-WORKSPACE-20270101 — Instagram first for one own workspace
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner goal: Instagram on fanmind.ch shall later be switched on for exactly one own workspace first. Nothing is switched on by this change.
- Risk: R4 (channel access, incoming personal messages, Production controller).
- Scope: optional `FANMIND_INSTAGRAM_WORKSPACE_ID` (unusable value admits nobody) for start, callback, fetch/synchronise, reply, reply box, channel page and incoming events. Incoming Instagram events for a switched-off channel or another workspace are no longer stored. Production controller actions `enable-instagram`/`disable-instagram`; `subscribe-instagram-webhook` requires the nginx log boundary for `/api/webhooks/meta` first and asks for `messages` only. A failed account subscription after connecting is shown on the channel page.
- Quality review follow-up: no Instagram comment approval outside test systems; a broken-off re-subscription keeps the stored webhook state and the notice asks to connect again; the Production order with prerequisites and way back is documented.
- Security review follow-up: `enable-instagram` requires the limit in the live release; a switched-off channel is no longer synchronised; `subscribe-webhook` requires the same nginx log boundary; the controller job refuses a re-run by another actor; the Production settings check accepts `FANMIND_INSTAGRAM_ENABLED=true` only with one valid workspace ID.
- Boundary: source only; no workflow run, deployment, provider or database change. Without the variable the channel behaves as before, except that a switched-off channel no longer stores incoming Instagram events and no longer synchronises.
- Recovery: first run `disable-instagram` if Instagram was switched on, then revert the merge commit and deploy. Code without the limit would otherwise open Instagram to every workspace.

## FM-CR-FAN-IDENTITY-SCRIPTS-20270101 — Tell names and handles of every script apart
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: three remarks from the review of the namesake fix.
- Risk: R2 (grouping of contacts and the edit action); no database, permission or environment change.
- Scope: letters of every script count when names are compared. Handles are the same only when they differ in nothing but a leading @ and upper or lower case, so "anna.b" and "anna_b" are two fans. An edit form whose handle was changed in another window saves nothing and says so. Tags that differ only in upper and lower case keep their spelling when they were not changed.
- Boundary: older unlinked entries whose handles are spelled differently are listed on their own and suggested as possible duplicates when the name is the same. Incoming messages and the import find a contact by the exact sender id and do not use this comparison. No stored data is changed by this release.
- Recovery: revert the commit.

## FM-CR-PRODUCTION-INSTAGRAM-RECEIVE-SCHEMA-20270101 — Database addition for the Instagram receipt
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: the Production schema is older than the Staging schema the automatic Instagram receipt was tested on.
- Risk: R4 source (customer data, access tokens); nothing applied.
- Scope: `20270101120000_production_instagram_receive.sql` with rollback: two paging columns, unique external message and comment ids, one active binding per external account, and the two `(id, workspace_id)` keys the reply send log needs. It replaces the separate index file of draft PR 1733. Operator guide with backup contract in `docs/operations/PRODUCTION_INSTAGRAM_RECEIVE_SCHEMA.md`.
- Boundary: source only; no Production or Staging SQL, workflow run, deployment or channel switch. No catch-up queue, reply, WhatsApp, Threads or sales state.
- Evidence: `tests/production-instagram-schema-pg17.cases.mjs` on a rebuild of the older schema (before, target check, aborts including wrong index filters, column type and constraint, write lock, twice, reply send log afterwards, rollback). Runs in the PostgreSQL 17 job of `ci-fanmind.yml`, together with the reply log proof.
- Recovery: switch Instagram off, then run the rollback file; revert the commit.

## FM-CR-INSTAGRAM-OPEN-FOR-ALL-20270101 — Open Instagram for every customer later without a rebuild
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner goal: after Meta's approval Instagram on fanmind.ch shall be opened for all customers without code changes. Nothing is opened by this change.
- Risk: R4 (channel access for all customers, Production controller).
- Scope: explicit value `all` for `FANMIND_INSTAGRAM_WORKSPACE_ID`; controller actions `open-instagram-for-all` and `limit-instagram-to-one-workspace`; the settings check accepts one workspace ID or `all` and shows which; the comment login is refused outside test systems also by address; the contact page offers no Instagram refresh while Instagram is blocked.
- Preconditions to open: Meta advanced access and published app, data processing agreement, privacy text, Owner approval.
- Boundary: source only; no workflow run, deployment, provider or database change. In Production (also without a runtime name) a missing variable now admits no workspace; Staging, test and development are unchanged.
- Recovery: before rolling back to a release that does not support `all`, run `limit-instagram-to-one-workspace` first. Otherwise `limit-instagram-to-one-workspace` or `disable-instagram`; to revert the code, first run one of them so that `all` is no longer stored, then revert the merge commit and deploy.

## FM-CR-PUBLIC-ROADMAP-CONTACT-DATA-20270101 — Describe clean contact data as it is online
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: editing, archiving and merging fans went live on fanmind.ch on 2027-01-01 (release 76217621).
- Risk: R1 (public text); no status, price, channel or behaviour change.
- Scope: the public roadmap says in German and English that possible duplicates are pointed out and merged by the user, and that contacts can be edited, archived and restored. All entries keep their status; the internal roadmap is unchanged.
- Recovery: revert the commit.

## FM-CR-ARCHIVED-FAN-FOLLOWUPS-20270101 — Hide the follow-ups of an archived fan instead of closing them
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Risk: R2 (reads and archiving of fans); no SQL, no permission, provider or AI change, no change of stored rows.
- Scope: open follow-ups of an archived fan no longer appear in any list, badge or count of the web app. Archiving no longer sets them to "done", so they are back when the fan is brought back. Follow-ups closed by an earlier archiving stay closed. The list of completed follow-ups names an archived fan as such instead of showing an id. A completed follow-up of an archived fan cannot be reopened, and the fan form says that the follow-ups of a deselected channel are hidden.
- Dependency: the mobile app reads the table itself and needs the same filter. Push reminders are switched off; before they are activated, their target check must leave out archived fans as well.
- Recovery: revert the commit; follow-ups of fans archived meanwhile would then show as open.

## FM-CR-INSTAGRAM-REVIEW-WORKSPACE-20270101 — One extra workspace while Meta reviews the app
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner goal: during Meta's app review exactly one further workspace (the reviewer account) may use Instagram next to the own one.
- Risk: R4 (channel access for a second workspace, Production controller).
- Scope: `FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID` with `FANMIND_INSTAGRAM_REVIEW_UNTIL` (at most 60 days), effective only beside a limit to one other workspace; controller actions `allow-instagram-review-workspace` and `remove-instagram-review-workspace`; scope changes clear the entry; the settings check shows active, expired or none. Replying is unchanged.
- Boundary: source only; no workflow run, deployment, provider or database change. No reviewer ID exists yet.
- Recovery: `remove-instagram-review-workspace`, then revert the merge commit and deploy.

## FM-CR-STAGING-META-REPLY-SWITCH-20270101 — Switch reply by click on the test site
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Owner goal: switch Facebook and Instagram reply by click on staging.fanmind.ch on and off, only for the own workspace.
- Risk: R4 (outgoing messages, Staging database, Staging runtime).
- Scope: Staging controller actions `enable-meta-reply` / `disable-meta-reply` (one workspace required, abort without `meta_reply_send_requests`, snapshot and restore) and workflow `meta-reply-schema-staging.yml` that verifies or applies the pinned reply SQL on Staging `vshyhvgcmrlagvfnvomc` only.
- Boundary: source only; no workflow run, SQL, deployment, message or Production change. Builds on the Threads controller change of PR 1729.
- Recovery: run `disable-meta-reply`, then revert the commit. Removing the table needs the owner's approval.

## FM-CR-MOBILE-ARCHIVED-FANS-20270101 — The app leaves archived fans and their follow-ups out
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: reading the app after fanmind.ch got edit, archive and merge for fans.
- Risk: R2 (reading and display in the mobile app); no database, permission or environment change.
- Scope: follow-ups of an archived fan are not open in the list, today's list, the counters and the fan page; they stay stored and return with the fan. Archived fans are not counted as contacts and do not block the duplicate check. The fan page shows German status labels and a note for archived fans, without edit and follow-up actions. A Mobile CI step checks the query addresses.
- Boundary: only reading and display; no stored data is changed. Server push delivery and the website are unchanged. Not built or tested on a device; the filters were not run against a real database.
- Recovery: revert the commit.

## FM-CR-INSTAGRAM-CUSTOMER-ACCESS-20270101 — Instagram token renewal
- Date: 2027-01-01
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Bernd wants Instagram reception for all customers, not only the own account.
- Risk: R3 (stored provider tokens); no permission, switch or sending change.
- Scope: renew Instagram Login tokens within 30 days of expiry, checked twice a day by the server process; expiry date and reconnect notice on the channel page. The indexes Production lacks are in `20270101120000_production_instagram_receive.sql`, a separate change.
- Boundary: source only; no SQL, no deployment, no Meta setting changed, App Review not submitted. Renewal is not tested against Meta.
- Recovery: revert the merge commit; renewed tokens stay valid.

## FM-CR-ADMIN-FIVE-AREAS-20270102 — Admin area in five areas with open tasks first
- Date: 2027-01-02
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Bernd finds the admin area confusing and wants the admin to change settings quickly.
- Risk: R1 (presentation of protected admin pages).
- Scope: the admin pages are grouped into Übersicht, Kunden, Geld, Einstellungen and Technik with unchanged addresses; the overview lists open work and marks unreadable data as unavailable; the dark background is restored; controls without a function are removed from payments and packages. New admin pages belong in the `areas` list of `AdminTabs.tsx`, enforced by `tests/admin-navigation.cases.mjs`.
- Boundary: no permission, API route, database, switch or environment change; the customer list is unchanged; no deployment.
- Follow-up: quick switches on the settings page and one searchable customer list, each as its own change.
- Recovery: revert the merge commit.

## FM-CR-ADMIN-FOLLOWUP-20270102 — Admin review follow-ups
- Date: 2027-01-02
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: independent review of PR 1743 and the planned paid-but-not-activated alert.
- Risk: R1 (presentation of protected admin pages, tests).
- Scope: critical warnings stay on the admin overview until acknowledged, other warnings until read; both come from one query for open warnings, whatever their age, and the operations page lists them with their buttons and reports a failed confirmation; the operations page names which parts of the Stripe setup are missing, without values; the admin gate test covers every server action and runs on Windows paths.
- Boundary: no permission, API route, database, switch or environment change; no deployment.
- Recovery: revert the merge commit.

## FM-CR-ADMIN-QUICK-SWITCHES-20270102 — Quick switches on the admin settings page
- Date: 2027-01-02
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Bernd, "Der admin sollte generell etwas schnell Einstellungen und umstellen können".
- Risk: R2 (a platform admin can stop AI, visitor help and new demos for everyone).
- Scope: `/admin/settings` starts with switches for AI, visitor help and the free demo and with the AI cost warning amount; every switch asks before it changes anything for customers. `src/lib/featureSwitches.ts` stores the choice next to the runtime settings file. Channels and sales are shown with their state only. The "Betrieb" menu takes its color from the worst open warning of all, a cut-off warning count shows "+", and blocked buttons look blocked.
- Boundary: a switch adds a stop and never overrides a server setting; without a saved choice nothing changes; a file that cannot be read keeps the last known choice and blocks saving, and only without a known choice everything is off. Each change is written to the existing `operations_audit_log`; a failed entry never stops it. Staging keeps its own file, which both deploy copies and the release recovery leave alone. No database schema change, no environment change, no deployment, no sales or channel activation.
- Recovery: turn the switch back or revert the merge commit.

## FM-CR-LOCK-STOPS-PROCESSING-20270102 — A lock set by an admin stops website chat, AI and writing
- Date: 2027-01-02
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: security review of the admin area. "Sperren" stored `billing_manual_override = true`, and the processing rule let an override through before it looked at the lock. Reproduced in tests: website chat and write access stayed open.
- Risk: R3 (access to customer Workspaces).
- Scope: the shared processing rule refuses `manual_suspended` before temporary access, grace and overrides; "Sperren" stores the override as `false`, so that the existing database rules also recognise the lock. Workspaces that were locked earlier are covered by the shared rule. Recording a payment also sends the access the page showed, so that it never ends an internal test access unnoticed; the same payment sent twice is reported as recorded. "Sperren" remembers the access before the lock in `billing_suspended_reason`, and "Entsperren" restores exactly that instead of always `active`; when it is unknown or Stripe ids exist (reports are discarded during a lock) the admin has to choose. An unsettled purchase (reason `stripe_*`, directly or underneath a manual lock) is never lifted by unlocking, a recorded payment or the internal test access; only the two actions of the payment alert end it. Locking and unlocking are written to `operations_audit_log` with admin, Workspace id, access before and after and the choice, without customer data; if only this fails, the change stays and the page says so. A locked customer cannot save master data, open the onboarding or start a purchase.
- Boundary: no database, permission, package, environment or live change; `suspended` after a failed payment keeps its rules. Workspaces locked earlier keep the stored override, so database rules that run on their own recognise them only after the next "Sperren".
- Recovery: revert the merge commit.

## FM-CR-ADMIN-SEEN-LOCK-20270102 — A page loaded earlier never overwrites a newer access
- Date: 2027-01-02
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: security review of the customer list; a second admin page could undo a lock that was just set.
- Risk: R2 (platform admin actions that grant access).
- Scope: granting free access, the internal test access and unlocking and the AI limit send the access the page showed (status, lock, permanent or expiry, AI limit, kind of access). If it changed since then, nothing is saved and the page says so; the same request sent twice still counts as saved. A page without the field keeps working, but never lifts a lock. Recording a payment reports success and a lock that stays. A recorded payment keeps a lock that an admin set by hand. Follow-ups for Daily: a failed save names the state that still applies, a test site without a Daily file says so, and Daily changes appear in the history of the settings. Starting or ending the internal test subscription never lifts a lock, and a guarded save counts only with exactly one confirmed row.
- Boundary: locking stays possible at any time. Same routes and platform-admin check. No database, access rule, environment or deployment change. For free access and the AI limit the comparison happens right before the unchanged database function, so a change within that moment is not seen.
- Recovery: revert the merge commit.

## FM-CR-STAGING-DAILY-SETTINGS-20270102 — The test site keeps its own Daily setting
- Date: 2027-01-02
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: finding while building the quick switches; the test site used the settings file of the live site.
- Risk: R2 (Staging deploy copy and release recovery leave one more file alone).
- Scope: without an explicit path the Staging runtime reads and writes `/var/www/fanmind-staging/.fanmind-runtime-settings.json`; both deploy copies and the release recovery exclude it. The confirmation of an admin action collapses wide gaps in a customer name, so that it cannot fake a second line. The internal test access says when only the e-mail confirmation was saved, and the customer number on the overview is left out while memberships are missing.
- Boundary: the live path and the Daily rules stay the same; a missing file still means Daily is off. No database, environment or deployment change.
- Recovery: revert the merge commit.

## FM-CR-ADMIN-CUSTOMER-LIST-20270102 — One searchable customer list for the admin
- Date: 2027-01-02
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: Bernd, "Denn sie ist unübersichtlich" and "Der admin sollte generell etwas schnell Einstellungen und umstellen können".
- Risk: R2 (platform admin page; the existing access actions move to another place on the page).
- Scope: `/admin/billing?tab=customers` shows accounts and Workspaces once each with a working search, a status filter and the actions of the opened customer, instead of three lists. Blocking and the internal test access ask first. All accounts are loaded (up to 1,000) instead of pages of 50; an incomplete list is named as such. Team members of somebody else are shown as such, without access buttons. Blocking and the internal test access ask by name and e-mail, also on the customer page; blocking, unblocking, the internal test access and the e-mail confirmation report whether they were saved. Confirming a single admin message is refused when it changed or was confirmed since it was shown.
- Boundary: the same protected routes, server action and platform-admin check as before. No database, access rule, billing, environment or deployment change; search terms stay in the browser and never enter a URL.
- Recovery: revert the merge commit.

## FM-CR-ADMIN-WARNING-GROUPS-20270102 — Equal admin warnings as one row
- Date: 2027-01-02
- Status: SOURCE_COMPLETE_PENDING_PR_CI
- Source: coordinator finding from live operation: 527 open old warnings, 515 of them the same failed backup.
- Risk: R2 (a platform admin confirms several messages at once).
- Scope: the admin overview and `/admin/operations` show identical open messages of the backup worker as one row with number, first and last date and a confirmed "acknowledge all" for exactly that row. Switch follow-ups: turning something off works even when the file cannot be read, then until a restart and marked as not saved; after a lost file the warning stays until every earlier choice is saved again, for example with "Stand so übernehmen". An unsaved "off" that is on again after a restart is reported. The operations monitor writes `updated_at` when it reopens or resolves a case.
- Boundary: only messages of the backup worker; every other case, above all payment cases, keeps its own row and click. Only the ids of the row, and of those only what is still open, of the same severity and unchanged since it was shown. Nothing is deleted. No database schema, access rule, environment or deployment change; no message is confirmed by this change itself.
- Recovery: revert the merge commit; every message keeps its row with the time and the admin who confirmed it.

## FM-DEC-MOBILE-TESTER-START-20261231 — Android tester start resumes now
- Date: 2026-12-31
- Status: CONFIRMED
- Source: Bernd's explicit instruction in the project thread: the tester start is no longer postponed until the handover to Gerhard and begins now.
- Decision: resume Android (`ch.fanmind.app`) closed testing, tester recruiting, the 19-check device acceptance, screenshots and store preparation, aiming for publication readiness by 2027-01-31.
- Boundaries: every build that could cost money, every upload, review submission, rollout, production-access request and portal declaration still needs Bernd's separate yes. Tester addresses, credentials and private data never enter Git. Changes go through a branch and pull request.
- Still open for the owner: whether the test runs on the existing 1.0.0 AAB or on a new 1.0.1 build. A merged 1.0.1 source is not an authorized build.
- Supersedes: FM-DEC-021 for Android only, and the timing wording in `docs/mobile/GOOGLE_PLAY_HANDOFF.md` and `docs/mobile/STORE_TESTER_PROGRAM.md`. iOS/TestFlight and Push delivery stay deferred.

## FM-DEC-021 — Mobile only after company registration
- Date: 2026-09-19
- Status: ACCEPTED
- Source: Bernd explicitly states “Das handy kommt ganz am schluss wenn die firma angemeldet ist.”
- Decision: defer every remaining Mobile/Handy activity until after company registration: no new signed build, device acceptance, Push completion/provider delivery, Play tester cohort, Store production request, iOS signing or TestFlight. Preserve all existing artifacts and accepted evidence.
- Current priority: finish Web registration/login with Platform-Admin free CRM grant, then Facebook/Instagram and other approved Social connection/message-ingestion work. Payment remains deferred until the company is registered.
- Supersedes: only FM-DEC-015 / FM-MOB-OWNER-CREATOR-SOCIAL-20260910 timing for resuming Android; it does not erase existing Mobile implementation/evidence or close the Mobile gate.

## FM-DEC-018 — Creator connects through the platform and returns to FanMind
- Date: 2026-09-11
- Status: CONFIRMED
- Source: Bernd confirms FanMind login -> select a channel -> connect own platform account -> retrieve permitted messages, and requests continued Social work without another Backup detour.
- Decision: platform username/password and any MFA are entered only on the official provider page. FanMind receives scoped authorization, never the provider password. Existing provider sessions may skip a redundant login. Return to the chosen channel; attempt the first supported X preview once from server-confirmed connection state, never from a forged callback query alone.
- Boundaries: TikTok profile consent is not messaging permission. Instagram's existing authorized account/DM path remains distinct from unverified App Review and future complete platform support. One account keeps one writing style (FM-DEC-016). Provider apps/consent/budget/legal proof are not supplied by the desired journey. Backup incident remains open separately; no red control or history is erased.

## FM-DEC-017 — TikTok and X/Twitter now
- Date: 2026-09-11
- Status: CONFIRMED
- Decision owner: Bernd
- Decision: add TikTok and X/Twitter to the current Creator/Social implementation scope under FM-DEC-015. FM-DEC-016 remains binding: one Creator account, one text writing style across channels; managers remain later.
- Boundary: official own-account authorization only; TikTok Login/profile access is not a DM capability. X has a separately permissioned, metered read API. Real provider/app/legal/Staging evidence is not supplied by this scope decision. Discord and unrelated Phase 8 remain deferred.

# FanMind Decision Log

## FM-DEC-016
- Date: 2026-09-11
- Status: ACCEPTED
- Source: Bernd clarifies that each normal user is the Creator represented by their own account, every account has exactly one personal writing style, and only a manager may supervise multiple Creator/user accounts and their channels. "Voice" means written expression, not sound or a real voice.
- Decision: one user/Creator account = one Workspace = one current writing-style profile. Vocabulary, sentence structure, punctuation, emoji use and expression belong to that account. Revisions improve the same style; they are not a menu of different identities. Every suggested reply and connected channel uses that same account style.
- Manager boundary: a future manager access may operate across separately authorized Creator accounts/channels. Every action remains bound to the selected Creator's Workspace, writing style, fan knowledge and history; never use the manager's personal style or a pooled style. Existing roles/manager switching are not activated by this clarification.
- Terminology: use "Schreibstil" / "writing style" in product explanations. Existing internal voice/fingerprint identifiers refer to text only. No audio, speech synthesis, voice recording or voice cloning is in scope.
- Reply variants and legacy prompts: Recommended/Softer/Stronger are alternative replies within the same style, not three styles. Existing company prompts and legacy reply profiles may supply compatible business context or conversation goals, never an additional Creator identity/style. Verify the legacy UI and runtime interaction before Creator activation; this documentation does not prove that migration/acceptance is complete.
- Supersedes: ambiguous "Creator-Stimmen"/voice wording and any reading of legacy reply profiles as permission for several styles in one Creator account. FM-DEC-015's Creator/Social-before-Android priority and later manager/team/roles scope remain.
- Related tasks/change: FM-CREATOR-001 / FM-CR-030.

## FM-DEC-015
- Date: 2026-09-10
- Status: ACCEPTED
- Source: Bernd explicitly resumes Creator Intelligence and Facebook/Instagram/OnlyFans plus AI replies with human handoff now, and places Android completion afterwards.
- Decision: develop Phase 7b Creator foundations and the selected Social/handoff work now in parallel workstreams; Android follows these increments. Further unrelated Phase 8 work stays deferred. Paid activation stays DEFERRED_BY_OWNER until actual tax/UID facts exist; do not ask again while deferred.
- Supersedes: FM-DEC-013's implementation-after-sales prerequisite and the earlier non-Social/Mobile-before-Social development order only. Phase labels and real sales acceptance requirements are retained; no gate is marked accepted by reprioritization.
- Scope: define all six Creator data/model/authorization contracts first, then extend the existing reply pipeline. Reuse existing Meta and manual Copy-&-Open paths; no scraping, automatic sending, inferred provider/legal approval, new Android build or paid activation.
- Owner clarification in the same session: each Creator gets an independent FanMind account/Workspace. Enforce one Creator profile per Workspace; reuse existing workspace_id isolation and billing. Team access, extended roles/rights, auditable approvals and multi-workspace administration are later phases, not part of this increment.
- Related tasks: FM-CREATOR-001, FM-SOC3-001, FM-SOC7-001 and the existing Website-AI handoff task.

## FM-DEC-014
- Date: 2026-09-10
- Status: DONE
- Decision: permanently offer Starter Flex (EUR 990 setup + EUR 312/month), Starter 12 months (EUR 0 setup + EUR 312/month) and Daily (EUR 0 setup + EUR 1/day).
- Source: owner's explicit three-price/full-release instruction.
- Supersedes: only the previous rule restricting Daily to an exceptional 24-hour public beta; historical beta receipts remain valid for their original scope.
- Boundary: existing net-price basis, monthly commitment distinction and Daily cancellation/no-referral terms remain; no invented tax/UID/legal/provider evidence or automatic customer payment.

## FM-DEC-013
- Date: 2026-09-10
- Status: DONE
- Decision: Phase 7a required Social channels -> technical Sales Handoff to Gerhard -> Phase 7b Creator Intelligence & Sales Assistance -> further Phase 8 work.
- Reason: Owner explicitly placed the reviewed Creator expansion after the sales handoff but before Phase 8.
- Scope: `creators`, Creator-scoped fan/conversation/channel relationships, versioned Creator voice/playbooks, commercial fan evidence, conversation states, automatic Creator context in the existing reply pipeline and later confirmed-chat feedback.
- Boundary: scheduling only; FM-CREATOR-001 remains DEFERRED until FM-SALES-001 is accepted. It is not required_for_sales. Existing disabled Website-AI foundations remain historically started; no feature, schema, price, provider or Production activation is authorized by this decision.
- Supersedes: only wording that made all Phase 7 work a pre-sales requirement or placed further Phase 8 work immediately after Sales Handoff. Prior accepted work and FM-DEC-011's historical Website-AI start remain valid.

Decisions are append-only. If a decision changes, add a new entry that explicitly supersedes the old one.

## FM-DEC-001
- Date: 2026-08-19
- Status: DONE
- Decision: GitHub repository state plus `project-memory/` is the durable technical project memory; conversational memory is supplementary only.
- Reason: Prevent duplicate implementation attempts and loss of micro-history across chats/sessions.

## FM-DEC-002
- Date: 2026-08-19
- Status: DONE
- Decision: New user ideas enter through `CHANGE_REQUESTS.md` before scope is silently changed.
- Reason: Preserve execution focus while ensuring ideas are never lost.

## FM-DEC-003
- Date: 2026-08-19
- Status: DONE
- Decision: A completed task is not reopened or rewritten merely because a later feature is related; later scope receives a new change/task ID.
- Reason: Keep historical completion truth intact.

## FM-DEC-004
- Date: 2026-08-19
- Status: DONE
- Decision: Restore drills never target Production or shared Supabase Staging and should not spawn another restore server by default.
- Reason: Maintain isolation and avoid restarting already completed infrastructure work.

## FM-DEC-005
- Date: 2026-08-22
- Status: DONE
- Decision: Self-hosted Restore workflow CA-path controls are pinned to `/etc/ssl/certs/ca-certificates.crt` and `/etc/ssl/certs`, validated as canonical root-owned non-runner-writable system truststore objects before checkout; `GIT_SSL_NO_VERIFY` remains unset.
- Reason: Empty CA-path exports override truststore discovery and caused run `32568632008` to fail, while simply removing the variables would permit ambient runner values to influence the R4 checkout boundary.

## FM-DEC-006
- Date: 2026-08-22
- Status: DONE
- Decision: Successful protected read-only run `32582640853` advances the Restore state machine to `TARGET_COMPATIBLE`, but it never implies or authorizes `DB_RESTORED`. The database workflow requires a new exact R4 authorization and fresh mutable-evidence preflight.
- Reason: Resource checksum and read-only catalog/TLS evidence prove readiness only; the next state changes the isolated database and remains a separately protected risk boundary.

## FM-DEC-007
- Date: 2026-08-22
- Status: DONE
- Decision: Database-Restore run `32594374666` consumed its exact authorization and may not be retried. Its pre-write receipt-bound failure creates a separate extension-baseline R4 boundary: provision and verify the exact five-extension/97-record contract first, then require a new exact authorization for any later database Restore.
- Reason: Independent evidence proves the target stayed empty and clean, while the deterministic 2-of-5 extension mismatch would make an unchanged retry fail again. Separating provisioning from Restore preserves least privilege, rollback and evidence clarity.

## FM-DEC-008
- Date: 2026-08-23
- Status: DONE
- Decision: The successful separately authorized extension-only transaction closes the receipt-bound 2-of-5 blocker but does not advance the state machine beyond `TARGET_COMPATIBLE`. Any database Restore remains a new exact R4 authorization with fresh mutable-evidence preflight.
- Reason: The controller proved exact extension and ACL fingerprints while explicitly not dispatching a Restore, reset or JIT/workflow and not writing Production/Supabase Staging. Preserving the transition boundary prevents extension evidence from being overstated as restored data.

## FM-DEC-009
- Date: 2026-08-29
- Status: DONE
- Decision: `iOS-TestFlight` is removed from the current Phase-6 completion scope and moved to Phase 8. Phase 8 remains `not started`; the move is a roadmap/future-scope assignment only. Existing native iOS code, simulator/prebuild CI and other cross-platform foundations remain intact.
- Supersedes: only the prior current-finishline requirement that FM-MOB-001 must complete iOS/TestFlight before the through-Phase-7 finishline can close; it does not supersede native iOS implementation evidence.
- Reason: Owner explicitly deferred TestFlight to Phase 8 while keeping the current Mobile work focused on the Android/current-finishline path.

## FM-DEC-010
- Date: 2026-08-30
- Status: DONE
- Decision: Repository-only iPhone App Store preparation may proceed before Phase 8. This includes metadata, public HTTPS support, privacy/review/tester handoffs and a future screenshot plan. It does not start Phase 8 and authorizes no iOS build, signing, TestFlight, App Store Connect submission or iPhone acceptance. Complete Android acceptance and final Android screenshots are moved behind a real download/install from the Google Play test track; the verified Android `1.0.0` AAB must not be rebuilt.
- Supersedes: only the FM-DEC-009 wording that could be read as deferring every iOS Store document until Phase 8, and the earlier device-handoff sequence that placed the complete 19-check Android run before Play-track availability. It does not supersede the Phase-8 boundary for signed iOS/TestFlight/device work.
- Reason: Owner wants useful Store preparation to continue during Google account review, currently has no iPhone for real testing, and explicitly wants Android acceptance to cover the Store-delivered artifact.
## FM-DEC-011
- Date: 2026-09-03
- Status: DONE
- Decision: The embeddable Website AI assistant belongs to Phase 8. Its existing disabled security, session, one-way widget and ingestion foundation means only this Phase-8 workstream is already started; iOS/TestFlight and later channel integrations remain deferred. The target includes AI dialogue, a fail-safe handoff to the FanMind user with the complete conversation, optional consented visitor email capture and manually controlled reply delivery.
- Reason: The owner confirmed the product scope and roadmap placement after the Android closed-test release.

## FM-DEC-012
- Date: 2026-09-08
- Status: DONE
- Decision: Bernd confirms all existing FanMind prices have already been created and configured. Treat price creation/configuration as complete; do not recreate products/prices, reprice or ask for the same setup again.
- Boundary: This does not supply missing model/quality/quota/financial evidence, approve real payments or activate paid AI tiers. Those separate completion gates remain open.
# FM-DEC-019
- Date: 2026-09-14
- Decision: Daily is a manually controlled internal beta, not a permanent public offer. It retains EUR 0 setup + EUR 1/day, daily cancellation, no referral discount and the compatible `internal_daily_test` engine/Price. There is no automatic countdown or expiry.
- Admission boundary: only a Platform Admin may enable new Daily admission after complete server-side readiness. When disabled, Daily is absent from public surfaces and new provisioning/checkout; direct links and stored preferences cannot bypass the switch.
- Existing-customer boundary: disabling admission never cancels, suspends or hides an existing Daily subscription/workspace. Existing customers retain billing, cancellation, invoices and product access under their individual lifecycle.
- Supersedes: FM-DEC-014 only where it described Daily as the third permanent public offer. Starter Flex and Starter 12 Months remain permanent public offers and all existing consent, Tax, Workspace, Billing and Production gates remain.

# FM-DEC-020
- Date: 2026-09-15
- Status: DECIDED_NOT_ACTIVATED
- Decision: Daily costs exactly EUR 1 gross per day for the customer. VAT, where applicable, is included in that EUR 1 customer-facing total and is not added on top.
- Boundary: this price basis is an owner decision, not Tax or Billing readiness. The current Stripe Price/Tax configuration, registrations, invoice behavior and cross-border treatment must be reconciled and accepted before a real Daily checkout can open. No existing Price is silently relabeled and no Production payment is authorized by this decision.
- Related work: FM-CR-037 and the retained AI/Billing/Legal/Tax acceptance gates.

## FM-DEC-022
- Date: 2026-09-20
- Status: DECIDED_NOT_ACTIVATED
- Decision: exactly one stable Owner/User-bound Workspace may later receive the default-off `chat_admin_multi_character=true` capability. ChatAdmin is a feature name, not Platform Admin, and grants only own-Workspace Character CRUD/image/manual-message/reply access.
- Invariants: every normal account remains one Workspace/Creator/writing style; `creators.workspace_id UNIQUE`, normal replies, CRM, Admin, Billing, Operations, Social and Mobile semantics remain unchanged. Platform Admin does not imply ChatAdmin and ChatAdmin never implies Admin/service-role/RLS bypass.
- V1: manual OnlyFans copy/paste only, server-loaded exact Character revision and isolated Workspace/Character/fan/conversation context, measured AI suggestions and manual copy/send. No provider login/API/scraping/auto-send or automatic learning.
- Rollout: controlled unapplied schema and repository UI/API/tests only. Staging/Production apply, exact stable Workspace/User grant, private Storage policy acceptance and any real provider integration remain separate reviewed work.

## FM-DEC-023 — Owner-manual merges #1158 and #1160
- Date: 2026-09-22
- Status: CONFIRMED
- Source: Bernd explicitly confirmed in chat that he manually took over and merged both PR #1158 and PR #1160.
- Classification: both merges are deliberate OWNER_ACTION merges by `Bernds-tech`; do not attribute the merge action to the autonomous Builder.
- PR #1158 `Reconcile God Mode post-merge state`: final head `e04e97e763dcb02f3c39cdfd12756476f9d175ac`; owner merge at 2026-09-22T19:36:08Z; merge commit `11abb9a1081e702a23334fcd7bdf5d18dc5be58b`.
- PR #1160 `Fix Creator privacy post-merge review findings`: final head `d354b200f4be6f81ce4a51616eb2f77e8e4b30d5`; owner merge at 2026-09-22T19:57:44Z; merge commit/current main `ae5a3bd2e8e75c9c9d4f55b821b2bbdaf1e452c6`.
- #1160 post-merge evidence currently observed on exact merge: Deploy `35777147018`, Browser E2E `35777146982`, CodeQL `35777146947`, God Mode Gate `35777146832` and Final Go-Live Readiness `35777327881` succeeded. Read-only Production Audit `35777327823` reports `PRODUCTION_RUNTIME_VERIFIED=true` on exact release `ae5a3bd2e8e75c9c9d4f55b821b2bbdaf1e452c6` and is red only for the pre-existing `production_audit_backup_latest_stale_or_empty` Operations finding.
- Owner-evidence rule: when Bernd explicitly states that he personally merged a named PR, that statement is authoritative Owner evidence that the merge was intentional, manually accepted and owned by him. If GitHub confirms the merged state, classify the scope as `OWNER_ACCEPTED_MERGE`; do not reopen or repeatedly report a missing pre-merge independent-review/merge-authorization requirement solely for that already owner-accepted merged scope. Runtime/provider/Staging/Production acceptance remains separate and still requires its own evidence. Protected APPLY/ACCEPT, payment/provider actions, capability grants and unrelated scope remain separately gated.
- Anti-loop rule: do not recreate either merged source scope merely because a later reconciliation is required. Any missing evidence is handled as bounded reconciliation/countercheck, not a rebuild of #1158 or #1160.
## FM-DEC-024 — ChatAdmin completion first
- Date: 2026-09-26
- Status: ACTIVE
- Source: Bernd explicitly set the order: ChatAdmin completion -> Creator Intelligence -> free Admin-CRM access -> synthetic Admin-CRM lifecycle acceptance -> Social and Sales.
- Effect: prioritize the authorized ChatAdmin manual Staging flow over the previously earlier Admin-CRM owner action. Complete existing accepted free access without re-registration/regrant; retain the distinct synthetic lifecycle before additional real grants.
- Boundary: priority does not close any gate, revive consumed broad Creator work, invent provider/legal evidence or resume Mobile. Derive any next Creator engineering increment as a bounded task from existing requirements after ChatAdmin; remaining protected actions retain exact target controls.

## FM-DEC-026 — AI Capacity Billing v2
- Date: 2026-09-30
- Status: DECIDED_NOT_ACTIVATED
- Decision: FanMind base packages are EUR 99 / 199 / 312 and each contains a monthly AI cost budget. Customer-selectable AI modes are Fast, Balanced and Premium. The former KI Plus +100 / KI Ultra +200 product model is superseded by purchasable AI capacity. Internal consumption is based on actual model/token/provider cost. Included monthly capacity expires; separately purchased capacity survives the monthly reset under a separately defined validity rule; included capacity is consumed first. Top-ups target approximately 33% gross margin.
- Superseded open parameter: the exact included AI budgets were initially left unset; FM-DEC-027 now fixes the starting values at EUR 15 / 30 / 50 for capacity_99 / capacity_199 / capacity_312.
- Boundary: this decision does not activate Production payments, top-ups, tax treatment, Stripe changes or migrate existing customers. Existing Plus/Ultra source/data may be reused for migration but no longer defines the target customer product model.
- Canonical design: docs/operations/AI_CAPACITY_BILLING_V2.md.

## FM-DEC-027 — Capacity-v2 included AI budgets
- Date: 2026-09-30
- Status: DECIDED
- Decision: The starting included AI cost budgets per authoritative billing period are EUR 15 for capacity_99, EUR 30 for capacity_199 and EUR 50 for capacity_312.
- Accounting values: 1 EUR = 100,000,000 EUR microcents; therefore the canonical ledger values are 1,500,000,000 / 3,000,000,000 / 5,000,000,000 EUR microcents.
- Scope: these values satisfy the previously open package-budget decision in FM-DEC-026. They do not by themselves activate package sales, AI runtime, top-ups, customer migration or Production.
- Review rule: later budget changes require a new explicit decision and apply prospectively to future authoritative billing periods; settled historical usage is not rewritten.


## FM-DEC-028 — Zero-Friction autonomous development
- Date: 2026-10-02
- Status: ACTIVE
- Source: Bernd explicitly approved the adaptive R1-R4 execution model and the initial FanMind Workspace Builder permissions/boundaries.
- Decision: FanMind uses risk-proportional execution. R1 MICRO uses the zero-friction repository path without mandatory Planner, separate Guardian, full Project-Memory preflight, lock/receipt or broad unrelated CI. R2 STANDARD uses targeted project context, relevant CI and a short countercheck; Planner/Guardian are conditional. R3 CONTROLLED and R4 PROTECTED retain the stronger evidence, recovery, authorization and protected-boundary controls.
- One-task rule: every autonomous run handles exactly one bounded task and then stops. A second independent task requires a new run/trigger.
- Project Memory rule: Git is the detailed code-change history. Project Memory records durable project truth: status, architecture/product decisions, blockers, significant failed approaches, lasting dependencies, runtime/provider facts, authorization boundaries and next actions. Ordinary R1/R2 commit history is not duplicated there.
- Builder permissions: GitHub read/write for development with write actions still subject to configured confirmation controls; Supabase only where development requires it; no unrestricted Production, Billing/payment, secret/credential, destructive-data or provider-permission authority.
- Build-until-boundary: safe repository engineering may proceed autonomously through implementation, tests, diff, PR and CI up to a protected boundary. Crossing Staging/Production APPLY, payment activation, destructive mutation, provider activation, signing/store or equivalent protected actions requires the applicable R3/R4 process and current authorization.
- Supersedes: the universal full-preflight/lock/receipt interpretation of Execution Policy v5 and Project Memory Protocol v7 for ordinary R1/R2 repository work. It does not weaken any existing protected Production/Billing/Restore/destructive/Auth/RLS/tenant-isolation/no-auto-send boundary.
- Canonical implementation: `project-memory/EXECUTION_POLICY.md` v6 and `docs/operations/FANMIND_WORKSPACE_BUILDER.md`.


## FM-DEC-029 — Token-efficient single-agent orchestration and autonomous green merge
- Date: 2026-10-03
- Status: ACTIVE
- Source: Bernd explicitly chose the higher-autonomy model after validating the Workspace Builder in real runs.
- Decision: Normal FanMind automation defaults to one Workspace Builder/Manager run that sequentially performs task selection, planning, implementation, relevant verification and the ordinary R1/R2 countercheck. Separate Planner/Supervisor/Navigator/Guardian agents are not mandatory default workers and are invoked only when the applicable risk class or contract requires true independence.
- Current dispatch interpretation: the Orchestrator selects each new independent task. The Builder owns planning, implementation, verification and permitted merge within the assigned task. The current [transport contract](../docs/operations/FANMIND_EVENT_MANAGER_DISPATCH.md) controls automated dispatch.
- Merge rule: for R1/R2 repository work, the Builder may autonomously merge when all checks required for the affected scope are green, the PR is mergeable, the final diff matches the bounded task, no unresolved review/countercheck blocker remains and no Protected Boundary is crossed. Green required CI is the default merge signal; unrelated/non-applicable checks are not added as extra blockers.
- Post-merge rule: verify the new main, reconcile only durable project/task/lock/next-action state that changed, then end the run. One run still handles exactly one bounded development task.
- Protected-state boundary: a merge never authorizes Production deployment, payment/Billing activation, provider activation, secrets/credentials, permission grants, destructive/irreversible data actions, Restore writes or other R3/R4 protected actions.
- Efficiency intent: reduce repeated context loading and token cost by keeping ordinary work in one agent/run while preserving independent evidence only where it materially changes risk.
- Repository continuity: implementation decisions, durable state changes, blockers and next actions are recorded in Project Memory; ordinary commit history stays in Git.


## FM-DEC-030 — Sealed Production deployment transition
- Date: 2026-10-11
- Status: DECIDED_NOT_ACTIVATED
- Decision: Pushes and merges to `main` must not trigger Production deployment. During the transition, `.github/workflows/deploy-fanmind.yml` remains manually visible but has no inputs, always reaches only a GitHub-hosted failing seal job and keeps the preserved Production job unreachable behind literal `if: false`.
- Audit boundary: only the daily read-only audit resolves the actually running Production SHA from `/api/version`; manual and successful-deployment audit bindings retain their exact existing contracts.
- Boundary: no release or rollback controller is activated, no Production runner is reachable from the new workflow version, and no merge, dispatch, runner, Environment, secret, permission or Production action is authorized. Historical workflow versions are not neutralized by this source change; their runner access must be secured before a separately approved transition.


## FM-DEC-031 — Company-dependent actions deferred; repository Phase 7b continues
- Date: 2026-10-17; Status: CONFIRMED; Source: explicit Owner instruction in this session.
- Decision: until complete company details including ATU/UID and necessary external registrations exist, defer every dependent action. No Mobile/Store approval, Stripe/Billing activation, external Social app registration, tax or company verification. Preserve tasks, accepted artifacts and all unfinished gates; do not delete or mark deferred work completed.
- Scope: reinforces FM-DEC-021 and the paid-activation limits of FM-DEC-015; narrows earlier Social work permission only for company-dependent external registration/approval. Repository-based Creator Intelligence, ChatAdmin, Sales Playbooks and conversation-control completion continues with synthetic tests.
- Boundaries: no live data/provider calls, protected deployments, migrations or automatic merges. This decision supplies no target/provider authorization and creates no second queue.

## FM-DEC-ROADMAP-SEPARATION-20261021
- Date: 2026-10-21; Status: CONFIRMED; Source: explicit Owner instruction for PR #1349.
- Decision: Public FanMind landing roadmap contains only FanMind product features. ChatAdmin development status belongs to a separate internal roadmap. The two workstreams retain their shared repository, existing authorized code access, interfaces and reusable components; this is planning/documentation separation, not technical isolation.
- Evidence: PR #1349 changes `AGENTS.md` and `docs/roadmaps/PRODUCT_ROADMAP_SEPARATION_2026-10-21.md`. Track completion independently as implemented, tested, live and sales-ready; do not infer public FanMind completion from ChatAdmin changes.
- Boundary: No Production activation, schema, permissions, provider, billing, deployment or customer-data change authorized by this decision.

## FM-DEC-LEAN-CI-20261124
- Date: 2026-11-24; Status: CONFIRMED; Source: Owner request for Lean Execution reform.
- Decision: PR-triggered FanMind CI and ChatAdmin media acceptance are the canonical automatic checks; manual diagnostics remain available. Remove redundant branch-push triggers, not test coverage or required check identities.
- Scope: PR #1550; source only. No Production, Staging, database, provider, payment or permission changes. Runtime and release acceptance requirements remain unchanged.

## FM-DEC-LEAN-CI-LEGACY-20261124
- Date: 2026-11-24; Decision: legacy reconciliation regression tests run once in required FanMind CI on PRs, and remain in Project Memory Quality on scheduled/manual runs. Live reconciliation validation remains mandatory in both paths where currently defined. No change to protected admission, package manifest, required check names or test assertions.

## FM-DEC-LEAN-CI-INTEGRATIONS-20261125
- Date: 2026-11-25; Decision: required PR CI executes the release integration suite minus the three tests already owned by Operations; coverage regression binds actual workflow command to the complete manifest suite. Standalone integration and deployment commands, native PostgreSQL execution, package bytes and protected admission remain unchanged.

## Monthly release preparation retries — 2026-11-29

When the artifact preparer counts source checks, GitHub-confirmed failures of its earlier preparation jobs on the exact candidate are excluded from that preparation check. Each exclusion requires the matching workflow, commit, suite, and executed job. Required Main and PR checks, the Staging deploy and acceptance evidence, and the separate Production preflight still apply. The failed runs remain in GitHub's history.

This records the retry failure after the successful Staging deploy and read-only acceptances on `f4af6be49fafb12be8e04aa0b0d722039ca0d9d6`. Evidence: [initial preparation](https://github.com/FanMind/FanMind/actions/runs/46305111921), [blocked retry](https://github.com/FanMind/FanMind/actions/runs/46306240214), [correction](https://github.com/FanMind/FanMind/pull/1565).

## Support Staging disclosure acceptance — 2026-11-29

The controlled customer acceptance checks the central profile PDF introduced by the existing disclosure flow. Verify the old Support export redirects there. Use the existing two isolated fixtures and require each PDF to include its own synthetic Support marker and exclude the other fixture's marker. Keep PDF bytes in memory and retain the existing cleanup. The initial Staging run failed at the retired JSON expectation and independently confirmed cleanup. Evidence: [Support acceptance run](https://github.com/FanMind/FanMind/actions/runs/46309395470).

## Monthly SQL evidence for checkout and workspace recovery — 2026-11-29

The existing read-only monthly SQL workflow can verify the pinned Capacity checkout contract and existing-workspace provisioning recovery. Checkout verification requires the exact private RLS table, constraints and service-role-only RPC. Provisioning reuses the controlled recovery postflight and verifies both RLS relations and the existing-only invoker RPC. Missing or drifting objects block admission. The workflows, migrations and activation gates retain their existing apply and authorization boundaries.

Monthly release evidence distinguishes full Support and media exercises from their UI-only, schema, probe and recovery modes. Check the successful application and cleanup steps from the exact workflow attempt. The Support test keeps its original failure code through cleanup and reuses the actor's validated erase snapshot. Its recovery mode checks the failed workflow, fixture ownership, exact synthetic turns and sequence before using the existing authenticated erase route. It cannot create conversations or provide a functional acceptance result.

The draft uses the admission allowlist for source-only evidence, including the existing browser test directories and exact library test suffix. Runtime source, SQL and package manifests still require explicit evidence.

## FM-DEC-FUNCTIONAL-PACKAGES-20261202
- Date: 2026-12-02
- Status: ACCEPTED
- Source: Owner assignment for the five FanMind functional packages.
- Decision: run Customer and Billing, Creator Workspace, Social, Operations and Recovery, and Pilot Integration as outcome-based assignments. Assign a single accountable executor for each package. Reuse existing work and evidence, continue independent steps around blockers, and retain the established authorization and target controls. The existing Execution Policy governs this work.

## FM-DEC-CAPACITY-PACKAGE-CHANGE-20261202
- Date: 2026-12-02
- Status: ACCEPTED
- Source: Owner approval of the FanMind package-change rule.
- Decision: upgrades and downgrades take effect in the next regular Stripe billing period. The current paid package remains effective until that boundary. The agreed 99, 199 and 312 EUR net packages are billed at their full price on renewal, with no proration or setup fee. Included credit expires with its period and the next paid period grants its new included budget once. Purchased credit retains its original terms, and in-flight reservations settle against their original allocations. Payment failure keeps the new package unavailable until payment is confirmed.
- Scope: repository implementation and authorized Sandbox tests. External contract approval, protected installation, paid Production activation and real charges retain their separate requirements.

## FM-DEC-CHATADMIN-SEPARATION-20261228
- Date: 2026-12-28
- Status: APPROVED_SCOPE / IMPLEMENTATION_IN_BRANCH
- Source: Bernd explicitly requested that ChatAdmin be preserved in its independent private repository and removed from FanMind after preservation.
- Decision: ChatAdmin application uses the separate `Bernds-tech/ChatAdmin` repository; verified historical source archive at commit `4e143d1fbbbaf353329227200e9564aff187c5fc`. FanMind removal is staged in `chatadmin-separation-20261228`. Old application routes, dashboard link, Client tests, provider preflight and nine obsolete staging workflow entrypoints are removed. Former ChatAdmin live acceptance cannot substitute for FanMind acceptance.
- Privacy: legacy account erasure, data export and storage confidentiality remain required while historical records exist. Keep the existing database schema, old migration/audit evidence, storage guard, media-host proof and media/RLS regression until independent legacy-data handoff is established. No production data was deleted or copied.
- Release: Main remains untouched at `aa651a6e0fb625a807fd96accf00416fc160f5c6`. Existing production/staging deployment and approval gates remain; no live deployment authorized by this branch-only record. Separate ChatAdmin runtime/owner/data access acceptance is still outstanding.

- Separation update 2026-12-28: former ChatAdmin browser suite, live Manual/Media runners and model policy removed from the FanMind branch. The historical manual-flow runner remains only as non-executable byte-pinned evidence under `project-memory/legacy-evidence/`. Its pure SQL generation functions are now offline test fixtures; prepare/verify/cleanup/absence query hashes exactly match the original synthetic fixture. Future FanMind release explicitly disables the retired runtime flag. Shared legacy data schema, erasure, disclosure and Storage safeguards are not retired. The graphical FanMind redesign remains outside GitHub per Owner decision and is not included in this branch.

## FM-DEC-CAPACITY-START-PRICE-20270101
- Date: 2027-01-01
- Status: APPROVED_SCOPE / SOURCE_PREPARED
- Source: Owner decision in the FanMind project.
- Decision: the first 20 customers pay 49.90 EUR net per month for 12 months, with the same content as FanMind 99, and 99 EUR afterwards. FanMind 199 is offered only once detailed analytics and campaigns are finished. The own content of FanMind 312 is undecided; its sale is held back as a precaution, not by Owner decision.
- Implementation: reply suggestions, fan analysis, the website assistant and the signed-in support chat reserve and settle Capacity credit for capacity customers. The start price is switched off. See `docs/operations/CAPACITY_START_PRICE.md`.
- Addition 2027-01-02: Owner asked to prepare Stripe live mode with sales still locked. Source prepared: switched-off start-price coupon in Checkout, refusal of new Starter checkouts with a live key, payment states in the settings check and a never-run Production install path for the credit schema.
- Safety boundary 2027-01-02: new Daily checkouts on the live site also stay closed until the package sales open. Existing Daily subscriptions and the admin switch are unchanged.
- Owner decision 2027-01-02: the start price is given through single-use voucher codes that the Owner creates in the admin area and passes on. With Owner approval the live coupon `FanMindStartpreis` was created; no codes exist and sales stay locked.
- Owner request 2027-01-02: vouchers may also give completely free access, for a chosen time or permanently. Source prepared and switched off; Owner decision the same day: 5 USD of AI per free customer and month to start with, adjustable per customer by an admin.
- Addition 2027-01-02: a manual, never-run Production install path for the empty voucher table `free_access_codes` is prepared as source. Running it needs the Owner's separate yes.
- Addition 2027-01-02, source only, before the first sale: website chat limits per visitor and Workspace, no credit held by aborted replies, reliable usage counting, only the intended start-price vouchers accepted, and the free AI limit ends when an admin records a payment.
- Addition 2027-01-02, source only: a first package payment with any discount other than the start price activates nothing and stays visible in the admin overview until an admin settles it; nothing is refunded automatically.
- Addition 2027-01-02, source only, before the first sale: a refund or dispute finds its customer through the payment, locks the running package and alerts the admin, who can continue it only while the current invoice is paid and no dispute is open. FanMind refunds nothing itself. No database change beyond the unapplied retention file.
- Foreign discount at the first payment: a platform admin can accept exactly one paid invoice ("Trotzdem freischalten"). It reuses the stored signed events and the protected finish function, is audited first and never refunds.
- Addition 2027-01-02, source only: the audit log of a cancellation or its withdrawal names the customer by ID, no longer by email address. Existing entries are unchanged; changing them needs the Owner's separate yes.
- Scope of the source change: no database change, deployment, provider activation or sale is authorized by this record. The coupon above is the only approved Stripe object.

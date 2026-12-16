## FM-STG-SMOKE follow-up confirmation disappeared during navigation

The [one-time Staging run](https://github.com/FanMind/FanMind/actions/runs/49796759846)
on `213dca7c603886944046a748d833ae03eae8c4b4` lost the follow-up suggestion
card during a navigation to the same fan page. Both suggestion save handlers
started a second refresh after their server actions had already revalidated
the fan page. A local Chromium test that interrupts this extra request
reproduced the disappearance of the suggestion card. Both handlers now rely
on the server action's revalidation. The browser test checks each confirmation
and reads both saved results in the corresponding tabs. The Staging run
proved zero test residue and revoked the temporary Member credential.

## FM-STG-SMOKE reply generation triggered an extra fan analysis

The [one-time Staging run](https://github.com/FanMind/FanMind/actions/runs/49688496029)
on `f89c225506c2379b72a21a4defb64ad15aac17f4` reached the direct 404 checks
for Owner and Member. The browser audit caught a blocked, unexpected
`POST /api/ai/fan-analysis` before reply generation. The database verified zero
test residue and the temporary Member credential was revoked.

The FanMind reply button now calls only the reply endpoint. Its server reads
existing acceptable analysis reports alongside the stored conversation.
The local browser regression blocks any extra analysis request and requires
zero such requests. The Staging acceptance still requires its own run.

## FM-STG-SMOKE browser navigation to the retired CSV page aborted — 15 December 2026

The [one-time Staging run](https://github.com/FanMind/FanMind/actions/runs/49571884807)
on `2658053531fa29724aacb4dcaa4b56a437d5d549` passed the copy assertions,
then Chromium aborted navigation to `/fans/import` before Playwright could
assert the response status. An independent public GET returned HTTP 404.
Use the signed-in browser context's request client to require a direct 404
with redirects disabled for both Owner and Member. The Staging run proved
zero test residue and revoked the temporary Member credential.
FanMind does not offer CSV. Use the existing manual-channel icon and remove
the retired public CSV asset. The former import URL remains an absence check.

## FM-STG-SMOKE reply card locator lost the copied state — 15 December 2026

The [one-time Staging run](https://github.com/FanMind/FanMind/actions/runs/49563270271)
on `5e694de2c122ed5085e6554792c81a64d670899b` bound the test identities and
received the real AI suggestions. The browser assertion lost the first card
when the copy button label changed from “Antwort kopieren” to “Kopiert”.
The database verified zero test residue and the temporary Member credential
was revoked. Keep both button labels in the reply-card filter, then assert the
exact copied state on the same first card. Hosted acceptance remains open.

## FM-STG-SMOKE core browser acceptance stopped before login — 15 December 2026

The [one-time Staging run](https://github.com/FanMind/FanMind/actions/runs/49532406996)
on `05e5643a5840514f3f2e6164ca1d235e0559df8a` passed release binding,
the read-only rollout baseline, Member-boundary verification and fixture
preparation. GitHub rejected the npm script banner in `GITHUB_ENV` during
identity binding and skipped the browser acceptance. Fixture cleanup and
revocation of the temporary synthetic Member credential both passed.

[PR #1643](https://github.com/FanMind/FanMind/pull/1643) makes the existing
identity command silent. A local check produced exactly the two expected
environment assignments. The next hosted attempt requires the corrected
commit on Staging and its own authorization.

## FM1425 CRM first hosted browser pass — 14 November 2026
Two browser assertions failed after the layout revision: the compact two-column
Fan profile now fits the old 520px viewport, and exact label text on a select
includes its options in the test selector. Exercise profile scrolling at 380px
and use the combobox accessible name for Zielordner; keep the overflow, save,
isolation and mobile width assertions. Other 50 component/boundary tests passed.

## FM1425 Owner rejected the previous presentation — 14 November 2026
Prior technical layout checks did not establish an understandable CRM for the
Owner. The Owner explicitly requests Models on the left, Fans next, conversation
on the right, with media/prices inside Model settings and a quiet dark interface
like the supplied reference. Replace the chat/media toggle; preserve selected
fan and unsent inbound text when merely visiting settings. Abort pending AI
generation at that boundary and retain revision/authority checks. Upload trials
are paused by Owner until this graphical revision is reviewable. Historical
media/desktop PASS must not be reused as acceptance of the new navigation.

## FM1425 first custom-policy save reports failure after commit — 14 November 2026
The first policy INSERT omitted return=representation; PostgREST committed but
returned an empty201 body, and mediaRest JSON parsing failed. Actual reload
confirmed the stored rules. Request representation for this one existing INSERT;
keep all authorization/revision checks. A faithful route regression reproduces
503 before repair and200 afterward. Actual custom-dialogue acceptance is still
open after a fail-closed reply_price_not_permitted result; no guard bypass.


## FM1425 long Character sidebar overflow — 14 November 2026
Actual authenticated Staging acceptance on f8a3737f measured a 205px Character
list with 265px scrollWidth for the reserved long synthetic names. The implicit
grid track used the card minimum width, clipping its management menu. Allow the
card to shrink with min-width:0; existing name ellipsis and mobile 178px card
minimum remain. No access/schema/provider/runtime flag change. Verify desktop
geometry and retained mobile horizontal navigation independently; this is not
a complete media or mobile Staging acceptance.

## FM1425 real media-tab layout failure — 13 November 2026
Actual authenticated Staging media UI on610566fa showed Gespräch/Bilder as
full-height side columns: workspaceMain remained the default horizontal flex
container after the media tab/library siblings were added. Set only its flex
direction to column; tabs stay above the remaining scrollable media panel.
Existing narrow-screen display:block remains unchanged. No second library,
provider, schema, resource, access or flag change. Core Retention correction1483
and active base/catalogue/video gates are preserved; upload acceptance is still
blocked by Chrome extension file-URL access. Desktop/mobile PASS remains pending.

## FM1425 additive-media retention prerequisite — 13 November 2026
Actual activation43484135999 stopped before control although the target schema
was exactly extended. Recursive SQL comparison rejected the independent media
addition against the fresh daily30a2da24 receipt. Retention43484424494 returned
already_completed; no receipt was rewritten. Small Owner-approved correction
admits only the addition with existing pinned SHA256, preserving every other
dependency and target/schema/status/freshness gate. Actual source equivalence,
positive addition and all dependency/body/deletion/rename negatives pass.
Disposable PG17 executes real retention before/after media apply with identical
Support catalogue, expired-row deletion and recent-row preservation; native CI
runs the same case. Common Mainebae223a includes Instagram1481. No schema
reapply, host installation, direct flag bypass, provider analysis or Production
change. Protected activation and practical acceptance remain pending.

## FM1425 proc identity parser regression — 13 November 2026
The installed probe identity matcher was independently reproduced as overescaped: valid proc Uid/Gid rows could not match. Replace only that matcher with literal exact four-ID patterns, validate real proc rows and malformed negatives. No identity check removed; target proof remains mandatory.

## FM-FAIL-CHATADMIN-FAN-POSTFLIGHT-20260927
- Date: 2026-09-27
- Status: OPEN_RECONCILIATION
- Task: FM-CHATADMIN-003 / issue #1219.
- Original evidence: PR #1221 merged at `aa1a69bc254734ca0578d145ae78f6177cd6c7f2`; review-thread audit identified parent-authority, exact policy/RPC, index, constraint, trigger, column-grant and readiness-contract concerns. No Staging/Production write occurred.
- Correction: PR #1222 hardens fail-closed parent checks and binds the fan catalog contract to controlled SQL. Its PG17 test now exercises positive VERIFIED plus negative PARTIAL outcomes for disabled base RLS, disabled trigger, weakened policy, missing required index and column INSERT privilege.
- Verification: exact code/test head `06c1034ae4038f5f3b47fb3db421e04fc8ac5cb0`; all eight listed PR workflows succeeded, including PG17. Independent review remains pending and PR #1222 is Draft; therefore the merged #1221 findings are not considered closed yet.
- Boundary: no Staging apply/runtime activation, Production mutation, provider/customer mutation or auto-send occurred.
- Next: obtain independent exact-head review, resolve any findings, and reconcile only after review/merge. Keep issue #1219's protected Staging acceptance separate.
## FM-FAIL-CREATOR-TARGET-RECOVERY-SUDO-20260927
- Date: 2026-09-27
- Status: RECONCILED_FAIL_CLOSED
- Task: FM-CREATOR-001 / NBA-CREATOR-FOUNDATION-TARGET-TRANSITION-RUNTIME.
- Attempt: protected run `36321009852`, attempt 1, on exact main `8bf23be6af739086354c58548ea43c3910c17ee1` after authenticated issue #874 command consumption.
- Result: authorization and exact Staging deploy succeeded. Target classification returned DRIFT, so APPLY was not requested and runtime was skipped. Recovery job `108624950593` then failed before runtime mutation because its ordinary file `test/stat/cmp/install/rm` commands used sudo, while the runner permits passwordless sudo only for the narrow service commands.
- Secondary diagnostic defect: the transition output exposed only DRIFT and not the validated differing sections/blockers needed to determine the exact catalog mismatch without private artifacts.
- Safety: SQL APPLY count 0, runtime activation count 0, Production mutation count 0. This is not target or runtime acceptance. Receipt: `project-memory/receipts/creator-target-transition-runtime-36321009852-1.json`.
- Correction completion: PR #1214 final head `9ad10f2600d9b0b829f052287f81a202ef933383` merged normally as `bc85493f8fc25ff90c965208bd20c7dc64641158`; the Staging deploy user now owns the persistent recovery snapshot, `sudo -n` is restricted to allowed service commands, exact recovered release/authenticated `available:false` are required before reopening admission, and diagnosis emits only validated bounded drift tokens. The source correction is complete; the historical target attempt remains failed safely with DRIFT unresolved.
- Review correction: the first PR head also attempted to request another transition command before resolving known DRIFT, used a global consumed marker, and let manual recovery reopen RPC admission after service-active only. Merged PR #1214 separates a read-only diagnosis command, scopes replay to exact main, requires current READY_NOW transition authorization, and proves exact release plus authenticated `available:false` before deleting recovery evidence or restoring grants. The next state is OWNER_ACTION_REQUIRED diagnosis, not another source correction.
- Do not repeat: do not rerun the consumed transition command, request another transition while DRIFT is unresolved, broaden passwordless sudo, log raw/private catalogs, or treat DRIFT/deploy/service-active success as APPLY/runtime acceptance.

## FM-FAIL-CREATOR-TRANSITION-PG17-20260927
- Date: 2026-09-27
- Status: RESOLVED
- Task: FM-CREATOR-001 / NBA-CREATOR-FOUNDATION-TRANSITION-GENERATOR.
- Attempt: PR #1209 exact head `d7aebf7d749487e1e23a9f104f5869f86e84784d`, FanMind CI run `36281083473` / native PostgreSQL 17 job `108512884231`.
- Result: repository-only checks passed, but the native fixture stopped before the transition proof because it called unavailable `digest(bytea, unknown)` without installing `pgcrypto`. Exact-head review also proved that `--sql` emitted an extra newline, the accepted parent/provider/profile pins were not independently frozen, and a caller could replace the precondition classifier.
- Cause: the synthetic fixture used an extension function outside the workflow contract, while the artifact and precondition APIs trusted values derived from mutable current sources or a caller-supplied classifier.
- Correction: use PostgreSQL 17 core `sha256`, connect the synthetic unknown role to a seeded authority principal and verify its actual catalog row, bind generation to the accepted PR #1207 reference and source-contract hashes, make classification non-injectable, and hash the exact CLI bytes. Code and tests stay in the same PR; a fresh exact-head CI and independent review are required before merge.
- Do not repeat: do not install an unnecessary extension, weaken the native gate, reuse old-head green checks, or treat generated current-source hashes as immutable acceptance pins.
- Resolution: PR #1209 correction head `176efc9bfaf84b75b72591abb6a4bcc453e4a58c` passed FanMind CI `36284679968`, native PostgreSQL 17 job `108523066296`, exact-head independent review and all nine required workflows, then merged as `08fba825d1228d5b57ff0d145919b6bdb51d7504`. The historical failed head remains negative evidence and is not reclassified as success.

## FM-FAIL-CHATADMIN-ACCEPT-FIXTURE-20260926
- Date: 2026-09-26
- Status: RESOLVED
- Task: FM-CHATADMIN-002 / NBA-CHATADMIN-STAGING-ACCEPT.
- Attempt 1: protected run `36238536613` / job `108394659516`, exact main `7655aed2cae6ff3588207fee6f2227fd5b8db41c`, passed mode/contract/same-run schema VERIFY and then stopped before acceptance mutation with `CHAT_ADMIN_ACCEPTANCE_ERROR=fixture_identity`.
- Cause: all ten required protected Staging synthetic fixture variables were empty.
- Negative proof: immediate independent Staging postcheck showed capability/character/conversation/message = 0/0/0/0.
- Resolution: owner populated the ten protected Staging environment variables. The same workflow run was re-run as attempt 2 / job `108396358120`; DB/RLS acceptance and cleanup passed, and the independent postflight again proved 0/0/0/0.
- Superseded workaround: repository fallback PR #1188 was closed unmerged. Do not merge/recreate it or rerun the empty-variable attempt.

## FM-FAIL-META-PROD-PLACEHOLDER-20260919
- Date: 2026-09-19
- Status: RECORDED_NOT_REPEATED
- Task: FM-SOC3-001 / FM-CR-045
- Attempt: real Production Facebook connect from the existing granted FanMind account.
- Expected: FanMind redirects to the real FanMind Meta app, Meta authorizes the managed Page, then the callback returns to FanMind and saves/imports the connection.
- Actual: the external OAuth URL exposed only non-secret example placeholders for App ID and callback host; Meta returned “Ungültige App-ID”. No FanMind social connection was created.
- Cause: non-empty placeholder ENV values were misclassified as “configured”.
- Recovery: source must reject placeholders before external navigation; then owner securely configures the real Meta app/callback/server values and repeats only the Facebook connect. Do not repeat login with the placeholder URL or weaken provider checks.
- Safety: Facebook credentials entered on facebook.com were not supplied to FanMind or chat; no DB/payment/Mobile mutation occurred.

## FM-FAIL-ADMIN-CRM-SYNTHETIC-SEQUENCE-20260919
- Date: 2026-09-19
- Status: RECORDED_NOT_REPEATED
- Task: FM-REG-003
- Failure class: acceptance sequencing deviation, not migration failure.
- Expected: synthetic confirmed-noncustomer permanent/temporary/blocked/login/direct-read lifecycle before first real grant.
- Actual: first real permanent grant occurred after green Production DB postflight but before that synthetic lifecycle was recorded; subsequent login exposed FM-CR-043 routing to paid Billing.
- Safety/result: the real Workspace is correct, 0-EUR and has no Stripe binding. Preserve it; no rollback/delete/regrant. Block any additional real Admin-CRM grants until synthetic acceptance exists.
- Recovery: source-only FM-CR-043 hotfix, then same-account read-only retest; synthetic lifecycle is a separate later authorized acceptance action.

## FM-FAIL-025
- Date: 2026-09-13
- Status: BLOCKED
- Area: FM-OPS-001 / FM-CR-036, GitHub PR creation transport.
- Observed: the connected GitHub API published source head 988bbb2db534566352e060f2ccf08b4455308365 on fix/production-systemd-empty-arrays-20260913 with the exact locally verified tree cedbf5b58865b910e6ee746c84f3639d168f0b45. PR creation returned internal errors/read timeouts with documented argument forms. Each attempt was followed by a read-only lookup; no PR exists for this branch and latest repository PR remains #1113.
- Distinction: this is a technical transport failure, not a reported automatic-approval rejection. Existing owner publication/review/rollout authority remains active. Do not infer a merge, deploy or reboot from branch publication.
- Next: owner may create the already prepared branch-to-main PR through the prefilled GitHub compare page; then resume exact-head review/CI and normal rollout. Check for an existing PR before any retry to avoid duplication. No direct-main write or bypass of the Browser skill's prohibition on plugin-failure fallback.

## 2026-09-11 — Supabase inherited service-role grants
- Context: FM-CR-032 / protected Staging Apply 34590217929, reviewed main 3df6f5f8. Verify 34590000782 had passed with schema absent; initial plain-PG17 proof did not model schema-specific Supabase default ACLs.
- Result: apply_indeterminate_verify_before_retry, no automatic retry. Independent read-only catalog check at 10:40:58 UTC confirmed both tables absent and zero Social functions.
- Evidence: target pg_default_acl gives service_role ALL on new public tables, including TRUNCATE/REFERENCES/TRIGGER/MAINTAIN. The original SQL reset browser grants only, so its limited DML GRANT did not remove these inherited extras. Exact comparison with temporary reference tables correctly rejects that difference.
- Correction: explicitly revoke existing table grants from service_role too, then grant the four required DML privileges. Add the observed defaults to real PG17 setup and prove that an added service-role TRUNCATE grant still fails verification. No global defaults or existing objects are changed.
- Do not repeat: do not loosen the ACL comparison, re-run old Apply, assume commit from an unclear response, or use ad-hoc target DDL. Complete new-main protected Verify/Apply/Postflight after current CI and review.

## 2026-09-11 — Meta browser fixture configuration
- Follow-through: job 103228269190 reached the external redirect after enabling the synthetic key, but Playwright only routes the first URL of an HTTP redirect chain (confirmed in installed official typings). Replace the second provider route mock with an actual static HTML response on the existing separate local fixture origin. The test still crosses an origin under the unchanged app CSP and never needs a real Meta request.
- Context: FM-CR-032 / PR #1103, isolated synthetic browser job 103226861219 in run 34588101442.
- Evidence: TikTok/X steps including return and initial X read completed; the Instagram connection button stayed disabled because the local fixture lacked its encryption key. This is the intended configuration guard, not a reason to force-click or weaken it.
- Correction: add a deterministic synthetic 32-byte key and both local callback URLs only to the explicitly acknowledged local Playwright server environment. Real app credentials, provider calls and target configuration are unchanged. A fresh browser run is required.

## 2026-09-11 — controlled Social schema index comparison
- Context: FM-CR-032 / PR #1103, head 66e56ebd07cd18cb8684dbe6f98da0e3804529cd; isolated PostgreSQL 17 CI only, no target SQL applied.
- Evidence: FanMind CI 34588059915 / job 103226733395 rejected the reference comparison with `social_index_drift` before the forced-postflight rollback checkpoint; the runtime Social isolation tests passed.
- Correction: normalize PostgreSQL's `pg_temp` alias as well as numbered temporary-schema names. An additional-index mutation must still be rejected by the real database test. The complete apply, rollback and postflight proof remains pending a fresh CI run.
- Do not repeat: do not remove index checks or declare target installation from a synthetic fixture or a failed comparison.

## 2026-09-11 — local Social verification tooling
- Context: FM-SOC7-001 on main baseline 25c042ba; no target/provider action.
- Initial TypeScript run in clean worktree lacked generated RouteContext; `next typegen` resolved the pre-existing route type declarations. A new disclosure label omission was fixed before build.
- Chromium download from the Playwright CDN repeatedly timed out. No local browser pass is claimed; use the existing required GitHub synthetic-browser job with the new Social scenario. Do not keep retrying this network path.
- Current provider-doc cross-check: X MessageCreate does not normally include participant_ids. Use the official smaller/larger-user-ID conversation format and explicit sender_id field; reject group/foreign/ambiguous events. This corrects the initial fixture-only shape before source publication.

# FanMind Failed Attempts / Do-Not-Repeat Log

Record failed, unsafe, superseded or misleading approaches here. Do not store secrets.

## FM-FAIL-001
- Date: 2026-08-19
- Status: DONE
- Area: Project execution discipline
- Attempt: Rely on chat/model memory alone to remember small implementation attempts.
- Result: Repeated work and duplicate troubleshooting paths can occur across long-running sessions.
- Cause: Conversational context is not a durable project ledger.
- Decision: Repository project memory is mandatory.
- Do not repeat: Do not begin a technical path solely from remembered conversation state; run the preflight first.

## FM-FAIL-002
- Date: 2026-08-19
- Status: DONE
- Area: Restore drill
- Attempt: Treat the restore effort as if infrastructure must be rebuilt from scratch whenever the current run is blocked.
- Result: Duplicate setup work and loss of the actual blocker.
- Cause: Missing fine-grained operational history.
- Decision: Continue from the first unproven gate after checking current workflows, runner state and ledger.
- Do not repeat: No new restore server/runner-group/TLS baseline unless verified drift or an explicit architectural decision requires it.

## FM-FAIL-003
- Date: 2026-08-19
- Status: DONE
- Area: Supply-chain test maintenance
- Attempt: Use hard-coded total counts of hosted checkout workflows/usages as the primary policy assertion.
- Result: Adding legitimate Project Memory workflows made the operations test fail although all hosted checkouts still used the reviewed immutable SHA.
- Cause: topology count was coupled to a valid evolving workflow set.
- Decision: Count expectations were reconciled for the intentional V5 workflow additions without downgrading SHA policy; future changes must inspect semantic policy rather than treating a changed count alone as a vulnerability.
- Do not repeat: Never downgrade hosted workflows to restore-runner checkout v4 merely to satisfy an old count.

## FM-FAIL-004
- Date: 2026-08-19
- Status: DONE
- Area: GitHub contents API editing
- Attempt: Use an excerpt returned by a partial `fetch_file` response as if `update_file` performed a patch.
- Result: `update_file` replaces the complete file; an excerpt-only update would truncate the file.
- Cause: connector write semantics were not respected for that one step.
- Decision: The full supply-chain test file was restored immediately from `main` and only the intended expectations were changed.
- Do not repeat: For `update_file`, always supply a verified complete file body; if full content cannot be safely obtained, use a proper local patch/branch workflow instead of guessing.

## FM-FAIL-005
- Date: 2026-08-19
- Status: DONE
- Area: Status planning
- Attempt: Treat old issue checkboxes/percentages such as Restore `0/4` or historical P1 Staging prerequisites as the complete current state.
- Result: Would undercount completed preparation and cause duplicate Staging/Restore work while still potentially overstating real Acceptance if interpreted carelessly.
- Cause: old trackers intentionally preserve historical checklist state while later commits/runs advanced prerequisites.
- Decision: Separate implementation/preparation from real acceptance and reconcile against #874, current commits/runs and Deep Audit before work.
- Do not repeat: No execution solely from an old percentage or unchecked issue box.

## FM-FAIL-006
- Date: 2026-08-19
- Status: DONE
- Area: Sales readiness
- Attempt: Interpret Phase 4 completion/prepared sales documents as completed technical sales handoff.
- Result: Conflicts with later binding decision that required Phase-3 and Phase-7 real channel acceptance comes first.
- Cause: roadmap truth changed after earlier sales-readiness language.
- Decision: Phase 4 = production/billing base only; FM-SALES-001 remains blocked until current finishline closes.
- Do not repeat: Do not call FanMind technically handed over/sales-ready merely because Phase 4 or sales docs are complete.

## FM-FAIL-007
- Date: 2026-08-19
- Status: DONE
- Area: Restore authorization truth
- Attempt: Continue relying on pre-transfer text saying the repository is user-owned and needs a future organization transfer.
- Result: Contradicts current GitHub metadata and could waste work on an already-completed ownership transition.
- Cause: canonical restore readers were not yet updated after organization change/setup.
- Decision: Ownership claim is invalidated; exact runner-group Admin policy still requires independent live revalidation before Restore dispatch.
- Do not repeat: Do not redo org transfer and do not infer runner authorization from labels or org ownership alone.

## FM-FAIL-008
- Date: 2026-08-20
- Status: DONE
- Area: V5/R3 acceptance evidence
- Attempt: Treat PR #980 as ready for R3 acceptance while its required exact-head Browser E2E run had been cancelled during Chromium installation and its first V8 branch omitted active-work bookkeeping.
- Result: The mostly-green check set was insufficient for R3 quorum and could have skipped the required independent countercheck/status path.
- Cause: implementation and most CI evidence were present, but one required evidence class and mandatory V5 records were incomplete.
- Decision: reject the cancelled run as evidence, reconcile the V5 registers/generated status, obtain a fresh exact-head complete check set, and only then merge/accept.
- Do not repeat: never convert `cancelled`, `skipped`, stale-head or partial check evidence into `COUNTERCHECKED`/`ACCEPTED` merely because other gates are green.

## FM-FAIL-009
- Date: 2026-08-22
- Status: DONE
- Area: Restore checkout TLS truststore
- Attempt: Neutralize path-valued CA environment variables in self-hosted Restore jobs by exporting them as empty strings.
- Result: Protected read-only run `32568632008` passed its host gate but Git/cURL failed every checkout fetch with an unreadable empty CA-file path; Resource Readiness and Target Compatibility never executed.
- Cause: the empty values were still present and therefore overrode normal system truststore discovery for Git/cURL.
- Decision: pin all CA-path consumers to Ubuntu's fixed root-owned system CA bundle/directory and validate ownership, type, canonical path and non-writability before checkout. Keep `GIT_SSL_NO_VERIFY` entirely unset.
- Do not repeat: never use an empty string as the safe value for `CURL_CA_BUNDLE`, `GIT_SSL_CAINFO`, `GIT_SSL_CAPATH`, `REQUESTS_CA_BUNDLE`, `SSL_CERT_DIR` or `SSL_CERT_FILE` in a Restore workflow.

## FM-FAIL-010
- Date: 2026-08-22
- Status: DONE
- Area: ephemeral one-job JIT controller continuation
- Attempt: require a particular prior Host-1 `_diag/Runner_*.log` file and coordinate Host-2 through a buffered background PowerShell job plus immediate online polling.
- Result: the valid Host-2 continuation stopped before JIT generation on a missing non-contractual diagnostic file; earlier background variants also produced listener-ready timing races and could race remote cleanup.
- Cause: ephemeral runner diagnostic files are not a stable authorization contract, and offline-to-online registration plus SSH output buffering are asynchronous.
- Decision: authorize Host-2 from exact GitHub Host-1 success plus credential/listener/API cleanup, then run the already queued Host-2 job synchronously with streamed console output and require independent GitHub job success, listener exit 0 and runner removal before cleanup acceptance.
- Do not repeat: do not regenerate a JIT after a pre-JIT controller defect; do not gate continuation on one local `_diag` filename; do not poll a fresh JIT as if its initial `offline` state were an error; do not use a background listener when the single queued job can be consumed synchronously.

## FM-FAIL-011
- Date: 2026-08-22
- Status: DONE
- Area: Restore target compatibility contract
- Attempt: Treat the minimal read-only `TARGET_COMPATIBLE` check and reset baseline (`plpgsql`, `pgcrypto`) as sufficient preparation for the selected backup receipt's full database authorization preflight.
- Result: Exactly authorized run `32594374666` reached Host-2 and failed deterministically at `database_authorization_preflight_failed` before the first write because only 2 of 5 required extensions were present.
- Cause: the readiness workflow validates a deliberately smaller host/target baseline, while the database runner validates the selected receipt's exact five-extension descriptor and 97-record fingerprint. The earlier state label did not distinguish these contracts clearly enough.
- Decision: preserve `TARGET_COMPATIBLE` as the highest accepted baseline state but add `RECONCILIATION_REQUIRED`; require a separately authorized extension-baseline transaction and exact full receipt-bound read-only postcheck before any new database dispatch.
- Do not repeat: do not rerun the database workflow unchanged, infer receipt compatibility from the minimal marker, recreate only `uuid-ossp`, or skip the proven 36-`pgcrypto`/10-`uuid-ossp` member-owner correction.

## FM-FAIL-012
- Date: 2026-08-23
- Status: DONE
- Area: isolated extension-baseline controller predicate/ACL verification
- Attempt: early extension-controller candidates used the non-superuser restore login for a superuser-only extension, an invalid `\quit` predicate form, and two inconsistent ACL-fingerprint newline encodings.
- Result: each candidate failed before commit and reported `AUTOMATIC_ROLLBACK=PASS`; the target returned to the exact 42-record baseline. Rollback-only diagnostics later proved the candidate five-extension state and exact 14 ACL rows without committing.
- Cause: execution identity and controller-local predicate/hash implementations differed from the already proven receipt helper semantics.
- Decision: use the authorized bootstrap-superuser boundary only for the bounded extension transaction, compare the exact predicate values directly, and compute the ACL fingerprint with the same canonical LF encoding as the receipt helper.
- Do not repeat: do not weaken the expected receipt, accept semantic ACL rows with a mismatched hash, bypass the canonical hash, rerun an earlier controller SHA or treat automatic rollback as successful provisioning.

## FM-FAIL-013
- Date: 2026-08-26
- Status: RECONCILED_FAIL_CLOSED
- Area: owner-PC SSH reachability to isolated Restore host
- Attempt: run exactly authorized database-Restore controller SHA-256 `45054c41143e33fce4406aea30478e43ed5280a36e1b339d0cc9c38df71ae946` against `138.124.213.66`.
- Result: local GitHub/readiness binding passed, then the first SSH connection timed out on port 22. No remote preflight, JIT generation, protected-environment approval, workflow dispatch, PostgreSQL connection or write occurred.
- Cause: not yet proven. Most likely candidates are owner public-IP drift versus the Exoscale SSH source `/32`, or host/network reachability. Do not assert the cause until the Windows public-IP/TCP-22 evidence and exact security-group state are compared.
- Decision: preserve `TARGET_COMPATIBLE`, set side state `RECONCILIATION_REQUIRED`, require owner-PC reachability evidence, and treat any Exoscale allowlist mutation plus later Restore authorization as separate exact R4 boundaries.
- Do not repeat: no automatic retry and no reuse of controller `45054c41...` or authorization `5385992305`; never broaden SSH to `0.0.0.0/0` or another non-exact CIDR.

## FM-FAIL-014
- Date: 2026-08-26
- Status: RECONCILED_FAIL_CLOSED
- Area: protected Mobile `preview` resource readiness
- Attempt: after reconciling five stale failed runs and publishing PR #1010's evidence lock, dispatch exactly one current `mobile-release-resource-readiness.yml` run on exact `main` `32c08ba6877d6aaaf61110c02464ee95d6bc6301` with `release_environment=preview`.
- Result: run `33000433320`, job `98280538304`, passed checkout, Node setup and dependency install, then failed in the exact EAS project lookup with emitted marker `MOBILE_RELEASE_READINESS_ERROR=eas_project_lookup_failed`. The public-environment step was skipped.
- Cause: the protected `mobile-preview` environment supplied blank `EXPO_TOKEN` and blank expected EAS owner/project, Supabase project refs and API origin. The project-info verifier was never reached, so no external binding was accepted.
- Decision: defer the exact protected environment/account configuration to `FM-MOB-OWNER-001`, preserve `IMPLEMENTED_NOT_VERIFIED`, and continue only parallel-safe work.
- Do not repeat: do not rerun this failed job/run, invent owner/project values, initialize a new EAS project, expose credentials, queue a signed build, submit/update, or mutate Supabase/Auth/Production. After configuration require a new lock and exactly one fresh read-only check.

## FM-FAIL-015
- Date: 2026-08-26
- Status: RECONCILED_READ_ONLY_PROCESS_FAILURE
- Area: Meta Staging rollout-state sequencing
- Attempt: collect a direct transaction-level read-only Meta catalog inventory under the visible #1014 lock before the shared read-only rollout-state workflow had classified the exact Staging schema.
- Result: the query succeeded with `transaction_read_only=on`, selected only catalog metadata and rolled back; the later exact-main continuation workflow returned `STAGING_DATABASE_ROLLOUT_STATE=PASS`. No row/schema write, Apply, acceptance, runtime activation or provider action occurred, but the order violated the mandatory `AGENTS.md` gate.
- Cause: the work-lock scope permitted both evidence types but did not explicitly bind the direct query behind the shared rollout-state decision, so the safe read-only evidence was collected in the wrong sequence.
- Decision: preserve the result only as bounded read-only evidence with this process finding; do not rerun it. No further direct Meta Staging catalog access is allowed under the current lock. Any future Meta Staging database action must first consume a fresh shared rollout-state decision for the same exact commit and target and stop on partial, drifted, stale, mismatched or `block` state.
- Do not repeat: never treat transaction-level read-only mode as a substitute for the required shared rollout-state gate, and never erase an ordering failure merely because a later workflow returns `PASS`.

## FM-FAIL-016
- Date: 2026-08-29
- Status: RECONCILED_REPOSITORY_TRANSFER_FAILURE
- Area: GitHub Git-data branch update for PR #1019
- Attempt: collect every changed local file as one base64-encoded command output and build the follow-up Git tree from that oversized tool response.
- Result: the response was truncated; intermediate commit `b5177d8abe4ec9c7eb33833a880ca884f023cf86` contained two bogus truncation-marker paths, a corrupted `apps/mobile/README.md` blob and only a subset of the intended files. It was not merged.
- Cause: the command output exceeded the bounded tool-response budget, and its truncation warning was incorrectly parsed as file data.
- Decision: create clean blobs in bounded file-size batches, make a fast-forward repair commit, explicitly delete both bogus paths and compare all 20 remote blob SHAs with local `git hash-object` values before trusting the branch.
- Recovery evidence: repair commit `a135c952f157d60de3962f7e012a85e40deae588` restored every intended file, removed both bogus paths and produced `checked=20`, `mismatches=[]`, `junk=[]` against tree `ba48929a2d011cb20c404b4513c15027f0d99d9e`. PR #1019 remained open and unmerged throughout.
- Do not repeat: never parse a truncated multi-file base64 response; bound batches below the response limit and require an exact remote-tree/local-blob countercheck before merge.

## FM-FAIL-017
- Date: 2026-08-29
- Status: RECONCILED_TRANSIENT_DEPENDENCY_DRIFT
- Area: PR #1019 Mobile CI / Expo SDK 57 package contract
- Attempt: trust the previously green local Expo Doctor result and the older committed SDK 57 patch lock as sufficient for the later exact-head GitHub run.
- Result: Mobile CI run `33252615878`, job `99100802515`, passed TypeScript, Store, Android/iOS export, native prebuild and boundary checks but failed Expo Doctor because Expo had published a newer compatible SDK 57 patch matrix after the local check. No application, provider or database mutation occurred.
- Cause: the Expo package compatibility matrix is mutable within SDK 57; the older lock installed `expo@57.0.13` and related earlier patches while the current authoritative Doctor expected `expo@57.0.18` and the corresponding patch set.
- Decision: use one temporary PR-only, contents-read GitHub workflow to install the existing lock, run `npx expo install --fix`, and export only `apps/mobile/package.json` plus `apps/mobile/package-lock.json`. The first temporary run failed before mutation because dependencies were not installed; the corrected run `33252966832` succeeded. Consume its artifact, remove the temporary workflow from the final tree, then require a fresh complete exact-head Mobile CI pass.
- Do not repeat: do not suppress Expo Doctor, hand-edit integrity hashes, or retry the unchanged lock. Do not merge the temporary generation workflow.

## FM-FAIL-018
- Date: 2026-08-30
- Status: RECONCILED_LOCAL_CACHE_COLLISION
- Area: local Next.js production-build verification for FM-CR-009
- Attempt: run the full Operations suite, TypeScript/lint, Project Memory checks and `next build` concurrently in one worktree after an earlier successful build.
- Result: the build stopped before compilation with `Failed to open database` / `Loading persistence directory failed` / `invalid digit found in string`; all independent code/tests passed. Repeating against the same cache reproduced the local failure.
- Cause: concurrent local verification left the ignored `.next` Turbopack persistence database inconsistent; this was a generated-cache failure, not a source/type/build error.
- Decision: confirm `.next` is repository-ignored, remove only that exact generated cache, then rerun the Production build sequentially. The clean build compiled, typechecked and generated all 73 static pages successfully; no tracked file, runtime, provider or external resource was changed by the cleanup.
- Do not repeat: do not run multiple Next builds or build-adjacent writers concurrently in one worktree, and never treat generated-cache corruption as a reason to change source or suppress the build gate.

## FM-FAIL-019
- Date: 2026-09-03
- Status: RECONCILED_TIME_BOUND_REVIEW
- Area: Mobile dependency audit / Supply Chain Security
- Attempt: rely on the Mobile-only vulnerability review that was last renewed on 8 August and expired on 2 September 2026.
- Result: exact-main Supply Chain run `33789359734` failed closed while every other triggered workflow, including deploy, CodeQL, Browser E2E, go-live readiness and the read-only Production audit, passed. The root Production audit remained clean; Mobile reported 4 high and 15 moderate findings, no critical/low/info finding, and three newly named transitive packages.
- Cause: the intended review deadline elapsed and npm's current advisory set newly exposed `@xmldom/xmldom`, `decode-uri-component` and `query-string` in the Expo SDK 57 dependency graph. npm offered only incompatible Expo/Router downgrades, not a safe SDK-57 patch.
- Decision: review and document the exact current advisory paths, narrow the former maxima from 52/38 to the reproduced 4/15, add only the three observed names, and renew the exception for fourteen days through 17 September 2026 18:40 UTC. Keep zero tolerance for critical/low/info, unknown packages or larger counts.
- Do not repeat: do not merely extend an expired date, run `npm audit fix --force`, downgrade Expo/Router, or suppress the Supply Chain gate. Recheck compatible upstream patches before the new deadline.


## FM-FAIL-020
- Date: 2026-09-06
- Status: CORRECTION_IN_REVIEW
- Area: Staging Billing controlled ledger verifier
- Attempt: exact-main guarded Apply runs 34036848838 and diagnostic 34037889146, after independent signed freeze proof and global rollout PASS.
- Result: both failed inside the transaction; independent read-only checks confirm ledger tables absent. Diagnostic class P0001 / stripe_billing_ledger_indexes_invalid.
- Cause: three index checks expected a DESC suffix from pg_get_indexdef(index,column,true). Live PostgreSQL metadata shows only the column name there; indoption separately reports order/null flags.
- Correction: compare column name and exact 0 0 3 flags, retaining the pinned index source-hash oracle and all structural/ACL gates. Re-pin SQL; require exact review/CI and guarded Staging Apply.
- Do not repeat: do not weaken the sort-direction check or invoke direct/generic SQL Apply. Old APK 6d7f76cd also predates FCM binding; use the completed 6801d687 replacement for device acceptance.

## FM-FAIL-021
- Date: 2026-09-06
- Status: CORRECTION_IN_REVIEW
- Area: Billing index oracle isolation and AI ledger acceptance
- Attempt: Billing 34039136137 / 101502568706 on 32113f7; AI acceptance 34039054095 / 101502349244.
- Result: Billing still rejects stripe_billing_ledger_indexes_invalid; AI rejects ledger_acceptance_projection_cleanup_failed. Independent read-only counts confirm Billing tables absent and AI entitlements/events zero.
- Cause: the structural index EXISTS also scans the same-named pg_temp oracle indexes and rejects their intentionally different table names. AI ledger correctly retains a canceled projection to preserve ordering; the old acceptance expected deletion.
- Correction: bind structural actual-index scan to public, retaining the exact public/temp hash oracle. Require canceled/in_sync/revision-3/exact-event tombstone before rollback and complete absence after rollback.
- Do not repeat: never remove oracle/hash checks, delete retained ledger state or bypass the protected transactional apply/acceptance workflows.

## FM-FAIL-022
- Date: 2026-09-08
- Status: RESOLVED
- Area: AI-tier shared Staging rollout gate
- Attempt: exact a1bde387 deployment 34267819029 passed; acceptance 34268214078 / 102202884497 failed environment_invalid before database access, metadata verification or fixture execution. Password cleanup succeeded.
- Cause: ai-tier-staging-acceptance.yml omitted FANMIND_TARGET_API_ORIGIN and FANMIND_PRODUCTION_API_ORIGIN required by the shared gate. The standalone rollout supplied both and passed (34267504075).
- Correction: supply the existing Staging app variable as target origin and the fixed Production origin as a deny binding; retain all gates. The executable policy regression reproduces api_target_binding before the fix, passes afterward and rejects missing origins and Production crossover. Focused suites pass 31/31.
- Countercheck: post-attempt read-only counts unchanged at 0/0/0/0/1 for Push registrations/attempts, AI entitlements/events and Billing events.
- Resolution: PR #1087 merged as 7f681d26 after eight green workflows and resolved review. Staging deployment 34273614070 and fresh protected AI acceptance 34273836166 / 102221843980 passed with full rollback and cleanup; independent counts unchanged.
- Do not repeat: do not retry the old failed revision, bypass gates or recreate prices/SQL/provider configuration. The exact-release correction and rollback revalidation are complete; reopen only on concrete new drift.

- Scope clarification 2026-09-10: the origin-binding defect is resolved. The successful runtime observation is not a verified protected-action authorization; CTR-FM-AI-AUTH-20260910 remains open separately. Do not rerun the accepted code fix or historical runtime merely to reconcile that record.

## FM-FAIL-023
- Date: 2026-09-12
- Status: DOCUMENTED_LOCAL_LIMITATION
- Area: FM-OPS-001 / FM-CR-036 runner executable proof, PR #1112.
- Attempt: native executable identity regression in the managed workspace.
- Result: /proc process-image reads returned EACCES or ENOENT for a live local process; the production predicate correctly returned false. Local result is 22 passes and one explicitly skipped positive native proof, not 23 passes.
- Correction: keep the real kernel/inode/ELF/hash check unchanged. Require the positive process-image and replaced-image regression on native GitHub Linux; GITHUB_ACTIONS=true forbids the local skip. Current-head CI must prove it before merge.
- Do not repeat: do not weaken production identity checks, execute an untrusted candidate, infer native success from synthetic text files, or repeatedly probe the restricted local process namespace.

## FM-FAIL-024
- Date: 2026-09-12
- Status: CORRECTION_IN_REVIEW
- Area: FM-OPS-001 / FM-CR-036 positive runner configuration fixture.
- Attempt: current-head CI on 7699f333c88303537471fe94828be4624653069e, job 103541155006.
- Result: exactly one Operations test failed at the positive runner-configuration assertion; the native executable proof and the dedicated /usr/bin:/bin protected-PATH proof passed.
- Cause/correction: the positive fixture included /usr/local/bin, which is not a portable protected path on a hosted build image. Use only the already-proven /usr/bin:/bin fixture paths. Keep all Production ownership, write protection and missing-path checks unchanged.
- Next evidence: current-head native CI must pass all 26 focused tests and full review must complete before merge.
- Do not repeat: do not weaken the Production PATH contract, rerun the unchanged failing revision or merge red CI.

## FM-FAIL-026 — PR #1131 merge commit could not be published from this Codex Cloud checkout
- Date: 2026-09-15
- Attempt: push merge commit `2a0a01e` to existing PR branch `codex/analysiere-den-stand-von-fanmind-jx59qz` after proving current `main` (`5114e9a`) is an ancestor and the source tree is unchanged from PR head `27ea3bc`.
- Result: GitHub HTTPS authentication was unavailable (`could not read Username`), so the remote PR remains on its stale one-parent head and still reports conflicts.
- Do not repeat: creating another PR from the old snapshot or another local-only merge commit does not repair #1131. The existing remote branch must receive a normal merge of current `main` from a GitHub-authenticated Codex Cloud task.

## 2026-09-18 — Local Expo Doctor external metadata lookup unavailable
- Area: PR #1134 Mobile CI closeout.
- Attempt: run the pinned Expo Doctor after installing the exact current SDK 57 patch quartet.
- Result: local Doctor completed 18/20 and failed only its two remote metadata checks because the execution environment could not reach the Expo API (`ENETUNREACH`). TypeScript, store/boundary/native prebuild and Android/iOS exports completed separately.
- Do not repeat: do not add Doctor excludes, ignore rules or package downgrades. Require the normal connected GitHub Mobile CI to prove 20/20 on the exact published head.
# Superseded/open-PR reconciliation — 2026-09-20
- PR #1141's AI-cost implementation is fully superseded by corrected merged #1142 on main `32223a6f`; none of #1141 was reimplemented. Closing/labeling #1141 was not attempted through an unauthenticated `gh` client; a maintainer with repository write access must close it as superseded.
- PR #1130 was not blindly merged: its older disclosure inventory omitted newer Creator/Social datasets. The still-valid route/PDF/private-reader/error work was integrated and the dataset inventory was explicitly reconciled with current main.

## 2026-09-20 — FM-CHATADMIN-001 local Browser E2E browser download blocked
- Attempt: run the exact local synthetic core-flow Browser E2E after a successful fixture-bound build.
- Result: app and loopback fixture started, but Playwright Chromium v1234 was absent. `npx playwright install chromium` retried the official CDN and received HTTP 403 `Domain forbidden` from the Codex Cloud network boundary.
- Safety: no Production/Staging/provider/customer mutation occurred; no gate was weakened and no screenshot/result was invented.
- Next: use required remote Current-Head Browser E2E/CI, where the workflow installs the pinned browser. Do not replace it with an unpinned system browser.
## FM-FAIL-CHATADMIN-DEPLOY-RUNTIME-TEST-20260926
- Date: 2026-09-26
- Status: RESOLVED_VERIFIED
- Task: FM-CHATADMIN-002 / NBA-CHATADMIN-MANUAL-FLOW.
- Attempt: Staging deploy `36247833422` / job `108420215949`, exact main `955b8bf425bc2073e7e4b5d0316be1d478a313e4`.
- Failure: existing `confirmed-chat-learning-deletion-verification.test.mjs` expected the imported runtime constant to be `preinstall` even under the explicitly loaded Staging environment, where `installed` is the reviewed contract.
- Negative evidence: deployment stopped during Operations tests before build/restart; `/api/version` at `2026-09-26T14:16:38.983Z` still reports prior `f0c7a84e6105752d34b489520fb92d2bb7e5b61a`. Manual acceptance was not dispatched; no fixture/provider call occurred.
- Correction: reproduce under Staging and test fresh module imports across Staging/mixed-case, Production, unknown and empty environments. Keep runtime code, rollout states and deployment gates unchanged. Do not rerun the unchanged failed release.
- Historical prerequisite at the failed attempt: completion required a corrected reviewed deployment; fulfilled by the resolution below. No manual target acceptance is inferred from the test fix.
- Resolution: corrected protected Staging deployment `36249685518` / job `108425269678` succeeded at reviewed `930ae196d20c0cd646b30a3d9a210269d694abeb`, recovery PASS with unchanged values/proofs; independent exact version match at `2026-09-26T14:49:02.035Z`. Manual-flow acceptance remains a separate open gate.

## FM-FAIL-STAGING-RELEASE-STATE-20260926
- Date: 2026-09-26
- Status: RESOLVED_VERIFIED
- Task: FM-CHATADMIN-002 / NBA-CHATADMIN-MANUAL-FLOW.
- Attempt: corrected-release Staging deploy `36248407036` / job `108421775888` at `8ebb344633618de27c570734210c41ce69fc7721` stopped before source copy with `STAGING_BILLING_CAPTURE=FAIL`.
- Cause: executable reproduction of the actual deployment copy shows `rsync --delete` deletes the generated `.release.env` and current `.next/` build. The preceding deploy failed during tests after copying, before replacement. Missing release state makes the existing preserve/capture gate reject; do not bypass it with a new freeze choice.
- Correction boundary: preserve both paths and admit only explicit recovery of an actually absent release file from exact stable live Staging service metadata. Validate the unchanged capture contract/proof; no defaults, reconstructed receipts, existing-file replacement, secret-file read, Billing/Stripe call or flag activation.
- Historical prerequisite at the failed attempt: recovery/deployment and independent version check were required before any ChatAdmin fixture; fulfilled by the resolution below.

- Resolution: corrected protected Staging deployment `36249685518` / job `108425269678` succeeded at reviewed `930ae196d20c0cd646b30a3d9a210269d694abeb`, recovery PASS with unchanged values/proofs; independent exact version match at `2026-09-26T14:49:02.035Z`. Manual-flow acceptance remains a separate open gate.

## FM-FAIL-CHATADMIN-EXISTING-ADMIN-CREDENTIAL-20260926
- Date: 2026-09-26
- Status: RESOLVED_VERIFIED
- Task: FM-CHATADMIN-002 / NBA-CHATADMIN-MANUAL-FLOW.
- Attempt: manual-flow run `36249816690` / job `108425635786`, exact reviewed/deployed `930ae196d20c0cd646b30a3d9a210269d694abeb`.
- Failure: fixture_credential before reservation/fixture/browser. All existing credential inputs are masked-present. The new validator imposes a 16-character minimum on an already existing admin login; established admin E2E consumes a supplied password and verifies authentication/authority live. No secret value or length was read.
- Cleanup evidence: no fixture/receipt/browser request was started; dedicated passfile removal succeeded. Independent post-failure Staging count at `2026-09-26T14:51:42.539013Z` is 0/0/0/0 with zero global chat_admin_reply usage.
- Correction: align existing-admin password consumption only, preserve synthetic-owner validation, exact identity separation and actual authenticated admin-proof route; add short-existing-password acceptance and missing/newline rejection regressions. No account/password/secret mutation. Current-head CI/review, normal merge, exact deployment and actual manual acceptance remain required.

- Resolution: PR #1197 merged as0a368095 after all8CI+review. Exact Staging deploy36250344137 passed; subsequent manual run36250479400 passed reservation/fixture credential contract without account/password/secret changes. Its distinct browser failure is tracked below.

## FM-FAIL-CHATADMIN-PLAYWRIGHT-COLLECTION-20260926
- Date: 2026-09-26
- Status: RESOLVED_VERIFIED
- Task: FM-CHATADMIN-002 / NBA-CHATADMIN-MANUAL-FLOW.
- Attempt: run36252027247/attempt1/job108431733948 on reviewed/deployed3b3570df2b1ff85080e6bc9b4cf4e284d5fea558.
- Failure: mandatory probe stopped at browser_launch; fixed diagnostics report HTTP/network none and session cleanup not_started. DB password preparation/reserve/artifact/acceptance steps were skipped.
- Cause: two independent actual Playwright CLI `--list` executions with synthetic valid environment reproduce zero collected tests and `Cannot use 'import.meta' outside a module`; the `.spec.ts` CommonJS transform imports browser-diagnostic.mjs containing import.meta.url. Failure precedes browser/test callback, login, fixture and provider execution.
- Resolution: PR #1200 merged/deployed asce7013e6 after actualCLI RED/GREEN,14/14focusedtests, all8CI and independentreview. Subsequent actualrun36252899026 reaches probecomplete with allthree login/assertions and sessioncleanup; the separate transport diagnostic is tracked below. No target cleanup or uncertainty recovery was needed for the collection-failed attempt.

## FM-FAIL-CHATADMIN-PROBE-TRANSPORT-20260926
- Date: 2026-09-26
- Status: RESOLVED_VERIFIED
- Task: FM-CHATADMIN-002 / NBA-CHATADMIN-MANUAL-FLOW.
- Attempt: run36252899026/attempt1/job108434155060 on reviewed/deployedce7013e6e59c76f8dffb7568eabaec60bc14c50f.
- Failure: mandatory probe reached stagecomplete after successful assertions and sessioncleanup, but the parent correctly rejected networktransport; no DB/passfile/reservation/artifact/fixture execution occurred.
- Independent post-probe:15:45:01.501410Z four globaltables0/0/0/0/global+scopedreplyusage0/allthreeactorsrun-windowsessions0. No blind retry or arbitrary network-error suppression.
- Next: actual Chromium reproduction of pending route transport versus context teardown, preserving redirect/origin/write enforcement; reviewed correction and fresh exact deployment before acceptance.
- Independent reproduction: real local Chromium with the current helper, an allowed delayed GET and context.close reproduces the exact complete/transport/passed/failed tuple. The historical tuple proves the violation arrived after the network assertions, but does not uniquely distinguish shutdown cancellation from a genuine late transport error. Both cases must be covered; the old run stays FAILED.
- Resolution: PR #1201 final head76a03a5fe1bdf05a4721e1d8e5d1241cd31996f8/tree7af3a1ee22678635c9d88f9b2b332744fe10ff84 passed all8CI and independent/bot reviews, merged/deployed asd91405d6. Fresh run36253850844/1 passed both probe and acceptance with networknone/sessionCleanuppassed, actual browser/verify/cleanup/absence/manualPASS; independent postflight16:03Z confirms complete cleanup. The original failed run remains FAILED.

## FM-FAIL-CHATADMIN-BROWSER-UNCERTAINTY-20260926
- Date: 2026-09-26
- Status: RECONCILED_BEFORE_PROVIDER
- Task: FM-CHATADMIN-002 / NBA-CHATADMIN-MANUAL-FLOW.
- Attempt: run36250479400/attempt1/job108427466146 on reviewed/deployed0a368095790cf6ff297d6735569c4edb03186efb; reservation/artifact/PREPARE passed before browser failure.
- Failure: browser did not emit PASS; finally cleanup correctly retained in-flight uncertainty and masked the original browser failure with inflight_reconciliation_required. Raw diagnostics were not retained for privacy, so the exact phase/provider submission is not established.
- Recovery: sanitized artifact10908424691 and unchanged permanent receipt copy bind exact run/attempt/SHA/target/fixture IDs/marker/start. Best-effort exact removal completed and passfile removal succeeded; independent counts0/0/0/0 and usage0 plus full schema/Production absence passed. None of this independently proves every earlier request settled.
- Next: read-only exact request/session metadata diagnosis; add nonmutating probe and strict fixed-enum failure diagnostics before future fixtures. Keep old uncertainty until independently evidenced request completion/quiescence; never infer it from elapsed time, zero current rows or a new successful run.

- Resolution: actual OWNER_ID trailingCR in all11 environment observations causes the historical browser strict identity comparison to fail before dashboard/ChatAdmin/provider. Two independent actual-helper reproductions verify ordering; expected sessions were logged out204 and fresh session/table/usage counts are zero with full schema/Production absence verified. Original archived uncertainty is immutable; separate reconciliation receipt records causal closure. Source normalization/probe correction and actual successful acceptance remain open.

## FM-FAIL-CREATOR-CONFIRMED-CHAT-FOUNDATION-20260926
- Date: 2026-09-26
- Status: EXACT_READONLY_CAUSE_IDENTIFIED
- Task: FM-CREATOR-001 / NBA-CREATOR-CONFIRMED-CHAT-STAGING-VERIFY.
- Attempt: protected read-only run36254337623/attempt1/job108438159538 on reviewed/deployed d91405d67792aa65a14964553a09a36fa0c87de0, independently version-bound at16:05:35.686Z.
- Offline migration checksum/contract/foundation-source checks passed; reviewed Staging source state installed. Actual query failed at16:07:56.0581882Z with verify_query_failed. Dedicated private passfile cleanup succeeded; no APPLY, fixture or runtime activation was requested.
- Independent exact full SQL reproduction fails P0001 creator_learning_foundation_missing, inline_code_block line61. At16:09:35.118261Z public.creator_workspace_access_allowed(uuid) is absent, while the other five presence-checked foundation objects exist. Source verifier SHA2567e798de615d0d9a2c290deae26950cec154ec51e655a02555f24293b2d4d416c; generated query SHA25632079c5863e01295d380491ba6e332952f04a6219875d5d9caf3ef82a2f0f174.
- No ABSENT/INSTALLED learning-schema result is established. Diagnose all remaining exact foundation contracts and the helper's source/rollout history before defining any separate corrective package. Do not weaken the verifier, retry unchanged, apply learning SQL or repeat consumed historical Creator installation.

## FM-FAIL-CHATADMIN-STRUCTURED-OFFERS-ROW-COUNT-20261009
- Date: 2026-10-09
- Status: ROOT_CAUSE_IDENTIFIED_FIX_IN_REVIEW
- Task: FM-CHATADMIN-003 structured Character offers Staging activation.
- Attempt: controlled Staging APPLY run 37945920397 on exact main `7a2fe438748b6940220d03562213548011c5bec5`; the pinned SQL contract passed at SHA-256 `01104f6e1e2a4edfda8ec2c50af784fad89f234ed3f0a9bfaf827eacb9803421`.
- Failure/cause: the pre-APPLY read-only `select count(*) from public.chat_characters` parser used a double-escaped regular expression and could not match normal psql count output, producing `row_count_invalid`. The failure occurred before the migration subprocess and its transaction/COMMIT; prior VERIFY 37945577760 established schema state `ABSENT`.
- Correction boundary: PR #1292 makes only the count output deterministic and adds fail-closed regression coverage. No Staging retry, Production access, SQL contract change or product behavior change is included.
- Exact next step: complete exact-head CI and independent R3 countercheck, merge only under the applicable authorization, then run a fresh read-only VERIFY bound to the new current main before any separately authorized APPLY.
- Do not repeat: never rerun the failed APPLY or infer a numeric Character count from the discarded pre-fix stdout.


## FM-FAIL-STAGING-DEMO-DISABLED-DIAGNOSTIC-20261010
- Date: 2026-10-10
- Status: READ_ONLY_DIAGNOSTIC_PENDING
- Task: Staging-only authenticated ChatAdmin acceptance prerequisite.
- Evidence: deployed Staging release `61cf98f29f48d88b7112c06461b94cd255428b4f` has public Demo start disabled by configuration; the bounded diagnostic is intentionally read-only and expects `POST /api/demo/start` to fail closed with HTTP 503 / `public_demo_disabled`.
- Change boundary: add only a manually dispatchable GitHub Actions diagnostic bound to that exact Staging release. No deploy, DB/schema write, Billing action, secret access, Production change, or enabling of public Demo.
- Next action: after required CI, merge the bounded diagnostic workflow, run it manually on main, and use its evidence to decide the separate controlled Staging-only prerequisite verification. Do not enable Demo or bypass the fail-closed guard from this task.


## FM-FAIL-CHATADMIN-CURRENT-SCHEMA-POSTFLIGHT-20261012
- Date: 2026-10-12
- Status: ROOT_CAUSE_IDENTIFIED_FIX_IN_REVIEW
- Task: continuation of FM-ADMINCHAT-STAGING-HARNESS-20261011-01; source correction FM-CHATADMIN-CURRENT-SCHEMA-VERIFY-20261012-01 (R2 repository-only repair).
- Owner authorized the existing merges and isolated Staging testing in this conversation. PRs #1298 and #1296 merged; exact Staging deployment run 38294472772 succeeded for main `159d24020787683d6982dd5ba1326df44f13900d`. Production deploy remains sealed by source and Actions policy; no runner was disabled.
- Acceptance run 38294695807 passed authentication/probe, then failed before fixture reservation at schema validation with database_operation. Cleanup reported NOT_NEEDED; no acceptance fixtures or AI generations were created.
- Read-only diagnosis on isolated Staging `vshyhvgcmrlagvfnvomc`: pinned full fan and offers postflights pass, while the legacy base verifier rejects the current extensions as PARTIAL. The composed parent/base SQL also passes read-only. This is verifier composition drift, not a missing migration.
- PR #1303 retains strict capability/Character comparisons while delegating current conversations/messages to the unchanged pinned fan verifier and only the exact sales_playbook addition to the unchanged offers verifier. Standalone legacy checks, migration files/hashes and protected target boundaries remain unchanged.
- Regression coverage: valid current schema, legacy false rejection, Character nullability, unexpected Character column and unauthorized capability mutation grant in native PostgreSQL 17. Required CI and fresh exact-release Staging acceptance are still pending; this record does not claim runtime acceptance.
- Do not repeat the unchanged failed workflow or apply SQL to resolve this verifier failure. Next: required exact-head CI/countercheck, protected PR merge, exact new-release Staging deploy, then fresh authorized acceptance with bound recovery/cleanup.

- Merge-readiness follow-up for PR #1303: exact-head manual Supply Chain run 38298081519 passed, but the required check on the PR merge candidate stayed expected because the workflow filters PR paths. Remove only the PR path filter so the existing mandatory job runs on every main PR; retain all pins, permissions, audit/SBOM gates and push filtering. Add a regression for unconditional main PR registration. Do not bypass or weaken the required check.


## FM-FAIL-CHATADMIN-OFFER-EDITOR-ACCEPTANCE-20261012
- Date: 2026-10-12
- Status: DIAGNOSTIC_REFINEMENT_IN_REVIEW
- Task: continuation of FM-ADMINCHAT-STAGING-HARNESS-20261011-01.
- Exact Staging release: `b8f1433c0fef62efbb6a2f4b3aadce1101289237`, deployment 38299156783 succeeded with 14 public routes and seven mandatory health components. PR #1303 merged after all required exact-head checks, including actual native PG17 regression.
- Fresh acceptance 38299348100 / attempt 1 / job 114978210963 passed probe, schema, reservation and prepare, then failed at offers_save with HTTP 2xx, no network violation and successful session logout. The coarse stage includes edit/save/reload, so the exact assertion is not yet known; do not infer a product defect or runtime acceptance.
- Recovery artifact 11769802609, digest sha256:28c68997284667a723dae1162053dbccbd15eda6c8f2bdd4407c5959ee99ac29, remains available. Cleanup SQL executed but correctly withheld final PASS because the receipt retained inFlightUncertain. No unchanged retry or receipt deletion.
- Independent read-only Staging reconciliation using the exact downloaded/hash-verified run receipt: capability, reserved Characters, run Fans, reserved conversations, descendant messages, run-scoped AI usage and owner sessions all count zero; no active ChatAdmin writer. No additional DML/schema change was needed. This is a bounded absence snapshot, not a fabricated successful workflow or erasure of uncertainty.
- Next repair: add allowlisted offer editor/field/submit/payload/reload checkpoints and assert exact persisted save-response prices before reload; retain output redaction, all browser negatives and fail-closed recovery. Fresh exact-head CI, merge, Staging deploy and acceptance are required.


## FM-FAIL-CHATADMIN-CHARACTER-MENU-INTERCEPTION-20261012
- Date: 2026-10-12
- Status: ROOT_CAUSE_IDENTIFIED_FIX_IN_REVIEW
- Task: continued authorized ChatAdmin Staging completion (R2 UI repair).
- Diagnose run 38301161119 on deployed/reviewed `cbcb726a261a98d844a3259840fb0e4edc7219bf`: probe/schema/reservation/prepare passed. Exact four-offer response prices and persisted reload prices/active flags passed. Failure at offers_reload_close precedes reopening Character B, without HTTP failure or network violation; logout passed.
- Source cause: native Character details menus stay open after Bearbeiten. The positioned dropdown has z-index 5 and overlaps the next Character card. The first menu is reopened for the reload check and remains open when selection moves to B, explaining the click timeout. Close the native menu before edit/deactivate/remove; add explicit live-browser assertions that edit/deactivate leave it closed. No price, AI, data, authorization or scroll-layout changes.
- Recovery artifact 11770675534 / sha256:84982144a9034f580c8d770e901f27b6fd5961bccdd6558a66f3042dae374750 downloaded and digest verified. Independent read-only exact-receipt reconciliation again showed zero capability, Character, Fan, conversation, message, AI-usage and owner-session residue and zero active ChatAdmin writers. The artifact is retained; do not turn the failed workflow into PASS or delete its uncertainty receipt.
- Next: exact-head required CI and reviewed UI diff, protected merge, exact Staging deployment and fresh full acceptance with cleanup. Production remains sealed; runners remain enabled.


## FM-FAIL-CHATADMIN-EDITOR-CLOSE-DIAGNOSTIC-20261012
- Date: 2026-10-12
- Status: SOURCE_DIAGNOSTIC_AND_LOCATOR_REPAIR_IN_REVIEW
- Task: continued authorized ChatAdmin Staging completion.
- Run 38302707934 on exact deployed `c397bf012a982ad4104512f4761c802fd2043d37` confirms native Character menus now close after Bearbeiten; prices again save/reload correctly. It still fails at offers_reload_close, so the open-menu defect was real but did not fully explain the acceptance failure. Retain that distinction; do not claim full root-cause closure or successful acceptance.
- Repair: scope Abbrechen to the Character editor form and require the editor to disappear. Mark Character-B selection separately. Classify private child-process failure output into a fixed allowlist of locator/action/assertion kinds; never print raw Playwright output, error text, payloads or credentials. Redaction regressions remain mandatory.
- Recovery artifact 11771247320 / sha256:03fe4feaa19aaf1515b90ada02cf1282e8b8faf2ee40bbf03f5f37719dbc08a7 was downloaded and hash/target/release/run verified. Read-only exact-receipt reconciliation again found all eight residue/active-writer counts zero. Keep the artifact and failed-run status; no additional DML was performed.
- Next: exact-head CI, merge, exact Staging deployment and fresh diagnostic acceptance. Production remains sealed and runner availability unchanged.


## FM-FAIL-CHATADMIN-SCOPED-EDITOR-CLOSE-ASSERTION-20261012
- Date: 2026-10-12
- Status: SCOPED_ASSERTION_REPAIR_IN_REVIEW
- Task: continued authorized ChatAdmin Staging completion.
- Run 38304590869 on exact deployed `a07dea5e34719154afb898b2f1d1b2f1967de2c8` passes setup and offer persistence again, then reports offers_reload_close / failure kind assertion. The global heading-count assertion cannot yet distinguish the named editor from another matching heading; do not infer a new data/price problem.
- Use the same named form for both Abbrechen and disappearance proof; retain the requirement that it closes before B selection and every original persisted-price/AI/negative/cleanup assertion. Add fixed assertion-method subtypes to distinguish count/value/checkbox/menu failures without exposing private output.
- Recovery artifact 11771714965 / sha256:f3078c8ba8484eac699f0eae7016bc259f1e9cabd589cb6290196d414dfdad45 downloaded and digest/run/release/target verified. Independent read-only exact-receipt reconciliation showed zero residue/active-writer counts again; preserve artifact and failed-run status.
- Next: exact-head CI, merge, exact Staging deployment and fresh full acceptance. No product, schema or protected Production change.


## FM-FAIL-CHATADMIN-INTEREST-REGISTRATION-20261018
- Existing PR1342 cb01c2ee registered its standalone test by changing checksum-pinned package.json. Both current Required Truth and PG17 jobs fail capacity_checksum_invalid (117653064810 /117653065071), not a need to loosen the controls.
- Correction: consolidate the executed revocation regressions into existing registered tests/chat-admin-knowledge.test.mjs and restore package.json from live GitHub main f36e630c (SHA25608ebfb3daacdda0be46b6db1a73a93cfbd94eaa52b6b4559c43e4cfcf0e03991). No control/pin/workflow edits. Local origin/main was older d739797; it was not used as current truth. Fresh GitHub main content and final registration test verified.
- Independent failures: fourth-clause withdrawal lost, same-source later correction ignored, eviction+old replay resurrected interest, overflow reported unchanged. Regressions now cover the repairs; overflow is honest not_saved, with remaining functional persistence gap. Do not claim full acceptance from green tests.
- Local environment: Node child-process spawnSync returns EPERM/empty output. Build compiles then TypeScript --showConfig fails; manual-flow child CLI assertions similarly unavailable. Use final exact-head GitHub CI, never label those local checks passed.


## FM-FAIL-CHATADMIN-CURRENT-FACTS-20261018
- Initial1345helper167green tests missed duplicate-topic stale overwrite, first-clause contradiction, tenant mismatch, malformed current facts and multi-line quoted/hypothetical statements. Observed test-first4/94 failures plus quoted-source negative before repair; this is not DB evidence.
- Native new SQL first accepted a positive prefix of a negative because its regex end anchor was missing. Corrected anchor/dollar quoting, then native tests passed; JavaScript grammar green had not proved SQL semantics.
- Separate Guardian natively reproduced source race: FOR KEY SHARE admitted concurrent content update before fact commit. FOR SHARE fixes it; bounded mutation back to KEY SHARE recreates corruption. Keep regression; identity-only FK is insufficient for literal provenance.
- Guardian found equal opaque legacy order could be overwritten during first cutover. Existing legacy cutoff now includes equality; native regression preserves the negative legacy state with no invented FK/positive.
- Whole-message validation must still allow already supported boundary/communication companions. Dual-read must retain valid independent legacy topics; never concatenate contradictory topic states or drop all unrelated legacy interests silently.
- No target apply/runtime activation. Old strict parent verifier/backup topology and old-binary rollback need separate protected rollout reconciliation; a green local/CI SQL test is not target approval.


## FM-BLOCK-CHATADMIN-CURRENT-FACTS-INSTALL-PREP-20261018
- Fresh read-only empty Staging tables/capabilities do not prove installation safety: configured Staging preview can automatically recreate a capability on authenticated access. Appflagoff is not a direct-RPC gate; protected deployed-release/preview exclusion proof is missing.
- Existing strict Fan profile rejects new source objects; do not patch counts or bypass the locked composed harness. Backup captures private schema generally, but explicit definer safety checks filter public, leaving new private functions without a dedicated topology admission proof. No native full backup/restore contract roundtrip or verified target backup is claimed.
- Source and isolated tests remain green; status BLOCKED for install preparation. Stop at the unknown protected prerequisites, preserve active historical locks and original SQL; no target write or unchanged failed workflow retry.

## FM-FAIL-CHATADMIN-OFFLINE-PROFILE-BLIND-SPOTS-20261018
- Task FM-CHATADMIN-CURRENT-FACTS-OFFLINE-PROFILE-20261018; Risk R3, synthetic only. No target connection or protected action.
- Independent native mutations exposed false greens in early catalog candidates: neutral-name dependent views, incoming service_role grantees, public schema CREATE and effective pg_database_owner ownership, and the omitted chat_characters parent caused by a singular-prefix seed. Closure: dependency/rule bridges, bidirectional transitive membership, exact public/private ACL/effective privileges and database owner, plus explicit canonical Character seed. Native regression probes now reject each case; no original Base/Fan/Offers/Tier checker was weakened.
- Full dump/reparse changes one named quote CHECK rendering. Admit only its two exact observed equivalent strings; 239-limit and OR mutations fail. Do not broadly normalize expressions or update the reference from observed target state. Initial diagnostics guessed dropped-column numbering; subsequent source/restore diff established the actual CHECK cause.
- Test plumbing corrections: replacement callbacks preserve SQL dollar quoting; failed child counters must fail the parent before PASS output; no-op nullability mutation revealed the omitted parent and was replaced by an actual NOT NULL change. Failures were not accepted as database-security evidence. Early runs are superseded only by complete final native and independent runs in the receipt.

- Same-task architecture correction: the first successful disposable runs used image-default libc. Existing FanMind PG17 CI initializes ICU/en-US; final synthetic source/target/reference now use those exact unchanged initialization arguments and bind ICU locale/rules/collation version. Earlier libc proofs are superseded for architecture binding; no claim of real hosted locale inspection.


## FM-FAIL-CAPACITY-V2-STAGING-BASELINE-20261026
2026-10-26 — Blocker: Capacity-v2 Staging run 40329502489 remains read-only blocked after confirming the three historical budget defaults; table structure otherwise matches, while aggregate function-security, RLS/ACL and migration-marker attribution is still insufficient to distinguish expected Supabase provider defaults plus one historical name-only marker from independent drift. Evidence: exact-main run 40329502489, repository-pinned provider initial-schema defaults, and Draft PR #1369 add bounded source-normalized/negative diagnostics; no Staging or Production write, migration, baseline change or dispatch occurred. Exact-head CI and independent countercheck are required before any later separately authorized read-only rerun.

## FM-FAIL-CAPACITY-V2-STAGING-MARKER-CARDINALITY-20261026
2026-10-26 — Blocker: Read-only Capacity run 40358308608 proves the three historical budget defaults and exact repository-pinned Supabase provider ACLs account for their aggregate profile mismatches, but the exact-single unknown name-only marker-with-statements predicate remains false while all four protected marker counters differ. The marker population cardinality or uniformity is therefore still unknown and must be split by bounded booleans before any correction plan; provider ACL provenance does not authorize accepting broader target grants as the baseline. No database, marker, baseline, workflow, Staging or Production mutation occurred.

## FM-FAIL-CHATADMIN-MEDIA-HOST-1425-20261113
- Real Staging run43448723976 failed closed with missing video binaries, unbounded CPU/memory and runner outside actual application context. Same-UID runner never counted as proof. Required fixed service-context helper and resource drop-in developed under explicit Owner completion approval; target proof remains pending.
- First follow-up #1475 head1f180567 CI correctly rejected missing project-memory update and CodeQL filesystem-check/read race in the new root diagnostic reader. Corrected with NOFOLLOW descriptor-open, fstat and descriptor-read plus change check; no security dismissal or rule exception. New full-head CI required.
- Follow-up permission regression initially used stat(path) then read(path); CodeQL correctly rejected this test pattern at61ac4ef3. Both checks now use the same NOFOLLOW-open descriptor. Production protections and all required contexts remain enabled.

## FM-FAIL-CHATADMIN-MEDIA-PROBE-SYMLINK-20261113
- Real run43466444949 returned job success with NO readiness/cleanup/root-receipt markers and therefore is NOT a host/conversion acceptance. Installed current/control.mjs is a symlink; Node resolves import.meta.url to the release file but argv[1] retains the symlink. The CLI comparison skipped execution and exited0.
- Local direct-vs-symlink reproduction confirms direct invalid arguments BLOCK/1 versus symlink empty/0. Correct CLI comparison uses realpath. The protected workflow now independently requires readiness, cleanup and root-receipt PASS markers, as well as exit0. Dedicated actual subprocess regression covers both entry forms. No rule bypass or success inference from job colour.
- Current Staging d00ebd6e is deployed, host tools/drop-in prepared, but actual service-context conversion proof, SQL/bucket/flags and full practical acceptance remain pending. No media flag/schema mutation from this failed proof.

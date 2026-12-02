# FanMind Execution Policy

This is the operational policy for the Builder, Planner, Guardian, Orchestrator, Manager and directly assigned executors. Domain contracts specify their technical prerequisites. Apply the following rules once per bounded assignment.

## Select the lane before acting

| Lane | Scope and existing risk identifier | Required evidence and review |
| --- | --- | --- |
| Autonomous | R1 covers small repository changes. R2 covers bounded features, bug fixes and refactors outside protected boundaries. | Inspect scope, relevant decisions, final diff and focused verification. For R2 perform a second-pass regression countercheck. Use independent review for a sensitive boundary, complex architecture or contract that requires it. |
| Controlled | R3 covers Auth/RLS, sensitive data, schema, Staging, integrations and significant billing logic. A standard protected operation uses this lane only when its existing R4 contract and exact authorization cover it. | Check current state, prior failures, dependencies and rollback. Maintain started-work, lock and receipt. Obtain independent countercheck, at least two independent evidence classes and relevant negative/regression proof. Standard R4 operations also require all R4 controls below. |
| Exceptional protected | R4 covers Production, real payments, provider activation, credentials, authority changes, destructive actions, Restore writes, signing and legally significant activation. | Complete current protected preflight and applicable security, governance and operations gates. Bind authorization and evidence to the exact target, commit, actions and prerequisites. Require independent review, fail-closed proof, recovery and closeout receipts. |

Escalate when scope expands. Prepare safe repository work up to an uncertain or protected boundary. Park a blocked step and finish independent authorized steps in the same assignment.

## Own the outcome

For an Owner-assigned functional package, define the user workflow, accountable executor, acceptance criteria, shared dependencies and protected boundaries at the start. Treat its related implementation, correction, review, source merge and authorized target checks as one assignment. Follow through to integrated acceptance using existing work and evidence. A successful component check establishes its own scope. Close the package when its required workflows work together on the identified target and the applicable acceptance is recorded.

Run independent packages and steps concurrently when write targets, locks and prerequisites allow. Assign one owner per shared component or conflicting write. Continue immediately with independent work when a step is blocked. Record the blocking fact and exact resume condition for the affected step. Reuse an existing approval within its recorded scope. Bundle outstanding Owner decisions after independent work and give the target, exact action, execution environment and observable success condition. For terminal commands distinguish local Windows PowerShell from an SSH session.

An explicit Owner assignment supplies the task directly. Use a Planner for unresolved scope, priorities or dependencies. For automated dispatch the Orchestrator alone admits the assignment under its unique task_id, waits for its matching terminal result, verifies and reconciles before selecting another. Distinct actions within the assignment still use their original risk lanes, locks, permissions and protected approvals.

Compare the final diff with the assignment. Run required CI. Repeat a successful discretionary test only when changed inputs, a regression, evidence expiry or contradictory results justify it. Reuse evidence only when its relevant inputs, dependencies and target still match and mutable evidence is fresh under the affected contract. Report skipped checks and reused evidence accurately. The technical evidence reference is [Quality Control](QUALITY_CONTROL.md).

## Select checks and reuse proof

Start with the exact repository revision and intended target. Read the existing PR, task receipt, workflow runs and protected grants before starting a new run. One executor owns each verification scope. A resumed Work or Codex session adopts its in-progress run or successful evidence. Route any required independent review to its distinct acceptance criterion, and share the existing run and artifacts. Poll an in-progress job only when follow-up depends on its terminal outcome. After an ambiguous effect, read the authoritative state before retry.

Use the smallest required local checks that prove the change. PR CI owns repository-wide required checks. A focused test is selected from the exact tested diff and its transitive dependencies, including shared code, lockfiles, runtime flags, tools and workflow definitions. With unknown, mixed, unbound or sensitive inputs, retain the applicable wider proof. An out-of-scope job records its selection as out of scope. A passing selector does not establish a test result.

Reuse a successful authoritative run only after checking its test contract, exact relevant inputs, build or artifact provenance, environment and freshness. Cite the run or receipt and state the scope it proves. Local, PR and post-merge proofs can be equivalent for immutable source checks only when the exact relevant inputs and trusted provenance match. Keep target-bound preflights, isolation, security and privacy, fresh backups, recovery tests, protected approvals and independent acceptance where their contracts require them.

For a confirmed runner or infrastructure failure on the same input, rerun only failed jobs and their affected dependencies through the approved workflow. After a source correction use its new required checks and any focused regression proof. Preserve terminal failure evidence and investigate ambiguous effects before any retry. Diagnostic full runs remain manual where applicable. Open a draft PR for canonical hosted feedback instead of relying on duplicate topic-branch push runs.

## Merge and protected execution

Use regular merge or auto-merge when the current PR is mergeable, required checks and reviews have passed, the bounded diff is correct, blockers are resolved and the authorization covers the merge. Verify the resulting main commit. Report implementation, verification, merge, deployment and target acceptance separately.

A bounded authorization may group related operations. Bind it to the approved systems, exact actions, prerequisites, limits, validity and target evidence. Reuse it within those terms. For a new target, material drift, exhausted allowance or action outside the grant, stop that action at its boundary. Follow the protected controller, environment approvals and [authorization register](AUTHORIZATIONS.md). A merge grants no authority over a deployment, payment, database or provider.

## Record durable changes once

Git and PRs record ordinary fixes, UI edits and test runs. Update the relevant memory record when a decision, architecture, product or operational state, enduring dependency, blocker, open loop, significant failed approach or protected authorization changes. Link existing evidence. For R1, use an extra coordination record only upon escalation or a durable change. For R2, use locks and receipts only when coordination, concurrency, durable state or handoff requires them. Protected work retains mandatory records, freshness, milestone and recovery evidence under the [Project Memory Protocol](PROTOCOL.md).

# Production Meta runtime imports and WhatsApp app subscription

Date: 2026-12-30
Task: FM-PRODUCTION-META-RUNTIME-IMPORTS-20261230
Risk: R3; source preparation, not executed.

Finding: run 52837101102 (`inspect`, main 78f125bd) failed; every action of `production-meta-runtime.yml` stopped because the partial `git archive` lacked modules. Missing were `scripts/public-health-policy.mjs`, `src/lib/stripeKeyPolicy.mjs`, `src/lib/stripeCustomerPortal.mjs` and `src/lib/stripeBillingWriteFreeze.mjs`.

Scope: complete archive list; `tests/runtime-archive-imports.cases.mjs` checks every workflow with a partial archive of `.mjs` files (Production Meta, support AI consent, support control; the last two were complete). `staging-meta-runtime.yml` runs from a full checkout. New action `subscribe-whatsapp-webhook` for app 2214477125984114, following `subscribe-webhook` and the Staging action of PR 1660. Baseline `78f125bdf489f0e89fec5150b7b90a5ec48ea779`.

Boundaries in code: complete WhatsApp readiness, equal WhatsApp and Facebook app secret and nginx log boundary before any provider call; verify token from the server environment file only; durable snapshot before a write; foreign or deviating subscription aborts; readback includes the other subscriptions.

Verification: tests with synthetic values. Exact-head CI and an independent countercheck remain open.

Rollback: source revert. A subscription written by a later run is not removed automatically.

State: SOURCE_PREPARED_NOT_EXECUTED. No workflow, Meta, Staging or Production call was made. Never infer a subscription from this document, a merge or local tests.

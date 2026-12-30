# Staging WhatsApp app subscription source

Date: 2026-12-30
Task: FM-STAGING-WHATSAPP-SUBSCRIPTION-20261230
Risk: R3; source preparation, not executed.

Scope: action `subscribe-whatsapp-webhook` in `staging-meta-runtime.yml` and `staging-meta-runtime.mjs`, so the WhatsApp verify token does not have to be typed into Meta by hand. Baseline `3a5ceb964b3bb253808c0d27a21172954280e199`.

Boundaries in code: test app 1547928503809961 and Staging target only; complete WhatsApp readiness; equal WhatsApp and Facebook app secret; nginx log boundary present before any provider call; other subscriptions compared before and after; foreign or deviating subscriptions abort.

Meta references: the links are listed in `docs/integrations/WHATSAPP_CLOUD_INBOUND.md`.

Verification: focused tests with synthetic values in `tests/meta-integration-foundation.test.mjs`. Exact-head CI and an independent countercheck remain open.

Rollback: source revert. A subscription written by a later run is not removed automatically.

State: SOURCE_PREPARED_NOT_EXECUTED. No Meta, Staging or Production call was made. Never infer a subscription from this document, a merge or local tests.

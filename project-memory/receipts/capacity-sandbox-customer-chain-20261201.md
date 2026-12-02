# Capacity Sandbox customer chain

Source baseline `c3746dc9554e428e2229319258b1858266d6b982`. The accepted Staging
rollout, cleanup and Browser runs 46732764899, 46733276774 and 46733705344 are
retained at that baseline. This change uses the existing Stripe test Checkout,
Billing, Workspace, Entitlement and Capacity components.

The synthetic PostgreSQL 17 case exercises registration-side admission, owner
membership, canonical Billing receipt, invoice projection, processing
entitlement, transaction rollback, and same-period grant idempotency. It also
checks a late payment and its recovery, paid-period access after scheduled
cancellation, and access and Capacity denial after terminal cancellation.
The initial admission pins the Stripe Price. An unplanned different Price is
captured for reconciliation, suspending processing and Capacity while preserving
the prior package and grant. Provider reads in source tests use a test double.
Hosted Stripe Checkout and protected runtime steps remain open.

The source now prepares the existing Checkout contract and the customer-chain
SQL in a separate Staging-only apply operation after base installation. Native
PostgreSQL 17 proves exact classification, atomic installation of both layers,
rollback on postflight ACL drift, rejection of partial states, and reuse of an
already verified Checkout contract. See the [protected operation and authorization
inputs](../../docs/operations/AI_CAPACITY_BILLING_V2.md#isolated-sandbox-customer-flow).

The package-change follow-up implements Owner decision
[`FM-DEC-CAPACITY-PACKAGE-CHANGE-20261202`](../DECISIONS.md#fm-dec-capacity-package-change-20261202)
inside the existing sandbox architecture. The isolated provider and PG17 tests
cover timed-out create, update and withdrawal, unrelated schedules, one pending
request, Owner denial, upgrade and downgrade, wrong and old renewal evidence,
dunning, payment recovery, one included grant despite duplicate deliveries, and
unchanged purchased credit. Protected Staging install, authorized hosted renewal
and actual SaaS access remain open. See [renewal operations](../../docs/operations/AI_CAPACITY_BILLING_V2.md#package-changes-at-the-next-renewal).

The follow-up also provides Capacity Sandbox period-end cancellation and
continuation through the existing Abo area. It requires explicit withdrawal of
any pending package change. The isolated provider and PG17 tests cover response
loss, repeat requests, canonical cancellation and continuation confirmation,
unrelated schedules, and terminal cancellation. [Cancellation evidence scope](../../docs/operations/AI_CAPACITY_BILLING_V2.md#sandbox-cancellation-and-continuation)

The protected Staging deploy keeps general canonical Billing projection false.
The explicit sandbox path now requires the existing capture control plus both
the owner Checkout contract and the synthetic chain context before checkout. The
native fixture exercises the complete synthetic finish path with general projection
off. The ordinary manual Checkout path retains its existing general gate.

Capacity install verification run 46734782570 reported
`RECONCILIATION_REQUIRED_RUNTIME_OFF`. The protected install requires a private
Staging DB and role receipt within 24 hours and a conforming isolated database
restore within 30 days. No eligible successful restore run was found for that
window. Record only evidence digests and run IDs in GitHub.

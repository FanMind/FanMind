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
The initial admission pins the Stripe Price, so a different Price is captured
for reconciliation. The billing guard suspends processing and Capacity and
preserves the prior package and grant.
Package changes still need an approved effective-time and allowance policy and
a corresponding protected implementation and acceptance. Provider reads use a
test double. Hosted Stripe Checkout and protected runtime steps remain open.

Capacity install verification run 46734782570 reported
`RECONCILIATION_REQUIRED_RUNTIME_OFF`. The protected install requires a private
Staging DB and role receipt within 24 hours and a conforming isolated database
restore within 30 days. No eligible successful restore run was found for that
window. Record only evidence digests and run IDs in GitHub.

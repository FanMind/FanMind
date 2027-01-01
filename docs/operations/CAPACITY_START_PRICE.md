# AI credit gate, start price and package readiness

Status 2027-01-01: source only. No database change, no Stripe object, no
deployment. Package sales stay locked (`CAPACITY_COMMERCIAL_TERMS_VERSION = null`).

## AI credit gate

`src/lib/workspaceAiCapacity.ts` runs directly before the provider call in reply
suggestions, fan analysis and the website assistant.

- It applies when `workspaces.test_access_flags.capacity_checkout` is
  `synthetic` or `public`, the flag every capacity buyer has. Other workspaces
  keep their request, model and behaviour, without an extra query.
- Each provider attempt, including a quality retry, gets its own reservation.
  The reservation covers the full request size and the allowed output.
- Real usage is settled. A proven rejection (400, 401, 403, 404, 422, 429)
  releases the amount. Timeouts and server errors keep it held for
  reconciliation, because the provider may have charged for them.
- Insufficient credit returns 402 with the renewal date. A missing entitlement,
  exchange rate or policy returns 503. Neither sends anything to the provider,
  and there is no free reserve and no silent downgrade.
- All capacity customers use the `balanced` mode until a selection exists.
- Website visitors only see that the assistant is unavailable.

### Needed before the first sale

1. Install and accept the Capacity schema and entitlement writer, then enable
   usage and the balanced mode in the admin policy.
2. Keep `FANMIND_AI_CAPACITY_FX_SNAPSHOT` valid. The existing snapshot format
   expires after 72 hours, and an expired rate stops AI for every paying
   customer. An automatic refresh that also covers weekends and bank holidays
   does not exist yet.
3. Reconcile held amounts regularly and measure how often `balanced` exceeds the
   25-second limit, since every timeout keeps credit held.
4. The signed-in support chat is not covered here. Draft PR #1500 prepares it.
   That draft sends the catalog name `standard` as the provider's `service_tier`;
   the provider's name for that tier is `default`.

## Start price

Owner decision of 2027-01-01: the first 20 customers pay 49.90 EUR net per month
for 12 months, with the same content as FanMind 99, then 99 EUR.

`CAPACITY_START_PRICE` in `src/config/aiCapacityPackages.mjs` holds the values
with `enabled: false`. The notice always names the later price. Switching it on
only changes what is displayed, so it must not happen before the charge matches.

Proposed implementation: keep the 99 EUR price and apply a Stripe coupon with
`amount_off` 4910 EUR cents, `duration=repeating`, `duration_in_months=12` and
`max_redemptions=20`. Stripe documents that such a coupon covers the first 12
monthly invoices and counts redemptions across all customers
(https://docs.stripe.com/billing/subscriptions/coupons). Still open:

- create the coupon, in the Sandbox first;
- pass it to Checkout on the server only, and accept the discount in the
  canonical billing reconciliation;
- hide the notice as soon as the 20 places are taken;
- add the start price and its end to the payment terms and order overview;
- remind customers before the price rises;
- decide what happens to the start price when a customer cancels and returns or
  changes the package.

## Package readiness

`isCapacityPackageReadyForSale` lists what each package needs. With live keys,
workspace preparation, checkout and package changes refuse unfinished packages
even if the admin sales switch is on. The test site keeps testing all three.

- FanMind 99: ready in this list; all other sales gates still apply.
- FanMind 199: needs detailed analytics and campaigns.
- FanMind 312: no decided content of its own, so it is not for sale.

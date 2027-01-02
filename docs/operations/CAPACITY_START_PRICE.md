# AI credit gate, start price and package readiness

Status 2027-01-01: source only. No database change, no Stripe object, no
deployment. Package sales stay locked (`CAPACITY_COMMERCIAL_TERMS_VERSION = null`).

## AI credit gate

`src/lib/workspaceAiCapacity.ts` runs directly before the provider call in reply
suggestions, fan analysis, the website assistant and the signed-in support chat.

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
- Website visitors only see that the assistant is unavailable. At most 40 AI
  answers per visitor and 200 per Workspace start per UTC day, so visitors
  cannot drain the owner's credit. An IPv6 visitor counts by /64 network,
  and a whole /56 connection gets at most 80 (15 for a free customer).
- Leaving while the credit is being reserved frees it. Once a request was sent,
  its cost is unknown and the amount stays held. Ledger calls stop waiting after
  8 seconds; a reservation that succeeds later is freed.

### Signed-in support chat

`src/lib/creatorSupportReply.ts` pays support AI for capacity customers from
their own credit. It takes over what still fits from draft PR #1500: one
shared provider request with the public chat, a second consent and account check
directly before the call, and one reservation per `requestId`.

- A repeated request never starts a second paid call. If the first answer was
  paid but could not be stored, the repeat gets the local help answer.
- Without credit, or when credit cannot be checked, the customer gets the local
  help answer and a short notice. Help itself never stops.
- Leaving the page does not abort the provider call, so it can be settled.
- Workspaces without a capacity package and anonymous visitors keep the existing
  path, paid by the platform. PR #1500 would have stopped support AI for them.

### Exchange rate

`src/lib/aiCapacityFx.ts` loads the public ECB reference rate (USD per EUR). The
request carries no customer data. A valid rate is renewed in the background
every six hours and retried after five minutes on failure. A rate counts for
seven days from its date, which covers weekends, Easter and Christmas.
`FANMIND_AI_CAPACITY_FX_SNAPSHOT` is only the manual fallback. Without any valid
rate the AI call stops; there is no default rate.

The rate lives in the memory of the server process. After a restart during an
ECB outage only the manual fallback helps. The production server must be able to
reach `www.ecb.europa.eu`; this has not been tested there.

### What the database needs (description only, nothing applied)

Install the existing reviewed SQL from `supabase/controlled/` in this order.
No new table is needed for the gate, the support chat or the exchange rate.

| Step | File | Purpose |
|---|---|---|
| 1 | `ai_capacity_billing_v2.sql` | Admin policy, credit grants, reservations, ledger |
| 2 | `ai_capacity_billing_v2_activation_gates.sql` | Keeps the switches locked until each gate is confirmed |
| 3 | `ai_capacity_reserve_settle.sql` | Active package per workspace; functions to grant, reserve, settle, release and hold |
| 4 | `ai_capacity_entitlement_writer.sql` | Derives the active package from confirmed billing |
| 5 | `ai_capacity_checkout_contracts.sql` | Package assignment before payment |
| 6 | `ai_capacity_sandbox_customer_chain.sql` | Checkout, package change and the monthly credit grant |

- Steps 1 to 4 have a protected install workflow, for Staging only
  (`CAPACITY_STAGING_INSTALL_1350_20261114.md`). Staging already has the tables
  of steps 1 and 2. Its last check reported
  `RECONCILIATION_REQUIRED_RUNTIME_OFF`, so it must not be applied blindly.
- Each write needs a fresh Staging backup and a proven restore first.
- The monthly included credit is granted only by
  `finish_capacity_sandbox_billing` in step 6. Without it customers have a
  package but no credit. Its Production use needs its own review.
- Production has a drafted install path, never run: workflow
  `capacity-schema-production.yml` with
  `scripts/operations/capacity-production-schema.mjs`. In one transaction it
  installs the billing event ledger and steps 1 to 5, with all switches off.
  It also lets `workspaces.payment_collection_method` store `card`
  (`20270102130000_workspace_card_payment_method.sql`). Production allows only
  `none`, `manual_invoice` and `sepa_direct_debit` today, so the first purchase
  would fail in step 6. Any other rule on this column stops before the write.
  `verify` only reads and reports `ABSENT`, `EXACT` or an error. `apply` also needs green checks,
  a successful database restore drill from the last 30 days, a full database
  backup from the last 60 minutes and the Owner's separate approval. Anything
  partial or different stops it without a change. Step 6 has its own path below.
- The `card` rule needs no rollback: it may stay and does not affect older code.
  Restore the old rule only while no row in `workspaces` contains `card`, and
  never with `NOT VALID`. Otherwise every later change to a paying customer's
  row fails. If the rule differs, the precheck reports only
  `schema_partial_or_changed`. Apply at a quiet time, because `workspaces` is
  locked briefly.
- Before `apply`, the [backup worker](BACKUP_WORKER.md) needs the contract
  module that knows `REVIEWED_CAPACITY_DEFINER_PROFILE`. The normal Production
  deployment installs that module and restarts an active worker; no manual
  command is needed. Run one backup after that deployment and a second one right
  after the apply. An older module rejects the new functions, so every later
  database backup would stop. The same module covers step 6 with its guard
  trigger, the repurchase file and the member data boundary, as long as none of
  these function bodies changes. A rejected backup logs the affected part as
  `boundary`, for example `capacity_purchase`.
- The member data boundary
  (`20260816120000_workspace_member_data_boundary.sql`) cannot be applied in
  Production as it is: the table `workspace_analysis_settings` is missing there.
  The migration that creates it
  (`20260803120000_meta_content_intelligence_foundation.sql`) also adds the
  function `create_default_workspace_analysis_settings()`, which the backup
  contract does not know. Extend the contract first, or backups stop.
- Afterwards an admin enables usage and the balanced mode and lifts the spend
  freeze. Package sales stay a separate switch.

### Installing the purchase stage (step 6) in Production

Drafted and never run: workflow `capacity-purchase-production.yml` with
`scripts/operations/capacity-purchase-production-schema.mjs`. It shares the
request, source, backup and live checks with the credit tables.

Values to enter, always without quotes:

| Field | Value |
|---|---|
| `reviewed_commit` | Full 40-character commit that `main` shows at the start of the run |
| `expected_live_commit` | `releaseCommit` from `https://fanmind.ch/api/version` |
| `package_sha256` | The 64 characters after `=` from `node scripts/operations/capacity-purchase-production-schema.mjs --package`, run in a clean checkout of `reviewed_commit` |
| `purchase_run_id` | Number after `/actions/runs/` in the address of the successful `capacity-purchase-staging-proof.yml` run |
| `restore_run_id` | The same number of the successful `restore-drill-database.yml` run |
| `confirmation` | Proof: `capacity-purchase-staging-proof`. Production: `capacity-purchase-production-verify` or `capacity-purchase-production-apply` |

1. Install the credit tables in Production first, with
   `capacity-schema-production.yml` and its own approval.
2. On Staging, install step 6 with `capacity-sandbox-schema-staging.yml`. Then
   buy FanMind 99 twice with a Stripe test card in two different accounts: once
   for 99 EUR and once with a start-price voucher for 49.90 EUR. Do not refund or
   cancel these test purchases until the proof run has passed.
3. Run `capacity-purchase-staging-proof.yml`. It only reads. It passes when
   FanMind activated both purchases with exactly one credit each and Stripe
   confirms the exact net amounts through the same four extra fields the
   first-payment check needs. It also reads the payments at Stripe: a refunded,
   partly refunded, disputed or missing payment does not count. Buy and prove
   within 30 days and before a renewal; a changed package needs a new proof.
4. In Production run `verify`. `ABSENT` means the credit tables are complete and
   step 6 is missing; `EXACT` means it is installed. `credit_stage_missing` means
   step 1 is still open; any other error means a partial or changed state.
5. `apply` needs the proof run, a restore drill from the last 30 days, a backup
   from the last 60 minutes, all switches off, its own confirmation text and the
   Owner's separate approval. One transaction adds empty tables, functions and
   the guard trigger; no row changes and no sale opens. Any difference undoes
   everything. Take a second backup afterwards.

Rollback: `ai_capacity_sandbox_customer_chain_rollback.sql` removes step 6 only
while it is unused. It stops without a change once a purchase was prepared, a
sale was configured or the repurchase file is installed. It has no workflow and
needs the Owner's separate approval. The credit tables stay.

After this apply:

- `capacity-schema-production.yml` reports an error, because it expects step 6 to
  be missing. It is no longer needed then.
- The release control (`monthly-release-control.mjs`) still requires step 6 to be
  absent and its switches to be off. A release that lists this SQL file would
  stop. Changing that entry touches pinned files and is a separate reviewed
  change, due before the package sales open.
- The repurchase file `20270102120000_capacity_repurchase.sql` is not part of this
  path. It has no install path for Staging or Production yet and needs one before
  a refunded customer can buy again in the same Workspace.
- The retention file `20270102140000_released_purchase_retention.sql` has no
  install path either. It must be installed before the first purchase is
  released after a refund. Otherwise the Stripe references of that purchase
  outlive a deleted account.
- The 30 days of both proofs count from the start of the run, and only a first
  attempt counts. `apply` also stops while a backup job is claimed or running
  and keeps a new one from starting until it ends. A running backup is reported
  only as `operation_failed`: wait until it has finished, then start again.
  Scheduled and manual backups both pass through `admin_operation_jobs`. Do not
  apply around the scheduled times (daily 02:30, Sundays also 03:30, server
  time): a timer that cannot add its job then does not try again that day.

### Needed before the first sale

1. The database steps above, accepted on Staging and then in Production.
2. Check that the production server reaches the ECB rate.
   Before that, the first test payment on Staging must show that Stripe accepts
   the four extra fields read for the discount check: `discounts`,
   `items.data.discounts`, `latest_invoice.discounts` and
   `latest_invoice.total_discount_amounts.discount`. If Stripe rejects one, the
   webhook answers with a retry and no first payment ever activates a package.
   Pay once without a voucher and once with a start-price voucher; both must
   reach `active` with one credit grant. Not run yet.
3. Reconcile held amounts regularly; no tool for this exists yet. Measure how
   often `balanced` exceeds the 25-second limit, since every timeout keeps
   credit held.

## Free access vouchers

Owner request of 2027-01-02: vouchers may also give completely free access, for
a chosen time or permanently. Source only; off unless
`FANMIND_FREE_ACCESS_CODES_ENABLED=true`, and not installed in any database.

- Platform admins create, copy and revoke codes at `/admin/gutscheine`. A code
  lasts 1 to 730 days from redemption or is permanent, and serves one customer.
- A new customer enters it at `/billing/start`. No Stripe object, price or
  payment data is involved, so it works while package sales are locked.
- `supabase/controlled/20270102090000_free_access_codes.sql` adds one table and
  `redeem_free_access_code`. The function runs the existing Admin CRM grant in
  the same transaction. It refuses paid, blocked and already free accounts.
  Extending or blocking granted access stays in the admin customer list.
- Codes are stored readable, because the admin must be able to copy them again.
  Only the service role can read the table; browsers cannot.
- FanMind pays the AI of free customers. The gate stops every Workspace with
  `admin_crm_access` or an internal test access, including existing ones, at 5 USD of recorded usage per
  calendar month (UTC). Owner decision 2027-01-02. It is
  a soft limit: parallel calls can exceed it slightly. Without a configured
  model price, 10 USD per million tokens are assumed.
- An admin can set another limit for one customer, 0 to 100 US dollars, on the
  admin customer list. Changing the access itself resets it to the default.
- Internal test access has the same field on the admin page of that Workspace.
  Recording a received payment there ends the limit; a goodwill credit or a
  correction does not.
- The limit adds up `ai_usage_events`. A row that cannot be stored is tried once
  more without the contact; a second failure is logged as
  `AI usage event not stored` with a fixed code.
- Website visitors can start 30 AI answers a day for a free customer, about 2 USD
  a month at most, and 200 for any other Workspace, over all its installations.
  One visitor gets at most 10 or 40 of them.
- Our own Workspaces are exempt: the limit does not apply when the confirmed
  owner is listed in `FANMIND_ADMIN_EMAILS`. Any doubt keeps the limit.
- When temporary free access has ended, the customer can choose a package on the
  paused page, but only while packages are on sale. `release_expired_free_workspace`
  turns the Workspace back into an ordinary unpaid account with its data kept.
  Running access is not cut short; an admin can end permanent access by setting
  a short time first. Blocked access stays blocked.

Before switching on: the database needs `prepare_account_workspace_for_admin_crm`
(migration `20261228220000`) and `admin_set_registered_user_crm_access`
(`20260915221500`); without them the SQL stops and installs nothing. Apply the
SQL with Owner approval after a backup, confirm the amount, and redeem one temporary and one permanent code on the test site.

### Installing the voucher table in Production

Drafted and never run: workflow `free-access-codes-production.yml` with
`scripts/operations/free-access-codes-production-schema.mjs`. It shares the
request, backup, source and live checks with the credit tables above.

- `verify` only reads. It reports `ABSENT` (ready to install), `EXACT` (already
  installed) or an error. Run it first.
- `apply` needs green checks on the merged source, a full backup from the last
  60 minutes, the exact package digest (`--package`), its own confirmation text
  and the Owner's separate approval for this table.
- It stops without a change unless both earlier functions have exactly the
  reviewed body, or if any part of the table already exists.
- One transaction adds an empty table and three functions. No existing row
  changes. Afterwards every column, rule, right and function body is compared
  with the reviewed state; any difference undoes everything.
- No restore drill is required here, because nothing existing is changed.
- `FANMIND_FREE_ACCESS_CODES_ENABLED` must still be off and is not switched on.
- To remove an unused table run `20270102090000_free_access_codes_rollback.sql`
  through a separately approved step. It deletes the codes, not granted access.

## Start price

Owner decision of 2027-01-01: the first 20 customers pay 49.90 EUR net per month
for 12 months, with the same content as FanMind 99, then 99 EUR.

`CAPACITY_START_PRICE` in `src/config/aiCapacityPackages.mjs` holds the values
with `enabled: false`. The notice always names the later price. Switching it on
shows the offer and makes Checkout verify the coupon and apply it to FanMind 99;
without a matching coupon no Checkout starts. It must not happen before the
coupon, its limit and the payment terms are ready.

Owner decision of 2027-01-02: the start price is not applied to everybody. The
Owner creates voucher codes in the admin area and passes them on.

- Stripe live holds the coupon `FanMindStartpreis`: 49.10 EUR off, 12 months, at
  most 20 redemptions, FanMind 99 only. Created on 2027-01-02, no codes yet. The
  ID is in `CAPACITY_START_PRICE` and is not a code a customer can use. The
  Sandbox needs a coupon with the same ID for tests.
- `/admin/gutscheine` (platform admins only) creates, copies, lists and revokes
  codes. Stripe generates and stores them; nothing is kept in the database. Each
  code works once. Used and open codes together never exceed 20, and the coupon
  limit in Stripe is the hard stop.
- While `enabled` is true, Checkout for FanMind 99 shows Stripe's code field. A
  customer without a valid code pays the displayed 99 EUR.
- Stripe's field accepts every active code of the account. So no Checkout for
  FanMind 99 starts while any active code belongs to another coupon, and
  `/admin/gutscheine` shows a warning. Create no other codes while it is on sale.
- The first payment is checked again before the package is activated: the
  subscription, its position and its first invoice may carry no discount or only
  `FanMindStartpreis`. Otherwise nothing is activated and no credit is granted,
  although the customer has bought. The purchase stays pending in the ledger and
  the log shows `foreign_discount`.
  The first invoice keeps its discount for good. Removing the discount from the
  subscription therefore activates nothing at once, only the next paid invoice
  without a foreign discount does. An admin can accept one invoice with
  "Trotzdem freischalten": the same checks run again and only the discount is
  ignored, so the package and its credit start at once. Directly before that every
  payment of the invoice is read again at Stripe: a refund, a partial refund or a
  dispute stops it, also when its event has not arrived yet. The audit log gets one
  entry before the decision runs (`noop`) and one with its result. The foreign discount keeps running at Stripe. An invoice
  without a payment cannot be accepted. After the admin has
  canceled the subscription and refunded every payment at Stripe, "Neuen Kauf
  erlauben" checks both there and frees the Workspace for a new Checkout. A fully
  refunded purchase is released even while a dispute is still open at Stripe. A
  lost dispute without a refund stays locked. "Trotzdem freischalten" reads only
  `disputed` of the charge. Stripe describes it as whether the charge has been
  disputed and does not say that a won dispute resets it, so such a purchase may
  stay locked. Check this once in Stripe test mode. The
  signed events stay in the ledger without their Workspace. The release also
  needs the recorded `customer.subscription.deleted` of exactly this subscription
  and no other lock on the Workspace. Later events of the released purchase are
  recognized by its subscription; the database settles them itself and they
  change nothing. This needs
  `20270102120000_capacity_repurchase.sql`, which is not applied. Extend the
  backup authorization contract for it and the other Capacity functions first.
  Use its rollback file only while no purchase has been released: without the
  trigger, late events of a released purchase could block the new one. Never
  resend old events of a released purchase from the Stripe dashboard; that could
  block the Workspace as well. The button is gone once the alert is marked as
  done, so allow the new purchase first.
  The events of a released purchase keep their Stripe IDs when the account is
  deleted. `20270102140000_released_purchase_retention.sql` ends that and is not
  applied either. It must follow the repurchase file before the first release. Its
  periods are open, see `docs/legal/RELEASED_PURCHASE_RETENTION.md`.
  The overview in `/admin/billing` shows customer, amount and a Stripe link until
  an admin marks it as done, which only hides the alert and its buttons for good. If this alert cannot be stored, the webhook asks
  Stripe to send the event again. FanMind never refunds on its own.
- A refund or dispute locks a running package at once. Stripe names only the
  payment in these events, so the webhook reads its customer at Stripe first and
  asks Stripe to send the event again if that fails. The overview in
  `/admin/billing` then shows customer, amount and a Stripe link.
  "Prüfen und freischalten" continues the package only if the subscription is
  active, its current invoice is paid and not fully refunded, and no dispute is
  open. A lost dispute on the current invoice stays locked until the next paid
  invoice or the end of the subscription. A partial refund may continue. No
  second credit is granted. An ended subscription needs no decision. Each further
  refund locks again and opens the same alert again. FanMind never refunds or
  cancels anything itself. A customer whose running package has ended cannot buy
  again in the same Workspace yet. Before sales start, test a refund and a
  dispute once in Stripe test mode on Staging.
- A referral discount never replaces the start price. It is skipped while any
  other discount runs and applied by a later reconciliation.
- A start-price customer can cancel and continue. Package changes stay closed
  while the discount runs.

Still open:

- prove first invoice, renewal and month 13 with a Stripe test clock;
- add the voucher price and its end to the payment terms and order overview;
- remind customers before the price rises;
- decide what happens when a customer cancels and returns. A used code does not
  work again, but the Owner could issue a new one.

New Starter checkouts are refused unless a Stripe test key is configured on
Staging. Every other or missing runtime name counts as the live site.
New Daily checkouts on the live site stay closed until the package sales open;
afterwards Daily keeps its own admission. Existing subscriptions are unaffected.

## Package readiness

`isCapacityPackageReadyForSale` lists what each package needs. With live keys,
workspace preparation, checkout and package changes refuse unfinished packages
even if the admin sales switch is on. The test site keeps testing all three.

- FanMind 99: ready in this list; all other sales gates still apply.
- FanMind 199: needs detailed analytics and campaigns.
- FanMind 312: no decided content of its own, so it is not for sale.

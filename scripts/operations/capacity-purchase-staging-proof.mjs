// Read-only proof that paid test purchases work on Staging. It changes neither
// the database nor Stripe. Its green run is required before the purchase stage
// may be installed in Production.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AI_CAPACITY_PUBLIC_PACKAGES, CAPACITY_START_PRICE } from '../../src/config/aiCapacityPackages.mjs';
import { FIRST_PAYMENT_EXPAND } from '../../src/lib/capacitySandboxBilling.mjs';
import { chargesIntact, readInvoiceCharges } from '../../src/lib/capacityRepurchase.mjs';
import { hasOnlyCapacityStartPriceDiscount } from '../../src/lib/capacityStartCodes.mjs';
import { getStripeSecretKeyMode, STRIPE_OUTBOUND_API_VERSION } from '../../src/lib/stripeKeyPolicy.mjs';
import { packageSha256, purchaseStateSql } from './capacity-purchase-production-schema.mjs';

const TARGET = 'vshyhvgcmrlagvfnvomc';
const MONTH_SECONDS = 30 * 86_400;
const PACKAGE = CAPACITY_START_PRICE.packageId;
const REGULAR = AI_CAPACITY_PUBLIC_PACKAGES[PACKAGE].monthlyPriceCents;
const fail = code => { throw Error(code); };

export function assertProofRequest(e) {
  if (e.GITHUB_REPOSITORY !== 'FanMind/FanMind' || e.GITHUB_REF !== 'refs/heads/main' || e.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
    e.GITHUB_ACTOR_ID !== '270165082' || !/^[a-f0-9]{40}$/u.test(e.GITHUB_SHA ?? '') || e.REVIEWED_COMMIT !== e.GITHUB_SHA ||
    e.PACKAGE_SHA256 !== packageSha256() || e.CONFIRMATION !== 'capacity-purchase-staging-proof' ||
    e.NEXT_PUBLIC_SUPABASE_URL !== `https://${TARGET}.supabase.co` || e.PGUSER !== `postgres.${TARGET}` ||
    !/^aws-[a-z0-9-]+\.pooler\.supabase\.com$/u.test(e.PGHOST ?? '') || !e.PASSWORD || /[\r\n]/u.test(e.PASSWORD) ||
    getStripeSecretKeyMode(e.STRIPE_SECRET_KEY) !== 'test') fail('request_invalid');
}

// Purchases FanMind itself activated: package, exactly one credit for the paid
// period, stored Stripe references and the signed events behind them.
export function purchasesSql() {
  return `SELECT CASE WHEN ${purchaseStateSql()}<>'EXACT' THEN 'BLOCK' ELSE (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'workspace',w.id,'customer',w.stripe_customer_id,'subscription',w.stripe_subscription_id,'price',c.price_id)),'[]')::text
    FROM public.workspaces w
    JOIN public.workspace_capacity_checkout_contracts c ON c.workspace_id=w.id AND c.owner_user_id=w.owner_user_id
    JOIN public.ai_capacity_workspace_entitlements e ON e.workspace_id=w.id AND e.active AND e.package_id=c.package_id
    WHERE c.package_id='${PACKAGE}' AND w.billing_status='active' AND w.workspace_access_mode='active'
      AND w.test_access_flags->>'capacity_checkout' IN('synthetic','public')
      AND c.admitted_at>statement_timestamp()-interval '30 days'
      AND w.stripe_customer_id ~ '^cus_[A-Za-z0-9]+$' AND w.stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$'
      AND (SELECT count(*)=1 AND bool_and(g.grant_key='stripe-period:'||e.billing_period_key AND g.package_id=e.package_id AND g.reversed_eur_microcents=0)
        FROM public.ai_capacity_grants g WHERE g.workspace_id=w.id AND g.grant_kind='included_period')
      AND EXISTS(SELECT FROM public.workspace_stripe_billing_events b WHERE b.workspace_id=w.id AND b.event_type IN('checkout.session.completed','invoice.paid')
        AND b.stripe_subscription_id=w.stripe_subscription_id AND b.processing_state NOT IN('received','unresolved','reconciliation_needed'))) END`;
}

/** "regular", "start_price" or null for one subscription read from Stripe. */
export function purchaseKind(subscription, purchase, nowSeconds) {
  const invoice = subscription?.latest_invoice;
  const items = subscription?.items?.data;
  const customer = value => typeof value === 'string' ? value : value?.id;
  if (subscription?.object !== 'subscription' || subscription.livemode !== false || subscription.id !== purchase.subscription ||
    customer(subscription.customer) !== purchase.customer || subscription.metadata?.workspace_id !== purchase.workspace || subscription.status !== 'active' ||
    !(subscription.created <= nowSeconds && subscription.created > nowSeconds - MONTH_SECONDS) ||
    !Array.isArray(items) || items.length !== 1 || items[0].quantity !== 1 || items[0].price?.id !== purchase.price || items[0].price.unit_amount !== REGULAR ||
    invoice?.object !== 'invoice' || !/^in_[A-Za-z0-9]+$/u.test(invoice.id ?? '') || invoice.livemode !== false || invoice.status !== 'paid' || invoice.billing_reason !== 'subscription_create' ||
    invoice.currency !== 'eur' || !(invoice.amount_paid > 0) || invoice.amount_paid !== invoice.total || !(invoice.total >= invoice.total_excluding_tax)) return null;
  // The same four fields the first-payment check reads, each really expanded.
  const lists = [subscription.discounts, items[0].discounts, invoice.discounts,
    invoice.total_discount_amounts === null ? [] : invoice.total_discount_amounts?.map?.(({ discount }) => discount)];
  if (!lists.every(list => Array.isArray(list) && hasOnlyCapacityStartPriceDiscount(list, CAPACITY_START_PRICE.couponId))) return null;
  if (invoice.total_excluding_tax === REGULAR && lists.every(list => list.length === 0)) return 'regular';
  return invoice.total_excluding_tax === CAPACITY_START_PRICE.monthlyPriceCents && subscription.discounts.length === 1 && lists[3].length === 1 ? 'start_price' : null;
}

// The database cannot know a refund or dispute whose Stripe event never arrived,
// so the payments of each matching purchase are read at Stripe as well.
export async function provePurchases(output, { readSubscription, readCharges }, nowSeconds) {
  if (output === 'BLOCK') fail('schema_not_exact');
  const purchases = JSON.parse(output);
  if (!Array.isArray(purchases) || purchases.length > 50) fail('purchases_invalid');
  const kinds = new Set();
  for (const purchase of purchases) {
    const subscription = await readSubscription(purchase.subscription);
    const kind = purchaseKind(subscription, purchase, nowSeconds);
    if (kind && chargesIntact(await readCharges(subscription.latest_invoice.id))) kinds.add(kind);
  }
  if (!kinds.has('regular')) fail('regular_purchase_missing');
  if (!kinds.has('start_price')) fail('start_price_purchase_missing');
  return 'PASS';
}

async function run(e) {
  assertProofRequest(e);
  const directory = mkdtempSync(join(tmpdir(), 'fanmind-purchase-proof-'));
  let output;
  try {
    const passfile = join(directory, 'pgpass');
    writeFileSync(passfile, `${e.PGHOST}:5432:postgres:${e.PGUSER}:${e.PASSWORD.replace(/[\\:]/gu, '\\$&')}\n`, { flag: 'wx', mode: 0o600 });
    const result = spawnSync('psql', ['-X', '-w', '-Atq', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate'], {
      input: `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL statement_timeout='60s'; SET LOCAL row_security=off; SET LOCAL search_path=pg_catalog,public; ${purchasesSql()}; ROLLBACK;`,
      encoding: 'utf8', timeout: 90_000, maxBuffer: 1024 * 1024, env: { PATH: '/usr/bin:/bin', LANG: 'C', PGHOST: e.PGHOST, PGPORT: '5432', PGDATABASE: 'postgres',
        PGUSER: e.PGUSER, PGPASSFILE: passfile, PGSSLMODE: 'verify-full', PGSSLROOTCERT: resolve('config/certificates/supabase-root-2021-ca.crt'),
        PGCONNECT_TIMEOUT: '10', PGOPTIONS: '-c default_transaction_read_only=on' } });
    if (result.error || result.status !== 0) fail('database_read_failed');
    output = result.stdout.trim().split('\n').at(-1);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  const read = async (path, { expand, ...values }) => {
    const query = new URLSearchParams([...Object.entries(values), ...expand.map(field => ['expand[]', field])]);
    const response = await fetch(`https://api.stripe.com/v1/${path}?${query}`, { redirect: 'error', signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${e.STRIPE_SECRET_KEY}`, 'Stripe-Version': STRIPE_OUTBOUND_API_VERSION } });
    // Also how a refused extra field shows up: then no first payment could activate.
    if (!response.ok) fail('stripe_read_refused');
    return response.json();
  };
  return provePurchases(output, {
    readSubscription: id => read(`subscriptions/${id}`, { expand: FIRST_PAYMENT_EXPAND }),
    readCharges: invoice => readInvoiceCharges({ invoicePayments: { list: values => read('invoice_payments', values) } }, invoice),
  }, Math.floor(Date.now() / 1000));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(`CAPACITY_PURCHASE_STAGING_PROOF=${await run(process.env)}`);
  } catch (error) {
    // Fixed codes only: no customer, key or provider text.
    console.error(`CAPACITY_PURCHASE_STAGING_PROOF_ERROR=${/^[a-z_]{1,40}$/u.test(error?.message ?? '') ? error.message : 'operation_failed'}`);
    process.exitCode = 1;
  }
}

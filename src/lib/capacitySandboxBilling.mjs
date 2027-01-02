import { capacityEntitlementCommand } from './aiCapacityEntitlementWriter.mjs';
import { buildStripeBillingLedgerCommand } from './stripeBillingEventLedger.mjs';
import { readCanonicalStripeBillingSnapshot, prepareCanonicalStripeBillingCommand } from './stripeBillingCanonicalSnapshot.mjs';
import { buildStripeBillingReconciliation } from './stripeBillingReconciliation.mjs';
import { hasOnlyCapacityStartPriceDiscount } from './capacityStartCodes.mjs';
import { AI_CAPACITY_PUBLIC_PACKAGES, CAPACITY_START_PRICE } from '../config/aiCapacityPackages.mjs';

const result = (status) => ({ status });

async function verifyInvoicePaymentIntents(stripe, snapshot, events, livemode) {
  const invoice = snapshot.latestInvoice;
  if (!invoice) return false;
  const payments = await stripe.invoicePayments.list({ invoice: invoice.id, limit: 100 });
  if (payments?.object !== 'list' || payments.has_more !== false || !Array.isArray(payments.data) || payments.data.length > 100) return false;
  const attached = new Set(payments.data.filter(item => item.invoice === invoice.id && item.livemode === livemode && item.payment?.type === 'payment_intent')
    .map(item => item.payment.payment_intent));
  return events.every(event => typeof event.paymentIntentId === 'string' && attached.has(event.paymentIntentId));
}

// Stripe's code field accepts every active code of the account, and one could be
// created between our check and the payment. A code for one payment is already
// gone from the subscription by then, so its first invoice counts as well, and so
// does a discount on the single position instead of the whole subscription.
async function readFirstPaymentDiscount(stripe, snapshot) {
  const subscription = await stripe.subscriptions.retrieve(snapshot.subscriptionId, {
    expand: ['discounts', 'items.data.discounts', 'latest_invoice.discounts', 'latest_invoice.total_discount_amounts.discount'],
  });
  const invoice = subscription?.latest_invoice;
  if (subscription?.id !== snapshot.subscriptionId || !invoice?.id || invoice.id !== snapshot.latestInvoice?.id) throw new Error('first_payment_changed');
  const items = Array.isArray(subscription.items?.data) ? subscription.items.data : [{}];
  const applied = invoice.total_discount_amounts === null ? [] : invoice.total_discount_amounts?.map?.(({ discount }) => discount);
  return { invoice, known: [subscription.discounts, ...items.map(({ discounts }) => discounts), invoice.discounts, applied]
    .every(discounts => Array.isArray(discounts) && hasOnlyCapacityStartPriceDiscount(discounts, CAPACITY_START_PRICE.couponId)) };
}

// Called after Stripe signature verification. Existing Billing owns capture and
// reconciliation. The protected finish RPC consumes exactly the same receipt.
export async function processCapacitySandboxBilling(input, { rpc, capture, stripe, testSecretKey, livemode = false, finishAllowed, reportForeignDiscount, clock = Date.now }) {
  if (input.event?.livemode !== livemode) return result('unhandled');
  const prepared = buildStripeBillingLedgerCommand(input);
  if (prepared.status !== 'record') return result('retry');
  const event = prepared.command;
  if (event.stream !== 'lifecycle') return result('unhandled');
  if (event.workspaceCandidateConflict) return result('unhandled'); // use the existing ledger's conflict path
  const lookup = {
    p_workspace: event.workspaceIdCandidate,
    p_customer: event.references.customerId,
    p_subscription: event.references.subscriptionId,
    p_references: event.references,
  };
  const context = () => rpc('read_capacity_sandbox_billing_context', lookup);
  try {
    const before = await context();
    if (!before) return result('unhandled');
    const captured = await capture();
    if (captured.status === 'retry') return result('retry');
    if (captured.status === 'ignored' && captured.reason === 'reconciled_event') return result('handled');
    if (captured.status === 'reconciliation_needed' && captured.reason !== 'reconciliation_pending') return result('handled');
    if (captured.status !== 'unresolved' && captured.status !== 'reconciliation_needed') return result('retry');
    if (!finishAllowed()) return result('retry');
    const ledger = await context();
    if (!ledger || ledger.workspaceId !== before.workspaceId) return result('retry');
    if (!ledger.pendingEvents.length) return result('handled');
    if (!ledger.customerId || !ledger.subscriptionId || (!ledger.bound &&
      !ledger.pendingEvents.some(row => row.type.startsWith('checkout.session.') && row.reason === 'reconciliation_pending'))) return result('retry');
    if (ledger.pendingEvents.some(row => !['reconciliation_pending','tenant_binding_missing','object_binding_missing'].includes(row.reason))) return result('handled');

    const change = ledger.packageChange;
    const amount = AI_CAPACITY_PUBLIC_PACKAGES[change?.toPackage]?.monthlyPriceCents;
    if (change && !amount) return result('retry');
    const observation = await readCanonicalStripeBillingSnapshot({ stripe, target: {
      workspaceId: ledger.workspaceId, customerId: ledger.customerId, subscriptionId: ledger.subscriptionId,
      basePriceId: ledger.basePriceId, aiPriceIds: [], ...(change ? {packageChange:{...change,amount}} : {}),
    }, testSecretKey, livemode, clock });
    if (observation.status !== 'read') return result('retry');
    if (!ledger.bound && observation.snapshot.status !== 'active') return result('handled');
    const first = ledger.bound ? null : await readFirstPaymentDiscount(stripe, observation.snapshot);
    if (first && !first.known) {
      // The payment stays pending in the ledger and grants nothing. This invoice
      // keeps its discount for good, so removing it from the subscription helps
      // only with the next paid invoice. Settling the alert activates nothing.
      // Without a stored alert nobody would know, so that failure is retried.
      console.error('Stripe webhook capacity activation stopped', 'foreign_discount');
      await reportForeignDiscount({ workspaceId: ledger.workspaceId, invoiceId: first.invoice.id,
        amountPaid: first.invoice.amount_paid, currency: first.invoice.currency, livemode });
      return result('handled');
    }
    const paymentEvents = ledger.pendingEvents.filter(row => row.type.startsWith('payment_intent.'));
    if (paymentEvents.length && !await verifyInvoicePaymentIntents(stripe, observation.snapshot, paymentEvents, livemode)) return result('handled');
    const supportedEvents = ledger.pendingEvents.filter(row => !row.type.startsWith('payment_intent.'));
    const next = prepareCanonicalStripeBillingCommand({ observation, basePriceId: observation.snapshot.basePriceId, now: clock(), ledger: { ...ledger, pendingEvents: supportedEvents } });
    if (next.status !== 'prepared') return result('retry');
    // PaymentIntent events are covered only by the explicit provider invoice
    // lookup above. The canonical SQL still enforces the full pending set and cutoff.
    const command = buildStripeBillingReconciliation({ ...next.input, resolvedEventIds: ledger.pendingEvents.map(row => row.id) });
    const { p_snapshot, p_envelope } = capacityEntitlementCommand({ observation, command, expectedRevision: 0 });
    // The transaction obtains the Capacity revision under the writer lock.
    if (!finishAllowed()) return result('retry');
    const revision = await rpc('finish_capacity_sandbox_billing', { p_snapshot, p_envelope });
    return result(revision === ledger.revision + 1 ? 'handled' : 'retry');
  } catch {
    return result('retry');
  }
}

import { capacityEntitlementCommand } from './aiCapacityEntitlementWriter.mjs';
import { buildStripeBillingLedgerCommand } from './stripeBillingEventLedger.mjs';
import { readCanonicalStripeBillingSnapshot, prepareCanonicalStripeBillingCommand } from './stripeBillingCanonicalSnapshot.mjs';
import { buildStripeBillingReconciliation } from './stripeBillingReconciliation.mjs';
import { chargesIntact, readInvoiceCharges } from './capacityRepurchase.mjs';
import { isStripeReversalEvent } from './stripeReversalCustomer.mjs';
import { hasOnlyCapacityStartPriceDiscount } from './capacityStartCodes.mjs';
import { AI_CAPACITY_PUBLIC_PACKAGES, CAPACITY_START_PRICE } from '../config/aiCapacityPackages.mjs';

const result = (status) => ({ status });
// Stripe has to accept all four, or no first payment could be activated. The
// Staging purchase proof reads the test purchases with the same list.
export const FIRST_PAYMENT_EXPAND = Object.freeze(['discounts', 'items.data.discounts', 'latest_invoice.discounts', 'latest_invoice.total_discount_amounts.discount']);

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
    expand: [...FIRST_PAYMENT_EXPAND],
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
export async function processCapacitySandboxBilling(input, { rpc, capture, stripe, testSecretKey, livemode = false, finishAllowed, reportForeignDiscount, reportReversal, clock = Date.now }) {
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
  try {
    // A refunded purchase that an admin released still names this Workspace in
    // its late events. The database stores each one as settled; nothing else may
    // look at them, or they would block the new purchase.
    if (await rpc('is_released_capacity_purchase', { p_customer: lookup.p_customer, p_subscription: lookup.p_subscription }) === true) {
      const late = await capture();
      return result(late.status === 'ignored' && late.reason === 'stale_event' ? 'handled' : 'retry');
    }
    const before = await rpc('read_capacity_sandbox_billing_context', lookup);
    if (!before) return result('unhandled');
    const captured = await capture();
    if (captured.status === 'retry') return result('retry');
    if (captured.status === 'ignored' && (captured.reason === 'reconciled_event' || captured.reason === 'stale_event')) return result('handled');
    if (captured.status !== 'unresolved' && captured.status !== 'reconciliation_needed') return result('retry');
    const { status } = captured.status === 'reconciliation_needed' && captured.reason !== 'reconciliation_pending' ? result('blocked')
      : await settlePendingPurchase(before.workspaceId, lookup, { rpc, stripe, testSecretKey, livemode, finishAllowed, reportForeignDiscount, clock })
        .catch(() => result('retry'));
    // The Workspace is locked from here on. A refund or dispute needs an admin;
    // without a stored alert nobody would know, so that failure is retried.
    if (isStripeReversalEvent(event.eventType) && (status === 'blocked' || (status === 'retry' && before.bound))) {
      const object = input.event.data.object;
      await reportReversal({ workspaceId: before.workspaceId, paymentId: event.references.paymentIntentId ?? event.references.chargeId ?? event.eventId,
        dispute: event.eventType === 'charge.dispute.created',
        amount: event.eventType === 'charge.refunded' ? object.amount_refunded : object.amount, currency: object.currency, livemode });
    }
    return result(status === 'retry' ? 'retry' : 'handled');
  } catch {
    return result('retry');
  }
}

// An admin accepts one invoice with a foreign discount. This uses only what the
// signed events already stored and the same checks; the discount is the single
// difference. A failed run changes nothing and can simply be repeated.
export async function activateForeignDiscountPurchase({ workspaceId, invoiceId }, adapters) {
  const lookup = { p_workspace: workspaceId, p_customer: null, p_subscription: null, p_references: {} };
  try {
    const before = await adapters.rpc('read_capacity_sandbox_billing_context', lookup);
    if (before?.workspaceId !== workspaceId) return result('not_possible');
    if (before.bound) return result('already_active');
    const status = await settlePendingPurchase(workspaceId, lookup, { clock: Date.now, ...adapters, acceptedInvoiceId: invoiceId,
      reportForeignDiscount: async () => { throw new Error('other_invoice'); } }).then((settled) => settled.status, (error) => error?.message);
    // A second click or Stripe's own event may have been faster.
    const after = await adapters.rpc('read_capacity_sandbox_billing_context', lookup);
    if (after?.bound) return result(status === 'finished' ? 'activated' : 'already_active');
    return result(status === 'payment_not_intact' ? status : 'not_possible');
  } catch {
    return result('not_possible');
  }
}

// A refund or dispute locks a running package until an admin decides. FanMind
// refunds nothing itself. This continues the package only if Stripe shows a
// running subscription whose current invoice is still paid, and no open dispute.
export async function resolveReversedPurchase({ workspaceId }, adapters) {
  const lookup = { p_workspace: workspaceId, p_customer: null, p_subscription: null, p_references: {} };
  try {
    const before = await adapters.rpc('read_capacity_sandbox_billing_context', lookup);
    if (!before || (before.workspaceId === workspaceId && !before.pendingEvents.length)) return result('already_resolved');
    const settled = await settlePendingPurchase(workspaceId, lookup, { clock: Date.now, ...adapters, resolveReversal: true,
      reportForeignDiscount: async () => { throw new Error('not_possible'); } });
    if (settled.status === 'finished') return result(settled.subscription === 'canceled' ? 'ended' : 'resumed');
    // Never became a package and is over at Stripe: nothing is left to decide.
    return result(settled.status === 'handled' && settled.subscription === 'canceled' ? 'ended' : 'not_possible');
  } catch (error) {
    return result(['dispute_open', 'payment_reversed', 'payment_open'].includes(error?.message) ? error.message : 'not_possible');
  }
}

async function assertReversalSettled(stripe, snapshot, reversals) {
  if (snapshot.status !== 'active') throw new Error('payment_open');
  const current = await readInvoiceCharges(stripe, snapshot.latestInvoice.id);
  const reversed = [];
  for (const id of new Set(reversals.map(({ paymentIntentId }) => paymentIntentId))) {
    if (!id) throw new Error('reversal_payment_unknown');
    const intent = await stripe.paymentIntents.retrieve(id, { expand: ['latest_charge'] });
    if (intent?.id !== id) throw new Error('reversal_payment_unknown');
    reversed.push(intent.latest_charge);
  }
  if (!current.length || ![...current, ...reversed].every((charge) => charge?.object === 'charge')) throw new Error('reversal_payment_unknown');
  const lost = new Set();
  for (const charge of [...current, ...reversed]) {
    if (charge.disputed === false) continue;
    const disputes = await stripe.disputes.list({ charge: charge.id, limit: 100 });
    if (disputes?.object !== 'list' || disputes.has_more !== false || !disputes.data?.length) throw new Error('reversal_payment_unknown');
    if (disputes.data.some(({ status }) => !['won', 'lost', 'warning_closed', 'prevented'].includes(status))) throw new Error('dispute_open');
    if (disputes.data.some(({ status }) => status === 'lost' || status === 'prevented')) lost.add(charge.id);
  }
  // An earlier month may stay refunded. The current one must still be paid.
  if (current.some((charge) => charge.refunded !== false || lost.has(charge.id))) throw new Error('payment_reversed');
}

async function settlePendingPurchase(workspaceId, lookup, { rpc, stripe, testSecretKey, livemode, finishAllowed, reportForeignDiscount, acceptedInvoiceId = null, resolveReversal = false, clock }) {
  if (!finishAllowed()) return result('retry');
  const ledger = await rpc('read_capacity_sandbox_billing_context', lookup);
  if (!ledger || ledger.workspaceId !== workspaceId) return result('retry');
  if (!ledger.pendingEvents.length) return result('handled');
  if (!ledger.customerId || !ledger.subscriptionId || (!ledger.bound &&
    !ledger.pendingEvents.some(row => row.type.startsWith('checkout.session.') && row.reason === 'reconciliation_pending'))) return result('retry');
  if (ledger.pendingEvents.some(row => !['reconciliation_pending','tenant_binding_missing','object_binding_missing'].includes(row.reason))) return result('blocked');

  const change = ledger.packageChange;
  const amount = AI_CAPACITY_PUBLIC_PACKAGES[change?.toPackage]?.monthlyPriceCents;
  if (change && !amount) return result('retry');
  const observation = await readCanonicalStripeBillingSnapshot({ stripe, target: {
    workspaceId: ledger.workspaceId, customerId: ledger.customerId, subscriptionId: ledger.subscriptionId,
    basePriceId: ledger.basePriceId, aiPriceIds: [], ...(change ? {packageChange:{...change,amount}} : {}),
  }, testSecretKey, livemode, clock });
  if (observation.status !== 'read') return result('retry');
  if (!ledger.bound && observation.snapshot.status !== 'active') return { status: 'handled', subscription: observation.snapshot.status };
  const first = ledger.bound ? null : await readFirstPaymentDiscount(stripe, observation.snapshot);
  if (first && !first.known && first.invoice.id !== acceptedInvoiceId) {
    // The payment stays pending in the ledger and grants nothing. This invoice
    // keeps its discount for good, so removing it from the subscription helps
    // only with the next paid invoice. An admin can accept this one invoice.
    // Without a stored alert nobody would know, so that failure is retried.
    console.error('Stripe webhook capacity activation stopped', 'foreign_discount');
    await reportForeignDiscount({ workspaceId: ledger.workspaceId, invoiceId: first.invoice.id,
      amountPaid: first.invoice.amount_paid, currency: first.invoice.currency, livemode });
    return result('handled');
  }
  // An ended subscription grants nothing, so its refunds need no decision.
  const reversals = ledger.pendingEvents.filter(row => isStripeReversalEvent(row.type));
  if (reversals.length && observation.snapshot.status !== 'canceled') {
    if (!resolveReversal) return result('blocked');
    await assertReversalSettled(stripe, observation.snapshot, reversals);
  }
  const paymentEvents = ledger.pendingEvents.filter(row => row.type.startsWith('payment_intent.'));
  if (paymentEvents.length && !await verifyInvoicePaymentIntents(stripe, observation.snapshot, paymentEvents, livemode)) return result('handled');
  const supportedEvents = ledger.pendingEvents.filter(row => !row.type.startsWith('payment_intent.') && !isStripeReversalEvent(row.type));
  const next = prepareCanonicalStripeBillingCommand({ observation, basePriceId: observation.snapshot.basePriceId, now: clock(), ledger: { ...ledger, pendingEvents: supportedEvents } });
  if (next.status !== 'prepared') return result('retry');
  // PaymentIntent events are covered only by the explicit provider invoice
  // lookup above, refunds and disputes by the decision above. The canonical SQL still enforces the full pending set and cutoff.
  const command = buildStripeBillingReconciliation({ ...next.input, resolvedEventIds: ledger.pendingEvents.map(row => row.id) });
  const { p_snapshot, p_envelope } = capacityEntitlementCommand({ observation, command, expectedRevision: 0 });
  // An admin decides days later. A refund or dispute may exist at Stripe whose
  // event has not arrived here yet, and then nothing may be granted.
  if (first && acceptedInvoiceId) {
    if (!chargesIntact(await readInvoiceCharges(stripe, first.invoice.id))) throw new Error('payment_not_intact');
  }
  // The transaction obtains the Capacity revision under the writer lock.
  if (!finishAllowed()) return result('retry');
  const revision = await rpc('finish_capacity_sandbox_billing', { p_snapshot, p_envelope });
  return revision === ledger.revision + 1 ? { status: 'finished', subscription: observation.snapshot.status } : result('retry');
}

const REVERSALS = new Set(['charge.refunded', 'refund.created', 'refund.updated', 'refund.failed', 'charge.dispute.created']);
const reference = (value) => typeof value === 'string' ? value : typeof value?.id === 'string' ? value.id : null;

export const isStripeReversalEvent = (type) => REVERSALS.has(type);

/**
 * Stripe names no customer in refund and dispute events, only the payment.
 * Without the customer no Workspace is found and nothing would be stopped.
 * Throws when Stripe cannot be read, so that Stripe sends the event again: the
 * ledger must see the same event with the same content every time.
 */
export async function withReversalCustomer(event, stripe) {
  const object = event?.data?.object;
  if (!isStripeReversalEvent(event?.type) || !object || reference(object.customer)) return event;
  const intentId = reference(object.payment_intent);
  const chargeId = reference(object.charge);
  if (!intentId && !chargeId) return event;
  const payment = intentId ? await stripe.paymentIntents.retrieve(intentId) : await stripe.charges.retrieve(chargeId);
  if (payment?.id !== (intentId ?? chargeId) || payment.livemode !== event.livemode) throw new Error('stripe_reversal_payment_mismatch');
  const customer = reference(payment.customer);
  return customer ? { ...event, data: { ...event.data, object: { ...object, customer } } } : event;
}

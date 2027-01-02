const LIMIT = 100;
const result = (status) => ({ status });

function complete(list) {
  if (list?.object !== 'list' || list.has_more !== false || !Array.isArray(list.data) || list.data.length > LIMIT) throw new Error('stripe_list_incomplete');
  return list.data;
}

const fullyRefunded = (charge) => charge?.object === 'charge' && charge.refunded === true && charge.amount_refunded >= charge.amount;

// Every charge that really paid this invoice. Empty means: no payment found.
export async function readInvoiceCharges(stripe, invoiceId) {
  return complete(await stripe.invoicePayments.list({ invoice: invoiceId, limit: LIMIT, expand: ['data.payment.payment_intent.latest_charge'] }))
    .filter((payment) => payment.status === 'paid').map(({ payment }) => payment?.payment_intent?.latest_charge);
}

// Really paid, with nothing refunded and no dispute. No payment is not intact.
export const chargesIntact = (charges) => charges.length > 0 && charges.every((charge) => charge?.object === 'charge' &&
  charge.refunded === false && charge.amount_refunded === 0 && charge.disputed === false);

// FanMind refunds and cancels nothing. An admin does both at Stripe first; this
// reads the result and only then frees the Workspace for a new purchase.
export async function allowCapacityRepurchase({ workspaceId, invoiceId }, { stripe, rpc, livemode, releaseAllowed }) {
  try {
    const invoice = await stripe.invoices.retrieve(invoiceId);
    const subscriptionId = invoice?.parent?.subscription_details?.subscription;
    const customerId = invoice?.customer;
    if (invoice?.id !== invoiceId || invoice.livemode !== livemode || typeof subscriptionId !== 'string' || typeof customerId !== 'string') return result('not_possible');
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    if (subscription?.id !== subscriptionId || subscription.customer !== customerId || subscription.livemode !== livemode ||
      subscription.metadata?.workspace_id !== workspaceId) return result('not_possible');
    if (subscription.status !== 'canceled') return result('not_canceled');

    const invoices = complete(await stripe.invoices.list({ subscription: subscriptionId, limit: LIMIT }));
    if (!invoices.some(({ id }) => id === invoiceId)) return result('not_possible');
    for (const { id, status, amount_paid: amountPaid } of invoices) {
      // An open invoice could still be paid after the new purchase.
      if (status !== 'paid' && status !== 'void') return result('invoice_open');
      if (status === 'void' || amountPaid === 0) continue;
      const charges = await readInvoiceCharges(stripe, id);
      if (!charges.length || !charges.every(fullyRefunded)) return result('not_refunded');
    }
    if (!releaseAllowed()) return result('not_possible');
    const released = await rpc('release_refunded_capacity_purchase', { p_workspace: workspaceId, p_customer: customerId, p_subscription: subscriptionId });
    return result(released === true ? 'released' : 'not_possible');
  } catch (error) {
    // Canceled at Stripe, but its signed event has not arrived here yet.
    if (String(error?.message).includes('capacity_repurchase_subscription_not_ended')) return result('not_reported');
    return result('not_possible');
  }
}

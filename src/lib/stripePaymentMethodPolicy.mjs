// Single place for the payment methods of every Stripe Checkout Session.
// Product decision 2026-12-29: card only at launch, further methods follow later.
// To add one, extend the list (and the JSDoc union) below. "card" includes debit
// cards and card wallets (Apple Pay, Google Pay). Link stays hidden because
// Checkout would otherwise offer it alongside "card".
//
// Stripe API 2026-09-30.endive rejects payment_method_types on Checkout
// Sessions. Before raising STRIPE_OUTBOUND_API_VERSION that far, switch this
// helper to allowed_payment_method_types.

/**
 * @returns {{ payment_method_types: Array<"card">, wallet_options: { link: { display: "never" } } }}
 */
export function stripeCheckoutPaymentMethodParams() {
  return { payment_method_types: ["card"], wallet_options: { link: { display: "never" } } };
}

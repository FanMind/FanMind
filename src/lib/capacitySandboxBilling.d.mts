export function processCapacitySandboxBilling(input: {
  event: { livemode?: boolean };
  projection: object;
  referralBillingStatus?: string | null;
  signedEventVerified: true;
}, adapters: {
  rpc: (name: string, values: object) => Promise<unknown>;
  capture: () => Promise<{ status: string; reason: string | null }>;
  stripe: unknown;
  testSecretKey: string | undefined;
  livemode?: boolean;
  finishAllowed: () => boolean;
  reportForeignDiscount: (details: { workspaceId: string; invoiceId: string; amountPaid: number; currency: string; livemode: boolean }) => Promise<void>;
  reportReversal: (details: { workspaceId: string; paymentId: string; dispute: boolean; amount: number | null; currency: string | null; livemode: boolean }) => Promise<void>;
  clock?: () => number;
}): Promise<{ status: 'unhandled' | 'handled' | 'retry' }>;
/** `not_possible` and `payment_not_intact` (refunded, disputed or not found) changed nothing. An invoice without any payment never activates a package. */
export function activateForeignDiscountPurchase(purchase: { workspaceId: string; invoiceId: string }, adapters: {
  rpc: (name: string, values: object) => Promise<unknown>;
  stripe: unknown;
  testSecretKey: string | undefined;
  livemode: boolean;
  finishAllowed: () => boolean;
  clock?: () => number;
}): Promise<{ status: 'activated' | 'already_active' | 'payment_not_intact' | 'not_possible' }>;
/** After a refund or dispute. Only `resumed`, `ended` and `already_resolved` mean that nothing is pending any more. */
export function resolveReversedPurchase(purchase: { workspaceId: string }, adapters: {
  rpc: (name: string, values: object) => Promise<unknown>;
  stripe: unknown;
  testSecretKey: string | undefined;
  livemode: boolean;
  finishAllowed: () => boolean;
  clock?: () => number;
}): Promise<{ status: 'resumed' | 'ended' | 'already_resolved' | 'dispute_open' | 'payment_reversed' | 'payment_open' | 'not_possible' }>;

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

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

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
  clock?: () => number;
}): Promise<{ status: 'unhandled' | 'handled' | 'retry' }>;

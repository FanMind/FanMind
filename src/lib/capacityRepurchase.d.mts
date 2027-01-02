/** Every status except `released` changed nothing. */
export function allowCapacityRepurchase(purchase: { workspaceId: string; invoiceId: string }, adapters: {
  stripe: unknown;
  rpc: (name: string, values: object) => Promise<unknown>;
  livemode: boolean;
  releaseAllowed: () => boolean;
}): Promise<{ status: 'released' | 'not_canceled' | 'not_refunded' | 'invoice_open' | 'not_reported' | 'not_possible' }>;

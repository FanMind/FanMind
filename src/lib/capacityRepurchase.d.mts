/** The charges that paid this invoice, as Stripe reports them now. */
export function readInvoiceCharges(stripe: unknown, invoiceId: string): Promise<unknown[]>;
/** Every status except `released` changed nothing. */
export function allowCapacityRepurchase(purchase: { workspaceId: string; invoiceId: string }, adapters: {
  stripe: unknown;
  rpc: (name: string, values: object) => Promise<unknown>;
  livemode: boolean;
  releaseAllowed: () => boolean;
}): Promise<{ status: 'released' | 'not_canceled' | 'not_refunded' | 'invoice_open' | 'not_reported' | 'not_possible' }>;

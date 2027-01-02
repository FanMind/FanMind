export const PAYMENT_ALERT_SOURCE: string;
export function buildForeignDiscountAlert(details: {
  workspaceId: string;
  invoiceId: string;
  amountPaid: number;
  currency: string;
  livemode: boolean;
}): { id: string; [column: string]: unknown };
export function readForeignDiscountAlert(row: {
  id: string;
  created_at: string;
  technical_reference: string | null;
  metadata: Record<string, unknown> | null;
}): { id: string; createdAt: string; workspaceId: string | null; invoiceId: string | null; amount: string | null; canActivate: boolean; stripeUrl: string | null };
export const REVERSAL_ALERT_SOURCE: string;
export function buildReversalAlert(details: {
  workspaceId: string;
  paymentId: string;
  dispute: boolean;
  amount: number | null;
  currency: string | null;
  livemode: boolean;
}): { id: string; [column: string]: unknown };
export function readReversalAlert(row: {
  id: string;
  created_at: string;
  technical_reference: string | null;
  metadata: Record<string, unknown> | null;
}): { id: string; createdAt: string; workspaceId: string | null; dispute: boolean; amount: string | null; paymentId: string | null; stripeUrl: string | null };

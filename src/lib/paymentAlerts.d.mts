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

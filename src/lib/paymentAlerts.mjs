import { createHash } from "node:crypto";

export const PAYMENT_ALERT_SOURCE = "capacity_foreign_discount";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const INVOICE = /^in_[A-Za-z0-9]{1,200}$/u;

/** One alert per invoice: Stripe repeats events, and a settled alert stays settled. */
export function buildForeignDiscountAlert({ workspaceId, invoiceId, amountPaid, currency, livemode }) {
  if (!UUID.test(workspaceId) || !INVOICE.test(invoiceId)) throw new Error("payment_alert_invalid");
  const hash = createHash("sha256").update(`${PAYMENT_ALERT_SOURCE}:${invoiceId}`).digest("hex");
  return {
    id: `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`,
    category: "critical",
    severity: "critical",
    status: "open",
    title: "Kauf ohne freigeschaltetes Paket",
    message: "Ein Kunde hat mit einem fremden Rabatt gekauft. Das Paket ist nicht freigeschaltet. Details stehen im Adminbereich unter Übersicht.",
    source: PAYMENT_ALERT_SOURCE,
    technical_reference: invoiceId,
    metadata: { workspace_id: workspaceId, amount_paid: amountPaid, currency, livemode: livemode === true },
  };
}

/** Anything unreadable stays visible with a gap instead of disappearing. */
export function readForeignDiscountAlert(row) {
  const metadata = row?.metadata ?? {};
  const currency = typeof metadata.currency === "string" && /^[a-z]{3}$/iu.test(metadata.currency) ? metadata.currency.toUpperCase() : null;
  const invoiceId = INVOICE.test(row?.technical_reference ?? "") ? row.technical_reference : null;
  return {
    id: row.id,
    createdAt: row.created_at,
    workspaceId: UUID.test(metadata.workspace_id ?? "") ? metadata.workspace_id : null,
    amount: currency && Number.isSafeInteger(metadata.amount_paid) && metadata.amount_paid >= 0
      ? new Intl.NumberFormat("de-AT", { style: "currency", currency }).format(metadata.amount_paid / 100)
      : null,
    invoiceId,
    // FanMind cannot activate a package for an invoice without a payment.
    canActivate: Boolean(invoiceId) && UUID.test(metadata.workspace_id ?? "") && Number.isSafeInteger(metadata.amount_paid) && metadata.amount_paid > 0,
    stripeUrl: invoiceId ? `https://dashboard.stripe.com/${metadata.livemode === true ? "" : "test/"}invoices/${invoiceId}` : null,
  };
}

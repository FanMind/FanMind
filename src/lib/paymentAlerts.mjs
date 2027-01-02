import { createHash } from "node:crypto";

export const PAYMENT_ALERT_SOURCE = "capacity_foreign_discount";

export const REVERSAL_ALERT_SOURCE = "capacity_payment_reversal";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const INVOICE = /^in_[A-Za-z0-9]{1,200}$/u;

function alertId(source, reference) {
  const hash = createHash("sha256").update(`${source}:${reference}`).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function readAmount(amount, rawCurrency) {
  const currency = typeof rawCurrency === "string" && /^[a-z]{3}$/iu.test(rawCurrency) ? rawCurrency.toUpperCase() : null;
  return currency && Number.isSafeInteger(amount) && amount >= 0
    ? new Intl.NumberFormat("de-AT", { style: "currency", currency }).format(amount / 100)
    : null;
}

/** One alert per Workspace and payment. A further refund opens it again, because it locks the Workspace again. */
export function buildReversalAlert({ workspaceId, paymentId, dispute, amount, currency, livemode }) {
  if (!UUID.test(workspaceId) || !/^(pi|ch|py|evt)_[A-Za-z0-9_]{1,200}$/u.test(paymentId)) throw new Error("payment_alert_invalid");
  return {
    id: alertId(REVERSAL_ALERT_SOURCE, `${workspaceId}:${paymentId}`),
    category: "critical",
    severity: "critical",
    status: "open",
    title: dispute ? "Zahlung zurückgefordert, Kunde gesperrt" : "Zahlung erstattet, Kunde gesperrt",
    message: "Der Kunde ist gesperrt, bis ein Admin entscheidet. Details stehen im Adminbereich unter Übersicht.",
    source: REVERSAL_ALERT_SOURCE,
    technical_reference: paymentId,
    metadata: { workspace_id: workspaceId, dispute: dispute === true, amount: amount ?? null, currency: currency ?? null, livemode: livemode === true },
    read_at: null, read_by_user_id: null, acknowledged_at: null, acknowledged_by_user_id: null,
  };
}

export function readReversalAlert(row) {
  const metadata = row?.metadata ?? {};
  const paymentId = /^(pi|ch|py)_[A-Za-z0-9_]{1,200}$/u.test(row?.technical_reference ?? "") ? row.technical_reference : null;
  return {
    id: row.id,
    createdAt: row.created_at,
    workspaceId: UUID.test(metadata.workspace_id ?? "") ? metadata.workspace_id : null,
    dispute: metadata.dispute === true,
    amount: readAmount(metadata.amount, metadata.currency),
    paymentId,
    stripeUrl: paymentId ? `https://dashboard.stripe.com/${metadata.livemode === true ? "" : "test/"}payments/${paymentId}` : null,
  };
}

/** One alert per invoice: Stripe repeats events, and a settled alert stays settled. */
export function buildForeignDiscountAlert({ workspaceId, invoiceId, amountPaid, currency, livemode }) {
  if (!UUID.test(workspaceId) || !INVOICE.test(invoiceId)) throw new Error("payment_alert_invalid");
  return {
    id: alertId(PAYMENT_ALERT_SOURCE, invoiceId),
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
  const invoiceId = INVOICE.test(row?.technical_reference ?? "") ? row.technical_reference : null;
  return {
    id: row.id,
    createdAt: row.created_at,
    workspaceId: UUID.test(metadata.workspace_id ?? "") ? metadata.workspace_id : null,
    amount: readAmount(metadata.amount_paid, metadata.currency),
    invoiceId,
    // FanMind cannot activate a package for an invoice without a payment.
    canActivate: Boolean(invoiceId) && UUID.test(metadata.workspace_id ?? "") && Number.isSafeInteger(metadata.amount_paid) && metadata.amount_paid > 0,
    stripeUrl: invoiceId ? `https://dashboard.stripe.com/${metadata.livemode === true ? "" : "test/"}invoices/${invoiceId}` : null,
  };
}

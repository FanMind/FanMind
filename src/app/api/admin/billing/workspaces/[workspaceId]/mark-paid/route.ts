import { NextRequest, NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin";
import { ACCESS_CHANGED, SEEN_ACCESS_FIELD, accessReached, accessState, accessUnchanged, changeAccessBeforeLock, isAccessLocked, isPurchaseLocked } from "@/lib/adminAccessLock";
import { getAdminBillingWorkspace, updateAdminBillingWorkspace, type AdminBillingWorkspace } from "@/lib/adminBilling";
import { redirectAdminHtml } from "@/lib/adminRedirects";
import { flagsAfterRecordedPayment } from "@/lib/freeAccessCodePolicy.mjs";
import {
  isTrustedFanMindMutationRequest,
  readBoundedFormDataRequest,
} from "@/lib/httpMutationPolicy.mjs";

const PAYMENT_SOURCES = ["bank_transfer", "stripe_confirmed", "cash_or_other", "credit_note", "correction"] as const;
const MAX_MARK_PAID_BODY_BYTES = 4_000;

function sourceText(source: string): string {
  if (source === "bank_transfer") return "Zahlung per Banküberweisung eingegangen";
  if (source === "credit_note") return "Zahlung durch Gutschrift/Kulanz ausgeglichen";
  return "Zahlung als eingegangen markiert";
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/admin/billing/workspaces/[workspaceId]/mark-paid">) {
  if (!isTrustedFanMindMutationRequest(request)) {
    return NextResponse.json({ error: "origin_forbidden" }, { status: 403 });
  }
  const admin = await requirePlatformAdmin();
  const { workspaceId } = await ctx.params;
  const parsedBody = await readBoundedFormDataRequest(request, MAX_MARK_PAID_BODY_BYTES);
  if (!parsedBody.ok) {
    return NextResponse.json(
      { error: parsedBody.reason === "payload_too_large" ? "payload_too_large" : "invalid_request" },
      { status: parsedBody.reason === "payload_too_large" ? 413 : 400 },
    );
  }
  const form = parsedBody.value;
  const rawSource = form.get("payment_source")?.toString() ?? "bank_transfer";
  const paymentSource = PAYMENT_SOURCES.includes(rawSource as (typeof PAYMENT_SOURCES)[number]) ? rawSource : "bank_transfer";
  const amount = form.get("amount")?.toString().trim().slice(0, 40);
  const reference = form.get("reference")?.toString().trim().slice(0, 240);
  const paidAtInput = form.get("paid_at")?.toString().trim() ?? "";
  const paidAtDate = /^\d{4}-\d{2}-\d{2}$/u.test(paidAtInput)
    ? new Date(`${paidAtInput}T12:00:00.000Z`)
    : null;
  const paidAt = paidAtDate && Number.isFinite(paidAtDate.getTime())
    ? paidAtDate.toISOString()
    : new Date().toISOString();
  const liftPaymentSuspension = form.get("lift_payment_suspension") === "true";
  const noteParts = [`Zahlung verbucht: ${paymentSource}`, sourceText(paymentSource)];
  if (amount) noteParts.push(`Betrag: ${amount}`);
  if (reference) noteParts.push(`Referenz: ${reference}`);
  noteParts.push(`Datum: ${paidAt.slice(0, 10)}`);
  const values: Record<string, unknown> = { billing_last_payment_at: paidAt, billing_retry_count: 0, billing_next_retry_at: null, billing_grace_until: null, billing_admin_note: noteParts.join(" · ") };
  // Without the current flags a payment could be saved while the free AI limit stays.
  const { workspace, error } = await getAdminBillingWorkspace(workspaceId);
  // An open purchase at Stripe stays exactly as it is, also when the box for lifting is ticked.
  const purchaseLocked = isPurchaseLocked(workspace);
  // A payment never lifts a lock that an admin set by hand, also not from a page loaded earlier.
  if (workspace?.billing_status !== "manual_suspended" && !purchaseLocked) {
    values.billing_status = "active";
    if (liftPaymentSuspension) Object.assign(values, { billing_suspended_at: null, billing_suspended_reason: null });
  } else if (workspace) {
    // After the lock the payment counts as well.
    Object.assign(values, changeAccessBeforeLock(workspace, { billing_status: "active", billing_suspended_at: null, billing_suspended_reason: null }));
  }
  const paidFlags = flagsAfterRecordedPayment(workspace?.test_access_flags, paymentSource);
  if (paidFlags) values.test_access_flags = paidFlags;
  const seen = form.get(SEEN_ACCESS_FIELD);
  // A payment ends an internal test access, so it must not end one that the admin did not see.
  const changed = { ok: false, status: 409, error: ACCESS_CHANGED as string | null };
  let result = !workspace ? { ok: false, status: error ? 503 : 404, error }
    : typeof seen === "string" && !accessUnchanged(workspace, seen) ? changed
      : await updateAdminBillingWorkspace(workspaceId, admin, values, accessState(workspace));
  if (result.error === ACCESS_CHANGED) {
    // After a double click the same payment is already recorded.
    const recorded = (row: AdminBillingWorkspace | null) => row !== null && row.billing_admin_note === values.billing_admin_note && accessReached(row, values);
    if (recorded(workspace) || recorded((await getAdminBillingWorkspace(workspaceId)).workspace)) result = { ok: true, status: 200, error: null };
  }
  const stillLocked = workspace !== null && isAccessLocked({ ...workspace, ...values });
  const htmlRedirect = redirectAdminHtml(request, `/admin/billing/workspaces/${encodeURIComponent(workspaceId)}?result=${!result.ok ? result.error === ACCESS_CHANGED ? "changed" : "payment-failed" : purchaseLocked ? "payment-saved-purchase" : stillLocked ? "payment-saved-locked" : "payment-saved"}`);
  if (htmlRedirect) return htmlRedirect;
  return NextResponse.json(result.ok ? { ok: true } : { error: "billing_payment_update_failed" }, { status: result.status });
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
import { allowCapacityRepurchase } from "@/lib/capacityRepurchase.mjs";
import { activateForeignDiscountPurchase, resolveReversedPurchase } from "@/lib/capacitySandboxBilling.mjs";
import { capacitySandboxRpc } from "@/lib/capacitySandboxWorkspace";
import { getPaymentAlert, getReversalAlert, recordPaymentAlertDecision, settlePaymentAlert } from "@/lib/operations";
import { readForeignDiscountAlert, readReversalAlert } from "@/lib/paymentAlerts.mjs";
import { isStripeBillingWriteFrozen } from "@/lib/stripeBillingWriteFreeze.mjs";
import { capacityChainLivemode, capacitySandboxCustomerChainEnabled } from "@/lib/stripeCapacityCheckout";
import { getStripeClient } from "@/lib/stripeClient";

const PAGE = "/admin/billing";

export async function settlePaymentAlertAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const settled = await settlePaymentAlert(String(formData.get("id") ?? ""), admin.id).catch(() => false);
  revalidatePath(PAGE);
  redirect(settled ? PAGE : `${PAGE}?payment_alert=failed`);
}

/** Accepts the foreign discount of exactly this invoice and activates the package. */
export async function activatePaymentAlertAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const status = await activate(String(formData.get("id") ?? ""), admin).catch(() => "activation_failed");
  revalidatePath(PAGE);
  redirect(`${PAGE}?payment_alert=${status}`);
}

/** After cancellation and refund at Stripe the customer may buy again. Refunds nothing itself. */
export async function allowRepurchaseAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const status = await allowRepurchase(String(formData.get("id") ?? ""), admin).catch(() => "not_possible");
  revalidatePath(PAGE);
  redirect(`${PAGE}?payment_alert=repurchase_${status}`);
}

/** After a refund or dispute: checks Stripe and lifts the lock only if the package is still paid. Refunds nothing itself. */
export async function resolveReversalAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const status = await resolveReversal(String(formData.get("id") ?? ""), admin).catch(() => "not_possible");
  revalidatePath(PAGE);
  redirect(`${PAGE}?payment_alert=reversal_${status}`);
}

type Admin = { id: string; email?: string | null };
type Decision = { admin: Admin; workspaceId: string; invoiceId: string; action: string };

async function readPurchase(id: string, settled = false) {
  const row = await getPaymentAlert(id, settled);
  const stripe = getStripeClient();
  if (!row || !stripe || !capacitySandboxCustomerChainEnabled()) return null;
  const { canActivate, workspaceId, invoiceId } = readForeignDiscountAlert(row);
  return workspaceId && invoiceId ? { stripe, canActivate, workspaceId, invoiceId } : null;
}

/** The log first shows who asked for it and then what came of it. */
async function decide(decision: Decision, run: () => Promise<{ status: string }>, succeeded: string[]) {
  await recordPaymentAlertDecision(decision);
  const { status } = await run();
  // The action is over, so a gap in the log must not report it as failed.
  await recordPaymentAlertDecision({ ...decision, result: { status, success: succeeded.includes(status) } })
    .catch(() => console.error("Payment alert decision result not stored"));
  return status;
}

async function allowRepurchase(id: string, admin: Admin) {
  const purchase = await readPurchase(id);
  if (!purchase) return "not_possible";
  const { stripe, workspaceId, invoiceId } = purchase;
  // The alert stays open until the admin settles it.
  return decide({ admin, workspaceId, invoiceId, action: "allow_capacity_repurchase" }, () => allowCapacityRepurchase({ workspaceId, invoiceId }, {
    stripe, rpc: capacitySandboxRpc, livemode: capacityChainLivemode(), releaseAllowed: () => !isStripeBillingWriteFrozen(),
  }), ["released"]);
}

async function resolveReversal(id: string, admin: Admin) {
  const row = await getReversalAlert(id);
  const stripe = getStripeClient();
  if (!row || !stripe || !capacitySandboxCustomerChainEnabled()) return "not_possible";
  const { workspaceId, paymentId } = readReversalAlert(row);
  if (!workspaceId) return "not_possible";
  const done = ["resumed", "ended", "already_resolved"];
  const status = await decide({ admin, workspaceId, invoiceId: paymentId ?? id, action: "resolve_payment_reversal" }, () => resolveReversedPurchase({ workspaceId }, {
    rpc: capacitySandboxRpc,
    stripe,
    testSecretKey: process.env.STRIPE_SECRET_KEY,
    livemode: capacityChainLivemode(),
    finishAllowed: () => !isStripeBillingWriteFrozen(),
  }), done);
  // An alert that could not be closed stays visible; the next click closes it.
  if (done.includes(status)) await settlePaymentAlert(id, admin.id).catch(() => false);
  return status;
}

async function activate(id: string, admin: Admin) {
  const purchase = await readPurchase(id);
  if (!purchase?.canActivate) return (await activatedByFirstClick(id)) ? "activated" : "activation_failed";
  const { stripe, workspaceId, invoiceId } = purchase;
  const status = await decide({ admin, workspaceId, invoiceId, action: "activate_foreign_discount_purchase" }, () => activateForeignDiscountPurchase({ workspaceId, invoiceId }, {
    rpc: capacitySandboxRpc,
    stripe,
    testSecretKey: process.env.STRIPE_SECRET_KEY,
    livemode: capacityChainLivemode(),
    finishAllowed: () => !isStripeBillingWriteFrozen(),
  }), ["activated", "already_active"]);
  if (status === "payment_not_intact") return "activation_not_intact";
  if (status === "not_possible") return "activation_failed";
  // The package is active now. An alert that could not be closed stays visible.
  await settlePaymentAlert(id, admin.id).catch(() => false);
  return "activated";
}

/** A double click finds the alert already settled. Only reads, a settled alert never activates anything. */
async function activatedByFirstClick(id: string) {
  const purchase = await readPurchase(id, true);
  if (!purchase?.canActivate) return false;
  const context = await capacitySandboxRpc("read_capacity_sandbox_billing_context", {
    p_workspace: purchase.workspaceId, p_customer: null, p_subscription: null, p_references: {},
  }) as { bound?: boolean } | null;
  return context?.bound === true;
}

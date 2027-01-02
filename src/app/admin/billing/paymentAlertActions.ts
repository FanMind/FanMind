"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
import { allowCapacityRepurchase } from "@/lib/capacityRepurchase.mjs";
import { activateForeignDiscountPurchase } from "@/lib/capacitySandboxBilling.mjs";
import { capacitySandboxRpc } from "@/lib/capacitySandboxWorkspace";
import { getOpenPaymentAlert, recordPaymentAlertDecision, settlePaymentAlert } from "@/lib/operations";
import { readForeignDiscountAlert } from "@/lib/paymentAlerts.mjs";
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
  const activated = await activate(String(formData.get("id") ?? ""), admin).catch(() => false);
  revalidatePath(PAGE);
  redirect(`${PAGE}?payment_alert=${activated ? "activated" : "activation_failed"}`);
}

/** After cancellation and refund at Stripe the customer may buy again. Refunds nothing itself. */
export async function allowRepurchaseAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const status = await allowRepurchase(String(formData.get("id") ?? ""), admin).catch(() => "not_possible");
  revalidatePath(PAGE);
  redirect(`${PAGE}?payment_alert=repurchase_${status}`);
}

async function readPurchase(id: string) {
  const row = await getOpenPaymentAlert(id);
  const stripe = getStripeClient();
  if (!row || !stripe || !capacitySandboxCustomerChainEnabled()) return null;
  const { canActivate, workspaceId, invoiceId } = readForeignDiscountAlert(row);
  return workspaceId && invoiceId ? { stripe, canActivate, workspaceId, invoiceId } : null;
}

async function allowRepurchase(id: string, admin: { id: string; email?: string | null }) {
  const purchase = await readPurchase(id);
  if (!purchase) return "not_possible";
  const { stripe, workspaceId, invoiceId } = purchase;
  await recordPaymentAlertDecision({ admin, workspaceId, invoiceId, action: "allow_capacity_repurchase" });
  // The alert stays open: a late Stripe event can make a second click necessary.
  return (await allowCapacityRepurchase({ workspaceId, invoiceId }, {
    stripe, rpc: capacitySandboxRpc, livemode: capacityChainLivemode(), releaseAllowed: () => !isStripeBillingWriteFrozen(),
  })).status;
}

async function activate(id: string, admin: { id: string; email?: string | null }) {
  const purchase = await readPurchase(id);
  if (!purchase?.canActivate) return false;
  const { stripe, workspaceId, invoiceId } = purchase;
  await recordPaymentAlertDecision({ admin, workspaceId, invoiceId, action: "activate_foreign_discount_purchase" });
  const { status } = await activateForeignDiscountPurchase({ workspaceId, invoiceId }, {
    rpc: capacitySandboxRpc,
    stripe,
    testSecretKey: process.env.STRIPE_SECRET_KEY,
    livemode: capacityChainLivemode(),
    finishAllowed: () => !isStripeBillingWriteFrozen(),
  });
  if (status === "not_possible") return false;
  // The package is active now. An alert that could not be closed stays visible.
  await settlePaymentAlert(id, admin.id).catch(() => false);
  return true;
}

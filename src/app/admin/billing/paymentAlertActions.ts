"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/admin";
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

async function activate(id: string, admin: { id: string; email?: string | null }) {
  const row = await getOpenPaymentAlert(id);
  const stripe = getStripeClient();
  if (!row || !stripe || !capacitySandboxCustomerChainEnabled()) return false;
  const { canActivate, workspaceId } = readForeignDiscountAlert(row);
  const invoiceId = row.technical_reference;
  if (!canActivate || !workspaceId || !invoiceId) return false;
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

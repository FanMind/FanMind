import "server-only";

import { canPrepareCapacitySandboxWorkspace, capacitySandboxRpc } from "@/lib/capacitySandboxWorkspace";
import { scheduleCapacityPackageChange, setCapacityCancellation, withdrawCapacityPackageChange, type CapacityPackageChangeContext } from "@/lib/capacityPackageChange.mjs";
import { capacityStartPriceCouponId } from "@/lib/capacityStartPricePolicy.mjs";
import { isCapacityCheckoutWorkspace } from "@/lib/capacityBillingTarget.mjs";
import { canSellCapacityPackage, capacityChainLivemode } from "@/lib/stripeCapacityCheckout";
import { hasCurrentWorkspacePaymentTermsEvidence } from "@/lib/paymentTermsServerEvidence";
import { consumeSharedRateLimit } from "@/lib/sharedRateLimit";
import { isStripeBillingWriteFrozen } from "@/lib/stripeBillingWriteFreeze.mjs";
import { getStripeClient } from "@/lib/stripeClient";
import { STAGING_CAPACITY_PRICE_CONTRACTS, validateStripeTestPrice } from "@/lib/stagingStripeCatalogPolicy.mjs";
import type { SupabaseServerUser, WorkspaceDashboardRow } from "@/lib/supabase/server";

type WorkspaceBinding = Pick<WorkspaceDashboardRow,"id"|"stripe_customer_id"|"stripe_subscription_id">;
type OwnerContext = { user: SupabaseServerUser; workspace?: WorkspaceBinding };

export function canManageCapacityPackageChanges(user: SupabaseServerUser) {
  return process.env.FANMIND_STAGING_CAPACITY_PACKAGE_CHANGES_ENABLED === "true" &&
    canPrepareCapacitySandboxWorkspace(user);
}

async function changeRpc({ user, workspace }: OwnerContext, action: string, price: string | null = null,
  request: string | null = null, schedule: string | null = null) {
  const context = await capacitySandboxRpc("capacity_sandbox_package_change", {
    p_workspace: workspace?.id ?? null, p_user: user.id, p_action: action, p_price: price, p_request: request, p_schedule: schedule,
  }) as CapacityPackageChangeContext | null;
  if (!context || typeof context.workspaceId !== "string" || (workspace && (context.workspaceId !== workspace.id ||
    context.customerId !== workspace.stripe_customer_id || context.subscriptionId !== workspace.stripe_subscription_id))) {
    throw Error("capacity_package_change_unavailable");
  }
  return { ...context, livemode: capacityChainLivemode(), startPriceCoupon: capacityStartPriceCouponId(process.env) };
}

export type CapacityPackageManagement = {
  currentPackage: string;
  cancellationPending: boolean;
  cancellationIntent: boolean | null;
  canCancel: boolean;
  canRequest: boolean;
  pending: { packageId: string; effectiveAt: number; status: string } | null;
};

export async function readCapacityPackageManagement(owner: { user: SupabaseServerUser; workspace: WorkspaceDashboardRow }): Promise<CapacityPackageManagement | null> {
  if (!canPrepareCapacitySandboxWorkspace(owner.user) || owner.workspace.owner_user_id !== owner.user.id ||
    !isCapacityCheckoutWorkspace(owner.workspace.test_access_flags)) return null;
  try {
    const context = await changeRpc(owner, "status");
    return {
      currentPackage: context.currentPackage,
      cancellationPending: context.cancellationPending,
      cancellationIntent: context.cancellationIntent?.desired ?? null,
      canCancel: !isStripeBillingWriteFrozen() && !context.change && owner.workspace.billing_status === "active",
      canRequest: canManageCapacityPackageChanges(owner.user) && !isStripeBillingWriteFrozen() &&
        !context.cancellationPending && !context.cancellationIntent && owner.workspace.billing_status === "active",
      pending: context.change ? { packageId: context.change.toPackage, effectiveAt: context.change.effectiveAt, status: context.change.status } : null,
    };
  } catch {
    return null;
  }
}

export async function changeCapacityCancellation(user: SupabaseServerUser, desired: boolean) {
  const allowed = () => canPrepareCapacitySandboxWorkspace(user) && !isStripeBillingWriteFrozen();
  if (!allowed()) throw Error("capacity_cancellation_unavailable");
  const current = await changeRpc({user},"status");
  if (current.change) return "withdraw_required";
  const stripe = getStripeClient();
  if (!stripe) throw Error("capacity_cancellation_unavailable");
  const limit = await consumeSharedRateLimit({ scope:"stripe_capacity_cancellation",subject:current.workspaceId,maxRequests:6,windowMs:60000 });
  if (!limit.allowed || !allowed()) throw Error("capacity_cancellation_unavailable");
  const owner = {user,workspace:{id:current.workspaceId,stripe_customer_id:current.customerId,stripe_subscription_id:current.subscriptionId}};
  const target = await changeRpc(owner,desired ? "cancel_request" : "cancel_revoke");
  await setCapacityCancellation({stripe,target,desired,allowed});
  return desired ? "scheduled" : "continued";
}

export async function changeCapacityPackage(user: SupabaseServerUser, selection: FormDataEntryValue | null, withdraw: boolean) {
  const allowed = () => canManageCapacityPackageChanges(user) && !isStripeBillingWriteFrozen();
  if (!allowed()) throw Error("capacity_package_change_unavailable");
  const current = await changeRpc({user},"status");
  const stripe = getStripeClient();
  if (!stripe || !(await hasCurrentWorkspacePaymentTermsEvidence(current.workspaceId,user.id))) {
    throw Error("capacity_package_change_unavailable");
  }
  const owner = {user,workspace:{id:current.workspaceId,stripe_customer_id:current.customerId,stripe_subscription_id:current.subscriptionId}};
  const limit = await consumeSharedRateLimit({ scope: "stripe_capacity_package_change", subject: current.workspaceId, maxRequests: 6, windowMs: 60000 });
  if (!limit.allowed || !allowed()) throw Error("capacity_package_change_unavailable");
  const persist = (action: string, request: string, schedule: string) => changeRpc(owner, action, null, request, schedule);
  if (withdraw) {
    if (!current.change || !allowed()) throw Error("capacity_package_change_unavailable");
    const target = await changeRpc(owner,"withdraw",null,current.change.id);
    return withdrawCapacityPackageChange({ stripe, target, persist, allowed });
  }
  const slot = STAGING_CAPACITY_PRICE_CONTRACTS.find(contract => contract.slot === selection);
  const price = slot && process.env[slot.environmentName];
  if (!slot || !canSellCapacityPackage(slot.slot) || !price || !/^price_[A-Za-z0-9_]+$/u.test(price) ||
    STAGING_CAPACITY_PRICE_CONTRACTS.filter(contract => process.env[contract.environmentName] === price).length !== 1 ||
    price === process.env.STRIPE_PRICE_STARTER_MONTHLY || price === process.env.STRIPE_PRICE_INTERNAL_DAILY_TEST) {
    throw Error("capacity_package_change_unavailable");
  }
  const providerPrice = await stripe.prices.retrieve(price, {expand:["product"]});
  if (!validateStripeTestPrice(providerPrice, {...slot, id:price}) || !allowed()) throw Error("capacity_package_change_unavailable");
  const target = await changeRpc(owner,"begin",price);
  return scheduleCapacityPackageChange({ stripe, target, persist, allowed });
}

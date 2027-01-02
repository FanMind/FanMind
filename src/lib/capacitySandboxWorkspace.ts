import "server-only";
import { canSellCapacityPackage, capacityChainLivemode, capacitySandboxCustomerChainEnabled } from "@/lib/stripeCapacityCheckout";
import { STAGING_CAPACITY_PRICE_CONTRACTS } from "@/lib/stagingStripeCatalogPolicy.mjs";
import { getSupabaseApiKeyHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";
import type { SupabaseServerUser } from "@/lib/supabase/server";
import { evaluatePaymentTermsSubmission } from "@/lib/paymentTermsActivationPolicy.mjs";
import { isStripeBillingWriteFrozen } from "@/lib/stripeBillingWriteFreeze.mjs";
import { expireStripeCheckoutSession, getStripeConfigStatus } from "@/lib/stripeBilling";
import { isTemporaryDemoUser } from "@/lib/demoMode";

export function canPrepareCapacitySandboxWorkspace(user: SupabaseServerUser) {
  const metadata = "app_metadata" in user ? user.app_metadata : undefined;
  if (!capacitySandboxCustomerChainEnabled() || isTemporaryDemoUser(user)) return false;
  // Staging admits only synthetic accounts. In Production every confirmed
  // account may buy; the database checks confirmation and public admission.
  if (capacityChainLivemode()) return true;
  return typeof metadata === "object" && metadata !== null &&
    "capacity_checkout_synthetic" in metadata && metadata.capacity_checkout_synthetic === true;
}

export async function capacitySandboxRpc(name: string, values: object): Promise<unknown> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!capacitySandboxCustomerChainEnabled() || !key) throw Error("capacity_sandbox_unavailable");
  const response = await fetch(getSupabaseRestUrl(`rpc/${name}`), {
    method: "POST",
    headers: { ...getSupabaseApiKeyHeaders(key, key), "Content-Type": "application/json" },
    body: JSON.stringify(values), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  // Without the optional repurchase SQL no purchase was ever released.
  if (response.status === 404 && name === "is_released_capacity_purchase") return false;
  if (!response.ok) {
    const notEnded = name === "release_refunded_capacity_purchase" && (await response.text()).includes("capacity_repurchase_subscription_not_ended");
    throw Error(notEnded ? "capacity_repurchase_subscription_not_ended" : "capacity_sandbox_unavailable");
  }
  return response.json();
}

export async function prepareCapacitySandboxWorkspace(user: SupabaseServerUser, input: {
  planId?: unknown;
  paymentTermsAccepted?: unknown;
  paymentTermsVersion?: unknown;
}): Promise<boolean> {
  if (!canPrepareCapacitySandboxWorkspace(user) || !evaluatePaymentTermsSubmission(input).ready || isStripeBillingWriteFrozen()) return false;
  const stripe = getStripeConfigStatus();
  if (!stripe.readyForWebhook || !stripe.readyForTax || !stripe.hasAppUrl) return false;
  const slot = STAGING_CAPACITY_PRICE_CONTRACTS.find(({ slot }) => slot === input.planId);
  const price = slot && process.env[slot.environmentName];
  if (!slot || !canSellCapacityPackage(slot.slot) || !price || !/^price_[A-Za-z0-9]+$/u.test(price) ||
    STAGING_CAPACITY_PRICE_CONTRACTS.filter(contract => process.env[contract.environmentName] === price).length !== 1 ||
    price === process.env.STRIPE_PRICE_STARTER_MONTHLY || price === process.env.STRIPE_PRICE_INTERNAL_DAILY_TEST) return false;
  const organization = user.user_metadata?.organization;
  const name = typeof organization === "string" && organization.trim() ? organization.trim().slice(0, 160) : "FanMind Workspace";
  try {
    // A repeated selection replaces the unpaid one. Stripe must first confirm
    // that the earlier session can no longer be paid.
    const openSession = await capacitySandboxRpc("capacity_checkout_session", {
      p_user: user.id, p_workspace: null, p_session: null, p_admitted_until: null,
    });
    if (openSession !== null && !(await expireStripeCheckoutSession(openSession))) return false;
    const workspaceId = await capacitySandboxRpc("prepare_capacity_sandbox_workspace", {
      p_user: user.id, p_name: name, p_package: slot.slot, p_price: price, p_terms: input.paymentTermsVersion,
      p_released_session: openSession,
    });
    return typeof workspaceId === "string" && /^[a-f0-9-]{36}$/u.test(workspaceId);
  } catch {
    return false;
  }
}

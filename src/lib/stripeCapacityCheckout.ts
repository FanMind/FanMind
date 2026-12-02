import "server-only";

import { AI_CAPACITY_PUBLIC_PACKAGES } from "@/config/aiCapacityPackages.mjs";
import { getAiCapacityAdminState } from "@/lib/aiCapacityAdmin";
import { STAGING_CAPACITY_PRICE_CONTRACTS } from "@/lib/stagingStripeCatalogPolicy.mjs";
import { isStripeBillingEventLedgerCaptureEnabled, isStripeBillingEventLedgerEnabled } from "@/lib/stripeBillingEventLedger.mjs";
import { isStripeTestSecretKey } from "@/lib/stripeKeyPolicy.mjs";
import { getSupabaseApiKeyHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";

export type CapacityCheckoutPlan = {
  billingContract: "capacity_v2";
  syntheticChain?: true;
  planId: "capacity_99" | "capacity_199" | "capacity_312";
  commercialOption: "capacity_v2";
  mode: "subscription";
  priceIds: [string];
  setupFeeCents: 0;
  monthlyFeeCents: number;
  commitmentMonths: 0;
  paymentCollectionMethod: "card";
};

function isCapacityPackage(value: unknown): value is CapacityCheckoutPlan["planId"] {
  return typeof value === "string" && Object.hasOwn(AI_CAPACITY_PUBLIC_PACKAGES, value);
}

function capacitySandboxTargetConfigured() {
  return process.env.FANMIND_RUNTIME_ENVIRONMENT === "staging" &&
    process.env.NEXT_PUBLIC_APP_URL === "https://staging.fanmind.ch" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === "https://vshyhvgcmrlagvfnvomc.supabase.co" &&
    process.env.FANMIND_STAGING_CAPACITY_CHECKOUT_READY === "true" &&
    isStripeTestSecretKey(process.env.STRIPE_SECRET_KEY);
}

export function capacityCheckoutSandboxEnabled() {
  return capacitySandboxTargetConfigured() && isStripeBillingEventLedgerEnabled();
}

export function capacitySandboxCustomerChainEnabled() {
  // The protected Staging deploy keeps generic canonical projection disabled.
  // The explicit synthetic chain uses its own closed finish transaction.
  return capacitySandboxTargetConfigured() &&
    process.env.FANMIND_STAGING_CAPACITY_CUSTOMER_CHAIN_ENABLED === "true" && isStripeBillingEventLedgerCaptureEnabled();
}

type Decision = { kind: "legacy" | "blocked" } | { kind: "capacity"; plan: CapacityCheckoutPlan };

async function readCheckoutEvidence(key: string, rpc: string, values: object): Promise<unknown> {
  const response = await fetch(getSupabaseRestUrl(`rpc/${rpc}`), {
    method: "POST",
    headers: { ...getSupabaseApiKeyHeaders(key, key), "content-type": "application/json" },
    body: JSON.stringify(values), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw Error("capacity_checkout_evidence_unavailable");
  return response.json();
}

export async function readCapacityCheckoutPlan(workspaceId: string, userId: string, syntheticChain = false): Promise<Decision> {
  if (syntheticChain ? !capacitySandboxCustomerChainEnabled() : !capacityCheckoutSandboxEnabled()) {
    return { kind: syntheticChain ? "blocked" : "legacy" };
  }
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) return { kind: "blocked" };

  try {
    const rows = await readCheckoutEvidence(key,"read_ai_capacity_checkout_contract",{p_workspace_id:workspaceId,p_owner_user_id:userId});
    if (!Array.isArray(rows) || rows.length > 1) return { kind: "blocked" };
    if (rows.length === 0) return { kind: syntheticChain ? "blocked" : "legacy" };

    const row = rows[0];
    const packageId: unknown = row?.package_id;
    if (!isCapacityPackage(packageId) || row?.eligible !== true) return { kind: "blocked" };
    const priceId: unknown = row.price_id;
    const slot = STAGING_CAPACITY_PRICE_CONTRACTS.find(contract => contract.slot === packageId);
    if (!slot || typeof priceId !== "string" || !/^price_[A-Za-z0-9]+$/u.test(priceId) ||
      process.env[slot.environmentName] !== priceId ||
      STAGING_CAPACITY_PRICE_CONTRACTS.filter(contract => process.env[contract.environmentName] === priceId).length !== 1 ||
      priceId === process.env.STRIPE_PRICE_STARTER_MONTHLY || priceId === process.env.STRIPE_PRICE_INTERNAL_DAILY_TEST) {
      return { kind: "blocked" };
    }

    if (syntheticChain) {
      // The generic contract verifies the request Owner. This second check
      // proves the same Workspace is admitted to the synthetic finish path.
      const evidence = await readCheckoutEvidence(key,"read_capacity_sandbox_billing_context",{
        p_workspace:workspaceId,p_customer:null,p_subscription:null,p_references:{},
      });
      if (!evidence || typeof evidence !== "object" ||
        !("workspaceId" in evidence) || evidence.workspaceId !== workspaceId ||
        !("basePriceId" in evidence) || evidence.basePriceId !== priceId ||
        !("bound" in evidence) || evidence.bound !== false ||
        !("customerId" in evidence) || evidence.customerId !== null ||
        !("subscriptionId" in evidence) || evidence.subscriptionId !== null) return { kind: "blocked" };
    }

    const admin = await getAiCapacityAdminState();
    if (!admin.installed || !admin.policy.globalCapacityEnabled || admin.policy.emergencySpendFreeze ||
      !admin.policy.packageSalesEnabled[packageId]) return { kind: "blocked" };

    return { kind: "capacity", plan: {
      billingContract: "capacity_v2",
      ...(syntheticChain ? { syntheticChain: true as const } : {}),
      planId: packageId,
      commercialOption: "capacity_v2",
      mode: "subscription",
      priceIds: [priceId],
      setupFeeCents: 0,
      monthlyFeeCents: slot.unitAmount,
      commitmentMonths: 0,
      paymentCollectionMethod: "card",
    } };
  } catch {
    return { kind: "blocked" };
  }
}

import "server-only";

import { AI_CAPACITY_PUBLIC_PACKAGES, isCapacityPackageReadyForSale } from "@/config/aiCapacityPackages.mjs";
import { getAiCapacityAdminState } from "@/lib/aiCapacityAdmin";
import { STAGING_CAPACITY_PRICE_CONTRACTS } from "@/lib/stagingStripeCatalogPolicy.mjs";
import { isStripeBillingEventLedgerCaptureEnabled, isStripeBillingEventLedgerEnabled } from "@/lib/stripeBillingEventLedger.mjs";
import { resolveCapacityBillingTarget } from "@/lib/capacityBillingTarget.mjs";
import { CURRENT_PAYMENT_TERMS_VERSION } from "@/lib/paymentTermsActivationPolicy.mjs";
import { getSupabaseApiKeyHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";

export type CapacityCheckoutPlan = {
  billingContract: "capacity_v2";
  syntheticChain?: true;
  livemode?: boolean;
  admittedUntil?: string;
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

function capacityBillingTarget() {
  return resolveCapacityBillingTarget(process.env, { currentTermsVersion: CURRENT_PAYMENT_TERMS_VERSION });
}

function capacitySandboxTargetConfigured() {
  return capacityBillingTarget()?.environment === "staging";
}

export function capacityCheckoutSandboxEnabled() {
  return capacitySandboxTargetConfigured() && isStripeBillingEventLedgerEnabled();
}

export function capacitySandboxCustomerChainEnabled() {
  // The protected deploys keep generic canonical projection disabled. The
  // customer chain uses its own closed finish transaction. "Sandbox" is the
  // historical name; Production additionally needs its own gate, live key and
  // approved commercial terms (see capacityBillingTarget.mjs).
  const target = capacityBillingTarget();
  return Boolean(target) && isStripeBillingEventLedgerCaptureEnabled() &&
    (target?.environment === "production" || process.env.FANMIND_STAGING_CAPACITY_CUSTOMER_CHAIN_ENABLED === "true");
}

export function capacityChainLivemode(): boolean {
  return capacityBillingTarget()?.livemode === true;
}

/** Real money only for finished packages. The test site keeps testing all three. */
export function canSellCapacityPackage(packageId: string): boolean {
  return !capacityChainLivemode() || isCapacityPackageReadyForSale(packageId);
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

export async function recordCapacityCheckoutSession(userId: string, workspaceId: string, sessionId: string, admittedUntil: string): Promise<unknown> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key || !capacitySandboxCustomerChainEnabled()) throw Error("capacity_checkout_evidence_unavailable");
  return readCheckoutEvidence(key, "capacity_checkout_session", {
    p_user: userId, p_workspace: workspaceId, p_session: sessionId, p_admitted_until: admittedUntil,
  });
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
    if (!isCapacityPackage(packageId) || row?.eligible !== true || !canSellCapacityPackage(packageId)) return { kind: "blocked" };
    const priceId: unknown = row.price_id;
    const slot = STAGING_CAPACITY_PRICE_CONTRACTS.find(contract => contract.slot === packageId);
    if (!slot || typeof priceId !== "string" || !/^price_[A-Za-z0-9]+$/u.test(priceId) ||
      process.env[slot.environmentName] !== priceId ||
      STAGING_CAPACITY_PRICE_CONTRACTS.filter(contract => process.env[contract.environmentName] === priceId).length !== 1 ||
      priceId === process.env.STRIPE_PRICE_STARTER_MONTHLY || priceId === process.env.STRIPE_PRICE_INTERNAL_DAILY_TEST) {
      return { kind: "blocked" };
    }

    let admittedUntil: string | undefined;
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
        !("subscriptionId" in evidence) || evidence.subscriptionId !== null ||
        !("admittedUntil" in evidence) || typeof evidence.admittedUntil !== "string" ||
        !Number.isFinite(Date.parse(evidence.admittedUntil))) return { kind: "blocked" };
      admittedUntil = evidence.admittedUntil;
    }

    const admin = await getAiCapacityAdminState();
    if (!admin.installed || !admin.policy.globalCapacityEnabled || admin.policy.emergencySpendFreeze ||
      !admin.policy.packageSalesEnabled[packageId]) return { kind: "blocked" };

    return { kind: "capacity", plan: {
      billingContract: "capacity_v2",
      ...(syntheticChain ? { syntheticChain: true as const, livemode: capacityChainLivemode(), admittedUntil } : {}),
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

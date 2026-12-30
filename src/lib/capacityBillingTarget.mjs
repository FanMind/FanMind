import { getStripeSecretKeyMode } from "./stripeKeyPolicy.mjs";

// The Owner has not approved binding payment terms for the 99/199/312 packages.
// Set this to the reviewed revision only together with the matching page text,
// CURRENT_PAYMENT_TERMS_VERSION and public.capacity_public_checkout.
export const CAPACITY_COMMERCIAL_TERMS_VERSION = null;

const TARGETS = Object.freeze([
  Object.freeze({
    environment: "staging", appUrl: "https://staging.fanmind.ch",
    supabaseUrl: "https://vshyhvgcmrlagvfnvomc.supabase.co",
    gate: "FANMIND_STAGING_CAPACITY_CHECKOUT_READY", keyMode: "test", livemode: false,
  }),
  Object.freeze({
    environment: "production", appUrl: "https://fanmind.ch",
    supabaseUrl: "https://drqkpdvtbbrrdwmtrodz.supabase.co",
    gate: "FANMIND_PRODUCTION_CAPACITY_CHECKOUT_READY", keyMode: "live", livemode: true,
  }),
]);

// Exact runtime, app, database, Stripe key mode and explicit gate, or nothing.
// A mixed configuration never resolves to a payment target.
/**
 * @param {Record<string, string | undefined>} env
 * @param {{ commercialTermsVersion?: string | null, currentTermsVersion?: string }} [options]
 */
export function resolveCapacityBillingTarget(env, {
  commercialTermsVersion = CAPACITY_COMMERCIAL_TERMS_VERSION,
  currentTermsVersion,
} = {}) {
  const target = TARGETS.find(({ environment }) => environment === env?.FANMIND_RUNTIME_ENVIRONMENT);
  if (!target || env.NEXT_PUBLIC_APP_URL !== target.appUrl ||
    env.NEXT_PUBLIC_SUPABASE_URL !== target.supabaseUrl || env[target.gate] !== "true" ||
    getStripeSecretKeyMode(env.STRIPE_SECRET_KEY) !== target.keyMode) return null;
  if (target.livemode && (!commercialTermsVersion || commercialTermsVersion !== currentTermsVersion)) return null;
  return target;
}

/** @param {Record<string, unknown> | null | undefined} flags */
export function isCapacityCheckoutWorkspace(flags) {
  return flags?.capacity_checkout === "synthetic" || flags?.capacity_checkout === "public";
}

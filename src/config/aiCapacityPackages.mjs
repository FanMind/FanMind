// Public package prices; provider accounting and included cost budgets stay separate.
export const AI_CAPACITY_PACKAGE_IDS = Object.freeze(["capacity_99", "capacity_199", "capacity_312"]);
export const AI_CAPACITY_PUBLIC_PACKAGES = Object.freeze({
  capacity_99: Object.freeze({ id: "capacity_99", monthlyPriceCents: 9_900, setupFeeCents: 0 }),
  capacity_199: Object.freeze({ id: "capacity_199", monthlyPriceCents: 19_900, setupFeeCents: 0 }),
  capacity_312: Object.freeze({ id: "capacity_312", monthlyPriceCents: 31_200, setupFeeCents: 0 }),
});

// What a package must really contain before a customer may buy it. Set a feature
// to true only when customers can use it. FanMind 312 has no decided content of
// its own yet, so it is not for sale either.
const FINISHED_FEATURES = Object.freeze({ detailedAnalytics: false, campaigns: false, package312Content: false });
const REQUIRED_FEATURES = Object.freeze({
  capacity_99: Object.freeze([]),
  capacity_199: Object.freeze(["detailedAnalytics", "campaigns"]),
  capacity_312: Object.freeze(["package312Content"]),
});
export function isCapacityPackageReadyForSale(packageId) {
  return Object.hasOwn(REQUIRED_FEATURES, packageId) &&
    REQUIRED_FEATURES[packageId].every((feature) => FINISHED_FEATURES[feature] === true);
}

// Owner decision of 2027-01-01: the first 20 customers pay 49.90 EUR net per
// month for 12 months, with exactly the content of FanMind 99, and the regular
// price afterwards. Switched off (never shown, never charged) until
// Stripe applies and counts it; see docs/operations/CAPACITY_START_PRICE.md.
export const CAPACITY_START_PRICE = Object.freeze({
  enabled: false,
  // The public name of the discount in Stripe, not a code a customer can use.
  couponId: "FanMindStartpreis",
  packageId: "capacity_99",
  monthlyPriceCents: 4_990,
  months: 12,
  maximumCustomers: 20,
});

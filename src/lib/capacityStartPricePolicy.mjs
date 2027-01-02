import { AI_CAPACITY_PUBLIC_PACKAGES, CAPACITY_START_PRICE } from "../config/aiCapacityPackages.mjs";

const COUPON_ID = /^[A-Za-z0-9_-]{1,200}$/u;

/** Server configuration only. A customer can never name a coupon. */
export function capacityStartPriceCouponId(environment = {}) {
  const value = environment.STRIPE_COUPON_CAPACITY_START?.trim() ?? "";
  return COUPON_ID.test(value) ? value : null;
}

/**
 * The coupon has to turn the regular net price into exactly the start price.
 * A full or expired coupon is not valid: then nothing is sold at either price,
 * because the page still shows the start price.
 */
export function isCapacityStartPriceCoupon(coupon, { id, productId, livemode }, offer = CAPACITY_START_PRICE) {
  const products = coupon?.applies_to?.products;
  return coupon?.object === "coupon" && Boolean(id) && coupon.id === id && !coupon.deleted &&
    coupon.livemode === livemode && coupon.valid === true && coupon.currency === "eur" && !coupon.percent_off &&
    coupon.amount_off === AI_CAPACITY_PUBLIC_PACKAGES[offer.packageId].monthlyPriceCents - offer.monthlyPriceCents &&
    coupon.duration === "repeating" && coupon.duration_in_months === offer.months &&
    coupon.max_redemptions === offer.maximumCustomers &&
    Array.isArray(products) && products.length === 1 && products[0] === productId;
}

/** True when a subscription carries no discount or exactly the one start-price discount. */
export function hasOnlyCapacityStartPriceDiscount(discounts, couponId) {
  if (discounts == null || (Array.isArray(discounts) && discounts.length === 0)) return true;
  if (!couponId || !Array.isArray(discounts) || discounts.length !== 1) return false;
  const [discount] = discounts;
  const coupon = discount?.source?.coupon;
  return discount?.object === "discount" && discount.source?.type === "coupon" &&
    (typeof coupon === "string" ? coupon : coupon?.id) === couponId;
}

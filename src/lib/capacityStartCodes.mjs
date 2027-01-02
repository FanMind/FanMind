import { AI_CAPACITY_PUBLIC_PACKAGES, CAPACITY_START_PRICE } from "../config/aiCapacityPackages.mjs";

const refuse = (code) => { throw Error(code); };
const couponOf = (code) => code?.promotion?.type === "coupon"
  ? typeof code.promotion.coupon === "string" ? code.promotion.coupon : code.promotion.coupon?.id
  : null;

/** "used" wins: Stripe may also switch off a code once it has been redeemed. */
export function startCodeState(code) {
  return code.times_redeemed > 0 ? "used" : code.active ? "open" : "revoked";
}

async function readCodes(stripe, offer) {
  const rows = await stripe.promotionCodes.list({ coupon: offer.couponId, limit: 100 }).autoPagingToArray({ limit: 1000 });
  return rows.filter((row) => couponOf(row) === offer.couponId)
    .map((row) => ({ id: row.id, code: row.code, created: row.created, state: startCodeState(row) }));
}

/**
 * Stripe's code field accepts every active code of the account. It may appear
 * only while all active codes belong to this offer.
 */
export async function hasOnlyStartCodes(stripe, offer = CAPACITY_START_PRICE) {
  const active = await stripe.promotionCodes.list({ active: true, limit: 100 }).autoPagingToArray({ limit: 1000 });
  return active.length < 1000 && active.every((code) => couponOf(code) === offer.couponId);
}

async function couponReady(stripe, { priceId, livemode }, offer) {
  if (!priceId) return false;
  const [coupon, price] = await Promise.all([
    stripe.coupons.retrieve(offer.couponId, { expand: ["applies_to"] }),
    stripe.prices.retrieve(priceId),
  ]);
  const product = typeof price.product === "string" ? price.product : price.product?.id;
  return price.livemode === livemode && price.unit_amount === AI_CAPACITY_PUBLIC_PACKAGES[offer.packageId].monthlyPriceCents &&
    isCapacityStartPriceCoupon(coupon, { productId: product, livemode }, offer);
}

/** The coupon has to turn the regular net price into exactly the start price. */
export function isCapacityStartPriceCoupon(coupon, { productId, livemode }, offer = CAPACITY_START_PRICE) {
  const products = coupon?.applies_to?.products;
  return coupon?.object === "coupon" && coupon.id === offer.couponId && !coupon.deleted &&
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

export async function listStartCodes(stripe, offer = CAPACITY_START_PRICE) {
  const codes = await readCodes(stripe, offer);
  const count = (state) => codes.filter((code) => code.state === state).length;
  const open = count("open");
  const used = count("used");
  return { codes, open, used, free: Math.max(0, offer.maximumCustomers - open - used) };
}

/**
 * One code for one customer. Stripe picks the code, so a repeated click with the
 * same request ID returns the same code. Stripe's own limit on the coupon stays
 * the hard stop, even if two admins create codes at the same moment.
 */
export async function createStartCode(stripe, { requestId, priceId, livemode }, offer = CAPACITY_START_PRICE) {
  if (!/^[a-f0-9-]{36}$/u.test(requestId ?? "")) refuse("invalid");
  if (!(await couponReady(stripe, { priceId, livemode }, offer))) refuse("coupon");
  if ((await listStartCodes(stripe, offer)).free < 1) refuse("limit");
  const code = await stripe.promotionCodes.create(
    { promotion: { type: "coupon", coupon: offer.couponId }, max_redemptions: 1 },
    { idempotencyKey: `fanmind:start-code:${requestId}` },
  );
  if (couponOf(code) !== offer.couponId || code.max_redemptions !== 1 || code.livemode !== livemode) refuse("unverified");
}

/** Only codes of this offer, and only while nobody has used them. */
export async function revokeStartCode(stripe, id, offer = CAPACITY_START_PRICE) {
  if (!/^promo_[A-Za-z0-9]+$/u.test(id ?? "")) refuse("invalid");
  const code = await stripe.promotionCodes.retrieve(id);
  if (couponOf(code) !== offer.couponId) refuse("invalid");
  if (startCodeState(code) === "used") refuse("used");
  if (code.active && (await stripe.promotionCodes.update(id, { active: false })).active !== false) refuse("unverified");
}

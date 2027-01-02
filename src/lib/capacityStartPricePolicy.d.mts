import type { CAPACITY_START_PRICE } from "../config/aiCapacityPackages.mjs";

export function capacityStartPriceCouponId(environment?: Record<string, string | undefined>): string | null;
export function isCapacityStartPriceCoupon(
  coupon: unknown,
  expected: { id: string; productId: string; livemode: boolean },
  offer?: typeof CAPACITY_START_PRICE,
): boolean;
export function hasOnlyCapacityStartPriceDiscount(discounts: unknown, couponId: string | null | undefined): boolean;

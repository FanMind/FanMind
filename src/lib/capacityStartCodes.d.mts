import type Stripe from "stripe";

export type StartCode = { id: string; code: string; created: number; state: "open" | "used" | "revoked" };
type Offer = { couponId: string; packageId: string; monthlyPriceCents: number; months: number; maximumCustomers: number };

export function startCodeState(code: { active: boolean; times_redeemed: number }): StartCode["state"];
export function isCapacityStartPriceCoupon(coupon: unknown, expected: { productId: string; livemode: boolean }, offer?: Offer): boolean;
export function hasOnlyCapacityStartPriceDiscount(discounts: unknown, couponId: string | null | undefined): boolean;
export function listStartCodes(stripe: Stripe, offer?: Offer): Promise<{ codes: StartCode[]; open: number; used: number; free: number }>;
export function createStartCode(stripe: Stripe, input: { requestId: string; priceId: string | undefined; livemode: boolean }, offer?: Offer): Promise<void>;
export function revokeStartCode(stripe: Stripe, id: string, offer?: Offer): Promise<void>;
export function hasOnlyStartCodes(stripe: Stripe, offer?: Offer): Promise<boolean>;

export const DELIVERY_ALLOWED: "allowed";
export const DELIVERY_NOT_PAID: "delivery_not_paid";
export const DELIVERY_FOREIGN_CONTEXT: "delivery_foreign_context";
export const DELIVERY_EXPIRED: "delivery_expired";
export const DELIVERY_REVOKED: "delivery_revoked";
export const DELIVERY_INVALID: "delivery_invalid_input";
export class ChatAdminDeliveryError extends Error { code: string; constructor(code: string); }
export type ChatAdminDeliveryDecision = Readonly<{ allowed: boolean; code: string }>;
export function evaluateMediaDelivery(input: Record<string, unknown>, now?: number): ChatAdminDeliveryDecision;
export function canDeliverMedia(input: Record<string, unknown>, now?: number): boolean;
export function assertMediaDeliveryAllowed<T>(input: { order: T }, now?: number): T;

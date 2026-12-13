export const ORDER_STATUS_OPEN: "offen";
export const ORDER_STATUS_PAID: "bezahlt";
export const ORDER_STATUSES: Readonly<string[]>;
export const ORDER_CURRENCIES: Readonly<string[]>;
export const ORDER_MAX_WISH_CHARS: number;
export const ORDER_MAX_DELIVERY_HOURS: number;
export class ChatAdminOrderError extends Error { code: string; constructor(code: string); }
export type ChatAdminOrderShape = { id: string; workspace_id: string; character_id: string; fan_id: string; offer_id: string; status: string; price_minor: number; currency: string; offer_name: string; created_at: string | null; paid_at: string | null };
export function createChatAdminOrder(input: Record<string, unknown>): ChatAdminOrderShape;
export function isOrderPaid(order: { status?: string } | null | undefined): boolean;
export function assertOrderBinding<T>(order: T, expected: { workspace_id: string; character_id: string; fan_id: string }): T;
export function resolveOrderPriceMinor(order: { price_minor: number }): number;
export function assertOrderPriceSnapshot(order: { price_minor: number; currency: string }, liveOffer?: Record<string, unknown> | null): number;
export function markOrderPaid<T extends { status: string; paid_at?: string | null }>(order: T, paidAt?: string | null): T;
export function canDeliverOrder(order: { status?: string } | null | undefined): boolean;
export function assertDeliveryAllowed<T>(order: T): T;
export function createModelBrief(order: ChatAdminOrderShape, briefInput: Record<string, unknown>, now?: number): Readonly<Record<string, unknown>>;

export const SETTLEMENT_MODEL_PERCENT: 30;
export const SETTLEMENT_AGENCY_PERCENT: 70;
export class ChatAdminSettlementError extends Error { code: string; constructor(code: string); }
export type ChatAdminSettlementSplit = { gross_minor: number; model_minor: number; agency_minor: number };
export type ChatAdminSettlement = ChatAdminSettlementSplit & { workspace_id: string | null; currency: string | null; settled_count: number; excluded_count: number; lines: ReadonlyArray<ChatAdminSettlementSplit & { order_id: string | null }> };
export function splitSettlementAmount(value: number): Readonly<ChatAdminSettlementSplit>;
export function assertSettlementSum<T>(split: T): T;
export function settleChatAdminOrders(orders: Array<{ id?: string | null; status: string; price_minor: number; workspace_id: string; currency: string }>): Readonly<ChatAdminSettlement>;

export class ChatAdminStatsError extends Error { code: string; constructor(code: string); }
export type ChatAdminRevenueBucket = { settled_orders: number; gross_minor: number; model_minor: number; agency_minor: number };
export type ChatAdminRevenueStats = Readonly<{
  currency: string | null;
  total: Readonly<ChatAdminRevenueBucket & { open_orders: number }>;
  by_character: ReadonlyArray<Readonly<ChatAdminRevenueBucket & { character_id: string }>>;
  by_channel: ReadonlyArray<Readonly<ChatAdminRevenueBucket & { channel: string }>>;
}>;
export function buildChatAdminRevenueStats(orders: Array<{ status: string; price_minor: number; currency?: string | null; character_id?: string; channel?: string }>): ChatAdminRevenueStats;

export type CreatorEventSummary = {
  purchases: Array<{ currency: string; purchases: number; totalMinor: number; averageMinor: number }>;
  lastPurchaseAt: string | null;
  lastOfferAt: string | null;
  offers: number;
  declined: number;
  truncated: boolean;
};
export const CREATOR_EVENT_LIMIT: number;
export function summarizeCreatorEvents(
  events: Array<{ kind: string; occurred_at: string; amount_minor: number | null; currency: string | null }>,
): CreatorEventSummary;

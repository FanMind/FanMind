export type FanListKey = "waiting" | "due" | "new" | "quiet" | "top";
export const FAN_LISTS: FanListKey[];
export function getActiveFanList(value: unknown): FanListKey | "";
export function buildFanLists(input: {
  groups: Array<{
    key: string;
    contacts: Array<{ id: string; status?: string | null; created_at?: string | null }>;
    nextFollowup: { due_date?: string | null } | null;
    isTopFan: boolean;
  }>;
  messages: Array<{ contact_id: string; direction: string; created_at?: string | null }>;
  now: Date;
}): Partial<Record<FanListKey, Set<string>>>;
export function parseListTag(value: unknown): string;

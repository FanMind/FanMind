import { cookies } from "next/headers";

import { normalizePlatform } from "@/lib/contactPlatform";
import { getFanGroupKey, indexContacts } from "@/lib/fanIdentity";
import {
  analyticsSince,
  buildOwnAnalytics,
  type AnalyticsContact,
  type AnalyticsMessage,
  type OwnAnalytics,
} from "@/lib/ownAnalytics.mjs";
import {
  getSupabaseHeaders,
  getSupabaseRestUrl,
  SUPABASE_ACCESS_TOKEN_COOKIE,
} from "@/lib/supabase/config";
import type { ContactRow } from "@/lib/supabase/server";

const PAGE_SIZE = 1000;
const MAX_ROWS = 20_000;

/** Newest rows first, with the session of the user, so that RLS decides. Null on any error. */
export async function loadRows<T extends { id: string }>(
  table: string,
  select: string,
  filters: Record<string, string>,
  accessToken: string,
): Promise<{ rows: T[]; truncated: boolean } | null> {
  // By id: a row that arrives while paging shifts the pages.
  const rows = new Map<string, T>();
  for (let offset = 0; offset < MAX_ROWS; ) {
    const url = new URL(getSupabaseRestUrl(table));
    for (const [key, value] of Object.entries({
      ...filters,
      select,
      order: "created_at.desc,id.desc",
      limit: String(PAGE_SIZE),
      offset: String(offset),
    })) {
      url.searchParams.set(key, value);
    }
    const response = await fetch(url, {
      headers: { ...getSupabaseHeaders(accessToken), Prefer: "count=exact" },
      cache: "no-store",
    }).catch(() => null);
    if (!response?.ok) return null;
    const page = (await response.json().catch(() => null)) as T[] | null;
    const total = Number(response.headers.get("content-range")?.split("/")[1]);
    if (!Array.isArray(page) || !Number.isInteger(total)) return null;
    for (const row of page) rows.set(row.id, row);
    offset += page.length;
    if (!page.length || offset >= total) return { rows: [...rows.values()], truncated: false };
  }
  return { rows: [...rows.values()], truncated: true };
}

export async function getOwnAnalytics(
  workspaceId: string,
  days: number,
  now = new Date(),
): Promise<{ analytics: OwnAnalytics; truncated: boolean } | null> {
  const accessToken = (await cookies()).get(SUPABASE_ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) return null;
  const [contacts, messages] = await Promise.all([
    loadRows<AnalyticsContact>(
      "contacts",
      "id,display_name,handle,source_platform,status,internal_notes,created_at",
      { workspace_id: `eq.${workspaceId}` },
      accessToken,
    ),
    loadRows<AnalyticsMessage>(
      "conversation_messages",
      "id,contact_id,direction,message_type,source_platform,source_type,created_at",
      { workspace_id: `eq.${workspaceId}`, created_at: `gte.${analyticsSince(now, days)}` },
      accessToken,
    ),
  ]);
  if (!contacts || !messages) return null;
  const known = indexContacts(contacts.rows as ContactRow[]);
  return {
    analytics: buildOwnAnalytics({
      contacts: contacts.rows,
      messages: messages.rows,
      days,
      now,
      groupKey: (contact) => getFanGroupKey(contact as ContactRow, known),
      normalizePlatform,
    }),
    truncated: contacts.truncated || messages.truncated,
  };
}

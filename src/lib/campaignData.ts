import "server-only";

import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { buildFanLists } from "@/app/fans/fanLists.mjs";
import { normalizeFanTag } from "@/app/fans/filtering.mjs";
import { selectAudience } from "@/lib/campaigns.mjs";
import { isArchived, pickPrimaryContact } from "@/lib/contactDeletionScope.mjs";
import { getFanGroupKey, indexContacts } from "@/lib/fanIdentity";
import { loadRows } from "@/lib/ownAnalyticsData";
import { getSupabaseHeaders, getSupabaseRestUrl, SUPABASE_ACCESS_TOKEN_COOKIE } from "@/lib/supabase/config";
import type { ContactRow } from "@/lib/supabase/server";

export type CampaignRow = {
  id: string;
  name: string;
  message: string;
  audience: string;
  status: "draft" | "released" | "closed";
  released_at: string | null;
  created_at: string;
  updated_at: string;
};
export type RecipientRow = {
  id: string;
  campaign_id: string;
  contact_id: string;
  status: "open" | "done" | "skipped";
};
export type CampaignFan = {
  key: string;
  name: string;
  contact: ContactRow;
  contacts: ContactRow[];
  isTopFan: boolean;
  nextFollowup: null;
};

const CAMPAIGNS = "workspace_campaigns";
const RECIPIENTS = "workspace_campaign_recipients";
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;

export const isCampaignId = (value: string) => UUID.test(value);

const sessionToken = async () => (await cookies()).get(SUPABASE_ACCESS_TOKEN_COOKIE)?.value;

/** Complete or null: a part of the rows would leave fans out unnoticed. */
async function load<T extends { id: string }>(table: string, select: string, filters: Record<string, string>) {
  const token = await sessionToken();
  const result = token ? await loadRows<T>(table, select, filters, token) : null;
  return result && !result.truncated ? result.rows : null;
}

/** Writes with the session of the user, so that RLS decides. Returns the changed rows, or null on any error. */
async function write(
  method: "POST" | "PATCH" | "DELETE",
  table: string,
  filters: Record<string, string>,
  body?: unknown,
): Promise<{ id: string }[] | null> {
  const token = await sessionToken();
  if (!token) return null;
  const url = new URL(getSupabaseRestUrl(table));
  for (const [key, value] of Object.entries({ ...filters, select: "id" })) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method,
    headers: { ...getSupabaseHeaders(token), Prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  }).catch(() => null);
  if (!response?.ok) return null;
  const rows = (await response.json().catch(() => null)) as { id: string }[] | null;
  return Array.isArray(rows) ? rows : null;
}

const CAMPAIGN_COLUMNS = "id,name,message,audience,status,released_at,created_at,updated_at";

export const getCampaigns = (workspaceId: string) =>
  load<CampaignRow>(CAMPAIGNS, CAMPAIGN_COLUMNS, { workspace_id: `eq.${workspaceId}` });

/** Undefined when there is no such campaign, null on an error. */
export async function getCampaign(workspaceId: string, id: string): Promise<CampaignRow | null | undefined> {
  const rows = await load<CampaignRow>(CAMPAIGNS, CAMPAIGN_COLUMNS, {
    workspace_id: `eq.${workspaceId}`,
    id: `eq.${id}`,
  });
  return rows && rows[0];
}

export const getRecipients = (workspaceId: string, campaignId?: string) =>
  load<RecipientRow>(RECIPIENTS, "id,campaign_id,contact_id,status", {
    workspace_id: `eq.${workspaceId}`,
    ...(campaignId ? { campaign_id: `eq.${campaignId}` } : {}),
  });

/** All active fans, every fan once. */
export async function getCampaignFans(workspaceId: string): Promise<CampaignFan[] | null> {
  const contacts = await load<ContactRow>(
    "contacts",
    "id,display_name,handle,source_platform,status,tags,internal_notes,is_top_fan,created_at",
    { workspace_id: `eq.${workspaceId}` },
  );
  if (!contacts) return null;
  const known = indexContacts(contacts);
  const groups = new Map<string, ContactRow[]>();
  for (const contact of contacts) {
    if (isArchived(contact)) continue;
    const key = getFanGroupKey(contact, known);
    groups.set(key, [...(groups.get(key) ?? []), contact]);
  }
  return [...groups]
    .map(([key, entries]) => {
      const contact = pickPrimaryContact(entries);
      return {
        key,
        contact,
        contacts: entries,
        name: contact.display_name || contact.handle || "",
        isTopFan: Boolean(contact.is_top_fan),
        nextFollowup: null,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name, "de"));
}

/** The fans of an audience right now. Null when they cannot be known. */
export async function getAudience(workspaceId: string, audience: string, fans: CampaignFan[]) {
  const messages =
    audience === "quiet"
      ? await load<{ id: string; contact_id: string; direction: string; created_at: string }>(
          "conversation_messages",
          "id,contact_id,direction,created_at",
          { workspace_id: `eq.${workspaceId}` },
        )
      : [];
  if (!messages) return null;
  return selectAudience({
    groups: fans,
    audience,
    lists: buildFanLists({ groups: fans, messages, now: new Date() }),
    normalizeTag: normalizeFanTag,
  });
}

/** What the owner saw before the release: another text or another fan changes it. */
export const releaseCheck = (campaign: Pick<CampaignRow, "updated_at">, fans: CampaignFan[]) =>
  createHash("sha256")
    .update(JSON.stringify([campaign.updated_at, fans.map(({ contact }) => contact.id).sort()]))
    .digest("hex");

export async function createCampaign(
  workspaceId: string,
  values: Pick<CampaignRow, "name" | "message" | "audience">,
): Promise<string | null> {
  const rows = await write("POST", CAMPAIGNS, {}, { workspace_id: workspaceId, ...values });
  return rows?.[0]?.id ?? null;
}

const one = async (rows: Promise<{ id: string }[] | null>) => (await rows)?.length === 1;

export const updateDraft = (
  workspaceId: string,
  id: string,
  values: Pick<CampaignRow, "name" | "message" | "audience">,
) =>
  one(
    write("PATCH", CAMPAIGNS, { workspace_id: `eq.${workspaceId}`, id: `eq.${id}`, status: "eq.draft" }, values),
  );

/** The fans first: without all of them the campaign stays a draft. */
export async function releaseCampaign(workspaceId: string, campaign: CampaignRow, fans: CampaignFan[]) {
  const scope = { workspace_id: `eq.${workspaceId}`, campaign_id: `eq.${campaign.id}` };
  // Left over from a release that failed half way.
  if (!(await write("DELETE", RECIPIENTS, scope))) return false;
  const added = await write(
    "POST",
    RECIPIENTS,
    {},
    fans.map(({ contact }) => ({ workspace_id: workspaceId, campaign_id: campaign.id, contact_id: contact.id })),
  );
  if (added?.length !== fans.length) return false;
  return one(
    write(
      "PATCH",
      CAMPAIGNS,
      {
        workspace_id: `eq.${workspaceId}`,
        id: `eq.${campaign.id}`,
        status: "eq.draft",
        // The text that was checked, not one saved in another window meanwhile.
        updated_at: `eq.${campaign.updated_at}`,
      },
      { status: "released", released_at: new Date().toISOString() },
    ),
  );
}

export const setCampaignClosed = (workspaceId: string, id: string, closed: boolean) =>
  one(
    write(
      "PATCH",
      CAMPAIGNS,
      { workspace_id: `eq.${workspaceId}`, id: `eq.${id}`, status: closed ? "eq.released" : "eq.closed" },
      { status: closed ? "closed" : "released" },
    ),
  );

export const deleteCampaign = (workspaceId: string, id: string) =>
  one(write("DELETE", CAMPAIGNS, { workspace_id: `eq.${workspaceId}`, id: `eq.${id}` }));

export const setRecipientStatus = (
  workspaceId: string,
  campaignId: string,
  id: string,
  status: RecipientRow["status"],
) =>
  one(
    write(
      "PATCH",
      RECIPIENTS,
      { workspace_id: `eq.${workspaceId}`, campaign_id: `eq.${campaignId}`, id: `eq.${id}` },
      { status },
    ),
  );

import "server-only";
import { cookies } from "next/headers";
import {
  getSupabaseApiKeyHeaders,
  getSupabaseRestUrl,
  SUPABASE_ACCESS_TOKEN_COOKIE,
} from "@/lib/supabase/config";
import { requireAuthorizedWorkspace } from "@/lib/workspaceAuthorization";
import { DataDisclosureExportError } from "@/lib/dataDisclosurePagination";
import { getSocialConnectionMetadataForDisclosure } from "@/lib/socialConnectionDisclosure";
import { getSocialSignInAttemptsForDisclosure } from "@/lib/socialSignInAttemptDisclosure";
import type {
  DisclosureMetaDataset,
  DisclosureMetaRow,
} from "@/lib/dataDisclosureMetaExport";

import { collectSupportExport } from "@/lib/supportPrivacy.mjs";
import { safeSupportTurns } from "@/lib/supportContinuityServer";
import { consentState, persistentSupportConsentEnabled, SUPPORT_AI_CONSENT_VERSION } from "@/lib/supportAIConsentPolicy";

const PAGE_SIZE = 500;
const MAX_ROWS = 50_000;
const CONSENT_STATE_RPC = "support_ai_consent_state";

// The consent SQL is a controlled, separately applied installation. Only
// PostgREST's answer for exactly this absent function counts as "not installed".
function isMissingConsentStateRpc(status: number, body: unknown): boolean {
  if (status !== 404 || !body || typeof body !== "object") return false;
  const { code, message, hint } = body as { code?: unknown; message?: unknown; hint?: unknown };
  // PostgREST often hints at another, similarly named function. A hint naming
  // this function itself means it exists in a different shape: drift.
  const ownName = new RegExp(`\\bpublic\\.${CONSENT_STATE_RPC}\\b`, "u");
  return code === "PGRST202" && typeof message === "string" && ownName.test(message) &&
    (hint === null || (typeof hint === "string" && !ownName.test(hint)));
}

export type PrivateDisclosureDataset = DisclosureMetaDataset & {
  // No rows because this environment has no storage for them.
  recordingUnavailable?: true;
};

type PrivateDefinition = {
  key: Extract<
    DisclosureMetaDataset["key"],
    | "connections"
    | "pilot_inquiries"
    | "referral_membership"
    | "referrals_given"
    | "referrals_received"
    | "referral_discount_snapshots"
    | "account_deletion_requests"
  >;
  table: string;
  select: string;
  // Added by a migration that an environment may not have applied yet.
  columnsMayBeAbsent?: readonly string[];
  order: string;
  filters: (input: PrivateDisclosureIdentity) => Array<[string, string]>;
  validate: (row: DisclosureMetaRow, input: PrivateDisclosureIdentity) => boolean;
  transform?: (row: DisclosureMetaRow) => DisclosureMetaRow;
};

type PrivateDisclosureIdentity = {
  workspaceId: string;
  userId: string;
  email: string;
};

const REFERRAL_SELECT = [
  "id",
  "referrer_workspace_id",
  "referrer_user_id",
  "referred_workspace_id",
  "referred_user_id",
  "referral_code",
  "status",
  "created_during_program_status",
  "first_seen_at",
  "qualified_at",
  "activated_at",
  "deactivated_at",
  "deactivation_reason",
  "billing_status_snapshot",
  "locked_reason",
  "created_at",
  "updated_at",
].join(",");

function publicReferralRow(
  row: DisclosureMetaRow,
  relationshipRole: "referrer" | "referred",
): DisclosureMetaRow {
  const hiddenIdentityFields = new Set([
    "referrer_workspace_id",
    "referrer_user_id",
    "referred_workspace_id",
    "referred_user_id",
  ]);
  const rest = Object.fromEntries(
    Object.entries(row).filter(([key]) => !hiddenIdentityFields.has(key)),
  );
  return { ...rest, relationship_role: relationshipRole };
}

// Explicit metadata projection: never SELECT * from credential-bearing storage.
const CONNECTION_FIELDS = "id,workspace_id,platform,provider,status,external_account_id,external_account_name,page_id,page_name,scopes,webhook_subscribed,connected_by,connected_at,disconnected_at,last_event_at,created_at,updated_at,last_comment_fetch_at,last_comment_fetch_count,last_messenger_sync_at,last_messenger_sync_checked_count,last_messenger_sync_imported_inbound_count,last_messenger_sync_imported_outbound_count,last_messenger_sync_skipped_count,last_messenger_sync_outbound_at,last_messenger_sync_imported_media_count,oauth_login_type,external_account_type,token_expires_at,permissions_verified_at,analytics_enabled";

const DEFINITIONS: PrivateDefinition[] = [
  {
    key: "connections", table: "social_connections", select: CONNECTION_FIELDS,
    columnsMayBeAbsent: ["oauth_login_type", "external_account_type", "token_expires_at", "permissions_verified_at", "analytics_enabled"],
    order: "created_at.asc.nullsfirst,id.asc",
    filters: ({ workspaceId }) => [["workspace_id", `eq.${workspaceId}`]],
    validate: (row, { workspaceId }) => row.workspace_id === workspaceId,
  },
  {
    key: "pilot_inquiries",
    table: "pilot_inquiries",
    select: "id,email,name,message,source,status,created_at,updated_at,handled_at",
    order: "created_at.asc.nullsfirst,id.asc",
    filters: ({ email }) => [["email", `eq.${email}`]],
    validate: (row, { email }) => row.email === email,
  },
  {
    key: "referral_membership",
    table: "referral_program_members",
    select: "id,workspace_id,user_id,referral_code,eligible,status,override_active_referral_count,override_discount_percent,override_reason,joined_at,created_at,updated_at",
    order: "created_at.asc.nullsfirst,id.asc",
    filters: ({ workspaceId, userId }) => [
      ["workspace_id", `eq.${workspaceId}`],
      ["user_id", `eq.${userId}`],
    ],
    validate: (row, { workspaceId, userId }) =>
      row.workspace_id === workspaceId && row.user_id === userId,
  },
  {
    key: "referrals_given",
    table: "referrals",
    select: REFERRAL_SELECT,
    order: "created_at.asc.nullsfirst,id.asc",
    filters: ({ workspaceId, userId }) => [
      ["referrer_workspace_id", `eq.${workspaceId}`],
      ["referrer_user_id", `eq.${userId}`],
    ],
    validate: (row, { workspaceId, userId }) =>
      row.referrer_workspace_id === workspaceId && row.referrer_user_id === userId,
    transform: (row) => publicReferralRow(row, "referrer"),
  },
  {
    key: "referrals_received",
    table: "referrals",
    select: REFERRAL_SELECT,
    order: "created_at.asc.nullsfirst,id.asc",
    filters: ({ workspaceId, userId }) => [
      ["referred_workspace_id", `eq.${workspaceId}`],
      ["referred_user_id", `eq.${userId}`],
    ],
    validate: (row, { workspaceId, userId }) =>
      row.referred_workspace_id === workspaceId && row.referred_user_id === userId,
    transform: (row) => publicReferralRow(row, "referred"),
  },
  {
    key: "referral_discount_snapshots",
    table: "referral_discount_snapshots",
    select: "id,workspace_id,active_referral_count,discount_percent,monthly_fee_cents_before_discount,monthly_discount_cents,monthly_fee_cents_after_discount,program_status_snapshot,calculated_at",
    order: "calculated_at.asc.nullsfirst,id.asc",
    filters: ({ workspaceId }) => [["workspace_id", `eq.${workspaceId}`]],
    validate: (row, { workspaceId }) => row.workspace_id === workspaceId,
  },
  {
    key: "account_deletion_requests",
    table: "account_deletion_requests",
    select: "id,user_id,workspace_id,notification_email,request_source,confirmation_version,status,requires_ownership_transfer,requires_subscription_resolution,requested_at,processing_deadline_at,cancelled_at,processing_started_at,completed_at,acknowledgement_sent_at,completion_notification_sent_at,created_at,updated_at",
    order: "created_at.asc.nullsfirst,id.asc",
    filters: ({ workspaceId, userId }) => [
      ["workspace_id", `eq.${workspaceId}`],
      ["user_id", `eq.${userId}`],
    ],
    validate: (row, { workspaceId, userId }) =>
      row.workspace_id === workspaceId && row.user_id === userId,
  },
];

// Postgres names one missing column per response (undefined_column, HTTP 400).
function absentColumn(status: number, body: unknown, definition: PrivateDefinition): string | undefined {
  if (status !== 400 || !body || typeof body !== "object") return undefined;
  const { code, message } = body as { code?: unknown; message?: unknown };
  if (code !== "42703") return undefined;
  return definition.columnsMayBeAbsent?.find(
    (column) => message === `column ${definition.table}.${column} does not exist`,
  );
}

async function readDefinition(input: {
  definition: PrivateDefinition;
  identity: PrivateDisclosureIdentity;
  serviceKey: string;
  fetchImpl: typeof fetch;
}): Promise<DisclosureMetaDataset> {
  const rows: DisclosureMetaRow[] = [];
  let columns = input.definition.select.split(",");
  for (;;) {
    if (rows.length >= MAX_ROWS) {
      throw new DataDisclosureExportError(
        `${input.definition.table} enthält mehr als ${MAX_ROWS} relevante Zeilen; Export ohne Abschneidung wurde abgebrochen.`,
      );
    }
    const url = new URL(getSupabaseRestUrl(input.definition.table));
    url.searchParams.set("select", columns.join(","));
    for (const [key, value] of input.definition.filters(input.identity)) {
      url.searchParams.set(key, value);
    }
    url.searchParams.set("order", input.definition.order);
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("offset", String(rows.length));

    const response = await input.fetchImpl(url, {
      headers: getSupabaseApiKeyHeaders(input.serviceKey),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!response || !response.ok) {
      const absent = response && rows.length === 0
        ? absentColumn(response.status, await response.json().catch(() => null), input.definition)
        : undefined;
      // Each column can be dropped once, so the retries are bounded.
      if (absent && columns.includes(absent)) {
        columns = columns.filter((column) => column !== absent);
        continue;
      }
      throw new DataDisclosureExportError(
        `${input.definition.table} konnte für die vollständige Datenauskunft nicht geladen werden.`,
      );
    }
    const payload = (await response.json().catch(() => null)) as unknown;
    if (!Array.isArray(payload)) {
      throw new DataDisclosureExportError(
        `${input.definition.table} lieferte eine ungültige Exportantwort.`,
      );
    }
    const page = payload as DisclosureMetaRow[];
    if (
      page.some(
        (row) =>
          !row ||
          typeof row !== "object" ||
          Array.isArray(row) ||
          !input.definition.validate(row, input.identity),
      )
    ) {
      throw new DataDisclosureExportError(
        `${input.definition.table} enthielt Daten außerhalb des autorisierten Creator-Kontexts.`,
      );
    }
    rows.push(
      ...page.map((row) => {
        const projected = Object.fromEntries(columns
          .filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]));
        return input.definition.transform ? input.definition.transform(projected) : projected;
      }),
    );
    if (page.length < PAGE_SIZE) break;
  }
  return { key: input.definition.key, rows };
}

export async function getPrivateAccountDataForDisclosure(
  workspaceId: string,
  userId: string,
  email: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PrivateDisclosureDataset[]> {
  const identity = {
    workspaceId: workspaceId.trim(),
    userId: userId.trim(),
    email: email.trim(),
  };
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(SUPABASE_ACCESS_TOKEN_COOKIE)?.value?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!identity.workspaceId || !identity.userId || !identity.email || !accessToken || !serviceKey) {
    throw new DataDisclosureExportError(
      "Die serverseitige Autorisierung für die vollständige Datenauskunft fehlt.",
    );
  }

  const assertOwner = async () => {
    const context = await requireAuthorizedWorkspace(accessToken);
    if (
      context.user.id !== identity.userId ||
      context.workspace.id !== identity.workspaceId ||
      context.workspace.owner_user_id !== identity.userId
    ) {
      throw new DataDisclosureExportError(
        "Die Datenauskunft ist nur für das eigene Creator-Konto verfügbar.",
      );
    }
  };

  await assertOwner();
  const datasets: PrivateDisclosureDataset[] = await Promise.all(
    DEFINITIONS.map((definition) =>
      readDefinition({ definition, identity, serviceKey, fetchImpl }),
    ),
  );
  // X, TikTok and Threads connections live in their own service-role-only table,
  // which is installed separately. The reader selects metadata columns only.
  let socialTableMissing = false;
  const socialRows = await getSocialConnectionMetadataForDisclosure(
    identity.workspaceId, accessToken, fetchImpl, () => { socialTableMissing = true; },
  );
  datasets.push(socialTableMissing
    ? { key: "social_provider_connections", rows: [], recordingUnavailable: true }
    // A stored row is the connection; disconnecting deletes it.
    : { key: "social_provider_connections", rows: socialRows.map(row => ({ ...row, status: "connected" })) });
  let attemptTableMissing = false;
  const attemptRows = await getSocialSignInAttemptsForDisclosure(
    identity.workspaceId, identity.userId, accessToken, fetchImpl, () => { attemptTableMissing = true; },
  );
  datasets.push(attemptTableMissing
    ? { key: "social_provider_oauth_attempts", rows: [], recordingUnavailable: true }
    : { key: "social_provider_oauth_attempts", rows: attemptRows.map(row => ({ ...row })) });
  // Read the existing own-actor/workspace RPCs, independent of the Help UI flag.
  // Turning Help off must never hide retained personal data from disclosure.
  const rpc = async (
    name: string,
    body: Record<string, unknown>,
    isAbsent?: (status: number, value: unknown) => boolean,
  ) => {
    const response = await fetchImpl(new URL(getSupabaseRestUrl(`rpc/${name}`)), {
      method: "POST", headers: { ...getSupabaseApiKeyHeaders(serviceKey), "Content-Type": "application/json" },
      body: JSON.stringify(body), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000),
    });
    const value: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      if (isAbsent?.(response.status, value)) return undefined;
      throw new DataDisclosureExportError("Eigene Supportdaten konnten nicht vollständig geladen werden.");
    }
    if (value === null) throw new DataDisclosureExportError("Ungültige Support-Datenauskunft.");
    return value;
  };
  const turns = await collectSupportExport(async before => safeSupportTurns(await rpc(
    before ? "support_chat_page" : "support_chat_read",
    { p_actor: identity.userId, p_workspace: identity.workspaceId, ...(before ? { p_before: before } : {}) },
  )));
  // With persistent consent switched on, missing storage stays an error.
  const persistentActivation = persistentSupportConsentEnabled();
  const consent = await rpc(
    CONSENT_STATE_RPC,
    { p_actor: identity.userId, p_version: SUPPORT_AI_CONSENT_VERSION },
    persistentActivation ? undefined : isMissingConsentStateRpc,
  );
  // undefined only for the absent function; never invent a grant or revocation.
  const consentDataset: PrivateDisclosureDataset = consent === undefined
    ? { key: "support_ai_consent", rows: [], recordingUnavailable: true }
    : { key: "support_ai_consent", rows: [{ ...consentState(consent), persistent_activation: persistentActivation }] };
  datasets.push(
    { key: "support_conversations", rows: turns.map(turn => ({ ...turn })) },
    consentDataset,
  );
  await assertOwner();
  return datasets;
}

#!/usr/bin/env node

import {
  deleteOwnedCharacterImages,
  deleteOwnedChatAdminMedia,
  listOwnedCharacterImages,
} from "../../src/lib/chatAdminMediaDeletion.mjs";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  getConfirmedChatLearningSchemaState,
  verifyConfirmedChatLearningAccountDeletion,
} from "../../src/lib/confirmedChatLearningDeletionVerification.mjs";

const DEFAULT_ENV_FILE = "/var/www/fanmind/.env.production";
const REQUEST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const PROCESSABLE_STATUSES = new Set(["pending", "blocked", "processing"]);
const NOTIFICATION_PENDING_STATUS = "completed_notification_pending";
const NOTIFICATION_ACTIONS = new Set(["retry", "close"]);
const VALUE_ARGUMENTS = new Set(["--env-file", "--request-id", "--confirm"]);
const FLAG_ARGUMENTS = new Set([
  "--execute",
  "--resume",
  "--retry-notification",
  "--close-without-notification",
]);

export class AccountDeletionProcessorError extends Error {
  constructor(code) {
    super(code);
    this.name = "AccountDeletionProcessorError";
    this.code = code;
  }
}

// Only these fixed codes of the media module may reach the output.
const CHARACTER_IMAGE_ERRORS = new Set([
  "character_image_storage_failed",
  "character_image_inventory_failed",
  "character_image_delete_failed",
  "character_image_absence_failed",
  "character_image_binding_invalid",
]);

async function withImageErrorCode(work) {
  try {
    return await work;
  } catch (error) {
    if (CHARACTER_IMAGE_ERRORS.has(error?.message)) {
      throw new AccountDeletionProcessorError(error.message);
    }
    throw error;
  }
}

// A mistyped switch must never fall through to the deletion path.
export function assertValidArguments(args) {
  const seen = new Set();
  for (let index = 0; index < args.length; index += 1) {
    const [name, ...inline] = args[index].split("=");
    const takesValue = VALUE_ARGUMENTS.has(name);
    let valid = !seen.has(name);
    if (takesValue) {
      const value = inline.length ? inline.join("=") : args[(index += 1)];
      valid &&= Boolean(value?.trim()) && !value.startsWith("--");
    } else {
      valid &&= FLAG_ARGUMENTS.has(name) && inline.length === 0;
    }
    if (!valid) throw new AccountDeletionProcessorError("arguments_invalid");
    seen.add(name);
  }
}

function parseArgument(name) {
  const directIndex = process.argv.findIndex((value) => value === name);
  if (directIndex >= 0) return process.argv[directIndex + 1] ?? null;
  const prefix = `${name}=`;
  const inline = process.argv.find((value) => value.startsWith(prefix));
  return inline ? inline.slice(prefix.length) : null;
}

function hasFlag(name) {
  return process.argv.includes(name);
}

export function parseEnvText(source) {
  const values = {};
  for (const rawLine of String(source).split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function requireValue(env, name, minimumLength = 1) {
  const value = String(env[name] ?? "").trim();
  if (value.length < minimumLength || /[\r\n\0]/u.test(value)) {
    throw new AccountDeletionProcessorError("configuration_missing");
  }
  return value;
}

function normalizeSupabaseUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new AccountDeletionProcessorError("configuration_invalid");
  }
  if (parsed.protocol !== "https:") {
    throw new AccountDeletionProcessorError("configuration_invalid");
  }
  return parsed.toString().replace(/\/$/u, "");
}

function serviceHeaders(serviceKey, prefer) {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function requestJson(fetchImpl, url, init, errorCode) {
  const response = await fetchImpl(url, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!response) throw new AccountDeletionProcessorError(errorCode);
  const payload = await response.json().catch(() => null);
  return { response, payload };
}

async function restSelect(fetchImpl, config, table, query, errorCode) {
  const { response, payload } = await requestJson(
    fetchImpl,
    `${config.supabaseUrl}/rest/v1/${table}?${query}`,
    { headers: serviceHeaders(config.serviceKey) },
    errorCode,
  );
  if (!response.ok || !Array.isArray(payload)) {
    throw new AccountDeletionProcessorError(errorCode);
  }
  return payload;
}

async function restPatch(fetchImpl, config, table, query, body, errorCode) {
  const { response, payload } = await requestJson(
    fetchImpl,
    `${config.supabaseUrl}/rest/v1/${table}?${query}`,
    {
      method: "PATCH",
      headers: serviceHeaders(config.serviceKey, "return=representation"),
      body: JSON.stringify(body),
    },
    errorCode,
  );
  if (!response.ok || !Array.isArray(payload) || !payload.length) {
    throw new AccountDeletionProcessorError(errorCode);
  }
  return payload[0];
}

function missingWorkspaceInventoryContract(response, payload) {
  const code = String(payload?.code ?? "");
  const message = JSON.stringify(payload ?? "").toLowerCase();
  return (
    (response?.status === 400 &&
      code === "PGRST204" &&
      message.includes("owned_workspace_ids")) ||
    (response?.status === 404 &&
      (code === "PGRST202" || message.includes("begin_account_deletion_processing")))
  );
}

function normalizeOwnedWorkspaceIds(values) {
  if (!Array.isArray(values) || values.length > 100) {
    throw new AccountDeletionProcessorError("workspace_inventory_invalid");
  }
  const normalized = values.map((value) => String(value ?? "").trim());
  if (
    normalized.some((value) => !UUID_PATTERN.test(value)) ||
    new Set(normalized).size !== normalized.length
  ) {
    throw new AccountDeletionProcessorError("workspace_inventory_invalid");
  }
  return normalized;
}

export async function persistOwnedWorkspaceInventory(
  fetchImpl,
  config,
  request,
) {
  const { response, payload } = await requestJson(
    fetchImpl,
    `${config.supabaseUrl}/rest/v1/rpc/begin_account_deletion_processing`,
    {
      method: "POST",
      headers: serviceHeaders(config.serviceKey),
      body: JSON.stringify({
        p_request_id: request.id,
        p_user_id: request.user_id,
      }),
    },
    "workspace_inventory_persist_failed",
  );
  if (missingWorkspaceInventoryContract(response, payload)) {
    throw new AccountDeletionProcessorError("workspace_inventory_contract_unavailable");
  }
  if (!response.ok) {
    const message = String(payload?.message ?? "");
    if (
      message === "ownership_transfer_required" ||
      message === "subscription_resolution_required"
    ) {
      throw new AccountDeletionProcessorError("request_blocked");
    }
    if (message === "workspace_inventory_too_large") {
      throw new AccountDeletionProcessorError("workspace_inventory_too_large");
    }
    if (message === "request_not_processable") {
      throw new AccountDeletionProcessorError("request_not_processable");
    }
    if (
      message === "workspace_inventory_missing" ||
      message === "workspace_inventory_drift" ||
      message === "processing_blocker_drift" ||
      message === "processing_blocker_state_invalid"
    ) {
      throw new AccountDeletionProcessorError(message);
    }
    throw new AccountDeletionProcessorError("workspace_inventory_persist_failed");
  }
  if (
    !Array.isArray(payload) ||
    payload.length !== 1 ||
    payload[0]?.request_id !== request.id
  ) {
    throw new AccountDeletionProcessorError("workspace_inventory_persist_failed");
  }

  const persistedRow = payload[0];
  if (persistedRow.status === "blocked") {
    const hasDurableBlocker =
      persistedRow.requires_ownership_transfer === true ||
      persistedRow.requires_subscription_resolution === true;
    if (persistedRow.owned_workspace_ids != null || !hasDurableBlocker) {
      throw new AccountDeletionProcessorError("workspace_inventory_persist_failed");
    }
    throw new AccountDeletionProcessorError("request_blocked");
  }
  if (
    persistedRow.status !== "processing" ||
    persistedRow.requires_ownership_transfer !== false ||
    persistedRow.requires_subscription_resolution !== false
  ) {
    throw new AccountDeletionProcessorError("workspace_inventory_persist_failed");
  }

  const persisted = normalizeOwnedWorkspaceIds(persistedRow.owned_workspace_ids);
  return {
    ...persistedRow,
    owned_workspace_ids: persisted,
  };
}

// Legacy RESTRICT keys would stop the Auth deletion only after private media is
// already gone. Refuse before anything is changed unless the controlled release
// SQL is in place or no row that could block exists. Unknown answers fail closed.
export async function assertNoBlockingDependencies(
  fetchImpl,
  config,
  userId,
  workspaceIds,
) {
  const released = await requestJson(
    fetchImpl,
    `${config.supabaseUrl}/rest/v1/rpc/account_deletion_dependencies_released`,
    { method: "POST", headers: serviceHeaders(config.serviceKey), body: "{}" },
    "dependency_check_failed",
  );
  if (released.response.ok && released.payload === true) return;

  const checks = [
    ["chat_characters", "id", "created_by_user_id", `eq.${userId}`],
    [
      "workspace_chat_admin_capabilities",
      "workspace_id",
      "granted_to_user_id",
      `eq.${userId}`,
    ],
    // Its consent CHECK rejects clearing confirmed_by while anything is enabled.
    [
      "workspace_analysis_settings",
      "workspace_id",
      "confirmed_by",
      `eq.${userId}`,
      {
        or: "(fan_analysis_enabled.is.true,conversation_analysis_enabled.is.true,user_voice_analysis_enabled.is.true,content_insights_enabled.is.true)",
      },
    ],
  ];
  if (workspaceIds.length > 0) {
    checks.push([
      "ai_capacity_workspace_entitlements",
      "workspace_id",
      "workspace_id",
      `in.(${workspaceIds.join(",")})`,
    ]);
  }
  for (const [table, select, column, filter, extra] of checks) {
    const { response, payload } = await requestJson(
      fetchImpl,
      `${config.supabaseUrl}/rest/v1/${table}?${new URLSearchParams({
        select,
        [column]: filter,
        ...extra,
        limit: "1",
      })}`,
      { headers: serviceHeaders(config.serviceKey) },
      "dependency_check_failed",
    );
    if (!response.ok) {
      // The optional table is not installed, so it cannot block.
      if (["42P01", "PGRST205"].includes(payload?.code)) continue;
      throw new AccountDeletionProcessorError("dependency_check_failed");
    }
    if (!Array.isArray(payload)) {
      throw new AccountDeletionProcessorError("dependency_check_failed");
    }
    if (payload.length > 0) {
      throw new AccountDeletionProcessorError("database_dependency_release_required");
    }
  }
}

// Workspaces of others that keep their data but lose the author reference, the
// permission or the enabled analysis of this account. Only the number is logged.
async function countAffectedForeignWorkspaces(fetchImpl, config, userId, ownedIds) {
  const lookups = [
    ["chat_characters", { created_by_user_id: `eq.${userId}` }],
    ["workspace_chat_admin_capabilities", { granted_to_user_id: `eq.${userId}` }],
    [
      "workspace_analysis_settings",
      {
        confirmed_by: `eq.${userId}`,
        or: "(fan_analysis_enabled.is.true,conversation_analysis_enabled.is.true,user_voice_analysis_enabled.is.true,content_insights_enabled.is.true)",
      },
    ],
  ];
  const affected = new Set();
  let truncated = false;
  for (const [table, filter] of lookups) {
    const { response, payload } = await requestJson(
      fetchImpl,
      `${config.supabaseUrl}/rest/v1/${table}?${new URLSearchParams({
        select: "workspace_id",
        ...filter,
        limit: "1000",
      })}`,
      { headers: serviceHeaders(config.serviceKey) },
      "dependency_check_failed",
    ).catch(() => ({ response: { ok: false }, payload: null }));
    if (["42P01", "PGRST205"].includes(payload?.code)) continue;
    if (!response.ok || !Array.isArray(payload)) return "unknown";
    truncated ||= payload.length === 1000;
    for (const row of payload) {
      if (row.workspace_id && !ownedIds.includes(row.workspace_id)) affected.add(row.workspace_id);
    }
  }
  return truncated ? `at_least_${affected.size}` : String(affected.size);
}

export async function recoverWorkspaceIdsForResume(fetchImpl, config, request) {
  const { response, payload } = await requestJson(
    fetchImpl,
    `${config.supabaseUrl}/rest/v1/account_deletion_requests?${new URLSearchParams({
      select: "id,owned_workspace_ids",
      id: `eq.${request.id}`,
      limit: "1",
    })}`,
    { headers: serviceHeaders(config.serviceKey) },
    "workspace_inventory_lookup_failed",
  );
  if (missingWorkspaceInventoryContract(response, payload)) {
    throw new AccountDeletionProcessorError("workspace_inventory_contract_unavailable");
  }
  if (!response.ok || !Array.isArray(payload) || payload.length !== 1) {
    throw new AccountDeletionProcessorError("workspace_inventory_lookup_failed");
  }
  if (payload[0]?.owned_workspace_ids == null) {
    throw new AccountDeletionProcessorError("workspace_inventory_missing");
  }
  return normalizeOwnedWorkspaceIds(payload[0].owned_workspace_ids);
}

async function getDeletionRequest(fetchImpl, config, requestId) {
  const rows = await restSelect(
    fetchImpl,
    config,
    "account_deletion_requests",
    new URLSearchParams({
      select:
        "id,user_id,workspace_id,notification_email,request_source,status,requires_ownership_transfer,requires_subscription_resolution,requested_at,processing_deadline_at,processing_started_at,completed_at,user_reference_hash,completion_notification_sent_at",
      id: `eq.${requestId}`,
      limit: "1",
    }).toString(),
    "request_lookup_failed",
  );
  if (!rows[0]) throw new AccountDeletionProcessorError("request_not_found");
  return rows[0];
}

async function getAuthUser(
  fetchImpl,
  config,
  userId,
  { allowMissing = false } = {},
) {
  const response = await fetchImpl(
    `${config.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
    {
      headers: serviceHeaders(config.serviceKey),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    },
  ).catch(() => null);
  if (!response) {
    throw new AccountDeletionProcessorError("auth_user_lookup_failed");
  }
  if (allowMissing && response.status === 404) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || typeof payload !== "object") {
    throw new AccountDeletionProcessorError("auth_user_lookup_failed");
  }
  return payload.user ?? payload;
}
async function getOwnedWorkspaces(fetchImpl, config, userId) {
  return restSelect(
    fetchImpl,
    config,
    "workspaces",
    new URLSearchParams({
      select:
        "id,owner_user_id,billing_status,stripe_subscription_id,subscription_effective_end_at",
      owner_user_id: `eq.${userId}`,
    }).toString(),
    "workspace_lookup_failed",
  );
}

async function countOtherWorkspaceMembers(
  fetchImpl,
  config,
  workspaceId,
  userId,
) {
  const rows = await restSelect(
    fetchImpl,
    config,
    "workspace_members",
    new URLSearchParams({
      select: "id",
      workspace_id: `eq.${workspaceId}`,
      user_id: `neq.${userId}`,
    }).toString(),
    "workspace_member_lookup_failed",
  );
  return rows.length;
}

async function validateHistoricalRequestWorkspace(
  fetchImpl,
  config,
  request,
  ownedWorkspaces,
) {
  if (!request.workspace_id) {
    if (ownedWorkspaces.length === 0) return;
    throw new AccountDeletionProcessorError("request_workspace_mismatch");
  }
  if (ownedWorkspaces.some((workspace) => workspace.id === request.workspace_id)) {
    return;
  }

  // workspace_id records where the request was created. After the intended
  // ownership transfer the requester is no longer its owner, but must still
  // be associated with that exact Workspace. This prevents a forged request
  // from being used to inspect or delete another tenant's Workspace.
  const memberships = await restSelect(
    fetchImpl,
    config,
    "workspace_members",
    new URLSearchParams({
      select: "id,workspace_id,user_id",
      workspace_id: `eq.${request.workspace_id}`,
      user_id: `eq.${request.user_id}`,
      limit: "2",
    }).toString(),
    "request_workspace_lookup_failed",
  );
  if (
    memberships.length !== 1 ||
    memberships[0]?.workspace_id !== request.workspace_id ||
    memberships[0]?.user_id !== request.user_id
  ) {
    throw new AccountDeletionProcessorError("request_workspace_mismatch");
  }
}

export function workspaceSubscriptionRequiresResolution(workspace, now = new Date()) {
  if (!workspace?.stripe_subscription_id) return false;
  if (workspace.subscription_effective_end_at) {
    const effectiveEnd = new Date(workspace.subscription_effective_end_at);
    if (!Number.isNaN(effectiveEnd.getTime())) {
      return effectiveEnd.getTime() > now.getTime();
    }
  }
  const status = String(workspace.billing_status ?? "").toLowerCase();
  return !["cancelled", "canceled", "ended", "expired", "demo_free"].includes(
    status,
  );
}

export async function evaluateAccountDeletionEligibility({
  request,
  authUser,
  workspaces,
  fetchImpl,
  config,
  now = new Date(),
}) {
  if (!request?.user_id || !authUser?.id || authUser.id !== request.user_id) {
    throw new AccountDeletionProcessorError("request_identity_mismatch");
  }
  const normalizedRequestEmail = String(request.notification_email ?? "")
    .trim()
    .toLowerCase();
  const normalizedAuthEmail = String(authUser.email ?? "").trim().toLowerCase();
  if (
    !normalizedRequestEmail ||
    !normalizedAuthEmail ||
    normalizedRequestEmail !== normalizedAuthEmail
  ) {
    throw new AccountDeletionProcessorError("request_email_mismatch");
  }
  await validateHistoricalRequestWorkspace(
    fetchImpl,
    config,
    request,
    workspaces,
  );

  let otherMemberCount = 0;
  let requiresSubscriptionResolution = false;
  for (const workspace of workspaces) {
    otherMemberCount += await countOtherWorkspaceMembers(
      fetchImpl,
      config,
      workspace.id,
      request.user_id,
    );
    requiresSubscriptionResolution ||= workspaceSubscriptionRequiresResolution(
      workspace,
      now,
    );
  }

  return {
    ownedWorkspaceCount: workspaces.length,
    otherMemberCount,
    requiresOwnershipTransfer: otherMemberCount > 0,
    requiresSubscriptionResolution,
    eligible: otherMemberCount === 0 && !requiresSubscriptionResolution,
  };
}

async function deleteAuthUser(fetchImpl, config, userId) {
  const response = await fetchImpl(
    `${config.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
    {
      method: "DELETE",
      headers: serviceHeaders(config.serviceKey),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    },
  ).catch(() => null);
  if (!response?.ok) {
    throw new AccountDeletionProcessorError("auth_user_delete_failed");
  }
}

const WORKSPACE_DELETION_TABLES = [
  "contacts",
  "memories",
  "followups",
  "conversations",
  "conversation_messages",
  "conversation_summaries",
  "contact_ai_profiles",
  "fan_analysis_reports",
  "communication_analysis_reports",
  "contact_reply_targets",
  "workspace_voice_profiles",
  "social_connections",
  "content_sources",
  "content_metric_snapshots",
  "creators",
  "creator_voice_profiles",
  "creator_sales_playbooks",
  "creator_commercial_events",
  "workspace_chat_admin_capabilities",
  "chat_characters",
  "chat_character_media",
  "chat_character_media_policies",
  "chat_character_media_folders",
  "chat_character_fans",
  "chat_character_current_facts",
  "chat_character_conversations",
  "chat_character_messages",
  "whatsapp_cloud_send_requests",
  "whatsapp_cloud_webhook_receipts",
  "meta_reply_send_requests",
];

const OPTIONAL_WORKSPACE_DELETION_TABLES = new Set([
  "communication_analysis_reports",
  "content_metric_snapshots",
  "creators",
  "creator_voice_profiles",
  "creator_sales_playbooks",
  "creator_commercial_events",
  "workspace_chat_admin_capabilities",
  "chat_characters",
  "chat_character_media",
  "chat_character_media_policies",
  "chat_character_media_folders",
  "chat_character_fans",
  "chat_character_current_facts",
  "chat_character_conversations",
  "chat_character_messages",
  "whatsapp_cloud_send_requests",
  "whatsapp_cloud_webhook_receipts",
  "meta_reply_send_requests",
]);

// Closed to service_role by its migration, which also rejects a column grant,
// so its rows cannot be read over REST. They cannot outlive their Workspace:
// workspace_id is NOT NULL with ON DELETE CASCADE, and verifyWorkspaceDataDeleted
// first proves that the Workspace row itself is gone.
const CASCADE_PROVEN_WORKSPACE_DELETION_TABLES = new Set([
  "whatsapp_cloud_webhook_receipts",
]);

function deniedCascadeProvenTable(table, response, payload) {
  return (
    CASCADE_PROVEN_WORKSPACE_DELETION_TABLES.has(table) &&
    response.status === 403 &&
    payload?.code === "42501" &&
    String(payload.message ?? "") === `permission denied for table ${table}`
  );
}

// Same value as in src/lib/dataDisclosureMetaExport.ts, which the installed host
// processor cannot import. Production has no content_sources table yet; set both
// to "installed" in the release that installs it.
export const CONTENT_SOURCES_PRODUCTION_SCHEMA_STATE = "preinstall";

// Only this exact "table is not installed" answer counts, and only in Production.
function missingPreinstallContentSources(table, response, payload, environment) {
  if (
    table !== "content_sources" ||
    CONTENT_SOURCES_PRODUCTION_SCHEMA_STATE !== "preinstall" ||
    String(environment.FANMIND_RUNTIME_ENVIRONMENT ?? "").trim().toLowerCase() !== "production" ||
    response.status !== 404
  ) {
    return false;
  }
  const message = String(payload?.message ?? "");
  if (payload?.code === "PGRST205") {
    return message === `Could not find the table 'public.${table}' in the schema cache`;
  }
  return (
    payload?.code === "42P01" &&
    (message === `relation "public.${table}" does not exist` ||
      message === `relation "${table}" does not exist`)
  );
}

async function verifyWorkspaceDataDeleted(fetchImpl, config, workspaceIds, environment) {
  for (const workspaceId of workspaceIds) {
    const remainingWorkspace = await restSelect(
      fetchImpl,
      config,
      "workspaces",
      new URLSearchParams({
        select: "id",
        id: `eq.${workspaceId}`,
        limit: "1",
      }).toString(),
      "deletion_verification_failed",
    );
    if (remainingWorkspace.length > 0) {
      throw new AccountDeletionProcessorError("deletion_verification_failed");
    }
    for (const table of WORKSPACE_DELETION_TABLES) {
      const { response, payload } = await requestJson(
        fetchImpl,
        `${config.supabaseUrl}/rest/v1/${table}?${new URLSearchParams({
          select: "workspace_id",
          workspace_id: `eq.${workspaceId}`,
          limit: "1",
        })}`,
        { headers: serviceHeaders(config.serviceKey) },
        "deletion_verification_failed",
      );
      if (!response.ok) {
        const errorText = JSON.stringify(payload ?? "").toLowerCase();
        const missingSchema =
          response.status === 404 ||
          errorText.includes("schema cache") ||
          errorText.includes("does not exist") ||
          errorText.includes("could not find");
        if (OPTIONAL_WORKSPACE_DELETION_TABLES.has(table) && missingSchema) continue;
        if (deniedCascadeProvenTable(table, response, payload)) continue;
        if (missingPreinstallContentSources(table, response, payload, environment)) continue;
        throw new AccountDeletionProcessorError("deletion_verification_failed");
      }
      if (!Array.isArray(payload) || payload.length > 0) {
        throw new AccountDeletionProcessorError("deletion_verification_failed");
      }
    }
  }
}

// A send log row outlives its author when the Workspace changed owner.
async function verifyAuthorReferencesCleared(fetchImpl, config, userId) {
  for (const table of ["whatsapp_cloud_send_requests", "meta_reply_send_requests"]) {
    const { response, payload } = await requestJson(
      fetchImpl,
      `${config.supabaseUrl}/rest/v1/${table}?${new URLSearchParams({
        select: "id",
        created_by: `eq.${userId}`,
        limit: "1",
      })}`,
      { headers: serviceHeaders(config.serviceKey) },
      "deletion_verification_failed",
    );
    const tableMissing =
      response.status === 404 && ["PGRST205", "42P01"].includes(payload?.code);
    if (tableMissing) continue;
    if (!response.ok || !Array.isArray(payload) || payload.length > 0) {
      throw new AccountDeletionProcessorError("deletion_verification_failed");
    }
  }
}

async function verifyDeletion(
  fetchImpl,
  config,
  userId,
  workspaceIds = [],
  environment = {},
  { checkImages = true } = {},
) {
  const checks = await Promise.all([
    restSelect(
      fetchImpl,
      config,
      "profiles",
      new URLSearchParams({ select: "id", id: `eq.${userId}` }).toString(),
      "deletion_verification_failed",
    ),
    restSelect(
      fetchImpl,
      config,
      "workspace_members",
      new URLSearchParams({ select: "id", user_id: `eq.${userId}` }).toString(),
      "deletion_verification_failed",
    ),
    restSelect(
      fetchImpl,
      config,
      "workspaces",
      new URLSearchParams({
        select: "id",
        owner_user_id: `eq.${userId}`,
      }).toString(),
      "deletion_verification_failed",
    ),
  ]);
  if (checks.some((rows) => rows.length > 0)) {
    throw new AccountDeletionProcessorError("deletion_verification_failed");
  }
  await verifyWorkspaceDataDeleted(fetchImpl, config, workspaceIds, environment);
  await verifyAuthorReferencesCleared(fetchImpl, config, userId);
  if (
    checkImages &&
    (await withImageErrorCode(listOwnedCharacterImages({ fetchImpl, config, workspaceIds }))).length > 0
  ) {
    throw new AccountDeletionProcessorError("deletion_verification_failed");
  }

  const learningVerification = await verifyConfirmedChatLearningAccountDeletion({
    fetchImpl,
    tableUrl: `${config.supabaseUrl}/rest/v1/creator_confirmed_chat_learning`,
    headers: serviceHeaders(config.serviceKey),
    workspaceIds,
    userId,
    schemaState: getConfirmedChatLearningSchemaState(environment),
  });
  if (!learningVerification.ok) {
    throw new AccountDeletionProcessorError("deletion_verification_failed");
  }
}

async function sendCompletionEmail(fetchImpl, env, email, requestId) {
  const apiKey = String(env.RESEND_API_KEY ?? "").trim();
  if (!apiKey) return { sent: false, errorCode: "mail_provider_not_configured" };
  const from =
    String(env.FANMIND_NOTIFICATION_FROM ?? "").trim() ||
    "FanMind <noreply@fanmind.ch>";
  const response = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      // The provider rejects a reused key with a different payload, so the
      // body below must stay free of timestamps and other varying values.
      "Idempotency-Key": `account-deletion-completion/${requestId}`,
    },
    body: JSON.stringify({
      from,
      to: email,
      subject: "FanMind Account wurde gelöscht",
      text: [
        "Die vollständige Löschung deines FanMind-Accounts wurde abgeschlossen.",
        "",
        `Referenz: ${requestId}`,
        "Der Login ist nicht mehr aktiv. Nicht gesetzlich aufzubewahrende Kontodaten wurden aus dem aktiven FanMind-System entfernt.",
        "Rechnungsnachweise und Sicherungskopien können gesetzlichen beziehungsweise technischen Aufbewahrungsfristen unterliegen.",
        "",
        "FanMind",
      ].join("\n"),
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  return response?.ok
    ? { sent: true, errorCode: null }
    : { sent: false, errorCode: "mail_delivery_failed" };
}

function userReferenceHash(userId, secret) {
  return createHmac("sha256", secret).update(userId).digest("hex");
}

async function updateBlockedState(fetchImpl, config, request, eligibility) {
  const status = eligibility.eligible ? "pending" : "blocked";
  return restPatch(
    fetchImpl,
    config,
    "account_deletion_requests",
    new URLSearchParams({
      id: `eq.${request.id}`,
      user_id: `eq.${request.user_id}`,
      status: "in.(pending,blocked)",
      select: "id,status",
    }).toString(),
    {
      status,
      requires_ownership_transfer: eligibility.requiresOwnershipTransfer,
      requires_subscription_resolution:
        eligibility.requiresSubscriptionResolution,
      last_error_code: null,
    },
    "request_update_failed",
  );
}

function enforceExecutionGates(env, requestId, confirmation) {
  if (env.FANMIND_ACCOUNT_DELETION_EXECUTION_ENABLED !== "true") {
    throw new AccountDeletionProcessorError("execution_gate_disabled");
  }
  if (confirmation !== requestId) {
    throw new AccountDeletionProcessorError("execution_confirmation_invalid");
  }
  return requireValue(env, "FANMIND_ACCOUNT_DELETION_HASH_SECRET", 32);
}

async function markCompletionNotificationSent(
  fetchImpl,
  config,
  request,
  sentAt,
) {
  await restPatch(
    fetchImpl,
    config,
    "account_deletion_requests",
    new URLSearchParams({
      id: `eq.${request.id}`,
      status: "eq.processing",
      select: "id,status,completion_notification_sent_at",
    }).toString(),
    {
      completion_notification_sent_at: sentAt,
      last_error_code: null,
    },
    "completion_notification_record_failed",
  );
}

async function finalizeDeletedAccount({
  fetchImpl,
  env,
  config,
  request,
  userId,
  hashSecret,
  workspaceIds,
  log,
}) {
  await verifyDeletion(fetchImpl, config, userId, workspaceIds, env);
  const notificationEmail = String(request.notification_email ?? "")
    .trim()
    .toLowerCase();
  if (!notificationEmail) {
    throw new AccountDeletionProcessorError("completion_email_missing");
  }

  let completion = request.completion_notification_sent_at
    ? { sent: true, errorCode: null }
    : await sendCompletionEmail(
        fetchImpl,
        env,
        notificationEmail,
        request.id,
      );
  let notificationSentAt = request.completion_notification_sent_at || null;
  if (completion.sent && !notificationSentAt) {
    notificationSentAt = new Date().toISOString();
    await markCompletionNotificationSent(
      fetchImpl,
      config,
      request,
      notificationSentAt,
    );
  }

  const completedAt = new Date().toISOString();
  const finalStatus = completion.sent
    ? "completed"
    : "completed_notification_pending";
  await restPatch(
    fetchImpl,
    config,
    "account_deletion_requests",
    new URLSearchParams({
      id: `eq.${request.id}`,
      status: "eq.processing",
      select: "id,status",
    }).toString(),
    {
      user_id: null,
      workspace_id: null,
      owned_workspace_ids: null,
      user_reference_hash: userReferenceHash(userId, hashSecret),
      status: finalStatus,
      completed_at: completedAt,
      completion_notification_sent_at: notificationSentAt,
      notification_email: completion.sent ? null : notificationEmail,
      requires_ownership_transfer: false,
      requires_subscription_resolution: false,
      last_error_code: completion.errorCode,
    },
    "completion_record_failed",
  );

  log(`ACCOUNT_DELETION_COMPLETION_NOTIFICATION_SENT=${completion.sent}`);
  log(`ACCOUNT_DELETION_RESULT=${finalStatus}`);
  return finalStatus;
}

async function patchPendingNotification(fetchImpl, config, requestId, body) {
  return restPatch(
    fetchImpl,
    config,
    "account_deletion_requests",
    new URLSearchParams({
      id: `eq.${requestId}`,
      status: `eq.${NOTIFICATION_PENDING_STATUS}`,
      user_id: "is.null",
      select: "id,status",
    }).toString(),
    body,
    "notification_record_failed",
  );
}

// Works only on a request whose account deletion is already finished. It never
// reads or deletes Auth, Workspace or media data; it only settles the
// remaining completion mail and removes the stored address.
export async function resolvePendingCompletionNotification({
  env,
  requestId,
  action,
  execute = false,
  confirmation = null,
  fetchImpl = fetch,
  log = console.log,
}) {
  if (!REQUEST_ID_PATTERN.test(requestId)) {
    throw new AccountDeletionProcessorError("request_id_invalid");
  }
  if (!NOTIFICATION_ACTIONS.has(action)) {
    throw new AccountDeletionProcessorError("notification_action_invalid");
  }
  const config = {
    supabaseUrl: normalizeSupabaseUrl(
      requireValue(env, "NEXT_PUBLIC_SUPABASE_URL", 12),
    ),
    serviceKey: requireValue(env, "SUPABASE_SERVICE_ROLE_KEY", 20),
  };
  const request = await getDeletionRequest(fetchImpl, config, requestId);
  if (
    request.status !== NOTIFICATION_PENDING_STATUS ||
    request.user_id ||
    !request.user_reference_hash ||
    !request.completed_at
  ) {
    throw new AccountDeletionProcessorError("notification_not_pending");
  }

  log(`ACCOUNT_DELETION_MODE=${execute ? "execute" : "dry_run"}`);
  log(`ACCOUNT_DELETION_REQUEST_STATUS=${request.status}`);
  log(`ACCOUNT_DELETION_NOTIFICATION_ACTION=${action}`);
  if (!execute) {
    log("ACCOUNT_DELETION_RESULT=dry_run_notification_ready");
    return { executed: false, finalStatus: request.status };
  }
  enforceExecutionGates(env, requestId, confirmation);

  let sentAt = request.completion_notification_sent_at || null;
  let errorCode = null;
  if (action === "close") {
    if (!sentAt) errorCode = "completion_notification_abandoned";
  } else if (!sentAt) {
    const email = String(request.notification_email ?? "").trim().toLowerCase();
    if (!email) {
      throw new AccountDeletionProcessorError("completion_email_missing");
    }
    const completion = await sendCompletionEmail(
      fetchImpl,
      env,
      email,
      request.id,
    );
    if (!completion.sent) {
      await patchPendingNotification(fetchImpl, config, request.id, {
        last_error_code: completion.errorCode,
      });
      log("ACCOUNT_DELETION_COMPLETION_NOTIFICATION_SENT=false");
      log(`ACCOUNT_DELETION_RESULT=${NOTIFICATION_PENDING_STATUS}`);
      return { executed: true, finalStatus: NOTIFICATION_PENDING_STATUS };
    }
    sentAt = new Date().toISOString();
  }

  // Address removal and completion are one write, so no completed request can
  // keep the address.
  await patchPendingNotification(fetchImpl, config, request.id, {
    status: "completed",
    notification_email: null,
    completion_notification_sent_at: sentAt,
    last_error_code: errorCode,
  });
  log(`ACCOUNT_DELETION_COMPLETION_NOTIFICATION_SENT=${Boolean(sentAt)}`);
  log("ACCOUNT_DELETION_RESULT=completed");
  return { executed: true, finalStatus: "completed" };
}

export async function processAccountDeletion({
  env,
  requestId,
  execute = false,
  confirmation = null,
  resume = false,
  fetchImpl = fetch,
  log = console.log,
  now = new Date(),
}) {
  if (!REQUEST_ID_PATTERN.test(requestId)) {
    throw new AccountDeletionProcessorError("request_id_invalid");
  }
  const supabaseUrl = normalizeSupabaseUrl(
    requireValue(env, "NEXT_PUBLIC_SUPABASE_URL", 12),
  );
  const serviceKey = requireValue(env, "SUPABASE_SERVICE_ROLE_KEY", 20);
  const config = { supabaseUrl, serviceKey };
  const request = await getDeletionRequest(fetchImpl, config, requestId);
  if (!PROCESSABLE_STATUSES.has(request.status)) {
    throw new AccountDeletionProcessorError("request_not_processable");
  }
  if (!request.user_id) {
    throw new AccountDeletionProcessorError("request_identity_missing");
  }

  const resuming = request.status === "processing";
  if (resuming && execute && !resume) {
    throw new AccountDeletionProcessorError("request_resume_required");
  }

  const authUser = await getAuthUser(fetchImpl, config, request.user_id, {
    allowMissing: resuming,
  });
  log(`ACCOUNT_DELETION_MODE=${execute ? "execute" : "dry_run"}`);
  log(`ACCOUNT_DELETION_REQUEST_STATUS=${request.status}`);
  log(`ACCOUNT_DELETION_RESUME=${resuming}`);

  if (!authUser) {
    log("ACCOUNT_DELETION_RECOVERY_STATE=auth_user_already_absent");
    const resumeWorkspaceIds = await recoverWorkspaceIdsForResume(
      fetchImpl,
      config,
      request,
    );
    if (!execute) {
      await verifyDeletion(
        fetchImpl,
        config,
        request.user_id,
        resumeWorkspaceIds,
        env,
        { checkImages: false },
      );
      const pendingImages = await withImageErrorCode(listOwnedCharacterImages({
        fetchImpl,
        config,
        workspaceIds: resumeWorkspaceIds,
      }));
      log(`ACCOUNT_DELETION_CHARACTER_IMAGE_COUNT=${pendingImages.length}`);
      log("ACCOUNT_DELETION_RESULT=dry_run_resume_ready");
      return {
        executed: false,
        resumeRequired: true,
        eligibility: null,
      };
    }
    const hashSecret = enforceExecutionGates(env, requestId, confirmation);
    // Images may have survived an earlier run. Only for Workspaces that are gone.
    const goneWorkspaceIds = [];
    for (const workspaceId of resumeWorkspaceIds) {
      const rows = await restSelect(
        fetchImpl,
        config,
        "workspaces",
        new URLSearchParams({ select: "id", id: `eq.${workspaceId}`, limit: "1" }).toString(),
        "deletion_verification_failed",
      );
      if (rows.length === 0) goneWorkspaceIds.push(workspaceId);
    }
    const resumedImages = await withImageErrorCode(deleteOwnedCharacterImages({
      fetchImpl,
      config,
      workspaceIds: goneWorkspaceIds,
    }));
    log(`ACCOUNT_DELETION_CHARACTER_IMAGES_REMOVED=${resumedImages}`);
    const finalStatus = await finalizeDeletedAccount({
      fetchImpl,
      env,
      config,
      request,
      userId: request.user_id,
      hashSecret,
      workspaceIds: resumeWorkspaceIds,
      log,
    });
    return { executed: true, resumed: true, eligibility: null, finalStatus };
  }

  const workspaces = await getOwnedWorkspaces(
    fetchImpl,
    config,
    request.user_id,
  );
  const eligibility = await evaluateAccountDeletionEligibility({
    request,
    authUser,
    workspaces,
    fetchImpl,
    config,
    now,
  });

  log(`ACCOUNT_DELETION_OWNED_WORKSPACE_COUNT=${eligibility.ownedWorkspaceCount}`);
  log(`ACCOUNT_DELETION_OTHER_MEMBER_COUNT=${eligibility.otherMemberCount}`);
  log(
    `ACCOUNT_DELETION_SUBSCRIPTION_BLOCKED=${eligibility.requiresSubscriptionResolution}`,
  );
  log(`ACCOUNT_DELETION_ELIGIBLE=${eligibility.eligible}`);

  const ownedIds = workspaces.map((workspace) => workspace.id);
  if (!execute) {
    log("ACCOUNT_DELETION_RESULT=dry_run_success");
    let dependencies = "clear";
    try {
      await assertNoBlockingDependencies(fetchImpl, config, request.user_id, ownedIds);
    } catch (error) {
      if (!(error instanceof AccountDeletionProcessorError)) throw error;
      dependencies =
        error.code === "database_dependency_release_required"
          ? "release_required"
          : "check_failed";
    }
    log(`ACCOUNT_DELETION_DATABASE_DEPENDENCIES=${dependencies}`);
    log(`ACCOUNT_DELETION_FOREIGN_WORKSPACE_AFFECTED_COUNT=${await countAffectedForeignWorkspaces(fetchImpl, config, request.user_id, ownedIds)}`);
    const images = await withImageErrorCode(
      listOwnedCharacterImages({ fetchImpl, config, workspaceIds: ownedIds }),
    );
    log(`ACCOUNT_DELETION_CHARACTER_IMAGE_COUNT=${images.length}`);
    return { executed: false, resumeRequired: resuming, eligibility, dependencies };
  }

  const hashSecret = enforceExecutionGates(env, requestId, confirmation);
  if (!eligibility.eligible) {
    if (!resuming) {
      await updateBlockedState(fetchImpl, config, request, eligibility);
    }
    throw new AccountDeletionProcessorError("request_blocked");
  }

  await assertNoBlockingDependencies(fetchImpl, config, request.user_id, ownedIds);
  log(`ACCOUNT_DELETION_FOREIGN_WORKSPACE_AFFECTED_COUNT=${await countAffectedForeignWorkspaces(fetchImpl, config, request.user_id, ownedIds)}`);

  const processingRequest = await persistOwnedWorkspaceInventory(
    fetchImpl,
    config,
    request,
  );
  const workspaceIds = processingRequest.owned_workspace_ids;
  log(`ACCOUNT_DELETION_ATOMIC_WORKSPACE_COUNT=${workspaceIds.length}`);

  await deleteOwnedChatAdminMedia({fetchImpl,config,workspaceIds});
  const removedImages = await withImageErrorCode(deleteOwnedCharacterImages({fetchImpl,config,workspaceIds}));
  log(`ACCOUNT_DELETION_CHARACTER_IMAGES_REMOVED=${removedImages}`);
  await deleteAuthUser(fetchImpl, config, request.user_id);
  const finalStatus = await finalizeDeletedAccount({
    fetchImpl,
    env,
    config,
    request: { ...request, ...processingRequest, status: "processing" },
    userId: request.user_id,
    hashSecret,
    workspaceIds,
    log,
  });
  return { executed: true, resumed: resuming, eligibility, finalStatus };
}

async function main() {
  assertValidArguments(process.argv.slice(2));
  const envFile =
    parseArgument("--env-file") ||
    process.env.FANMIND_ENV_FILE ||
    DEFAULT_ENV_FILE;
  const requestId = parseArgument("--request-id") || "";
  const execute = hasFlag("--execute");
  const resume = hasFlag("--resume");
  const confirmation = parseArgument("--confirm");
  const retryNotification = hasFlag("--retry-notification");
  const closeWithoutNotification = hasFlag("--close-without-notification");
  if (
    [retryNotification, closeWithoutNotification, resume].filter(Boolean)
      .length > 1
  ) {
    throw new AccountDeletionProcessorError("arguments_conflict");
  }
  const env = parseEnvText(await readFile(envFile, "utf8"));
  if (retryNotification || closeWithoutNotification) {
    const result = await resolvePendingCompletionNotification({
      env,
      requestId,
      action: retryNotification ? "retry" : "close",
      execute,
      confirmation,
    });
    if (result.executed && result.finalStatus === NOTIFICATION_PENDING_STATUS) {
      process.exitCode = 1;
    }
    return;
  }
  await processAccountDeletion({
    env,
    requestId,
    execute,
    confirmation,
    resume,
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    const code =
      error instanceof AccountDeletionProcessorError
        ? error.code
        : "account_deletion_processor_failed";
    console.error(`ACCOUNT_DELETION_FATAL=${code}`);
    process.exit(1);
  });
}

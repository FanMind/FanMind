import { instagramUnifiedEnabled, UNIFIED_APP, UNIFIED_SCOPES, UNIFIED_FIELDS, validateUnifiedDiagnostics, selectUnifiedAccount, readUnifiedCredential } from "@/lib/instagramUnifiedPolicy.mjs";
import {
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { META_GRAPH_API_VERSION } from "@/lib/metaIntegrationPolicy.mjs";
import { instagramCommentTarget, normalizeInstagramPostPermalink } from "@/lib/instagramCommentTarget.mjs";
import {
  resolveInstagramGraphPagingCursor,
  validateInstagramGraphPagingUrl,
} from "@/lib/instagramGraphPagingPolicy.mjs";
import {
  createMetaConversationSyncAbortSignal,
  normalizeMetaPagingCursor,
} from "@/lib/metaConversationPaginationPolicy.mjs";
import {
  INSTAGRAM_COMMENTS_OAUTH_SCOPES,
  INSTAGRAM_INSIGHTS_OAUTH_SCOPES,
  INSTAGRAM_MESSAGES_OAUTH_SCOPES,
} from "@/lib/instagramScopes";
import {
  readMetaRetryHints,
  sanitizeMetaProviderError,
} from "@/lib/metaProviderErrorPolicy.mjs";
import {
  isUsableMetaAppId,
  isUsableMetaAppSecret,
  normalizeMetaCallbackUrl,
  normalizeMetaRuntimeValue,
} from "@/lib/metaRuntimeConfigPolicy.mjs";

const STATE_MAX_AGE_SECONDS = 10 * 60;
const INSTAGRAM_MESSAGE_DETAIL_LIMIT = 20;

export type InstagramConnectionType =
  | "instagram_messages"
  | "instagram_comments"
  | "instagram_insights";

export type InstagramOAuthState = {
  workspaceId: string;
  userId: string;
  connectionType: InstagramConnectionType;
  nonce: string;
  issuedAt: number;
};

export type InstagramToken = {
  accessToken: string;
  userId: string;
  expiresIn: number | null;
  businessId?: string;
  configId?: string;
  scopes?: string[];
};

export type InstagramProfile = {
  userId: string;
  username: string;
  name: string | null;
  profilePictureUrl: string | null;
};

export type InstagramConversation = {
  id: string;
  updatedTime: string | null;
};

export type InstagramConversationPage = {
  conversations: InstagramConversation[];
  nextAfter: string | null;
};

export type InstagramConversationMessage = {
  id: string;
  createdTime: string | null;
  message: string | null;
  from: { id: string; username: string | null } | null;
  to: Array<{ id: string; username: string | null }>;
  unsupported: boolean;
};

export function getInstagramOAuthScopes(
  connectionType: InstagramConnectionType,
): readonly string[] {
  if (instagramUnifiedEnabled(process.env)) {
    if (connectionType === "instagram_insights") throw new Error("instagram_insights_not_authorized");
    return UNIFIED_SCOPES;
  }
  if (connectionType === "instagram_comments")
    return INSTAGRAM_COMMENTS_OAUTH_SCOPES;
  if (connectionType === "instagram_insights")
    return INSTAGRAM_INSIGHTS_OAUTH_SCOPES;
  return INSTAGRAM_MESSAGES_OAUTH_SCOPES;
}

export function getInstagramOAuthUrl(
  state: string,
  scopes: readonly string[],
): string {
  if (instagramUnifiedEnabled(process.env)) {
    const url = new URL("https://www.facebook.com/dialog/oauth");
    url.searchParams.set("client_id", UNIFIED_APP);
    url.searchParams.set("config_id", process.env.INSTAGRAM_UNIFIED_CONFIG_ID!);
    url.searchParams.set("override_default_response_type", "true");
    url.searchParams.set("redirect_uri", requireInstagramRedirectUri());
    url.searchParams.set("response_type", "code");
    url.searchParams.set("prompt", "login");
    url.searchParams.set("state", state);
    return url.toString();
  }
  const url = new URL("https://www.instagram.com/oauth/authorize");
  url.searchParams.set("client_id", requireInstagramAppId());
  url.searchParams.set("redirect_uri", requireInstagramRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scopes.join(","));
  url.searchParams.set("state", state);
  url.searchParams.set("enable_fb_login", "0");
  url.searchParams.set("force_authentication", "1");
  return url.toString();
}

export function createInstagramOAuthState(
  input: Omit<InstagramOAuthState, "nonce" | "issuedAt">,
): string {
  const payload: InstagramOAuthState = {
    ...input,
    nonce: randomBytes(16).toString("hex"),
    issuedAt: Math.floor(Date.now() / 1000),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return `${encoded}.${signState(encoded)}`;
}

export function verifyInstagramOAuthState(
  state: string | null,
): InstagramOAuthState | null {
  if (!state) return null;
  const [encoded, signature] = state.split(".");
  if (!encoded || !signature || !safeEqual(signature, signState(encoded)))
    return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as Partial<InstagramOAuthState>;
    const now = Math.floor(Date.now() / 1000);
    if (
      !validIdentifier(payload.workspaceId) ||
      !validIdentifier(payload.userId) ||
      !isInstagramConnectionType(payload.connectionType) ||
      typeof payload.nonce !== "string" ||
      !/^[a-f0-9]{32}$/u.test(payload.nonce) ||
      !Number.isSafeInteger(payload.issuedAt) ||
      !payload.issuedAt ||
      payload.issuedAt > now + 30 ||
      now - payload.issuedAt > STATE_MAX_AGE_SECONDS
    ) {
      return null;
    }
    return payload as InstagramOAuthState;
  } catch {
    return null;
  }
}

export async function exchangeInstagramCode(
  code: string,
): Promise<InstagramToken> {
  if (instagramUnifiedEnabled(process.env)) return exchangeUnifiedInstagramCode(code);
  const body = new URLSearchParams();
  body.set("client_id", requireInstagramAppId());
  body.set("client_secret", requireInstagramAppSecret());
  body.set("grant_type", "authorization_code");
  body.set("redirect_uri", requireInstagramRedirectUri());
  body.set("code", code);

  const response = await fetch(
    "https://api.instagram.com/oauth/access_token",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
    },
  );
  const raw = (await response.json().catch(() => null)) as {
    data?: Array<{ access_token?: string; user_id?: string | number }>;
    access_token?: string;
    user_id?: string | number;
    error_message?: string;
    error?: { message?: string; code?: number; type?: string };
  } | null;
  // Meta documents { data: [ {...} ] }; the flat form is accepted as well.
  const payload = Array.isArray(raw?.data) ? { ...raw, ...raw.data[0] } : raw;
  const userId = stringValue(payload?.user_id);
  if (!response.ok || !payload?.access_token || !userId) {
    logInstagramApiError("Instagram OAuth code exchange failed", payload);
    throw new Error("Instagram OAuth-Code konnte nicht getauscht werden.");
  }
  return {
    accessToken: payload.access_token,
    userId,
    expiresIn: null,
  };
}

export async function exchangeInstagramLongLivedToken(
  shortLivedToken: InstagramToken,
): Promise<InstagramToken> {
  if (instagramUnifiedEnabled(process.env)) {
    if (!shortLivedToken.businessId || shortLivedToken.configId !== process.env.INSTAGRAM_UNIFIED_CONFIG_ID) throw new Error("instagram_unified_token_binding");
    return shortLivedToken;
  }
  const url = new URL("https://graph.instagram.com/access_token");
  url.searchParams.set("grant_type", "ig_exchange_token");
  url.searchParams.set("client_secret", requireInstagramAppSecret());
  url.searchParams.set("access_token", shortLivedToken.accessToken);

  const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
  const payload = (await response.json().catch(() => null)) as {
    access_token?: string;
    token_type?: string;
    expires_in?: number;
    error?: { message?: string; code?: number; type?: string };
  } | null;
  if (!response.ok || !payload?.access_token) {
    logInstagramApiError("Instagram long-lived token exchange failed", payload);
    throw new Error("Instagram-Langzeittoken konnte nicht erstellt werden.");
  }
  return {
    accessToken: payload.access_token,
    userId: shortLivedToken.userId,
    expiresIn: Number.isFinite(payload.expires_in)
      ? Math.max(0, Math.trunc(payload.expires_in!))
      : null,
  };
}

/** Renews a long-lived token that is at least 24 hours old and not expired. */
export async function refreshInstagramLongLivedToken(
  accessToken: string,
): Promise<{ accessToken: string; expiresIn: number }> {
  const url = new URL("https://graph.instagram.com/refresh_access_token");
  url.searchParams.set("grant_type", "ig_refresh_token");
  url.searchParams.set("access_token", accessToken);

  const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
  const payload = (await response.json().catch(() => null)) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string; code?: number; type?: string };
  } | null;
  const expiresIn = Math.trunc(Number(payload?.expires_in));
  if (!response.ok || !payload?.access_token || !(expiresIn > 0)) {
    logInstagramApiError("Instagram token refresh failed", payload);
    throw new Error("Instagram-Zugriff konnte nicht verlängert werden.");
  }
  return { accessToken: payload.access_token, expiresIn };
}

export async function fetchInstagramProfile(
  token: InstagramToken,
): Promise<InstagramProfile> {
  const unified = instagramUnifiedEnabled(process.env);
  const url = new URL(`https://${unified ? "graph.facebook.com" : "graph.instagram.com"}/${instagramGraphVersion()}/${unified ? encodeURIComponent(token.userId) : "me"}`);
  url.searchParams.set("fields", unified ? "id,username,name,profile_picture_url" : "user_id,username,name,profile_picture_url");
  url.searchParams.set("access_token", token.accessToken);

  const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
  type ProfileFields = {
    id?: string | number;
    user_id?: string | number;
    username?: string;
    name?: string;
    profile_picture_url?: string;
  };
  const raw = (await response.json().catch(() => null)) as (ProfileFields & {
    data?: ProfileFields[];
    error?: { message?: string; code?: number; type?: string };
  }) | null;
  // Meta documents /me as { data: [ {...} ] }; the flat form is accepted as well.
  const payload = Array.isArray(raw?.data) ? { ...raw, ...raw.data[0] } : raw;
  // Outside Unified only user_id is the professional account ID that webhooks
  // carry. `id` is app-scoped and must never be stored in its place.
  const userId = stringValue(payload?.user_id) ?? (unified ? stringValue(payload?.id) : null);
  const username = stringValue(payload?.username);
  // Instagram Login: the code exchange returns an app-scoped user ID, while
  // /me.user_id is the professional account ID used by webhooks. Both belong to
  // the same token, so only Unified (assigned account ID) may compare them.
  if (!response.ok || !userId || !username || (unified && (userId !== token.userId || username !== "fanmind.crm"))) {
    logInstagramApiError("Instagram profile fetch failed", payload);
    throw new Error("Instagram-Professional-Konto konnte nicht bestätigt werden.");
  }
  return {
    userId,
    username,
    name: stringValue(payload?.name),
    profilePictureUrl: validHttpsUrl(payload?.profile_picture_url),
  };
}

export async function fetchInstagramConversations(
  profileId: string,
  accessToken: string,
  limit = 10,
): Promise<InstagramConversation[]> {
  const page = await fetchInstagramConversationPage(
    profileId,
    accessToken,
    limit,
  );
  return page.conversations;
}

export async function fetchInstagramConversationPage(
  profileId: string,
  accessToken: string,
  limit = 25,
  after?: string | null,
  deadlineMs?: number,
): Promise<InstagramConversationPage> {
  const normalizedAfter = after == null
    ? null
    : normalizeMetaPagingCursor(after);
  if (after != null && !normalizedAfter) {
    throw new Error("Ungültiger Instagram-Paging-Cursor blockiert.");
  }

  const url = new URL(
    `https://${instagramGraphHost()}/${instagramGraphVersion()}/${encodeURIComponent(profileId)}/conversations`,
  );
  url.searchParams.set("platform", "instagram");
  url.searchParams.set("fields", "id,updated_time");
  url.searchParams.set("limit", String(Math.max(1, Math.min(limit, 25))));
  if (normalizedAfter) url.searchParams.set("after", normalizedAfter);

  const payload = await fetchInstagramGraph(url, accessToken, {
    errorContext: "Instagram conversations fetch failed",
    userMessage: "Instagram-Unterhaltungen konnten nicht abgerufen werden.",
    step: "conversations",
    deadlineMs,
  });
  const conversations = (Array.isArray(payload.data) ? payload.data : [])
    .filter(isRecord)
    .map((conversation) => ({
      id: stringValue(conversation.id) ?? "",
      updatedTime: stringValue(conversation.updated_time),
    }))
    .filter((conversation) => conversation.id);

  const paging = isRecord(payload.paging) ? payload.paging : null;
  return {
    conversations,
    nextAfter: resolveInstagramGraphPagingCursor(
      stringValue(paging?.next), instagramGraphHost(), instagramGraphVersion(),
    ),
  };
}

export async function fetchInstagramConversationMessages(
  conversationId: string,
  accessToken: string,
  limit = INSTAGRAM_MESSAGE_DETAIL_LIMIT,
  since?: string | null,
  deadlineMs?: number,
): Promise<InstagramConversationMessage[]> {
  // Meta answers details only for the newest 20 messages of a conversation, so
  // there is one call per conversation and no paging into older messages.
  const pageLimit = Math.max(1, Math.min(limit, INSTAGRAM_MESSAGE_DETAIL_LIMIT));
  const url = new URL(
    `https://${instagramGraphHost()}/${instagramGraphVersion()}/${encodeURIComponent(conversationId)}`,
  );
  url.searchParams.set(
    "fields",
    `messages.limit(${pageLimit}){id,created_time,from,to,message}`,
  );

  const payload = await fetchInstagramGraph(url, accessToken, {
    errorContext: "Instagram conversation messages fetch failed",
    userMessage: "Instagram-Nachrichten konnten nicht abgerufen werden.",
    step: "messages",
    deadlineMs,
  });
  const messageContainer = isRecord(payload.messages)
    ? payload.messages
    : payload;
  const rows = Array.isArray(messageContainer.data)
    ? messageContainer.data
    : [];

  const messages: InstagramConversationMessage[] = [];
  const seenIds = new Set<string>();
  for (const message of rows
    .filter(isRecord)
    .map(normalizeInstagramConversationMessage)
    .filter((message) => message.id)) {
    if (seenIds.has(message.id)) continue;
    messages.push(message);
    seenIds.add(message.id);
    if (messages.length >= pageLimit) break;
  }

  const sinceTimestamp = since ? Date.parse(since) : Number.NaN;
  if (!Number.isFinite(sinceTimestamp)) return messages;
  const overlapStart = sinceTimestamp - 5 * 60 * 1_000;
  return messages.filter((message) => {
    const createdAt = Date.parse(message.createdTime ?? "");
    return !Number.isFinite(createdAt) || createdAt >= overlapStart;
  });
}

export async function subscribeInstagramAccount(
  profileId: string,
  accessToken: string,
  connectionType: InstagramConnectionType,
): Promise<boolean> {
  if (connectionType === "instagram_insights") return false;
  const requestedField =
    connectionType === "instagram_comments" ? "comments" : "messages";
  const unified = instagramUnifiedEnabled(process.env);
  const currentFields = unified ? [] : await fetchInstagramSubscribedFields(
    profileId,
    accessToken,
  );
  const subscribedFields = unified ? [...UNIFIED_FIELDS] : [...new Set([...currentFields, requestedField])];
  const url = new URL(
    `https://${instagramGraphHost()}/${instagramGraphVersion()}/${encodeURIComponent(profileId)}/subscribed_apps`,
  );
  if (!unified) {
    url.searchParams.set("subscribed_fields", subscribedFields.join(","));
    url.searchParams.set("access_token", accessToken);
  }
  const response = await fetch(url, { method: "POST", ...(unified ? {
    body: new URLSearchParams({subscribed_fields:subscribedFields.join(","),access_token:accessToken}),
  } : {}), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
  const payload = (await response.json().catch(() => null)) as {
    success?: boolean;
    error?: { message?: string; code?: number; type?: string };
  } | null;
  if (!response.ok || payload?.success !== true) {
    if (instagramUnifiedEnabled(process.env)) throw instagramSubscriptionFailure("post", response.status, payload);
    logInstagramApiError("Instagram webhook subscription failed", payload);
    return false;
  }
  const readback = await fetchInstagramSubscribedFields(profileId, accessToken);
  return subscribedFields.every(field => readback.includes(field));
}

export async function fetchInstagramSubscribedFields(
  profileId: string,
  accessToken: string,
): Promise<string[]> {
  const url = new URL(
    `https://${instagramGraphHost()}/${instagramGraphVersion()}/${encodeURIComponent(profileId)}/subscribed_apps`,
  );
  // The IGUser edge returns IGUserSubscribedAppsData, not selectable app nodes.
  // Use the documented default response; exact-app/field validation stays below.
  if (!instagramUnifiedEnabled(process.env)) url.searchParams.set("fields", "subscribed_fields");
  url.searchParams.set("access_token", accessToken);
  const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
  const payload = (await response.json().catch(() => null)) as {
    data?: Array<{ id?: string; subscribed_fields?: unknown }>;
    error?: { code?: number };
  } | null;
  if (!response.ok || payload?.error) {
    if (instagramUnifiedEnabled(process.env)) throw instagramSubscriptionFailure("get", response.status, payload);
    return [];
  }
  const entries = instagramUnifiedEnabled(process.env) ? payload?.data?.filter(entry => entry.id === UNIFIED_APP) : payload?.data;
  if (instagramUnifiedEnabled(process.env) && entries?.length !== 1) return [];
  const values = entries?.flatMap((entry) =>
    Array.isArray(entry.subscribed_fields)
      ? entry.subscribed_fields
      : [],
  );
  return [
    ...new Set(
      (values ?? []).filter(
        (value): value is string =>
          typeof value === "string" && /^[a-z][a-z0-9_]{0,63}$/u.test(value),
      ),
    ),
  ];
}

function instagramSubscriptionFailure(phase: "get" | "post", status: number, payload: unknown) {
  const error = isRecord(payload) ? payload.error : null;
  const code = sanitizeMetaProviderError(error).code;
  const subcode = isRecord(error) && Number.isSafeInteger(error.error_subcode) &&
    (error.error_subcode as number) >= 0 && (error.error_subcode as number) <= 999_999_999 ? error.error_subcode : "none";
  const message = isRecord(error) && typeof error.message === "string" ? error.message.slice(0,2048) : "";
  const reason = /nonexisting field|non-existing field/iu.test(message) ? "field_unavailable" :
    /unsupported (get|post) request|object .*does not exist/iu.test(message) ? "object_unavailable" :
    code === 200 || code === 10 ? "permission_denied" : "other";
  return new Error(`instagram_subscription_${phase}_http_${status}_code_${code ?? "none"}_subcode_${subcode}_reason_${reason}`);
}

export function isInstagramOAuthConfigured(): boolean {
  if (process.env.INSTAGRAM_LOGIN_MODE === "unified") return instagramUnifiedEnabled(process.env);
  return Boolean(
    isUsableMetaAppId(optionalEnv("INSTAGRAM_APP_ID", "META_APP_ID")) &&
      isUsableMetaAppSecret(optionalEnv("INSTAGRAM_APP_SECRET", "META_APP_SECRET")) &&
      normalizeMetaCallbackUrl(
        optionalEnv("INSTAGRAM_REDIRECT_URI"),
        "/api/integrations/instagram/callback",
      ),
  );
}

function isInstagramConnectionType(
  value: unknown,
): value is InstagramConnectionType {
  return (
    value === "instagram_messages" ||
    value === "instagram_comments" ||
    value === "instagram_insights"
  );
}

function signState(encodedPayload: string): string {
  return createHmac("sha256", requireInstagramAppSecret())
    .update(encodedPayload)
    .digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function requireInstagramAppId(): string {
  const value = optionalEnv("INSTAGRAM_APP_ID", "META_APP_ID");
  if (!value || !isUsableMetaAppId(value)) {
    throw new Error("INSTAGRAM_APP_ID ist nicht gültig konfiguriert.");
  }
  return value;
}

function requireInstagramAppSecret(): string {
  const value = optionalEnv("INSTAGRAM_APP_SECRET", "META_APP_SECRET");
  if (!value || !isUsableMetaAppSecret(value)) {
    throw new Error("INSTAGRAM_APP_SECRET ist nicht gültig konfiguriert.");
  }
  return value;
}

function requireInstagramRedirectUri(): string {
  const value = normalizeMetaCallbackUrl(
    optionalEnv("INSTAGRAM_REDIRECT_URI"),
    "/api/integrations/instagram/callback",
  );
  if (!value) {
    throw new Error("INSTAGRAM_REDIRECT_URI ist nicht gültig konfiguriert.");
  }
  return value;
}

function optionalEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const value = normalizeMetaRuntimeValue(process.env[name]);
    if (value) return value;
  }
  return undefined;
}

function validIdentifier(value: unknown): boolean {
  return /^[A-Za-z0-9_-]{8,255}$/u.test(String(value ?? "").trim());
}

function stringValue(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function validHttpsUrl(value: unknown): string | null {
  const normalized = stringValue(value);
  if (!normalized) return null;
  try {
    const url = new URL(normalized);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function normalizeInstagramConversationMessage(
  value: Record<string, unknown>,
): InstagramConversationMessage {
  return {
    id: stringValue(value.id) ?? "",
    createdTime: stringValue(value.created_time),
    message: stringValue(value.message),
    from: normalizeInstagramActor(value.from),
    to: normalizeInstagramActorArray(value.to),
    unsupported: value.is_unsupported === true,
  };
}

function normalizeInstagramActor(
  value: unknown,
): { id: string; username: string | null } | null {
  if (!isRecord(value)) return null;
  const id = stringValue(value.id);
  if (!id) return null;
  return { id, username: stringValue(value.username) };
}

function normalizeInstagramActorArray(
  value: unknown,
): Array<{ id: string; username: string | null }> {
  const rows = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.data)
      ? value.data
      : [];
  return rows
    .map(normalizeInstagramActor)
    .filter(
      (actor): actor is { id: string; username: string | null } =>
        actor !== null,
    );
}

async function fetchInstagramGraph(
  inputUrl: URL,
  accessToken: string,
  error: {
    errorContext: string;
    userMessage: string;
    step: "conversations" | "messages";
    deadlineMs?: number;
  },
): Promise<Record<string, unknown>> {
  const url = validInstagramGraphUrl(inputUrl.toString());
  if (!url) throw new Error("Ungültige Instagram-API-Weiterleitung blockiert.");
  url.searchParams.delete("access_token");

  // Only fixed words and numbers travel with the error, never provider texts.
  const failed = (
    failure: {
      reason?: "timeout" | "connection";
      status?: number;
      code?: unknown;
      subcode?: unknown;
      retryAfterSeconds?: number | null;
      regainAccessMinutes?: number | null;
    },
    cause: unknown = new Error(error.userMessage),
  ) =>
    Object.assign(cause as Error, {
      metaFetchFailure: { step: error.step, ...failure },
    });

  let signal: AbortSignal | undefined;
  let response: Response;
  try {
    signal = error.deadlineMs == null
      ? undefined
      : createMetaConversationSyncAbortSignal(error.deadlineMs);
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: "error",
      cache: "no-store",
      signal,
    });
  } catch (cause) {
    const name = (cause as { name?: unknown } | null)?.name;
    throw failed(
      {
        reason: name === "TimeoutError" || name === "AbortError"
          ? "timeout"
          : "connection",
      },
      cause,
    );
  }
  const payload = (await response.json().catch(() => null)) as
    | Record<string, unknown>
    | null;
  if (!response.ok || !payload) {
    logInstagramApiError(
      error.errorContext,
      payload as {
        error_message?: string;
        error?: { message?: string; code?: number; type?: string };
      } | null,
    );
    const providerError = isRecord(payload?.error) ? payload.error : null;
    throw failed(
      !payload && signal?.aborted
        ? { reason: "timeout" }
        : {
            status: response.status,
            code: providerError?.code,
            subcode: providerError?.error_subcode,
            ...readMetaRetryHints(response.headers),
          },
    );
  }
  return payload;
}

function validInstagramGraphUrl(value: string | null): URL | null {
  const validated = validateInstagramGraphPagingUrl(value, instagramGraphHost(), instagramGraphVersion());
  return validated ? new URL(validated) : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function logInstagramApiError(
  message: string,
  payload:
    | {
        error_message?: string;
        error?: { message?: string; code?: number; type?: string };
      }
    | null,
) {
  const providerError =
    payload?.error ??
    (payload?.error_message
      ? { type: "instagram_provider_error" }
      : undefined);
  const diagnostic = sanitizeMetaProviderError(providerError);
  console.error(message, {
    code: diagnostic.code,
    type: diagnostic.type,
  });
}

export function instagramGraphHost(): string {
  if (process.env.INSTAGRAM_LOGIN_MODE === "unified") {
    if (!instagramUnifiedEnabled(process.env)) throw new Error("instagram_unified_configuration");
    return "graph.facebook.com";
  }
  return "graph.instagram.com";
}
async function unifiedJson(path: string, token?: string, params: Record<string,string> = {}) {
  const url = new URL(`https://graph.facebook.com/${instagramGraphVersion()}/${path}`);
  for (const [name,value] of Object.entries(params)) url.searchParams.set(name,value);
  const r = await fetch(url,{headers: token ? {Authorization:`Bearer ${token}`} : {},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  const p = await r.json().catch(()=>null);
  if (!r.ok || !p || p.error) throw new Error("instagram_unified_provider");
  return p;
}
async function exchangeUnifiedInstagramCode(code: string): Promise<InstagramToken> {
  const result = await unifiedJson("oauth/access_token",undefined,{client_id:UNIFIED_APP,client_secret:requireInstagramAppSecret(),code,redirect_uri:requireInstagramRedirectUri()});
  if (typeof result.access_token !== "string" || !result.access_token) throw new Error("instagram_unified_token_missing");
  const diagnostics = await unifiedJson("debug_token",`${UNIFIED_APP}|${requireInstagramAppSecret()}`,{input_token:result.access_token});
  validateUnifiedDiagnostics(diagnostics.data);
  const business = await unifiedJson("me",result.access_token,{fields:"client_business_id"});
  if (!/^\d{5,32}$/u.test(business.client_business_id ?? "")) throw new Error("instagram_unified_business");
  const accounts = await unifiedJson("me/assigned_instagram_accounts",result.access_token,{fields:"id,username",limit:"2"});
  if (accounts.paging?.next) throw new Error("instagram_unified_multiple_accounts");
  const account = selectUnifiedAccount(accounts.data);
  return {accessToken:result.access_token,userId:account.id,businessId:business.client_business_id,configId:process.env.INSTAGRAM_UNIFIED_CONFIG_ID,scopes:diagnostics.data.scopes,expiresIn:diagnostics.data.expires_at ? Math.max(0,diagnostics.data.expires_at-Math.floor(Date.now()/1000)) : null};
}
export function instagramStoredToken(token: InstagramToken): string {
  if (!instagramUnifiedEnabled(process.env)) return token.accessToken;
  return JSON.stringify({version:1,mode:"unified",appId:UNIFIED_APP,configId:token.configId,businessId:token.businessId,accountId:token.userId,accessToken:token.accessToken});
}
export function unwrapInstagramCredential(text: string, accountId: string): string {
  if (!instagramUnifiedEnabled(process.env)) {
    if (text.trim().startsWith("{")) throw new Error("instagram_wrong_token_mode");
    return text;
  }
  return readUnifiedCredential(text,process.env,accountId).accessToken;
}

export async function verifyUnifiedInstagramCredential(accessToken: string, accountId: string) {
  if (!instagramUnifiedEnabled(process.env)) throw new Error("instagram_unified_disabled");
  const result = await unifiedJson("debug_token",`${UNIFIED_APP}|${requireInstagramAppSecret()}`,{input_token:accessToken});
  const diagnostics = validateUnifiedDiagnostics(result.data);
  const accounts = await unifiedJson("me/assigned_instagram_accounts",accessToken,{fields:"id,username",limit:"2"});
  if (accounts.paging?.next || selectUnifiedAccount(accounts.data).id !== accountId) throw new Error("instagram_unified_account_changed");
  return { ...diagnostics, accountId };
}
export async function fetchInstagramOwnComments(accountId: string, accessToken: string) {
  const media = await unifiedJson(encodeURIComponent(accountId)+"/media",accessToken,{fields:"id,permalink",limit:"25"});
  if (!Array.isArray(media.data) || media.paging?.next) throw new Error("instagram_media_limit");
  const mediaEvidence: Array<{mediaId:string;permalink:string|null;commentsRead:true}> = [];
  const rows: Array<{postId:string;id:string;text:string;senderId:string;username:string;timestamp:string|null;url:string|null}> = [];
  for (const post of media.data) {
    if (!/^\d+$/u.test(post.id ?? "")) throw new Error("instagram_media_identity");
    const comments = await unifiedJson(encodeURIComponent(post.id)+"/comments",accessToken,{fields:"id,text,from,timestamp",limit:"100"});
    if (!Array.isArray(comments.data) || comments.paging?.next) throw new Error("instagram_comment_limit");
    const permalink = normalizeInstagramPostPermalink(post.permalink);
    // Retain only the validated own-media identity after its comments GET succeeds.
    // No credential, provider payload, comment body or trace enters this evidence.
    mediaEvidence.push({mediaId:post.id,permalink,commentsRead:true});
    for (const c of comments.data) {
      if (!/^\d+$/u.test(c.id ?? "") || !/^\d+$/u.test(c.from?.id ?? "") || c.from.id === accountId || typeof c.text !== "string" || !c.text.trim()) continue;
      rows.push({postId:post.id,id:c.id,text:c.text,senderId:c.from.id,username:c.from.username ?? "Instagram Nutzer",timestamp:typeof c.timestamp === "string"?c.timestamp:null,url:instagramCommentTarget(permalink, c.id)});
    }
  }
  return {posts:media.data.length,comments:rows,mediaEvidence};
}

function instagramGraphVersion(): string { return instagramUnifiedEnabled(process.env) ? "v27.0" : META_GRAPH_API_VERSION; }

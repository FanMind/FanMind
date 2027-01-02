// WhatsApp Cloud API: connect and human-triggered reply.
// All side effects are injected, so tests run with fakes and never reach Meta.
import { createHash } from "node:crypto";

import { isOnlyWorkspace, isTestRuntime } from "./channelAvailability.mjs";
import { META_GRAPH_API_VERSION } from "./metaIntegrationPolicy.mjs";

export const WHATSAPP_REPLY_WINDOW_MILLISECONDS = 24 * 60 * 60 * 1000;
export const WHATSAPP_REPEAT_BLOCK_MILLISECONDS = 10 * 60 * 1000;
export const WHATSAPP_MAX_REPLY_LENGTH = 4096;

const GRAPH_ORIGIN = "https://graph.facebook.com";
const REQUEST_TIMEOUT_MILLISECONDS = 15_000;
// Do not start a send in the last minute: Meta decides with its own clock.
const WINDOW_SAFETY_MILLISECONDS = 60 * 1000;
const META_ID = /^[1-9][0-9]{5,31}$/u;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * Master switch, off by default. FANMIND_WHATSAPP_WORKSPACE_ID limits connect,
 * card and reply to one workspace. Production admits nobody without a valid ID;
 * test systems stay open to every workspace without it.
 */
export function isWhatsAppEnabledForWorkspace(environment = {}, workspaceId) {
  if (String(environment.FANMIND_WHATSAPP_ENABLED ?? "").trim() !== "true") {
    return false;
  }
  if (!isTestRuntime(environment)) {
    return isOnlyWorkspace(environment.FANMIND_WHATSAPP_WORKSPACE_ID, workspaceId);
  }
  const only = String(environment.FANMIND_WHATSAPP_WORKSPACE_ID ?? "").trim();
  return !only || only === workspaceId;
}

export function evaluateWhatsAppReplyWindow(lastInboundAt, now = Date.now()) {
  const received = Date.parse(lastInboundAt ?? "");
  if (!Number.isFinite(received)) return { open: false, closesAt: null };
  const closes = received + WHATSAPP_REPLY_WINDOW_MILLISECONDS;
  return {
    open: now < closes - WINDOW_SAFETY_MILLISECONDS,
    closesAt: new Date(closes).toISOString(),
  };
}

/** Recipient comes only from the stored inbound thread, never from the browser. */
export function recipientFromThread(threadId, connectionId, phoneNumberId) {
  const prefix = `${connectionId}:${phoneNumberId}:`;
  if (typeof threadId !== "string" || !threadId.startsWith(prefix)) return null;
  const recipient = threadId.slice(prefix.length);
  return META_ID.test(recipient) ? recipient : null;
}

async function callGraph(fetchImpl, path, token, body) {
  let response;
  try {
    response = await fetchImpl(`${GRAPH_ORIGIN}/${META_GRAPH_API_VERSION}/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
    });
  } catch {
    return { ok: false, status: 0, code: null, payload: null };
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // A missing body leaves the outcome open.
  }
  const code = Number.isInteger(payload?.error?.code) ? payload.error.code : null;
  return { ok: response.ok, status: response.status, code, payload };
}

/**
 * "accepted": Meta returned a message id. "failed": Meta clearly refused.
 * "unknown": the message may or may not be out, so it is never repeated.
 */
export function classifyWhatsAppSendResponse(result) {
  const messageId = result.payload?.messages?.[0]?.id;
  if (result.ok && typeof messageId === "string" && messageId) {
    return { status: "accepted", messageId, errorCode: null };
  }
  if (result.status >= 400 && result.status < 500 && result.code !== null) {
    const known = {
      190: "token_invalid",
      80007: "rate_limited",
      130429: "rate_limited",
      131056: "rate_limited",
      131047: "window_closed",
      131026: "undeliverable",
      131042: "payment_method",
      133010: "not_registered",
    };
    return { status: "failed", messageId: null, errorCode: known[result.code] ?? "rejected" };
  }
  return { status: "unknown", messageId: null, errorCode: "outcome_unknown" };
}

/**
 * Sends exactly one text after an explicit click. There is no retry anywhere:
 * the request key is stored before Meta is called and can be used only once.
 */
export async function sendWhatsAppReply(input, deps) {
  const now = deps.now ? deps.now() : Date.now();
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (input.confirmed !== true) return { status: "failed", errorCode: "not_confirmed" };
  if (!UUID.test(input.requestKey ?? "") || !UUID.test(input.conversationId ?? "")) {
    return { status: "failed", errorCode: "invalid_request" };
  }
  if (!text || text.length > WHATSAPP_MAX_REPLY_LENGTH || text.includes("\u0000")) {
    return { status: "failed", errorCode: "invalid_text" };
  }

  const context = await deps.loadContext({
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
  });
  if (!context?.connection || !context.conversation) {
    return { status: "failed", errorCode: "not_available" };
  }
  const { connection, conversation } = context;
  const recipient = recipientFromThread(
    conversation.external_thread_id,
    connection.id,
    connection.page_id,
  );
  if (!recipient) return { status: "failed", errorCode: "not_available" };
  if (!evaluateWhatsAppReplyWindow(context.lastInboundAt, now).open) {
    return { status: "failed", errorCode: "window_closed" };
  }
  const token = deps.decryptToken(connection.page_access_token_encrypted);
  if (!token) return { status: "failed", errorCode: "token_invalid" };

  const claim = await deps.claimSend({
    workspaceId: input.workspaceId,
    socialConnectionId: connection.id,
    conversationId: conversation.id,
    requestKey: input.requestKey,
    contentSha256: createHash("sha256").update(text, "utf8").digest("hex"),
    userId: input.userId,
    repeatBlockedSince: new Date(now - WHATSAPP_REPEAT_BLOCK_MILLISECONDS).toISOString(),
  });
  if (claim.outcome === "duplicate") {
    return { status: claim.status, errorCode: "already_requested" };
  }
  if (claim.outcome !== "claimed") {
    return {
      status: "failed",
      errorCode: claim.outcome === "repeat" ? "repeat_blocked" : "storage_unavailable",
    };
  }

  const result = classifyWhatsAppSendResponse(
    await callGraph(deps.fetch, `${connection.page_id}/messages`, token, {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipient,
      type: "text",
      text: { preview_url: false, body: text },
    }),
  );
  await deps.finishSend({
    id: claim.id,
    status: result.status,
    providerMessageId: result.messageId,
    errorCode: result.errorCode,
  });
  if (result.status !== "accepted") {
    return { status: result.status, errorCode: result.errorCode };
  }
  const saved = await deps.saveOutbound({
    workspaceId: input.workspaceId,
    conversation,
    messageId: result.messageId,
    content: text,
  });
  return { status: "accepted", errorCode: saved ? null : "history_not_saved" };
}

/** Checks that the token really owns the number, then subscribes the app. */
export async function connectWhatsAppNumber(input, deps) {
  const phoneNumberId = String(input.phoneNumberId ?? "").trim();
  const businessAccountId = String(input.businessAccountId ?? "").trim();
  const token = String(input.accessToken ?? "").trim();
  const pin = String(input.pin ?? "").trim();
  if (
    !META_ID.test(phoneNumberId) ||
    !META_ID.test(businessAccountId) ||
    !/^[A-Za-z0-9_-]{20,1024}$/u.test(token) ||
    (pin && !/^[0-9]{6}$/u.test(pin))
  ) {
    return { ok: false, errorCode: "input" };
  }
  const tokenEncrypted = deps.encryptToken(token);
  if (!tokenEncrypted) return { ok: false, errorCode: "encryption" };
  // Storage is checked before Meta is touched.
  const precheck = await deps.precheck({ workspaceId: input.workspaceId, phoneNumberId });
  if (precheck !== "ready") return { ok: false, errorCode: precheck };

  const numbers = await callGraph(
    deps.fetch,
    `${businessAccountId}/phone_numbers?fields=id,display_phone_number,verified_name&limit=100`,
    token,
  );
  if (!numbers.ok) {
    return { ok: false, errorCode: numbers.code === 190 ? "token_invalid" : "meta_check" };
  }
  const match = Array.isArray(numbers.payload?.data)
    ? numbers.payload.data.find((entry) => entry?.id === phoneNumberId)
    : null;
  if (!match) return { ok: false, errorCode: "number_not_in_account" };

  if (pin) {
    const registered = await callGraph(deps.fetch, `${phoneNumberId}/register`, token, {
      messaging_product: "whatsapp",
      pin,
    });
    if (!registered.ok) return { ok: false, errorCode: "register" };
  }
  const subscribed = await callGraph(
    deps.fetch,
    `${businessAccountId}/subscribed_apps`,
    token,
    null,
  );
  if (!subscribed.ok || subscribed.payload?.success !== true) {
    return { ok: false, errorCode: "subscribe" };
  }

  const saved = await deps.saveConnection({
    workspaceId: input.workspaceId,
    userId: input.userId,
    phoneNumberId,
    businessAccountId,
    displayName: String(match.display_phone_number || match.verified_name || "WhatsApp").slice(0, 160),
    accountName: String(match.verified_name || "WhatsApp").slice(0, 160),
    tokenEncrypted,
    tokenLastFour: token.slice(-4),
  });
  return saved ? { ok: true, errorCode: null } : { ok: false, errorCode: "save" };
}

// Facebook Messenger and Instagram direct messages: human-triggered reply only.
// All side effects are injected, so tests run with fakes and never reach Meta.
//
// Send API: POST /{page-id}/messages (graph.facebook.com) and
// POST /{ig-id}/messages (graph.instagram.com, Instagram Login).
import { createHash } from "node:crypto";

import {
  isMetaChannelEnabledForWorkspace,
  isOnlyWorkspace,
  isReviewAccess,
  isTestRuntime,
} from "./channelAvailability.mjs";
import { META_GRAPH_API_VERSION } from "./metaIntegrationPolicy.mjs";
import {
  evaluateWhatsAppReplyWindow,
  WHATSAPP_REPEAT_BLOCK_MILLISECONDS,
} from "./whatsappCloudSendPolicy.mjs";

/** Messenger: "less than 2000 characters". */
export const FACEBOOK_MAX_REPLY_LENGTH = 1999;
/** Instagram: UTF-8 and 1000 bytes or less. */
export const INSTAGRAM_MAX_REPLY_BYTES = 1000;

const GRAPH_ORIGINS = {
  facebook: "https://graph.facebook.com",
  instagram: "https://graph.instagram.com",
};
const REQUEST_TIMEOUT_MILLISECONDS = 15_000;
const SCOPED_ID = /^[1-9][0-9]{4,31}$/u;
const GRAPH_CONVERSATION_ID = /^t_[A-Za-z0-9_=-]{1,200}$/u;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** Same rule as WhatsApp: 24 hours after the last message of the contact. */
export const evaluateMetaReplyWindow = evaluateWhatsAppReplyWindow;

/**
 * Master switch, off by default. FANMIND_META_REPLY_WORKSPACE_ID names the one
 * workspace for the reply box and the send route. Production admits nobody
 * without a valid ID and knows no "all": replying sends to real people. Only
 * test systems stay open without it. The channel itself is checked separately.
 */
export function isMetaReplyEnabledForWorkspace(environment = {}, workspaceId, now = Date.now()) {
  if (String(environment.FANMIND_META_REPLY_ENABLED ?? "").trim() !== "true") {
    return false;
  }
  const only = String(environment.FANMIND_META_REPLY_WORKSPACE_ID ?? "").trim();
  if (isTestRuntime(environment)) return !only || only === workspaceId;
  if (isOnlyWorkspace(only, workspaceId)) return true;
  // One further workspace for Meta's app review, beside a valid own one.
  const own = only.toLowerCase();
  return isOnlyWorkspace(own, own) && isReviewAccess(
    environment.FANMIND_META_REPLY_REVIEW_WORKSPACE_ID,
    environment.FANMIND_META_REPLY_REVIEW_UNTIL,
    own, String(workspaceId ?? "").toLowerCase(), now);
}

/**
 * The reply boxes of the contact page: per platform the newest direct message,
 * only while replying and the channel itself are switched on.
 */
export function selectMetaReplyBoxes(environment, workspaceId, messages) {
  if (!isMetaReplyEnabledForWorkspace(environment, workspaceId)) return [];
  return ["facebook", "instagram"].flatMap((platform) => {
    if (!isMetaChannelEnabledForWorkspace(environment, platform, workspaceId)) return [];
    const lastInbound = [...messages].reverse().find(
      (message) =>
        message.direction === "inbound" &&
        message.source_platform === platform &&
        message.message_type === "dm" &&
        message.source_type === `${platform}_messages` &&
        message.external_message_id &&
        message.conversation_id,
    );
    return lastInbound ? [{ platform, lastInbound }] : [];
  });
}

export function isMetaReplyTextAllowed(platform, text) {
  if (typeof text !== "string" || !text.trim() || text.includes("\u0000")) return false;
  const value = text.trim();
  if (platform === "facebook") return value.length <= FACEBOOK_MAX_REPLY_LENGTH;
  if (platform === "instagram") {
    return Buffer.byteLength(value, "utf8") <= INSTAGRAM_MAX_REPLY_BYTES;
  }
  return false;
}

/**
 * The target comes only from the stored thread, never from the browser.
 * "{page}:{person}" names the person directly. Imported Facebook threads carry
 * the Graph conversation id instead; Meta is then asked for the participant.
 */
export function replyTargetFromThread(platform, threadId, pageId) {
  if (typeof threadId !== "string" || !SCOPED_ID.test(pageId ?? "")) return null;
  if (platform === "facebook" && GRAPH_CONVERSATION_ID.test(threadId)) {
    return { conversationId: threadId };
  }
  const prefix = `${pageId}:`;
  if (!threadId.startsWith(prefix)) return null;
  const recipientId = threadId.slice(prefix.length);
  return SCOPED_ID.test(recipientId) && recipientId !== pageId ? { recipientId } : null;
}

async function callGraph(fetchImpl, url, token, body) {
  let response;
  try {
    response = await fetchImpl(url, {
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
    return { ok: false, status: 0, code: null, subcode: null, payload: null };
  }
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // A missing body leaves the outcome open.
  }
  const code = Number.isInteger(payload?.error?.code) ? payload.error.code : null;
  const subcode = Number.isInteger(payload?.error?.error_subcode)
    ? payload.error.error_subcode
    : null;
  return { ok: response.ok, status: response.status, code, subcode, payload };
}

/**
 * "accepted": Meta returned a message id. "failed": Meta clearly refused.
 * "unknown": the message may or may not be out, so it is never repeated.
 */
export function classifyMetaSendResponse(result) {
  const messageId = result.payload?.message_id;
  if (result.ok && typeof messageId === "string" && messageId) {
    return { status: "accepted", messageId, errorCode: null };
  }
  // Codes 1 and 2 are Meta's "unknown" and "temporary" errors.
  if (result.status >= 400 && result.status < 500 && result.code !== null && result.code > 2) {
    return { status: "failed", messageId: null, errorCode: refusal(result.code, result.subcode) };
  }
  return { status: "unknown", messageId: null, errorCode: "outcome_unknown" };
}

function refusal(code, subcode) {
  if ([2534022, 2018278, 2018065].includes(subcode)) return "window_closed";
  if ([1545041, 2018108].includes(subcode) || code === 551) return "undeliverable";
  if (code === 190) return "token_invalid";
  if ([4, 17, 32, 613].includes(code)) return "rate_limited";
  if ([3, 10, 200].includes(code)) return "permission_missing";
  return "rejected";
}

async function participantOf(fetchImpl, conversationId, pageId, token) {
  const result = await callGraph(
    fetchImpl,
    `${GRAPH_ORIGINS.facebook}/${META_GRAPH_API_VERSION}/${encodeURIComponent(conversationId)}?fields=participants`,
    token,
  );
  const rows = result.ok ? result.payload?.participants?.data : null;
  if (!Array.isArray(rows)) {
    return { recipientId: null, errorCode: result.code === 190 ? "token_invalid" : "recipient_unknown" };
  }
  const ids = rows.map((row) => String(row?.id ?? ""));
  const others = ids.filter((id) => id !== pageId);
  // Exactly the own Page and one person, otherwise nobody is guessed.
  if (ids.length !== 2 || others.length !== 1 || !SCOPED_ID.test(others[0])) {
    return { recipientId: null, errorCode: "recipient_unknown" };
  }
  return { recipientId: others[0], errorCode: null };
}

/**
 * A thread can hold messages of another person, for example after two contacts
 * were merged. So Meta is asked who wrote the newest incoming message; only if
 * that is the recipient, the reply goes out.
 */
async function writtenBy(fetchImpl, platform, messageId, recipientId, token) {
  if (typeof messageId !== "string" || messageId.length < 3) return "recipient_unknown";
  const result = await callGraph(
    fetchImpl,
    `${GRAPH_ORIGINS[platform]}/${META_GRAPH_API_VERSION}/${encodeURIComponent(messageId)}?fields=from`,
    token,
  );
  if (result.code === 190) return "token_invalid";
  return result.ok && String(result.payload?.from?.id ?? "") === recipientId
    ? null
    : "recipient_unknown";
}

/**
 * Sends exactly one text after an explicit click. There is no retry anywhere:
 * the request key is stored before Meta is called and can be used only once.
 */
export async function sendMetaReply(input, deps) {
  const now = deps.now ? deps.now() : Date.now();
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (input.confirmed !== true) return { status: "failed", errorCode: "not_confirmed" };
  if (!UUID.test(input.requestKey ?? "") || !UUID.test(input.conversationId ?? "")) {
    return { status: "failed", errorCode: "invalid_request" };
  }
  if (!text) return { status: "failed", errorCode: "invalid_text" };

  const context = await deps.loadContext({
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
  });
  if (!context?.connection || !context.conversation) {
    return { status: "failed", errorCode: "not_available" };
  }
  const { platform, connection, conversation } = context;
  if (!deps.isChannelEnabled(platform)) return { status: "failed", errorCode: "not_available" };
  const target = replyTargetFromThread(platform, conversation.external_thread_id, connection.page_id);
  if (!target) return { status: "failed", errorCode: "not_available" };
  if (!isMetaReplyTextAllowed(platform, text)) {
    return { status: "failed", errorCode: "invalid_text" };
  }
  if (!evaluateMetaReplyWindow(context.lastInboundAt, now).open) {
    return { status: "failed", errorCode: "window_closed" };
  }
  const token = deps.decryptToken(platform, connection);
  if (!token) return { status: "failed", errorCode: "token_invalid" };

  let recipientId = target.recipientId;
  if (!recipientId) {
    const found = await participantOf(deps.fetch, target.conversationId, connection.page_id, token);
    if (!found.recipientId) return { status: "failed", errorCode: found.errorCode };
    recipientId = found.recipientId;
  }
  const authorError = await writtenBy(
    deps.fetch,
    platform,
    context.lastInboundMessageId,
    recipientId,
    token,
  );
  if (authorError) return { status: "failed", errorCode: authorError };

  const claim = await deps.claimSend({
    workspaceId: input.workspaceId,
    platform,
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

  const result = classifyMetaSendResponse(
    await callGraph(
      deps.fetch,
      `${GRAPH_ORIGINS[platform]}/${META_GRAPH_API_VERSION}/${connection.page_id}/messages`,
      token,
      {
        recipient: { id: recipientId },
        // Messenger requires the type; Instagram does not document it.
        ...(platform === "facebook" ? { messaging_type: "RESPONSE" } : {}),
        message: { text },
      },
    ),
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
    platform,
    connection,
    conversation,
    messageId: result.messageId,
    content: text,
  });
  return { status: "accepted", errorCode: saved ? null : "history_not_saved" };
}

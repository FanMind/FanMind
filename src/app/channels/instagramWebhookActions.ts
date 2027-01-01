import "server-only";
import { instagramUnifiedEnabled, assertUnifiedOperator } from "@/lib/instagramUnifiedPolicy.mjs";

import { revalidatePath } from "next/cache";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import { decryptToken } from "@/lib/facebookIntegration";
import { isMetaChannelEnabledForWorkspace } from "@/lib/channelAvailability.mjs";
import {
  fetchInstagramConversationMessages,
  unwrapInstagramCredential,
  verifyUnifiedInstagramCredential, fetchInstagramSubscribedFields, subscribeInstagramAccount, fetchInstagramOwnComments,
  fetchInstagramConversationPage,
} from "@/lib/instagramIntegration";
import {
  META_INCREMENTAL_CHAT_FETCH_LIMIT,
  META_INITIAL_CHAT_BACKFILL_LIMIT,
} from "@/lib/metaDataHandlingPolicy.mjs";
import { canManageMetaConnections } from "@/lib/metaIntegrationPolicy.mjs";
import {
  assertMetaConversationSyncBudget,
  createMetaConversationSyncCounts,
  META_CONVERSATION_SYNC_EXECUTION_BUDGET_MS,
  resolveMetaConversationSyncCheckpoint,
} from "@/lib/metaConversationPaginationPolicy.mjs";
import {
  describeMetaSyncFailure,
  formatMetaThrottleMarker,
  formatMetaThrottleNotice,
  isMetaThrottleFailure,
  readMetaThrottleUntil,
  resolveMetaThrottleUntil,
  type MetaThrottleFailure,
} from "@/lib/metaProviderErrorPolicy.mjs";
import { instagramRateLimiter } from "@/lib/instagramRateLimitPolicy.mjs";
import { shouldPersistMetaConnectionSyncStatus } from "@/lib/metaSyncScopePolicy.mjs";
import {
  createEmptySocialSyncResult,
  type SocialSyncResult,
} from "@/lib/socialSync";
import {
  createMetaWebhookConversationMessage,
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
  getMetaMessengerSyncContinuation,
  getWorkspaceProcessingEntitlement,
  getWorkspaceContacts,
  getWorkspaceSocialConnectionsServer,
  markContactInboundMessagesSeen,
  type SocialConnectionRow,
  updateInstagramMessengerSyncStatus,
  updateInstagramWebhookSubscribed,
} from "@/lib/supabase/server";

const INSTAGRAM_INCREMENTAL_CONVERSATION_LIMIT = 10;
const INSTAGRAM_INITIAL_CONVERSATION_LIMIT = 25;
// Several failures in a row point at the account, not at single conversations.
const INSTAGRAM_MAX_CONSECUTIVE_CONVERSATION_FAILURES = 3;
const INSTAGRAM_SYNC_FAILED =
  "Instagram-Verlauf konnte nicht abgerufen werden. Prüfe DM-Berechtigung und Professional-Konto.";
const INSTAGRAM_NOT_AVAILABLE = "Instagram ist noch nicht verfügbar.";
const INSTAGRAM_UNSUPPORTED_MESSAGE =
  "Instagram-Nachricht ohne über die API abrufbaren Textinhalt.";

export type InstagramMessengerSyncResult = SocialSyncResult & {
  syncedAt: string;
  conversationsChecked: number;
  continuationPending?: boolean;
  error?: string | null;
};

export async function syncInstagramMessengerHistory(input?: {
  contactId?: string;
  expectedConnectionId?: string;
  markInboundSeen?: boolean;
  revalidate?: boolean;
}): Promise<InstagramMessengerSyncResult> {
  const syncedAt = new Date().toISOString();
  const { connection, error } = await getCurrentInstagramConnection(
    input?.expectedConnectionId,
  );
  if (error || !connection)
    return syncError(syncedAt, error ?? "Instagram-Verbindung fehlt.");
  return syncInstagramMessengerHistoryForConnection(connection, {
    ...input,
    syncedAt,
    revalidate: input?.revalidate ?? true,
  });
}

export async function syncInstagramMessengerConversationForContact(input: {
  connection: SocialConnectionRow;
  contactId?: string | null;
  fanSenderId?: string | null;
  markInboundSeen?: boolean;
  revalidate?: boolean;
}): Promise<InstagramMessengerSyncResult> {
  return syncInstagramMessengerHistoryForConnection(input.connection, {
    contactId: input.contactId ?? undefined,
    fanSenderId: input.fanSenderId ?? undefined,
    markInboundSeen: input.markInboundSeen,
    revalidate: input.revalidate ?? true,
    syncedAt: new Date().toISOString(),
  });
}

async function syncInstagramMessengerHistoryForConnection(
  connection: SocialConnectionRow,
  input: {
    contactId?: string;
    fanSenderId?: string;
    markInboundSeen?: boolean;
    revalidate: boolean;
    syncedAt: string;
  },
): Promise<InstagramMessengerSyncResult> {
  const { syncedAt } = input;
  // Also covers the internal catch-up worker and the first import.
  if (!isMetaChannelEnabledForWorkspace(process.env, "instagram", connection.workspace_id)) {
    return syncError(syncedAt, INSTAGRAM_NOT_AVAILABLE);
  }
  const executionDeadlineMs =
    Date.now() + META_CONVERSATION_SYNC_EXECUTION_BUDGET_MS;
  const shouldPersistConnectionStatus =
    shouldPersistMetaConnectionSyncStatus(input);
  const storedToken = connection.page_access_token_encrypted
    ? decryptToken(connection.page_access_token_encrypted)
    : null;

  if (!connection.page_id || !storedToken) {
    const message =
      "Instagram-Zugriffstoken fehlt oder konnte nicht entschlüsselt werden.";
    if (shouldPersistConnectionStatus) {
      await persistSyncStatus(connection.id, syncedAt, message, true);
    }
    if (input.revalidate) revalidatePath("/channels");
    return syncError(syncedAt, message);
  }

  const syncCounts = createMetaConversationSyncCounts("instagram");
  // Before every provider call: stop during a pause, otherwise keep the spacing.
  const beforeProviderCall = async (accountId: string) => {
    const assertNotPaused = () => {
      const until = instagramRateLimiter.pausedUntil(connection);
      if (until) {
        throw Object.assign(new Error("Instagram-Abrufpause aktiv."), {
          instagramPausedUntil: until,
        });
      }
    };
    assertNotPaused();
    await instagramRateLimiter.waitForCallSlot(accountId, executionDeadlineMs);
    assertNotPaused();
  };

  try {
    const token = unwrapInstagramCredential(storedToken,connection.page_id);
    const continuation = shouldPersistConnectionStatus
      ? await getMetaMessengerSyncContinuation(connection.id, "instagram")
      : null;
    if (continuation?.error) throw continuation.error;
    if (continuation && !continuation.schemaReady) {
      throw new Error(
        "Meta-Sync-Fortsetzung ist in dieser Umgebung noch nicht bereit.",
      );
    }

    const workspaceContacts =
      input.contactId || input.fanSenderId
        ? (await getWorkspaceContacts(connection.workspace_id)).contacts
        : [];
    const contact = input.contactId
      ? workspaceContacts.find((entry) => entry.id === input.contactId)
      : null;
    const targetFanSenderId = input.fanSenderId ?? contact?.handle ?? null;
    const initialSync = !connection.last_messenger_sync_at;
    const messageFetchLimit = initialSync
      ? META_INITIAL_CHAT_BACKFILL_LIMIT
      : META_INCREMENTAL_CHAT_FETCH_LIMIT;
    const conversationFetchLimit = initialSync
      ? INSTAGRAM_INITIAL_CONVERSATION_LIMIT
      : INSTAGRAM_INCREMENTAL_CONVERSATION_LIMIT;
    assertMetaConversationSyncBudget(executionDeadlineMs);
    await beforeProviderCall(connection.page_id);
    const conversationPage = await fetchInstagramConversationPage(
      connection.page_id,
      token,
      conversationFetchLimit,
      continuation?.continuationAfter ?? null,
      executionDeadlineMs,
    );
    const conversations = conversationPage.conversations;
    syncCounts.conversationsReturned = conversations.length;
    syncCounts.nextPagePending = Boolean(conversationPage.nextAfter);
    const checkpoint = shouldPersistConnectionStatus
      ? resolveMetaConversationSyncCheckpoint({
          runStartedAt: syncedAt,
          existingContinuationAfter:
            continuation?.continuationAfter ?? null,
          existingContinuationStartedAt:
            continuation?.continuationStartedAt ?? null,
          nextAfter: conversationPage.nextAfter,
        })
      : null;

    let conversationsChecked = 0;
    let checkedMessages = 0;
    let importedInbound = 0;
    let importedOutbound = 0;
    let skippedDuplicates = 0;
    let lastOutboundAt: string | null = null;
    let conversationFailure: unknown = null;
    let consecutiveFailures = 0;

    for (const conversation of conversations) {
      assertMetaConversationSyncBudget(executionDeadlineMs);
      if (
        connection.last_messenger_sync_at &&
        conversation.updatedTime &&
        Date.parse(conversation.updatedTime) <=
          Date.parse(connection.last_messenger_sync_at) - 5 * 60 * 1_000
      ) {
        syncCounts.conversationsSkippedByTime += 1;
        continue;
      }

      syncCounts.conversationsChecked += 1;
      const importedBefore = syncCounts.messagesImported;

      await beforeProviderCall(connection.page_id);
      let messages;
      try {
        messages = await fetchInstagramConversationMessages(
          conversation.id,
          token,
          messageFetchLimit,
          connection.last_messenger_sync_at,
          executionDeadlineMs,
        );
        consecutiveFailures = 0;
      } catch (failure) {
        consecutiveFailures += 1;
        if (
          !isSingleConversationFailure(failure) ||
          consecutiveFailures >= INSTAGRAM_MAX_CONSECUTIVE_CONVERSATION_FAILURES
        ) {
          throw failure;
        }
        conversationFailure ??= failure;
        continue;
      }
      const chronologicalMessages = [...messages].sort(
        (left, right) =>
          (Date.parse(left.createdTime ?? "") || 0) -
          (Date.parse(right.createdTime ?? "") || 0),
      );
      let conversationMatched = false;

      for (const message of chronologicalMessages) {
        assertMetaConversationSyncBudget(executionDeadlineMs);
        const direction =
          message.from?.id === connection.page_id ? "outbound" : "inbound";
        const fanActor =
          direction === "outbound"
            ? message.to.find((actor) => actor.id !== connection.page_id) ?? null
            : message.from;
        const fanSenderId = fanActor?.id?.trim() || null;
        if (!fanSenderId) {
          syncCounts.messagesWithoutSenderId += 1;
          continue;
        }
        if (targetFanSenderId && fanSenderId !== targetFanSenderId) continue;

        conversationMatched = true;
        checkedMessages += 1;
        const content =
          message.message ?? INSTAGRAM_UNSUPPORTED_MESSAGE;

        const result = await createMetaWebhookConversationMessage({
          workspaceId: connection.workspace_id,
          senderId: fanSenderId,
          pageId: connection.page_id,
          recipientId: connection.page_id,
          sourcePlatform: "instagram",
          authorLabel:
            direction === "outbound"
              ? (connection.page_name ?? "Team")
              : (fanActor?.username ?? "Instagram Nutzer"),
          content,
          messageType: "dm",
          sourceType: "instagram_messages",
          externalMessageId: message.id,
          externalThreadId: `${connection.page_id}:${fanSenderId}`,
          sourceConversationId: conversation.id,
          originalTextExcerpt: content,
          direction,
          messageKind: message.message ? "text" : "unknown",
          receivedAt: message.createdTime,
        });
        if (result.error) throw result.error;
        if (result.conversation) {
          if (syncCounts.messagesImported === importedBefore)
            syncCounts.conversationsImported += 1;
          syncCounts.messagesImported += 1;
          if (direction === "outbound") {
            importedOutbound += 1;
            lastOutboundAt = message.createdTime ?? syncedAt;
          } else {
            importedInbound += 1;
          }
        } else {
          skippedDuplicates += 1;
        }
      }

      if (conversationMatched) conversationsChecked += 1;
    }

    // A single fan has one conversation: if it was read, others do not matter.
    const incompleteMessage =
      conversationFailure && !(targetFanSenderId && conversationsChecked > 0)
        ? `${INSTAGRAM_SYNC_FAILED} ${describeMetaSyncFailure(conversationFailure)}`
        : null;

    if (shouldPersistConnectionStatus) {
      const statusResult = await updateInstagramMessengerSyncStatus(
        connection.id,
        {
          syncedAt,
          checkedConversations: conversationsChecked,
          importedInbound,
          importedOutbound,
          skippedDuplicates,
          importedMedia: 0,
          error: incompleteMessage,
          lastOutboundAt,
          // With a skipped conversation neither time nor cursor move on, so
          // its messages are fetched again next time.
          cursorUpdate: incompleteMessage
            ? { kind: "preserve" }
            : checkpoint?.completedSyncAt
            ? {
                kind: "complete",
                completedSyncAt: checkpoint.completedSyncAt,
              }
            : {
                kind: "partial",
                continuationAfter: checkpoint!.continuationAfter!,
                continuationStartedAt: checkpoint!.continuationStartedAt!,
              },
        },
      );
      if (statusResult.error) throw statusResult.error;
    }
    if (input.contactId && input.markInboundSeen) {
      await markContactInboundMessagesSeen({
        workspaceId: connection.workspace_id,
        contactId: input.contactId,
      });
    }
    if (input.revalidate) {
      revalidatePath("/channels");
      revalidatePath("/inbox");
      if (input.contactId) revalidatePath(`/fans/${input.contactId}`);
    }

    syncCounts.completed = !incompleteMessage;
    return {
      ok: !incompleteMessage,
      syncedAt,
      conversationsChecked,
      checkedConversations: conversationsChecked,
      checkedMessages,
      importedInbound,
      importedOutbound,
      importedMedia: 0,
      skippedDuplicates,
      errors: incompleteMessage ? [incompleteMessage] : [],
      syncLimit: messageFetchLimit,
      lastSyncAt:
        (incompleteMessage ? null : checkpoint?.completedSyncAt) ??
        connection.last_messenger_sync_at ??
        checkpoint?.intervalStartedAt ??
        syncedAt,
      continuationPending: Boolean(checkpoint?.continuationAfter),
      error: incompleteMessage,
    };
  } catch (failure) {
    const providerFailure = (
      failure as { metaFetchFailure?: MetaThrottleFailure } | null
    )?.metaFetchFailure;
    let message = `${INSTAGRAM_SYNC_FAILED} ${describeMetaSyncFailure(failure)}`;
    const alreadyPausedUntil = (
      failure as { instagramPausedUntil?: number } | null
    )?.instagramPausedUntil;
    if (alreadyPausedUntil) {
      // A stored text with this pause already carries the reason; keep it.
      const stored = connection.last_messenger_sync_error;
      message =
        stored && readMetaThrottleUntil(stored) === alreadyPausedUntil
          ? stored
          : throttledMessage(alreadyPausedUntil);
    } else if (isMetaThrottleFailure(providerFailure)) {
      const until = resolveMetaThrottleUntil(providerFailure);
      instagramRateLimiter.remember(connection, until);
      message = `${throttledMessage(until)} ${describeMetaSyncFailure(failure)}`;
    }
    if (shouldPersistConnectionStatus) {
      await persistSyncStatus(connection.id, syncedAt, message, true);
    }
    if (input.revalidate) revalidatePath("/channels");
    return syncError(syncedAt, message);
  } finally {
    console.info("Meta conversation sync counts", syncCounts);
  }
}

function throttledMessage(until: number): string {
  return `Instagram-Verlauf konnte nicht abgerufen werden. ${formatMetaThrottleNotice(until, "de", "Europe/Vienna")} ${formatMetaThrottleMarker(until)}`;
}

/** Meta refused one conversation (deleted, not permitted), not the account. */
function isSingleConversationFailure(error: unknown): boolean {
  const failure = (
    error as {
      metaFetchFailure?: { step?: string; status?: number; code?: unknown };
    } | null
  )?.metaFetchFailure;
  return (
    failure?.step === "messages" &&
    typeof failure.status === "number" &&
    failure.status !== 401 &&
    failure.code !== 102 &&
    failure.code !== 190 &&
    !isMetaThrottleFailure(failure)
  );
}

async function persistSyncStatus(
  connectionId: string,
  syncedAt: string,
  error: string,
  preserveCursor = false,
): Promise<void> {
  await updateInstagramMessengerSyncStatus(connectionId, {
    syncedAt,
    checkedConversations: 0,
    importedInbound: 0,
    importedOutbound: 0,
    skippedDuplicates: 0,
    importedMedia: 0,
    error,
    cursorUpdate: preserveCursor ? { kind: "preserve" } : undefined,
  });
}

function syncError(
  syncedAt: string,
  error: string,
): InstagramMessengerSyncResult {
  return {
    ...createEmptySocialSyncResult({
      ok: false,
      lastSyncAt: syncedAt,
      syncLimit: META_INITIAL_CHAT_BACKFILL_LIMIT,
      error,
    }),
    syncedAt,
    conversationsChecked: 0,
    error,
  };
}

async function getCurrentInstagramConnection(expectedConnectionId?: string) {
  const { data } = await getSupabaseServerUser();
  if (!data.user) return { connection: null, error: "Nicht angemeldet." };
  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (!workspaceResult.workspace)
    return { connection: null, error: "Kein Workspace gefunden." };
  if (!isMetaChannelEnabledForWorkspace(process.env, "instagram", workspaceResult.workspace.id))
    return { connection: null, error: INSTAGRAM_NOT_AVAILABLE };
  if (process.env.INSTAGRAM_LOGIN_MODE === "unified") {
    try { assertUnifiedOperator(process.env,data.user.id,workspaceResult.workspace.id); }
    catch { return {connection:null,error:"Instagram-Ziel nicht freigegeben."}; }
  }
  if (areDemoConnectionsDisabled(data.user, workspaceResult.workspace)) {
    return {
      connection: null,
      error:
        "Dieser Demo-Workspace ist öffentlich. Echte Kanalverbindungen sind hier deaktiviert.",
    };
  }
  if (!canManageMetaConnections(workspaceResult.workspace.role)) {
    return {
      connection: null,
      error: "Nur Workspace-Owner oder -Admins dürfen externe Konten verwalten.",
    };
  }
  const entitlement = await getWorkspaceProcessingEntitlement(
    workspaceResult.workspace.id,
  );
  if (entitlement.error || !entitlement.allowed) {
    return {
      connection: null,
      error: "Workspace-Verarbeitung ist nicht freigegeben.",
    };
  }
  const connectionsResult = await getWorkspaceSocialConnectionsServer(
    workspaceResult.workspace.id,
  );
  if (connectionsResult.error) {
    return {
      connection: null,
      error: "Instagram-Verbindung konnte nicht geladen werden.",
    };
  }
  return {
    connection:
      connectionsResult.connections.find(
        (entry) =>
          entry.platform === "instagram" &&
          entry.status === "connected" &&
          (!expectedConnectionId || entry.id === expectedConnectionId),
      ) ?? null,
    error: null,
  };
}

export async function inspectUnifiedInstagramIngress(activate = false) {
  try {
    const {connection,error} = await getCurrentInstagramConnection();
    if (error || !connection?.page_id || !connection.page_access_token_encrypted || !instagramUnifiedEnabled(process.env) || connection.external_account_name !== "fanmind.crm" || connection.oauth_login_type !== "instagram_unified_login") throw Error("target");
    const token = unwrapInstagramCredential(decryptToken(connection.page_access_token_encrypted)!,connection.page_id);
    const diagnostics = await verifyUnifiedInstagramCredential(token,connection.page_id);
    if (activate) await subscribeInstagramAccount(connection.page_id,token,"instagram_messages");
    const fields = await fetchInstagramSubscribedFields(connection.page_id,token);
    const messages = fields.includes("messages"), comments = fields.includes("comments");
    const saved = await updateInstagramWebhookSubscribed(connection.id,messages && comments);
    revalidatePath("/channels");
    const ok = messages && comments && !saved.error;
    return {ok,messages,comments,diagnostics,failureCode:ok?null:"instagram_subscription_readback_missing"};
  } catch (error) {
    const code = error instanceof Error && /^instagram_subscription_(get|post)_http_[1-5][0-9]{2}_code_(none|[0-9]{1,6})_subcode_(none|[0-9]{1,9})_reason_(field_unavailable|object_unavailable|permission_denied|other)$/u.test(error.message)
      ? error.message : "instagram_subscription_check_failed";
    return {ok:false,messages:false,comments:false,diagnostics:null,failureCode:code};
  }
}
export async function syncUnifiedInstagramComments() {
  try {
    const {connection,error} = await getCurrentInstagramConnection();
    if (error || !connection?.page_id || !connection.page_access_token_encrypted || !instagramUnifiedEnabled(process.env) || connection.external_account_name !== "fanmind.crm" || connection.oauth_login_type !== "instagram_unified_login") throw Error("target");
    const token = unwrapInstagramCredential(decryptToken(connection.page_access_token_encrypted)!,connection.page_id);
    await verifyUnifiedInstagramCredential(token,connection.page_id);
    const result = await fetchInstagramOwnComments(connection.page_id,token);
    for (const c of result.comments) {
      const stored = await createMetaWebhookConversationMessage({workspaceId:connection.workspace_id,sourcePlatform:"instagram",senderId:c.senderId,pageId:connection.page_id,recipientId:connection.page_id,authorLabel:c.username,content:c.text,messageType:"comment",sourceType:"instagram_comments",externalMessageId:c.id,externalCommentId:c.id,externalPostId:c.postId,externalThreadId:`${c.postId}:${c.senderId}`,sourceUrl:c.url,replyTargetUrl:c.url,receivedAt:c.timestamp});
      if (stored.error) throw stored.error;
    }
    revalidatePath("/channels");
    return {ok:true,posts:result.posts,comments:result.comments.length,mediaEvidence:result.mediaEvidence};
  } catch { return {ok:false,posts:0,comments:0,mediaEvidence:[]}; }
}

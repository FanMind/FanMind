export type MetaReplyPlatform = "facebook" | "instagram";
export type MetaSendStatus = "sending" | "accepted" | "failed" | "unknown";

export const FACEBOOK_MAX_REPLY_LENGTH: number;
export const INSTAGRAM_MAX_REPLY_BYTES: number;

export function evaluateMetaReplyWindow(
  lastInboundAt: string | null | undefined,
  now?: number,
): { open: boolean; closesAt: string | null };

export function isMetaReplyEnabledForWorkspace(
  environment: Record<string, string | undefined> | undefined,
  workspaceId: string,
): boolean;

export function isMetaReplyTextAllowed(platform: string, text: unknown): boolean;

export function replyTargetFromThread(
  platform: string,
  threadId: string | null | undefined,
  pageId: string,
): { recipientId?: string; conversationId?: string } | null;

export type MetaReplyContext = {
  platform: MetaReplyPlatform;
  connection: { id: string; page_id: string; page_name: string | null; page_access_token_encrypted: string };
  conversation: { id: string; contact_id: string; external_thread_id: string };
  lastInboundAt: string | null;
  lastInboundMessageId: string | null;
};

export type MetaSendClaim =
  | { outcome: "claimed"; id: string }
  | { outcome: "duplicate"; status: MetaSendStatus }
  | { outcome: "repeat" }
  | { outcome: "unavailable" };

export function classifyMetaSendResponse(result: {
  ok: boolean;
  status: number;
  code: number | null;
  subcode: number | null;
  payload: unknown;
}): { status: "accepted" | "failed" | "unknown"; messageId: string | null; errorCode: string | null };

export function sendMetaReply(
  input: {
    workspaceId: string;
    userId: string;
    conversationId: unknown;
    requestKey: unknown;
    text: unknown;
    confirmed: boolean;
  },
  deps: {
    fetch: typeof fetch;
    now?: () => number;
    isChannelEnabled: (platform: MetaReplyPlatform) => boolean;
    decryptToken: (platform: MetaReplyPlatform, connection: MetaReplyContext["connection"]) => string | null;
    loadContext: (input: { workspaceId: string; conversationId: string }) => Promise<MetaReplyContext | null>;
    claimSend: (input: {
      workspaceId: string;
      platform: MetaReplyPlatform;
      socialConnectionId: string;
      conversationId: string;
      requestKey: string;
      contentSha256: string;
      userId: string;
      repeatBlockedSince: string;
    }) => Promise<MetaSendClaim>;
    finishSend: (input: {
      id: string;
      status: "accepted" | "failed" | "unknown";
      providerMessageId: string | null;
      errorCode: string | null;
    }) => Promise<void>;
    saveOutbound: (input: {
      workspaceId: string;
      platform: MetaReplyPlatform;
      connection: MetaReplyContext["connection"];
      conversation: MetaReplyContext["conversation"];
      messageId: string;
      content: string;
    }) => Promise<boolean>;
  },
): Promise<{ status: MetaSendStatus; errorCode: string | null }>;
export function selectMetaReplyBoxes<
  Message extends {
    direction?: string | null;
    source_platform?: string | null;
    message_type?: string | null;
    source_type?: string | null;
    external_message_id?: string | null;
    conversation_id?: string | null;
  },
>(
  environment: Record<string, string | undefined>,
  workspaceId: string,
  messages: readonly Message[],
): Array<{ platform: "facebook" | "instagram"; lastInbound: Message & { conversation_id: string } }>;

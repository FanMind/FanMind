export const WHATSAPP_REPLY_WINDOW_MILLISECONDS: number;
export const WHATSAPP_REPEAT_BLOCK_MILLISECONDS: number;
export const WHATSAPP_MAX_REPLY_LENGTH: number;

export function isWhatsAppEnabledForWorkspace(
  environment: Record<string, string | undefined> | undefined,
  workspaceId: string,
): boolean;

export function evaluateWhatsAppReplyWindow(
  lastInboundAt: string | null | undefined,
  now?: number,
): { open: boolean; closesAt: string | null };

export function recipientFromThread(
  threadId: string | null | undefined,
  connectionId: string,
  phoneNumberId: string,
): string | null;

export type WhatsAppSendStatus = "sending" | "accepted" | "failed" | "unknown";

export type WhatsAppReplyContext = {
  connection: { id: string; page_id: string; page_access_token_encrypted: string };
  conversation: { id: string; contact_id: string; external_thread_id: string };
  lastInboundAt: string | null;
};

export type WhatsAppSendClaim =
  | { outcome: "claimed"; id: string }
  | { outcome: "duplicate"; status: WhatsAppSendStatus }
  | { outcome: "repeat" }
  | { outcome: "unavailable" };

export function classifyWhatsAppSendResponse(result: {
  ok: boolean;
  status: number;
  code: number | null;
  payload: unknown;
}): { status: "accepted" | "failed" | "unknown"; messageId: string | null; errorCode: string | null };

export function sendWhatsAppReply(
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
    decryptToken: (value: string) => string | null;
    loadContext: (input: { workspaceId: string; conversationId: string }) => Promise<WhatsAppReplyContext | null>;
    claimSend: (input: {
      workspaceId: string;
      socialConnectionId: string;
      conversationId: string;
      requestKey: string;
      contentSha256: string;
      userId: string;
      repeatBlockedSince: string;
    }) => Promise<WhatsAppSendClaim>;
    finishSend: (input: {
      id: string;
      status: "accepted" | "failed" | "unknown";
      providerMessageId: string | null;
      errorCode: string | null;
    }) => Promise<void>;
    saveOutbound: (input: {
      workspaceId: string;
      conversation: WhatsAppReplyContext["conversation"];
      messageId: string;
      content: string;
    }) => Promise<boolean>;
  },
): Promise<{ status: WhatsAppSendStatus; errorCode: string | null }>;

export function connectWhatsAppNumber(
  input: {
    workspaceId: string;
    userId: string;
    phoneNumberId: unknown;
    businessAccountId: unknown;
    accessToken: unknown;
    pin?: unknown;
  },
  deps: {
    fetch: typeof fetch;
    encryptToken: (value: string) => string | null;
    precheck: (input: { workspaceId: string; phoneNumberId: string }) => Promise<"ready" | "schema" | "other_connection" | "number_taken" | "lookup">;
    saveConnection: (input: {
      workspaceId: string;
      userId: string;
      phoneNumberId: string;
      businessAccountId: string;
      displayName: string;
      accountName: string;
      tokenEncrypted: string;
      tokenLastFour: string;
    }) => Promise<boolean>;
  },
): Promise<{ ok: boolean; errorCode: string | null }>;

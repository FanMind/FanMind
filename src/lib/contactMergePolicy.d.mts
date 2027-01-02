export function contactMergeOutcome(
  error: Error | null,
): "merged" | "blocked" | "busy" | "failed";

export type WhatsAppPhoneContact = {
  id: string;
  whatsapp_phone?: string | null;
  source_platform?: string | null;
  handle?: string | null;
  status?: string | null;
};

export function isMergePhoneTaken(
  contacts: WhatsAppPhoneContact[],
  holders: WhatsAppPhoneContact[],
  targetId: string,
  sourceIds: string[],
): boolean;

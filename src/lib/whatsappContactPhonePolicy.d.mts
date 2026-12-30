export function normalizeInternationalPhone(value: unknown): string | null;
export function phoneFromWhatsAppContact(
  contact: { source_platform?: string | null; handle?: string | null } | null | undefined,
): string | null;
export function saveContactPhone(
  input: { workspaceId: string; contactId: string; value: unknown },
  deps: {
    findOwner: (input: { workspaceId: string; phone: string }) => Promise<{ contactIds: string[]; archivedThreads?: WhatsAppThreadRef[]; error: boolean }>;
    relink?: (input: { workspaceId: string; phone: string; threads: WhatsAppThreadRef[] }) => Promise<boolean>;
    update: (input: { workspaceId: string; contactId: string; phone: string | null }) => Promise<"saved" | "taken" | "unavailable">;
  },
): Promise<"saved" | "saved_history_pending" | "removed" | "invalid" | "taken" | "unavailable">;
export type WhatsAppThreadRef = { socialConnectionId: string; phoneNumberId: string };
type MergeContact = { id: string; source_platform?: string | null; handle?: string | null };
export function transferWhatsAppPhoneOnMerge(
  input: { workspaceId: string; source: MergeContact; target: MergeContact; required: boolean },
  deps: {
    read: (workspaceId: string, contactId: string) => Promise<{ phone: string | null; error: boolean }>;
    update: (input: { workspaceId: string; contactId: string; phone: string | null }) => Promise<"saved" | "taken" | "unavailable">;
  },
): Promise<{ ok: boolean; note: string | null }>;

export type ContactLinkRow = {
  id: string;
  workspace_id: string;
  display_name: string;
  handle: string | null;
  source_platform: string | null;
  status: string | null;
  internal_notes: string | null;
};

export type ContactDeletionEntry = {
  id: string;
  name: string;
  handle: string | null;
  platform: string | null;
  archived: boolean;
  otherName: boolean;
};

export type ContactDeletionPlan = {
  ids: string[];
  entries: ContactDeletionEntry[];
  platforms: Array<string | null>;
  archivedCount: number;
  lookalikeCount: number;
};

export function channelParentId(contact: { internal_notes?: string | null }): string | null;
export function keepChannelLink(contact: { internal_notes?: string | null }, notes: string): string;
export function channelEntryNote(parentContactId: string): string;
type NotedContact = { status?: string | null; internal_notes?: string | null };
export function archiveNoteLine(reason: string | null | undefined, status: string | null | undefined): string;
export function statusBeforeArchive(contact: NotedContact): string;
export function hasMergedContacts(contact: NotedContact): boolean;
export function isArchived(contact: NotedContact): boolean;
export function mergedIntoId(contact: { status?: string | null; internal_notes?: string | null }): string | null;
export function pickPrimaryContact<T extends { internal_notes?: string | null }>(contacts: T[]): T;
export function loadWorkspaceContactLinks(input: {
  fetchImpl: typeof fetch;
  tableUrl: string;
  headers: HeadersInit;
  workspaceId: string;
  signal?: AbortSignal;
}): Promise<ContactLinkRow[] | null>;
export function planContactDeletion(input: {
  contacts: ContactLinkRow[];
  contactId: string;
  workspaceId: string;
  alsoFrom?: string[];
}): ContactDeletionPlan;
export function deletionConfirmation(input: {
  plan: ContactDeletionPlan;
  locale: "de" | "en";
  channelLabel: (platform: string | null) => string;
}): string;

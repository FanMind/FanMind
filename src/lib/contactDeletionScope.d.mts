export type ContactLinkRow = {
  id: string;
  workspace_id: string;
  display_name: string;
  handle: string | null;
  source_platform: string | null;
  status: string | null;
  internal_notes: string | null;
};

export type ContactDeletionPlan = {
  ids: string[];
  platforms: Array<string | null>;
  archivedCount: number;
  lookalikeCount: number;
};

export function channelEntryNote(parentContactId: string): string;
export function mergedChannelEntryNote(targetContactId: string): string;
export function pickPrimaryContact<T extends { internal_notes?: string | null }>(contacts: T[]): T;
export function loadWorkspaceContactLinks(input: {
  fetchImpl: typeof fetch;
  tableUrl: string;
  headers: HeadersInit;
  workspaceId: string;
}): Promise<ContactLinkRow[] | null>;
export function planContactDeletion(input: {
  contacts: ContactLinkRow[];
  contactId: string;
  workspaceId: string;
  groupKey: (contact: ContactLinkRow) => string;
}): ContactDeletionPlan;

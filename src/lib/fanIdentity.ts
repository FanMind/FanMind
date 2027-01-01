import { channelParentId } from "@/lib/contactDeletionScope.mjs";
import { type ContactRow } from "@/lib/supabase/server";

export function normalizeFanIdentity(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function getContactGroupIdentity(contact: ContactRow): string | null {
  const value = (contact as ContactRow & { group_identity?: string | null }).group_identity;
  const normalized = normalizeFanIdentity(value);

  return normalized ? `group:${normalized}` : null;
}

type KnownContacts = ReadonlyMap<string, ContactRow>;

export function indexContacts(contacts: ContactRow[]): KnownContacts {
  return new Map(contacts.map((contact) => [contact.id, contact]));
}

/** The contact that the stored channel links lead to; a link may pass several entries. */
function rootContactId(contact: ContactRow, known?: KnownContacts): string {
  const seen = new Set([contact.id]);
  let id = contact.id;
  let parent = channelParentId(contact);
  while (parent && !seen.has(parent)) {
    seen.add(parent);
    id = parent;
    const next = known?.get(parent);
    parent = next ? channelParentId(next) : null;
  }
  return id;
}

/**
 * Entries with the same key are shown as one fan. A name alone never links two
 * entries, they can be different people: without a handle only a stored link counts.
 */
export function getFanGroupKey(contact: ContactRow, known?: KnownContacts): string {
  const groupIdentity = getContactGroupIdentity(contact);

  if (groupIdentity) {
    return groupIdentity;
  }

  const nameKey = normalizeFanIdentity(contact.display_name);
  const handleKey = normalizeFanIdentity(contact.handle);

  if (nameKey && handleKey) {
    return `name-handle:${nameKey}:${handleKey}`;
  }

  if (handleKey) {
    return `handle:${handleKey}`;
  }

  return `contact:${rootContactId(contact, known)}`;
}

export function countUniqueFans(contacts: ContactRow[]): number {
  const known = indexContacts(contacts);
  return new Set(contacts.map((contact) => getFanGroupKey(contact, known))).size;
}

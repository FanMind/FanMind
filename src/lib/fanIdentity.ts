import { channelParentId } from "@/lib/contactDeletionScope.mjs";
import { type ContactRow } from "@/lib/supabase/server";

export function normalizeFanIdentity(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    // Letters of every script count, or different names would look the same.
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/** A value without letters or digits is the same only when it is written the same. */
export function isSameFanIdentity(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const identity = normalizeFanIdentity(left);
  return identity
    ? identity === normalizeFanIdentity(right)
    : (left ?? "").trim() === (right ?? "").trim();
}

export function getContactGroupIdentity(contact: ContactRow): string | null {
  const value = (contact as ContactRow & { group_identity?: string | null }).group_identity;
  const normalized = normalizeFanIdentity(value);

  return normalized ? `group:${normalized}` : null;
}

/** The same name with the same handle; a name alone can be different people. */
function sharedIdentity(contact: ContactRow): string | null {
  const groupIdentity = getContactGroupIdentity(contact);
  if (groupIdentity) return groupIdentity;
  const handleKey = normalizeFanIdentity(contact.handle);
  if (!handleKey) return null;
  const nameKey = normalizeFanIdentity(contact.display_name);
  return nameKey ? `name-handle:${nameKey}:${handleKey}` : `handle:${handleKey}`;
}

type FanIndex = ReadonlyMap<string, string>;

/**
 * The fan key of every contact. Entries belong together through the stored
 * channel link, whatever their handles are, or through a shared identity; both
 * also lead over several entries.
 */
export function indexContacts(contacts: ContactRow[]): FanIndex {
  const parents = new Map<string, string>();
  const find = (node: string): string => {
    let root = node;
    while (parents.has(root)) root = parents.get(root)!;
    // Shorten the path for the next lookup.
    for (let next = node; next !== root; ) {
      const following = parents.get(next)!;
      parents.set(next, root);
      next = following;
    }
    return root;
  };
  const join = (left: string, right: string) => {
    const [first, second] = [find(left), find(right)].sort();
    if (first !== second) parents.set(second, first);
  };

  for (const contact of contacts) {
    const node = `contact:${contact.id}`;
    const parentId = channelParentId(contact);
    // The linked contact counts even when it is not in this list.
    if (parentId) join(node, `contact:${parentId}`);
    const identity = sharedIdentity(contact);
    if (identity) join(node, identity);
  }
  return new Map(contacts.map(({ id }) => [id, find(`contact:${id}`)]));
}

/** Entries of one index with the same key are shown as one fan. */
export function getFanGroupKey(contact: ContactRow, index: FanIndex): string {
  return index.get(contact.id) ?? `contact:${contact.id}`;
}

export function countUniqueFans(contacts: ContactRow[]): number {
  return new Set(indexContacts(contacts).values()).size;
}

// Contact merge: only the atomic database function, see
// 20261231160000_merge_workspace_contacts.sql. Without it nothing is merged.

// Refusals that leave every row unchanged and that the user can understand.
const BLOCKED = /contact_merge_(?:target_archived|source_merged_elsewhere|source_archived)\b/u;
// Another change held a row: nothing was changed, a repeat can succeed.
const BUSY = /contact_merge_busy\b/u;

/** Returns "merged", "blocked", "busy" or "failed". */
export function contactMergeOutcome(error) {
  if (!error) return "merged";
  if (BUSY.test(error.message)) return "busy";
  return BLOCKED.test(error.message) ? "blocked" : "failed";
}

const WHATSAPP_HANDLE = /^[0-9A-Fa-f-]{36}:([1-9][0-9]{6,14})$/u;

const isArchivedEntry = (contact) => String(contact.status ?? "").toLowerCase() === "archived";

// The number as merge_workspace_contacts() reads it: stored, else from the handle.
function whatsAppNumber(contact) {
  if (contact.whatsapp_phone) return contact.whatsapp_phone;
  const digits = contact.source_platform === "whatsapp" && WHATSAPP_HANDLE.exec(contact.handle ?? "")?.[1];
  return digits ? `+${digits}` : null;
}

/**
 * True when the merge would give the target a number that another active contact
 * holds. `contacts` are the merged entries, `holders` all entries with a number.
 */
export function isMergePhoneTaken(contacts, holders, targetId, sourceIds) {
  const byId = new Map(contacts.map((contact) => [contact.id, contact]));
  const target = byId.get(targetId);
  let targetNumber = target ? whatsAppNumber(target) : null;
  // The target and entries merged before are no other holder.
  const merged = new Set([targetId]);
  for (const [index, id] of sourceIds.entries()) {
    const source = byId.get(id);
    if (!source || merged.has(id) || (index > 0 && isArchivedEntry(source))) continue;
    merged.add(id);
    const number = whatsAppNumber(source);
    if (!number || (targetNumber && targetNumber !== number)) continue;
    if (holders.some((holder) =>
      holder.whatsapp_phone === number && !merged.has(holder.id) && !isArchivedEntry(holder))) return true;
    targetNumber = number;
  }
  return false;
}

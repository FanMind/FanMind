// Which contact rows belong to one fan. Only links that FanMind has stored in
// internal_notes count, never equal names or handles.

// Written by both merge paths as the last archive line of the source.
const MERGED_INTO = /^\[Archiviert\] Zusammengeführt in Kontakt ([A-Za-z0-9-]+)\.$/u;
// Written as the only note of a further channel entry. It counts as first line
// only: copies that a merge puts into other notes are never the first line.
const CHANNEL_OF = /^\[Kanaleintrag\] (?:Aus dem Zusammenführen in|Weiterer Kanal von) Kontakt ([A-Za-z0-9-]+)\.$/u;
const COLUMNS = "id,workspace_id,display_name,handle,source_platform,status,internal_notes";
const PAGE_SIZE = 1000;

export function channelEntryNote(parentContactId) {
  return `[Kanaleintrag] Weiterer Kanal von Kontakt ${parentContactId}.`;
}

export function mergedChannelEntryNote(targetContactId) {
  return `[Kanaleintrag] Aus dem Zusammenführen in Kontakt ${targetContactId}.`;
}

function noteLines(contact) {
  return String(contact?.internal_notes ?? "").split("\n").map((line) => line.trim());
}

function isArchived(contact) {
  return String(contact?.status ?? "").trim().toLowerCase() === "archived";
}

function mergedIntoId(contact) {
  if (!isArchived(contact)) return null;
  const last = noteLines(contact).filter((line) => line.startsWith("[Archiviert]")).at(-1);
  return last?.match(MERGED_INTO)?.[1] ?? null;
}

// A merged source belongs to its merge target only, whatever it was before.
function linkedContactId(contact) {
  return mergedIntoId(contact) ?? noteLines(contact)[0].match(CHANNEL_OF)?.[1] ?? null;
}

/** The entry of a fan that holds the data: a merge target, else no channel entry. */
export function pickPrimaryContact(contacts) {
  return (
    contacts.find((contact) =>
      noteLines(contact).some((line) => line.endsWith("wurde in diesen Kontakt zusammengeführt.")),
    ) ??
    contacts.find((contact) => !CHANNEL_OF.test(noteLines(contact)[0])) ??
    contacts[0]
  );
}

/**
 * All entries of the Workspace, archived ones included, or null when they could
 * not be read completely.
 */
export async function loadWorkspaceContactLinks({ fetchImpl, tableUrl, headers, workspaceId }) {
  const rows = new Map();
  for (;;) {
    const url = new URL(tableUrl);
    url.searchParams.set("workspace_id", `eq.${workspaceId}`);
    url.searchParams.set("select", COLUMNS);
    url.searchParams.set("order", "id.asc");
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("offset", String(rows.size));
    const response = await fetchImpl(url, { headers, cache: "no-store" }).catch(() => null);
    if (!response?.ok) return null;
    const page = await response.json().catch(() => null);
    if (!Array.isArray(page)) return null;
    // The server may cap a page below PAGE_SIZE, so only an empty page ends it.
    const before = rows.size;
    for (const row of page) {
      if (row?.workspace_id !== workspaceId || typeof row.id !== "string") return null;
      rows.set(row.id, row);
    }
    if (rows.size === before) return [...rows.values()];
  }
}

/**
 * The entries to delete together with contactId. ids is ordered for deletion:
 * contactId comes last and what remains after a failure stays linked to it, so
 * the same button finds the rest again. lookalikes are entries that look like
 * the same fan (same groupKey) but have no stored link; they are never deleted.
 */
export function planContactDeletion({ contacts, contactId, workspaceId, groupKey }) {
  const rows = new Map(
    contacts.filter((row) => row.workspace_id === workspaceId).map((row) => [row.id, row]),
  );
  // A link to an already deleted contact still connects the entries behind it.
  const links = new Map();
  const connect = (from, to) => links.set(from, (links.get(from) ?? new Set()).add(to));
  for (const row of rows.values()) {
    const linked = linkedContactId(row);
    if (!linked || linked === row.id) continue;
    connect(row.id, linked);
    connect(linked, row.id);
  }
  const found = new Set([contactId]);
  for (const id of found) {
    for (const next of links.get(id) ?? []) found.add(next);
  }
  const ids = [...found].filter((id) => id === contactId || rows.has(id)).reverse();
  const entries = ids.map((id) => rows.get(id)).filter(Boolean);
  const keys = new Set(entries.map(groupKey));
  const lookalikes = [...rows.values()].filter(
    (row) => !found.has(row.id) && keys.has(groupKey(row)) && !rows.has(mergedIntoId(row)),
  );
  return {
    ids,
    platforms: entries.map((row) => row.source_platform),
    archivedCount: entries.filter(isArchived).length,
    lookalikeCount: lookalikes.length,
  };
}

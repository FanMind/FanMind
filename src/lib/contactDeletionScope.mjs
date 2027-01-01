// Which contact rows belong to one fan. Only links that FanMind has stored in
// internal_notes count, never equal names or handles.

// Written by the merge as the last archive line of the source.
const MERGED_INTO = /^\[Archiviert\] Zusammengeführt in Kontakt ([A-Za-z0-9-]+)\.$/u;
// Written as the only note of a further channel entry. It counts as first line
// only: copies that a merge puts into other notes are never the first line.
const CHANNEL_OF = /^\[Kanaleintrag\] (?:Aus dem Zusammenführen in|Weiterer Kanal von) Kontakt ([A-Za-z0-9-]+)\.$/u;
const COLUMNS = "id,workspace_id,display_name,handle,source_platform,status,internal_notes";
const PAGE_SIZE = 1000;

export function channelEntryNote(parentContactId) {
  return `[Kanaleintrag] Weiterer Kanal von Kontakt ${parentContactId}.`;
}

function noteLines(contact) {
  return String(contact?.internal_notes ?? "").split("\n").map((line) => line.trim());
}

const STATUS_BEFORE = / \(Status vorher: ([^()]+)\)$/u;

/** The archive line; it keeps the status that bringing the fan back restores. */
export function archiveNoteLine(reason, status) {
  const before = String(status ?? "").replace(/[()\s]+/gu, " ").trim();
  return `[Archiviert] ${reason || "Kontakt wurde manuell archiviert."}${before ? ` (Status vorher: ${before})` : ""}`;
}

/** Entries archived before the status was kept become "active". */
export function statusBeforeArchive(contact) {
  const last = noteLines(contact).filter((line) => line.startsWith("[Archiviert]")).at(-1);
  const status = last?.match(STATUS_BEFORE)?.[1];
  return status && status.toLowerCase() !== "archived" ? status : "active";
}

/** True for a fan that other contacts were merged into. */
export function hasMergedContacts(contact) {
  return noteLines(contact).some((line) => line.endsWith("wurde in diesen Kontakt zusammengeführt."));
}

export function isArchived(contact) {
  return String(contact?.status ?? "").trim().toLowerCase() === "archived";
}

/** The contact that an archived entry was merged into, else null. */
export function mergedIntoId(contact) {
  if (!isArchived(contact)) return null;
  const last = noteLines(contact).filter((line) => line.startsWith("[Archiviert]")).at(-1);
  return last?.match(MERGED_INTO)?.[1] ?? null;
}

// A merged source belongs to its merge target only, whatever it was before.
function linkedContactId(contact) {
  return mergedIntoId(contact) ?? channelParentId(contact);
}

/** The entry of a fan that holds the data: a merge target, else no channel entry. */
export function pickPrimaryContact(contacts) {
  return (
    contacts.find(hasMergedContacts) ??
    contacts.find((contact) => !CHANNEL_OF.test(noteLines(contact)[0])) ??
    contacts[0]
  );
}

/**
 * All entries of the Workspace, archived ones included, or null when they could
 * not be read completely.
 */
export async function loadWorkspaceContactLinks({ fetchImpl, tableUrl, headers, workspaceId, signal }) {
  const rows = new Map();
  let lastId = "";
  for (;;) {
    const url = new URL(tableUrl);
    url.searchParams.set("workspace_id", `eq.${workspaceId}`);
    url.searchParams.set("select", COLUMNS);
    url.searchParams.set("order", "id.asc");
    url.searchParams.set("limit", String(PAGE_SIZE));
    // By id, not by offset: a row deleted meanwhile must not hide another one.
    if (lastId) url.searchParams.set("id", `gt.${lastId}`);
    const response = await fetchImpl(url, { headers, cache: "no-store", signal }).catch(() => null);
    if (!response?.ok) return null;
    const page = await response.json().catch(() => null);
    if (!Array.isArray(page)) return null;
    // The server may cap a page below PAGE_SIZE, so only an empty page ends it.
    if (!page.length) return [...rows.values()];
    for (const row of page) {
      // A repeated id means the pages do not advance: never a partial list.
      if (row?.workspace_id !== workspaceId || typeof row.id !== "string" || rows.has(row.id)) return null;
      rows.set(row.id, row);
    }
    lastId = page.at(-1).id;
  }
}

// Only for naming look-alikes and other names, never for linking.
function textKey(value) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Names that FanMind itself gives to unknown senders say nothing about a person.
const PLACEHOLDER_NAME = /^(?:website besucher|(?:facebook|instagram|tiktok|telegram) nutzer|whatsapp kontakt)(?: \d+)*$/u;

function nameKey(contact) {
  return textKey(contact?.display_name);
}

function sharedNameKey(contact) {
  const name = nameKey(contact);
  return PLACEHOLDER_NAME.test(name) ? "" : name;
}

/** The contact that a further channel entry was created for, else null. */
export function channelParentId(contact) {
  return noteLines(contact)[0].match(CHANNEL_OF)?.[1] ?? null;
}

/** Edited notes keep the channel link, or the entry would be listed as a fan of its own. */
export function keepChannelLink(contact, notes) {
  const parent = channelParentId(contact);
  return !parent || channelParentId({ internal_notes: notes }) === parent
    ? notes
    : `${noteLines(contact)[0]}\n${notes}`;
}

/**
 * A channel entry that was switched off has no link of its own to a later merge
 * of the rest of the fan. It follows its channel entries when none of them is
 * active any more and all merged ones went to the same contact.
 */
function retiredChannelLinks(rows) {
  const children = new Map();
  for (const row of rows.values()) {
    const parent = channelParentId(row);
    if (parent) children.set(parent, [...(children.get(parent) ?? []), row]);
  }
  return [...children].flatMap(([parentId, entries]) => {
    const parent = rows.get(parentId);
    if (!parent || !isArchived(parent) || mergedIntoId(parent) || !entries.every(isArchived)) return [];
    const merged = entries.filter(mergedIntoId);
    return new Set(merged.map(mergedIntoId)).size === 1
      ? merged.map((entry) => [entry.id, parentId])
      : [];
  });
}

const LISTED_ENTRIES = 10;

// Stored values stay on their own line; long sender ids show their last digits.
function shown(value) {
  const text = String(value ?? "").replace(/\s+/gu, " ").trim();
  if (/^(?:[0-9a-f-]{36}:\d+|\d{14,})$/iu.test(text)) return `…${text.slice(-6)}`;
  return text.length > 60 ? `${text.slice(0, 59)}…` : text;
}

/** The text of the confirmation before "delete contact and data". */
export function deletionConfirmation({ plan, locale, channelLabel }) {
  const en = locale === "en";
  const question = en
    ? "Permanently delete this contact and all related conversations, messages, knowledge, follow-ups, analyses and confirmed commercial evidence?"
    : "Diesen Kontakt und alle zugehörigen Conversations, Nachrichten, Wissenseinträge, Follow-ups, Analysen und bestätigten Commercial-Belege endgültig löschen?";
  const count = plan.ids.length;
  const heading = en
    ? `Entries to be deleted: ${count}`
    : `Zu löschende Einträge: ${count}`;
  const lines = plan.entries.slice(0, LISTED_ENTRIES).map((entry) => {
    const details = [
      shown(entry.handle) || (en ? "no handle" : "kein Handle"),
      channelLabel(entry.platform),
      ...(entry.archived ? [en ? "archived" : "archiviert"] : []),
    ].join(", ");
    const warning = entry.otherName ? (en ? "DIFFERENT NAME: " : "ANDERER NAME: ") : "";
    return `- ${warning}${shown(entry.name) || (en ? "no name" : "ohne Namen")} (${details})`;
  });
  const more = plan.entries.length - lines.length;
  if (more > 0) lines.push(en ? `and ${more} more` : `und ${more} weitere`);
  const kept = plan.lookalikeCount
    ? en
      ? `\n\nNot deleted: ${plan.lookalikeCount} more with the same name or handle that are not reliably linked.`
      : `\n\nNicht gelöscht: ${plan.lookalikeCount} weitere mit gleichem Namen oder Handle, die nicht sicher verknüpft sind.`
    : "";
  return `${question}\n\n${heading}\n${lines.join("\n")}${kept}`;
}

/**
 * The entries to delete together with contactId. ids is ordered for deletion:
 * contactId comes last and what remains after a failure stays linked to it, so
 * the same button finds the rest again. lookalikes are entries with the same
 * name or the same handle but without a stored link; they are never deleted.
 */
export function planContactDeletion({ contacts, contactId, workspaceId, alsoFrom = [] }) {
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
  for (const [entryId, parentId] of retiredChannelLinks(rows)) {
    connect(entryId, parentId);
    connect(parentId, entryId);
  }
  const found = new Set([contactId, ...alsoFrom]);
  for (const id of found) {
    for (const next of links.get(id) ?? []) found.add(next);
  }
  const ids = [...found].filter((id) => id === contactId || rows.has(id)).reverse();
  const entries = ids.map((id) => rows.get(id)).filter(Boolean);
  const names = new Set(entries.map(sharedNameKey).filter(Boolean));
  const handles = new Set(entries.map((row) => textKey(row.handle)).filter(Boolean));
  const lookalikes = [...rows.values()].filter(
    (row) =>
      !found.has(row.id) &&
      (names.has(sharedNameKey(row)) || handles.has(textKey(row.handle))) &&
      !rows.has(mergedIntoId(row)),
  );
  // The clicked entry first, then other names, so a cut list cannot hide them.
  const anchorName = nameKey(rows.get(contactId));
  const listed = entries
    .map((row) => ({
      id: row.id,
      name: row.display_name,
      handle: row.handle,
      platform: row.source_platform,
      archived: isArchived(row),
      otherName: nameKey(row) !== anchorName,
    }))
    .sort((left, right) =>
      Number(right.id === contactId) - Number(left.id === contactId) ||
      Number(right.otherName) - Number(left.otherName));
  return {
    ids,
    entries: listed,
    platforms: entries.map((row) => row.source_platform),
    archivedCount: entries.filter(isArchived).length,
    lookalikeCount: lookalikes.length,
  };
}

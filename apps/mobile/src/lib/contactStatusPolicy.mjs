// Archived fans are managed on fanmind.ch. Their data stays stored; the app only
// leaves them out while reading.

// PostgREST filter for contacts: a contact without a status is not archived.
export const ACTIVE_CONTACT_FILTER = "status.is.null,status.not.ilike.archived";

// The same labels as on fanmind.ch.
const CONTACT_STATUS_LABELS = Object.freeze({
  new: "Neu",
  warm: "Warm",
  vip: "VIP",
  buyer: "Käufer",
  inactive: "Inaktiv",
  do_not_push: "Nicht drängen",
  active: "Aktiv",
  follow_up: "Follow-up",
  paused: "Pausiert",
  archived: "Archiviert",
});

export function isArchivedContactStatus(status) {
  return String(status ?? "").toLowerCase() === "archived";
}

/** Unknown values are shown as they are stored. */
export function contactStatusLabel(status) {
  const value = String(status ?? "");
  if (!value) return CONTACT_STATUS_LABELS.new;
  const key = value.toLowerCase();
  return Object.hasOwn(CONTACT_STATUS_LABELS, key) ? CONTACT_STATUS_LABELS[key] : value;
}

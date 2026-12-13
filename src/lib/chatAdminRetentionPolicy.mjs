// ChatAdmin retention concept (Aufgabe 19): pure classification only.
// This is a concept, not a deletion feature: nothing is ever deleted by
// this module, and every decision stays "retain" or "review_required".
// Final periods need legal confirmation (Bernd/Anwalt) before any real
// deletion process may exist; deletion itself is a separate owner action.
export class ChatAdminRetentionError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminRetentionError";
    this.code = code;
  }
}

function fail(code) {
  throw new ChatAdminRetentionError(code);
}

// Concept defaults only; each entry stays a proposal until legal sign-off.
export const CHAT_ADMIN_RETENTION_CONCEPT = Object.freeze({
  requires_legal_confirmation: true,
  deletion_execution_allowed: false,
  periods_days: Object.freeze({
    orders: 3650, // billing records lean on tax retention; legal decides
    settlements: 3650,
    fans: 730,
    conversations: 365,
    media: 365,
    knowledge: 730,
  }),
});

const DAY_MS = 86_400_000;

// item: { kind, createdAt } -> retain | review_required (never delete)
export function evaluateChatAdminRetention(item, now = new Date()) {
  if (!item || typeof item !== "object" || Array.isArray(item)) fail("retention_item_invalid");
  const kind = typeof item.kind === "string" ? item.kind : "";
  const period = CHAT_ADMIN_RETENTION_CONCEPT.periods_days[kind];
  if (!period) fail("retention_kind_unknown");
  const created = item.createdAt instanceof Date ? item.createdAt.getTime() : Date.parse(item.createdAt ?? "");
  const current = now instanceof Date ? now.getTime() : typeof now === "number" ? now : Date.parse(now ?? "");
  if (!Number.isFinite(created) || !Number.isFinite(current)) fail("retention_time_invalid");
  const ageDays = Math.floor((current - created) / DAY_MS);
  const due = ageDays >= period;
  return Object.freeze({
    kind,
    decision: due ? "review_required" : "retain",
    age_days: Math.max(0, ageDays),
    period_days: period,
    deletion_execution_allowed: false,
    requires_legal_confirmation: true,
  });
}

export function summarizeChatAdminRetention(items, now = new Date()) {
  if (!Array.isArray(items)) fail("retention_items_invalid");
  const summary = { retain: 0, review_required: 0 };
  for (const item of items) summary[evaluateChatAdminRetention(item, now).decision] += 1;
  return Object.freeze({ ...summary, deletion_execution_allowed: false });
}

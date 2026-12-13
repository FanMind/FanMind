// ChatAdmin due-reminder policy (faellige offene Zahlung / Custom).
// Pure policy: no I/O, no sending. Fail closed: paid/completed items,
// future items and items without a provable due date are never due.

export class ChatAdminReminderError extends Error {
  constructor(code) {
    super(code);
    this.name = "ChatAdminReminderError";
    this.code = code;
  }
}

export const CHAT_ADMIN_REMINDER_KINDS = Object.freeze(["payment", "custom"]);

const KIND_ALIASES = new Map([
  ["payment", "payment"],
  ["open_payment", "payment"],
  ["zahlung", "payment"],
  ["custom", "custom"],
  ["custom_request", "custom"],
  ["custom_order", "custom"],
]);

const OPEN_STATUSES = new Set([
  "open", "offen", "pending", "unpaid", "awaiting_payment", "in_progress", "requested",
]);

const CLOSED_STATUSES = new Set([
  "paid", "bezahlt", "completed", "complete", "done", "erledigt",
  "abgeschlossen", "fulfilled", "delivered", "cancelled", "canceled",
  "void", "refunded", "closed",
]);

function normalizeKind(value) {
  if (typeof value !== "string") return null;
  return KIND_ALIASES.get(value.trim().toLowerCase()) ?? null;
}

function normalizeStatus(value) {
  if (typeof value !== "string") return null;
  const status = value.trim().toLowerCase();
  if (OPEN_STATUSES.has(status)) return "open";
  if (CLOSED_STATUSES.has(status)) return "closed";
  return null;
}

function parseTime(value) {
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : null;
  }
  return null;
}

function resolveNow(now) {
  if (now == null) return Date.now();
  const time = parseTime(now);
  if (time == null) throw new ChatAdminReminderError("invalid_now");
  return time;
}

function boundedLabel(value) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 120) : null;
}

function normalizeReminder(item, nowMs) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const id = typeof item.id === "string" && item.id.trim() ? item.id.trim() : null;
  if (!id) return null;
  const kind = normalizeKind(item.kind ?? item.type);
  if (!CHAT_ADMIN_REMINDER_KINDS.includes(kind)) return null;
  // Fail closed: only a proven open status can become a reminder.
  // Paid (bezahlt) and completed/done (erledigt) normalize to closed.
  if (normalizeStatus(item.status) !== "open") return null;
  const dueMs = parseTime(item.dueAt ?? item.due_at ?? item.dueDate ?? item.due_date);
  if (dueMs == null || dueMs > nowMs) return null;
  const createdMs = parseTime(item.createdAt ?? item.created_at);
  return {
    id,
    kind,
    status: "open",
    dueAt: new Date(dueMs).toISOString(),
    dueMs,
    createdMs,
    fanName: boundedLabel(item.fanName ?? item.fan_name ?? item.fanLabel),
    title: boundedLabel(item.title ?? item.offerName ?? item.offer_name),
    isOverdue: dueMs < nowMs,
  };
}

export function isChatAdminReminderDue(item, now) {
  return normalizeReminder(item, resolveNow(now)) != null;
}

export function buildChatAdminDueReminders(items, now) {
  if (!Array.isArray(items)) throw new ChatAdminReminderError("invalid_reminder_items");
  const nowMs = resolveNow(now);
  return items
    .map((item) => normalizeReminder(item, nowMs))
    .filter(Boolean)
    .sort((a, b) =>
      a.dueMs - b.dueMs ||
      (a.createdMs ?? Number.POSITIVE_INFINITY) - (b.createdMs ?? Number.POSITIVE_INFINITY) ||
      a.id.localeCompare(b.id))
    .map(({ dueMs, createdMs, ...reminder }) => Object.freeze(reminder));
}

export function summarizeChatAdminDueReminders(items, now) {
  const reminders = buildChatAdminDueReminders(items, now);
  return Object.freeze({
    total: reminders.length,
    overdue: reminders.filter((r) => r.isOverdue).length,
    payment: reminders.filter((r) => r.kind === "payment").length,
    custom: reminders.filter((r) => r.kind === "custom").length,
    reminders,
  });
}

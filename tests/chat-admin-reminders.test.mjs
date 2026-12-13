import assert from "node:assert/strict";
import test from "node:test";
import {
  buildChatAdminDueReminders,
  isChatAdminReminderDue,
  summarizeChatAdminDueReminders,
} from "../src/lib/chatAdminReminderPolicy.mjs";

const NOW = "2026-12-13T12:00:00.000Z";

const duePayment = {
  id: "pay-1", kind: "payment", status: "open",
  dueAt: "2026-12-10T12:00:00.000Z", createdAt: "2026-12-01T12:00:00.000Z", fanName: "Sam",
};
const dueCustom = {
  id: "custom-1", kind: "custom", status: "pending",
  due_at: "2026-12-12T12:00:00.000Z", created_at: "2026-12-02T12:00:00.000Z",
};

test("due list contains open payment and custom items, sorted by due date", () => {
  const result = buildChatAdminDueReminders([dueCustom, duePayment], NOW);
  assert.deepEqual(result.map((r) => r.id), ["pay-1", "custom-1"]);
  assert.deepEqual(result.map((r) => r.kind), ["payment", "custom"]);
  assert.equal(result[0].dueAt, "2026-12-10T12:00:00.000Z");
  assert.equal(result[0].isOverdue, true);
  assert.equal(result[0].fanName, "Sam");
});

test("paid and completed items are excluded, including German statuses", () => {
  const items = [
    { ...duePayment, id: "paid-en", status: "paid" },
    { ...duePayment, id: "paid-de", status: "bezahlt" },
    { ...dueCustom, id: "done-en", status: "completed" },
    { ...dueCustom, id: "done-done", status: "done" },
    { ...dueCustom, id: "done-de", status: "erledigt" },
    { ...dueCustom, id: "cancelled", status: "cancelled" },
    { ...dueCustom, id: "refunded", status: "refunded" },
  ];
  assert.deepEqual(buildChatAdminDueReminders(items, NOW), []);
  for (const item of items) assert.equal(isChatAdminReminderDue(item, NOW), false, item.id);
});

test("future, undated and invalid items are excluded fail-closed", () => {
  const items = [
    { ...duePayment, id: "future", dueAt: "2026-12-14T12:00:00.000Z" },
    { ...duePayment, id: "no-date", dueAt: undefined },
    { ...duePayment, id: "bad-date", dueAt: "kein-datum" },
    { ...duePayment, id: "unknown-kind", kind: "note" },
    { ...duePayment, id: "unknown-status", status: "maybe" },
    { id: "", kind: "payment", status: "open", dueAt: "2026-12-10T12:00:00.000Z" },
    null, "offen", 42,
  ];
  assert.deepEqual(buildChatAdminDueReminders(items, NOW), []);
});

test("an item due exactly now is due; open German status is accepted", () => {
  const atNow = { ...duePayment, id: "now", dueAt: NOW, status: "offen" };
  const result = buildChatAdminDueReminders([atNow], NOW);
  assert.equal(result.length, 1);
  assert.equal(result[0].isOverdue, false);
  assert.equal(isChatAdminReminderDue(atNow, NOW), true);
  assert.equal(isChatAdminReminderDue({ ...atNow, dueAt: "2026-12-13T12:00:00.001Z" }, NOW), false);
});

test("sorting is by due date, then creation, then id, and input is not mutated", () => {
  const items = [
    { id: "b", kind: "payment", status: "open", dueAt: "2026-12-11T00:00:00.000Z", createdAt: "2026-12-02T00:00:00.000Z" },
    { id: "a", kind: "custom", status: "open", dueAt: "2026-12-11T00:00:00.000Z", createdAt: "2026-12-02T00:00:00.000Z" },
    { id: "c", kind: "custom", status: "open", dueAt: "2026-12-11T00:00:00.000Z", createdAt: "2026-12-01T00:00:00.000Z" },
    { id: "d", kind: "payment", status: "open", dueAt: "2026-12-09T00:00:00.000Z" },
  ];
  const originalOrder = items.map((i) => i.id);
  assert.deepEqual(buildChatAdminDueReminders(items, NOW).map((r) => r.id), ["d", "c", "a", "b"]);
  assert.deepEqual(items.map((i) => i.id), originalOrder);
});

test("summary counts only due open payment and custom reminders", () => {
  const summary = summarizeChatAdminDueReminders([
    duePayment, dueCustom,
    { ...duePayment, id: "paid", status: "paid" },
    { ...dueCustom, id: "future", due_at: "2027-01-01T00:00:00.000Z" },
  ], NOW);
  assert.deepEqual(
    { total: summary.total, overdue: summary.overdue, payment: summary.payment, custom: summary.custom },
    { total: 2, overdue: 2, payment: 1, custom: 1 },
  );
});

test("non-array input and invalid now fail closed with policy errors", () => {
  assert.throws(() => buildChatAdminDueReminders(null, NOW), /invalid_reminder_items/u);
  assert.throws(() => buildChatAdminDueReminders([], "kein-datum"), /invalid_now/u);
  assert.deepEqual(buildChatAdminDueReminders([], NOW), []);
});

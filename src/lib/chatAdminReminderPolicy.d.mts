export class ChatAdminReminderError extends Error { code: string; constructor(code: string); }
export const CHAT_ADMIN_REMINDER_KINDS: Readonly<string[]>;
export type ChatAdminReminderItem = { id: string; kind: "payment" | "custom"; status: string; dueAt: string | null; createdAt?: string | null };
export type ChatAdminDueReminder = Readonly<{ id: string; kind: string; status: string; dueAt: string; fanName: string | null; title: string | null; isOverdue: boolean }>;
export function isChatAdminReminderDue(item: ChatAdminReminderItem, now?: Date | number | string): boolean;
export function buildChatAdminDueReminders(items: ChatAdminReminderItem[], now?: Date | number | string): ChatAdminDueReminder[];
export function summarizeChatAdminDueReminders(items: ChatAdminReminderItem[], now?: Date | number | string): Readonly<{ total: number; overdue: number; payment: number; custom: number; reminders: ChatAdminDueReminder[] }>;

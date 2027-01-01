// Connects the reminder scheduler to the phone. Deliberately without any push
// token and without the push API: the phone shows these reminders itself.
import * as Notifications from "expo-notifications";

import {
  LOCAL_FOLLOWUP_REMINDERS_ENABLED,
  REMINDER_CONTACT_FILTER,
  type ReminderFollowup,
} from "@/lib/followupReminderPolicy.mjs";
import { createFollowupReminderScheduler } from "@/lib/followupReminderScheduler.mjs";
import { OPEN_FOLLOWUP_FILTER } from "@/lib/followupStatus";
import {
  configureNotificationChannel,
  FOLLOWUP_NOTIFICATION_CHANNEL_ID,
} from "@/lib/pushNotifications";
import { secureSessionStorage } from "@/lib/secureStorage";
import { supabase } from "@/lib/supabase";

const PAGE_SIZE = 200;

async function loadFollowups(
  workspaceId: string,
  window: { from: string; to: string },
): Promise<ReminderFollowup[] | null> {
  const rows: ReminderFollowup[] = [];
  while (true) {
    const result = await supabase
      .from("followups")
      .select("due_date,contact:contacts!inner(status)")
      .eq("workspace_id", workspaceId)
      .gte("due_date", window.from)
      .lte("due_date", window.to)
      .or(OPEN_FOLLOWUP_FILTER)
      .or(REMINDER_CONTACT_FILTER, { referencedTable: "contact" })
      .order("id", { ascending: true })
      .range(rows.length, rows.length + PAGE_SIZE - 1);
    if (result.error) return null;
    const page = (result.data ?? []) as unknown as ReminderFollowup[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

async function isGranted(
  permissions: Promise<{ status: string }>,
): Promise<boolean> {
  return (await permissions).status === "granted";
}

export const localFollowupReminders = createFollowupReminderScheduler({
  enabled: LOCAL_FOLLOWUP_REMINDERS_ENABLED,
  // Stored per account in SecureStore; the logout purge removes it as well.
  storage: secureSessionStorage,
  loadFollowups,
  notifications: {
    prepare: configureNotificationChannel,
    hasPermission: () => isGranted(Notifications.getPermissionsAsync()),
    requestPermission: () => isGranted(Notifications.requestPermissionsAsync()),
    listScheduled: async () =>
      (await Notifications.getAllScheduledNotificationsAsync()).map(
        (request) => request.identifier,
      ),
    // An approximate time is enough, so no permission for exact alarms.
    schedule: (reminder) =>
      Notifications.scheduleNotificationAsync({
        identifier: reminder.identifier,
        content: reminder.content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: reminder.date,
          channelId: FOLLOWUP_NOTIFICATION_CHANNEL_ID,
        },
      }),
    cancel: (identifier) =>
      Notifications.cancelScheduledNotificationAsync(identifier),
    listDelivered: async () =>
      (await Notifications.getPresentedNotificationsAsync()).map(
        (notification) => notification.request.identifier,
      ),
    dismiss: (identifier) => Notifications.dismissNotificationAsync(identifier),
  },
});

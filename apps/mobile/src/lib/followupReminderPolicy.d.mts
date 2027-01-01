export declare const LOCAL_FOLLOWUP_REMINDERS_ENABLED: boolean;
export declare const REMINDER_HOUR: number;
export declare const REMINDER_DAYS: number;
export declare const REMINDER_IDENTIFIER_PREFIX: string;
export declare const REMINDER_CONTACT_FILTER: string;

export type ReminderFollowup = {
  due_date: string | null;
  contact?: { status: string | null } | null;
};

export type PlannedReminder = {
  identifier: string;
  date: Date;
  content: {
    title: string;
    body: string;
    data: { type: "followup_reminder"; followupId: string };
  };
};

export declare function reminderWindow(now: Date): { from: string; to: string };
export declare function reminderStorageKey(userId: string | null | undefined): string | null;
export declare function isOwnReminderIdentifier(identifier: unknown): boolean;
export declare function planFollowupReminders(
  followups: ReadonlyArray<ReminderFollowup>,
  now: Date,
): PlannedReminder[];

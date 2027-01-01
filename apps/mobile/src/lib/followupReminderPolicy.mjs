// Draft of a follow-up reminder that the phone shows itself: no server, no push
// token. See docs/mobile/LOCAL_FOLLOWUP_REMINDERS.md before switching it on.

import {
  FOLLOWUP_NOTIFICATION_TYPE,
} from "./pushNotificationPolicy.mjs";

export const LOCAL_FOLLOWUP_REMINDERS_ENABLED = false;

export const REMINDER_HOUR = 9;
export const REMINDER_DAYS = 14;
export const REMINDER_IDENTIFIER_PREFIX = "fanmind-local-followup:";

// PostgREST filter for the contact of a follow-up: follow-ups of archived fans
// rest. A contact without a status is not archived.
export const REMINDER_CONTACT_FILTER = "status.is.null,status.not.ilike.archived";

// The tap check expects a follow-up id. A fixed placeholder opens the list and
// says nothing about any follow-up, as the text may show on the lock screen.
const PLACEHOLDER_FOLLOWUP_ID = "00000000-0000-4000-8000-000000000000";

// No names and no count: the plan only knows the state of the last app start.
const REMINDER_TITLE = "FanMind";
const REMINDER_BODY = "Schau nach deinen Follow-ups: Für heute war etwas geplant.";

function pad(value) {
  return String(value).padStart(2, "0");
}

function dateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Calendar days and local 9 o'clock, not steps of 24 hours: clocks change.
function localDay(now, offset) {
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + offset,
    REMINDER_HOUR,
  );
}

export function reminderWindow(now) {
  return {
    from: dateKey(localDay(now, 0)),
    to: dateKey(localDay(now, REMINDER_DAYS - 1)),
  };
}

export function reminderStorageKey(userId) {
  if (typeof userId !== "string" || !/^[A-Za-z0-9-]{1,128}$/u.test(userId)) {
    return null;
  }
  return `fanmind.followup-reminder.${userId}`;
}

export function isOwnReminderIdentifier(identifier) {
  return (
    typeof identifier === "string" &&
    identifier.startsWith(REMINDER_IDENTIFIER_PREFIX)
  );
}

/**
 * At most one reminder per day on which an open follow-up is due. A missing or
 * invalid due date matches no day of the window and is left out that way.
 */
export function planFollowupReminders(followups, now) {
  const dueDates = new Set(
    followups
      .filter(
        (followup) =>
          String(followup?.contact?.status ?? "").toLowerCase() !== "archived",
      )
      .map((followup) => followup?.due_date),
  );

  return Array.from({ length: REMINDER_DAYS }, (_, offset) => localDay(now, offset))
    .filter((date) => date.getTime() > now.getTime() && dueDates.has(dateKey(date)))
    .map((date) => ({
      identifier: `${REMINDER_IDENTIFIER_PREFIX}${dateKey(date)}`,
      date,
      content: {
        title: REMINDER_TITLE,
        body: REMINDER_BODY,
        data: {
          type: FOLLOWUP_NOTIFICATION_TYPE,
          followupId: PLACEHOLDER_FOLLOWUP_ID,
        },
      },
    }));
}

import {
  isOwnReminderIdentifier,
  planFollowupReminders,
  reminderStorageKey,
  reminderWindow,
} from "./followupReminderPolicy.mjs";
import { createSerialOperationQueue } from "./serialOperationQueue.mjs";

const STOP_TIMEOUT_MS = 1_000;

function failed(error) {
  return { ok: false, error };
}

const SUCCEEDED = Object.freeze({ ok: true, error: null });

/**
 * Keeps the reminders on the phone in step with one signed-in account. Nothing
 * that was started for an account may add a reminder after it has signed out.
 */
export function createFollowupReminderScheduler({
  enabled,
  storage,
  notifications,
  loadFollowups,
  now = () => new Date(),
  stopTimeoutMs = STOP_TIMEOUT_MS,
}) {
  // Only native writes run in the queue, so a slow request never delays removal.
  const queue = createSerialOperationQueue();
  // Accounts that switched off while the app runs, whatever the storage says.
  const blocked = new Set();
  // Undefined until the session is known.
  let owner;
  // Rises with every sign-out, account change and switch-off.
  let epoch = 0;
  let latestSync = 0;

  async function attempt(operation) {
    try {
      await operation();
    } catch {
      // One failed native call must not keep the others from running.
    }
  }

  async function removeScheduled() {
    await attempt(async () => {
      for (const identifier of await notifications.listScheduled()) {
        if (isOwnReminderIdentifier(identifier)) {
          await attempt(() => notifications.cancel(identifier));
        }
      }
    });
  }

  // Also takes the shown ones off the screen.
  function removeAll() {
    return queue.run(async () => {
      await removeScheduled();
      await attempt(async () => {
        for (const identifier of await notifications.listDelivered()) {
          if (isOwnReminderIdentifier(identifier)) {
            await attempt(() => notifications.dismiss(identifier));
          }
        }
      });
    });
  }

  async function isOptedIn(userId) {
    const key = reminderStorageKey(userId);
    if (!enabled || !key || blocked.has(userId)) return false;
    try {
      return (await storage.getItem(key)) === "on" && !blocked.has(userId);
    } catch {
      return false;
    }
  }

  async function sync(userId, workspaceId) {
    if (!enabled || !userId || !workspaceId || owner !== userId) return;
    latestSync += 1;
    const current = latestSync;
    const startedIn = epoch;
    const stale = () => startedIn !== epoch || current !== latestSync;

    try {
      const wanted =
        (await isOptedIn(userId)) && (await notifications.hasPermission());
      if (stale()) return;
      let plan = [];
      if (wanted) {
        const moment = now();
        const followups = await loadFollowups(workspaceId, reminderWindow(moment));
        // Without a complete answer the planned reminders stay as they are.
        if (!followups || stale()) return;
        plan = planFollowupReminders(followups, now());
        if (plan.length) await notifications.prepare();
      }
      await queue.run(async () => {
        if (stale()) return;
        await removeScheduled();
        for (const reminder of plan) {
          if (stale()) return;
          await attempt(() => notifications.schedule(reminder));
        }
      });
    } catch {
      // Reminders are an extra and must never disturb the app.
    }
  }

  return {
    isOptedIn,
    sync,

    /** Null means signed out. Call it once the session is known. */
    setOwner(userId) {
      if (userId === owner) return;
      const previous = owner;
      owner = userId;
      epoch += 1;
      if (enabled && (userId === null || previous)) void removeAll();
    },

    async enable(userId, workspaceId) {
      const key = reminderStorageKey(userId);
      if (!enabled || !key || owner !== userId) {
        return failed("Bitte melde dich erneut an.");
      }
      const startedIn = epoch;
      try {
        // Android asks for the permission only once a channel exists.
        await notifications.prepare();
        const allowed =
          (await notifications.hasPermission()) ||
          (await notifications.requestPermission());
        if (startedIn !== epoch) return failed(null);
        if (!allowed) {
          return failed(
            "Benachrichtigungen sind nicht erlaubt. Du kannst sie in den Einstellungen deines Handys jederzeit einschalten.",
          );
        }
        await storage.setItem(key, "on");
      } catch {
        return failed("Das hat gerade nicht geklappt. Bitte versuche es noch einmal.");
      }
      if (startedIn !== epoch) return failed(null);
      blocked.delete(userId);
      await sync(userId, workspaceId);
      return SUCCEEDED;
    },

    async disable(userId) {
      const key = reminderStorageKey(userId);
      if (!enabled || !key) return SUCCEEDED;
      blocked.add(userId);
      epoch += 1;
      const removal = removeAll();
      let result = SUCCEEDED;
      try {
        await storage.removeItem(key);
      } catch {
        result = failed(
          "Die Erinnerungen sind entfernt. Das Ausschalten konnte aber nicht dauerhaft gespeichert werden. Bitte versuche es noch einmal.",
        );
      }
      await removal;
      return result;
    },

    /** For sign-out: never rejects and never waits longer than the timeout. */
    async stop() {
      if (!enabled) return;
      owner = null;
      epoch += 1;
      let timer;
      await Promise.race([
        removeAll().catch(() => undefined),
        new Promise((resolve) => {
          timer = setTimeout(resolve, stopTimeoutMs);
        }),
      ]);
      clearTimeout(timer);
    },
  };
}

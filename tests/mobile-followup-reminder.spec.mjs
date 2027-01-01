import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  notifyFollowupsChanged,
  onFollowupsChanged,
} from "../apps/mobile/src/lib/followupChangeSignal.mjs";
import {
  isOwnReminderIdentifier,
  LOCAL_FOLLOWUP_REMINDERS_ENABLED,
  planFollowupReminders,
  REMINDER_CONTACT_FILTER,
  REMINDER_IDENTIFIER_PREFIX,
  reminderStorageKey,
  reminderWindow,
} from "../apps/mobile/src/lib/followupReminderPolicy.mjs";
import { createFollowupReminderScheduler } from "../apps/mobile/src/lib/followupReminderScheduler.mjs";
import {
  createNotificationIntent,
  FOLLOWUP_NOTIFICATION_ROUTE,
} from "../apps/mobile/src/lib/pushNotificationPolicy.mjs";

const NOW = new Date(2027, 0, 5, 8, 0);
const open = (due_date, extra = {}) => ({ due_date, contact: { status: "new" }, ...extra });
const days = (plan) => plan.map((item) => item.identifier.slice(REMINDER_IDENTIFIER_PREFIX.length));

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

function harness(overrides = {}) {
  const calls = [];
  const stored = new Map();
  const scheduled = new Set(["foreign-reminder"]);
  const delivered = new Set(["foreign-message"]);
  const state = { permission: false, grant: true, followups: [open("2027-01-06"), open("2027-01-07")] };
  const notifications = {
    prepare: async () => calls.push("prepare"),
    hasPermission: async () => state.permission,
    requestPermission: async () => {
      calls.push("request");
      state.permission = state.grant;
      return state.grant;
    },
    listScheduled: async () => [...scheduled],
    schedule: async (reminder) => {
      calls.push("schedule");
      scheduled.add(reminder.identifier);
    },
    cancel: async (identifier) => scheduled.delete(identifier),
    listDelivered: async () => [...delivered],
    dismiss: async (identifier) => delivered.delete(identifier),
    ...overrides.notifications,
  };
  const scheduler = createFollowupReminderScheduler({
    enabled: true,
    storage: {
      getItem: async (key) => stored.get(key) ?? null,
      setItem: async (key, value) => stored.set(key, value),
      removeItem: async (key) => stored.delete(key),
    },
    notifications,
    loadFollowups: async () => state.followups,
    now: () => NOW,
    stopTimeoutMs: 20,
    ...overrides.scheduler,
  });
  const own = () => [...scheduled].filter(isOwnReminderIdentifier).sort();
  return { scheduler, calls, stored, scheduled, delivered, state, own };
}

test("the local follow-up reminder is switched off", async () => {
  assert.equal(LOCAL_FOLLOWUP_REMINDERS_ENABLED, false);

  // Counted, not thrown: the scheduler swallows errors of native calls.
  let calls = 0;
  const counted = async () => {
    calls += 1;
    return [];
  };
  const scheduler = createFollowupReminderScheduler({
    enabled: false,
    storage: { getItem: counted, setItem: counted, removeItem: counted },
    notifications: new Proxy({}, { get: () => counted }),
    loadFollowups: counted,
  });
  const untouched = async (step) => {
    await settle();
    assert.equal(calls, 0, `${step} touched the phone`);
  };

  scheduler.setOwner("user-a");
  await scheduler.sync("user-a", "workspace");
  await untouched("sync");
  assert.equal(await scheduler.isOptedIn("user-a"), false);
  await untouched("isOptedIn");
  assert.equal((await scheduler.enable("user-a", "workspace")).ok, false);
  await untouched("enable");
  await scheduler.disable("user-a");
  await untouched("disable");
  scheduler.setOwner(null);
  await untouched("setOwner");
  await scheduler.stop();
  await untouched("stop");

  const [layout, settings] = await Promise.all([
    readFile("apps/mobile/app/_layout.tsx", "utf8"),
    readFile("apps/mobile/app/(app)/settings.tsx", "utf8"),
  ]);
  assert.match(layout, /LOCAL_FOLLOWUP_REMINDERS_ENABLED \? <FollowupReminderSync \/> : null/u);
  assert.match(settings, /LOCAL_FOLLOWUP_REMINDERS_ENABLED && userId && workspace \?/u);
});

test("plans at most one reminder a day at 9, only ahead and for 14 days", () => {
  const plan = planFollowupReminders(
    [
      open("2027-01-04"),
      open("2027-01-05"),
      open("2027-01-06"),
      open("2027-01-06"),
      open("2027-01-18"),
      open("2027-01-19"),
      open(null),
      open(""),
      open("2027-02-30"),
      open("bald"),
      {},
    ],
    NOW,
  );
  assert.deepEqual(days(plan), ["2027-01-05", "2027-01-06", "2027-01-18"]);
  assert.ok(plan.every((item) => item.date.getHours() === 9 && item.date > NOW));
  assert.deepEqual(reminderWindow(NOW), { from: "2027-01-05", to: "2027-01-18" });
  // 9 o'clock today has passed.
  assert.deepEqual(planFollowupReminders([open("2027-01-05")], new Date(2027, 0, 5, 9, 0)), []);
});

test("keeps 9 o'clock local time across both clock changes", () => {
  const before = process.env.TZ;
  process.env.TZ = "Europe/Vienna";
  try {
    for (const [start, dueDates] of [
      [new Date(2027, 2, 26, 12), ["2027-03-27", "2027-03-28", "2027-03-29"]],
      [new Date(2027, 9, 29, 12), ["2027-10-30", "2027-10-31", "2027-11-01"]],
    ]) {
      const plan = planFollowupReminders(dueDates.map((date) => open(date)), start);
      assert.deepEqual(days(plan), dueDates);
      assert.deepEqual(plan.map((item) => item.date.getHours()), [9, 9, 9]);
      assert.equal(new Set(plan.map((item) => item.date.getTimezoneOffset())).size, 2);
    }
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
});

test("follow-ups of archived fans are not planned", async () => {
  assert.equal(REMINDER_CONTACT_FILTER, "status.is.null,status.not.ilike.archived");
  assert.deepEqual(
    days(
      planFollowupReminders(
        [
          open("2027-01-06", { contact: { status: "archived" } }),
          open("2027-01-07", { contact: { status: "Archived" } }),
          open("2027-01-08", { contact: { status: null } }),
        ],
        NOW,
      ),
    ),
    ["2027-01-08"],
  );
  const native = await readFile("apps/mobile/src/lib/localFollowupReminder.ts", "utf8");
  assert.match(native, /contact:contacts!inner\(status\)/u);
  assert.match(native, /\.or\(OPEN_FOLLOWUP_FILTER\)/u);
  assert.match(native, /\.or\(REMINDER_CONTACT_FILTER, \{ referencedTable: "contact" \}\)/u);
});

test("the notification carries no fan data and opens the follow-up list", () => {
  const [reminder] = planFollowupReminders(
    [
      open("2027-01-06", {
        id: "5ab7de62-296e-4e79-9812-3455169e53e5",
        contact_id: "dbaf648c-753e-4e49-a928-f306ac5de9f5",
        reason: "Geheimer Grund",
        contact: { status: "new", display_name: "Mira Muster", handle: "@mira" },
      }),
    ],
    NOW,
  );
  assert.doesNotMatch(
    JSON.stringify(reminder),
    /Geheim|Mira|@mira|5ab7de62|dbaf648c|new/u,
  );
  assert.doesNotMatch(reminder.content.body, /\d/u);
  const intent = createNotificationIntent(
    {
      actionIdentifier: "default",
      requestIdentifier: reminder.identifier,
      data: reminder.content.data,
    },
    "default",
  );
  assert.equal(intent?.route, FOLLOWUP_NOTIFICATION_ROUTE);
});

test("asks for permission only when switched on and replaces only its own reminders", async () => {
  const h = harness();
  h.scheduler.setOwner("user-a");
  await h.scheduler.sync("user-a", "workspace");
  assert.deepEqual(h.calls, []);

  assert.equal((await h.scheduler.enable("user-a", "workspace")).ok, true);
  assert.equal(h.calls.filter((call) => call === "request").length, 1);
  assert.equal(await h.scheduler.isOptedIn("user-a"), true);
  assert.deepEqual(h.own(), [`${REMINDER_IDENTIFIER_PREFIX}2027-01-06`, `${REMINDER_IDENTIFIER_PREFIX}2027-01-07`]);

  h.state.followups = [open("2027-01-09")];
  await h.scheduler.sync("user-a", "workspace");
  assert.deepEqual(h.own(), [`${REMINDER_IDENTIFIER_PREFIX}2027-01-09`]);

  // Without a complete answer nothing changes.
  h.state.followups = null;
  await h.scheduler.sync("user-a", "workspace");
  assert.equal(h.own().length, 1);

  h.delivered.add(`${REMINDER_IDENTIFIER_PREFIX}2027-01-05`);
  assert.equal((await h.scheduler.disable("user-a")).ok, true);
  assert.deepEqual([...h.scheduled], ["foreign-reminder"]);
  assert.deepEqual([...h.delivered], ["foreign-message"]);
  assert.equal(h.stored.size, 0);
  assert.equal(h.calls.filter((call) => call === "request").length, 1);
});

test("a refused permission stores and plans nothing", async () => {
  const h = harness();
  h.state.grant = false;
  h.scheduler.setOwner("user-a");
  const result = await h.scheduler.enable("user-a", "workspace");
  assert.equal(result.ok, false);
  assert.match(result.error, /nicht erlaubt/u);
  assert.equal(h.stored.size, 0);
  assert.deepEqual(h.own(), []);
});

test("sign-out, account change and a withdrawn permission remove the reminders", async () => {
  for (const leave of [
    (h) => h.scheduler.stop(),
    async (h) => h.scheduler.setOwner(null),
    async (h) => h.scheduler.setOwner("user-b"),
    async (h) => {
      h.state.permission = false;
      await h.scheduler.sync("user-a", "workspace");
    },
  ]) {
    const h = harness();
    h.scheduler.setOwner("user-a");
    await h.scheduler.enable("user-a", "workspace");
    assert.equal(h.own().length, 2);
    await leave(h);
    await settle();
    assert.deepEqual([...h.scheduled], ["foreign-reminder"]);
  }
});

test("a signed-out start removes left-over reminders, a signed-in start keeps them", async () => {
  for (const [userId, left] of [[null, 0], ["user-a", 1]]) {
    const h = harness();
    h.scheduled.add(`${REMINDER_IDENTIFIER_PREFIX}2027-01-06`);
    h.scheduler.setOwner(userId);
    await settle();
    assert.equal(h.own().length, left);
  }
});

test("a plan that was loading during sign-out adds nothing", async () => {
  const load = deferred();
  const h = harness({ scheduler: { loadFollowups: () => load.promise } });
  h.stored.set(reminderStorageKey("user-a"), "on");
  h.state.permission = true;
  h.scheduler.setOwner("user-a");
  const running = h.scheduler.sync("user-a", "workspace");
  await settle();
  await h.scheduler.stop();
  load.resolve([open("2027-01-06")]);
  await running;
  await h.scheduler.sync("user-a", "workspace");
  assert.deepEqual(h.own(), []);
});

test("an outdated plan that waited for its turn removes nothing", async () => {
  const write = deferred();
  const first = `${REMINDER_IDENTIFIER_PREFIX}2027-01-06`;
  let scheduled;
  const h = harness({
    notifications: {
      schedule: async (reminder) => {
        await write.promise;
        scheduled.add(reminder.identifier);
      },
    },
  });
  scheduled = h.scheduled;
  h.stored.set(reminderStorageKey("user-a"), "on");
  h.state.permission = true;
  h.scheduler.setOwner("user-a");

  const writing = h.scheduler.sync("user-a", "workspace");
  await settle();
  const waiting = h.scheduler.sync("user-a", "workspace");
  await settle();
  // A newer one that cannot load replaces nothing.
  h.state.followups = null;
  await h.scheduler.sync("user-a", "workspace");
  write.resolve();
  await Promise.all([writing, waiting]);

  assert.deepEqual(h.own(), [first]);
});

test("sign-out during a native write removes it and is not held up by it", async () => {
  const write = deferred();
  let scheduled;
  const h = harness({
    notifications: {
      schedule: async (reminder) => {
        await write.promise;
        scheduled.add(reminder.identifier);
      },
    },
  });
  scheduled = h.scheduled;
  h.stored.set(reminderStorageKey("user-a"), "on");
  h.state.permission = true;
  h.scheduler.setOwner("user-a");
  const running = h.scheduler.sync("user-a", "workspace");
  await settle();
  // Returns although the write hangs.
  await h.scheduler.stop();
  write.resolve();
  await running;
  await settle();
  assert.deepEqual([...h.scheduled], ["foreign-reminder"]);
});

test("changes are announced only to listeners", () => {
  let heard = 0;
  notifyFollowupsChanged();
  const stop = onFollowupsChanged(() => {
    heard += 1;
  });
  notifyFollowupsChanged();
  stop();
  notifyFollowupsChanged();
  assert.equal(heard, 1);
});

test("the local reminder uses no push token, push API or exact alarm", async () => {
  const sources = await Promise.all(
    [
      "apps/mobile/src/lib/localFollowupReminder.ts",
      "apps/mobile/src/lib/followupReminderScheduler.mjs",
      "apps/mobile/src/providers/FollowupReminderSync.tsx",
      "apps/mobile/src/components/FollowupReminderCard.tsx",
    ].map((path) => readFile(path, "utf8")),
  );
  for (const source of sources) {
    assert.doesNotMatch(
      source,
      /getExpoPushTokenAsync|getDevicePushTokenAsync|mobilePushRegistration|push-registration|fetch\(|SCHEDULE_EXACT_ALARM|cancelAllScheduledNotificationsAsync|dismissAllNotificationsAsync/u,
    );
  }
  const [auth, data] = await Promise.all([
    readFile("apps/mobile/src/providers/AuthProvider.tsx", "utf8"),
    readFile("apps/mobile/src/lib/data.ts", "utf8"),
  ]);
  assert.match(auth, /await localFollowupReminders\.stop\(\);[\s\S]*await clearSecureLocalStorage\(\)/u);
  assert.equal(data.match(/notifyFollowupsChanged\(\);/gu)?.length, 2);
});

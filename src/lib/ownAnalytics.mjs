// Figures about the fans of one Workspace, from what FanMind has stored itself.
// Views and reach of a platform are not part of it: FanMind does not have them.
import { isArchived, mergedIntoId } from "./contactDeletionScope.mjs";

export const ANALYTICS_PERIODS = [7, 30, 90];
const DAY_MS = 86_400_000;
const TIME_ZONE = "Europe/Vienna";
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });

/** @param {unknown} value */
export function analyticsPeriod(value) {
  const days = Number(value);
  return ANALYTICS_PERIODS.includes(days) ? days : 30;
}

/** Days since 1970 of the calendar day in Vienna, so that day arithmetic ignores clock changes. */
export function dayNumber(value) {
  return Math.round(Date.parse(`${dayFormat.format(new Date(value))}T00:00:00Z`) / DAY_MS);
}

/** Start of the rows to load: two periods, so that the previous one can be compared. */
export function analyticsSince(now, days) {
  return new Date(now.getTime() - (2 * days + 1) * DAY_MS).toISOString();
}

/** A website visitor is no manual entry, although both have no platform of their own. */
function channelOf(value, normalizePlatform) {
  return /^website/iu.test(String(value ?? "").trim()) ? "website" : normalizePlatform(value);
}

export function buildOwnAnalytics({ contacts, messages, days, now, groupKey, normalizePlatform }) {
  const today = dayNumber(now);
  const start = today - days + 1;
  const previousStart = start - days;
  const periodOf = (value) => {
    if (!value) return null;
    const day = dayNumber(value);
    if (day >= start && day <= today) return "current";
    return day >= previousStart && day < start ? "previous" : null;
  };

  // Several channel entries are one fan. A merged entry belongs to its target: no fan
  // of its own, but it still tells since when that person is known.
  const byId = new Map(contacts.map((contact) => [contact.id, contact]));
  const targetOf = (contact) => {
    const seen = new Set();
    let current = contact;
    while (current && isArchived(current) && !seen.has(current.id)) {
      seen.add(current.id);
      const target = mergedIntoId(current);
      if (!target) break;
      current = byId.get(target);
    }
    return current;
  };
  const fanOf = new Map();
  const fans = new Map();
  for (const contact of contacts) {
    const target = targetOf(contact);
    if (!target) continue;
    const key = groupKey(target);
    fanOf.set(contact.id, key);
    const known = fans.get(key);
    if (contact.created_at && (!known || Date.parse(contact.created_at) < Date.parse(known.created_at))) {
      fans.set(key, contact);
    }
  }

  const totals = () => ({ received: 0, comments: 0, replies: 0, newFans: 0, writers: new Set() });
  const sums = { current: totals(), previous: totals() };
  const channels = new Map();
  const channel = (name) => {
    if (!channels.has(name)) channels.set(name, totals());
    return channels.get(name);
  };

  // Ninety single bars say less than thirteen weeks.
  const step = days > 31 ? 7 : 1;
  const count = Math.ceil(days / step);
  const buckets = Array.from({ length: count }, (_, index) => {
    const to = today - (count - 1 - index) * step;
    return { from: new Date(Math.max(start, to - step + 1) * DAY_MS), to: new Date(to * DAY_MS), received: 0 };
  });

  for (const message of messages) {
    const period = periodOf(message.created_at);
    if (!period || !["inbound", "outbound"].includes(message.direction)) continue;
    const targets = [sums[period]];
    if (period === "current") {
      targets.push(channel(channelOf(message.source_platform ?? message.source_type, normalizePlatform)));
    }
    const inbound = message.direction === "inbound";
    for (const target of targets) {
      if (!inbound) target.replies += 1;
      else {
        target.received += 1;
        if (message.message_type === "comment") target.comments += 1;
        target.writers.add(fanOf.get(message.contact_id) ?? message.contact_id);
      }
    }
    if (inbound && period === "current") {
      buckets[count - 1 - Math.floor((today - dayNumber(message.created_at)) / step)].received += 1;
    }
  }
  for (const contact of fans.values()) {
    const period = periodOf(contact.created_at);
    if (!period) continue;
    sums[period].newFans += 1;
    if (period === "current") channel(channelOf(contact.source_platform, normalizePlatform)).newFans += 1;
  }

  const plain = ({ writers, ...rest }) => ({ ...rest, writers: writers.size });
  return {
    current: plain(sums.current),
    previous: plain(sums.previous),
    buckets,
    channels: [...channels]
      .map(([name, sum]) => ({ channel: name, ...plain(sum) }))
      .sort((left, right) =>
        right.received - left.received || right.newFans - left.newFans || left.channel.localeCompare(right.channel)),
  };
}

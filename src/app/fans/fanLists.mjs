// Ready-made lists of the fan page. They only sort what FanMind already knows.

export const FAN_LISTS = ["waiting", "due", "new", "quiet", "top"];
const DAY_MS = 86_400_000;
const NEW_DAYS = 7;
const QUIET_DAYS = 30;
// The server hands out at most this many messages, newest first.
const MESSAGE_PAGE = 1000;

/** @param {unknown} value */
export function getActiveFanList(value) {
  const list = Array.isArray(value) ? value[0] : value;
  return FAN_LISTS.includes(list) ? list : "";
}

const time = (value) => (value ? Date.parse(value) || 0 : 0);

/**
 * @returns {Record<string, Set<string>>} the keys of the fans on each list. "quiet" is missing
 * when the loaded messages do not reach back far enough to know it.
 */
export function buildFanLists({ groups, messages, now }) {
  const today = now.toISOString().slice(0, 10);
  const newSince = now.getTime() - NEW_DAYS * DAY_MS;
  const quietBefore = now.getTime() - QUIET_DAYS * DAY_MS;

  const fanOf = new Map(groups.flatMap((group) => group.contacts.map(({ id }) => [id, group.key])));
  const last = new Map();
  for (const message of messages) {
    if (message.direction !== "inbound" && message.direction !== "outbound") continue;
    const key = fanOf.get(message.contact_id);
    if (!key) continue;
    const at = time(message.created_at);
    if (!last.has(key) || at > last.get(key).at) last.set(key, { at, inbound: message.direction === "inbound" });
  }

  const pick = (matches) => new Set(groups.filter(matches).map(({ key }) => key));
  const firstSeen = (group) => Math.min(...group.contacts.map((contact) => time(contact.created_at) || Infinity));
  const wantsRest = (group) =>
    group.contacts.some(({ status }) => ["do_not_push", "paused"].includes(String(status ?? "").trim().toLowerCase()));

  const lists = {
    waiting: pick(({ key }) => last.get(key)?.inbound),
    due: pick(({ nextFollowup }) => nextFollowup?.due_date && nextFollowup.due_date <= today),
    new: pick((group) => firstSeen(group) >= newSince && firstSeen(group) < Infinity),
    top: pick(({ isTopFan }) => isTopFan),
  };
  const oldest = Math.min(...messages.map((message) => time(message.created_at)));
  if (messages.length < MESSAGE_PAGE || oldest < quietBefore) {
    lists.quiet = pick((group) => (last.get(group.key)?.at ?? firstSeen(group)) < quietBefore && !wantsRest(group));
  }
  return lists;
}

/** One tag for several fans; a comma would become two tags on the next edit. */
export function parseListTag(value) {
  const tag = String(value ?? "").trim().replace(/\s+/gu, " ");
  return tag && tag.length <= 40 && !tag.includes(",") ? tag : "";
}

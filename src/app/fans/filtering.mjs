/**
 * @typedef {{ status?: string | null, tags?: string[] | null }} FanTagContact
 * @typedef {{ tags: string[] }} FanTagGroup
 * @typedef {{
 *   channel?: string,
 *   searchQuery?: string,
 *   tag?: string,
 *   locale?: string,
 *   edit?: string,
 *   mergeWith?: string,
 *   archive?: boolean,
 *   list?: string,
 * }} FansListHrefOptions
 * @typedef {{ key: string, name: string | null | undefined, handles: string[] }} FanLookalike
 */

/** @param {string | null | undefined} value */
export function normalizeFanTag(value) {
  return value?.trim().toLowerCase() ?? "";
}

/** @param {FanTagContact[]} contacts */
export function getAvailableFanTags(contacts) {
  const tagsByKey = new Map();

  for (const contact of contacts) {
    if (contact.status?.trim().toLowerCase() === "archived") {
      continue;
    }

    for (const tag of contact.tags ?? []) {
      const trimmed = tag.trim();
      const key = normalizeFanTag(trimmed);
      if (key && !tagsByKey.has(key)) {
        tagsByKey.set(key, trimmed);
      }
    }
  }

  return [...tagsByKey.values()].sort((left, right) =>
    left.localeCompare(right, "de", { sensitivity: "base" }),
  );
}

/**
 * @template {FanTagGroup} T
 * @param {T[]} groups
 * @param {string} activeTag
 * @returns {T[]}
 */
export function filterFanGroupsByTag(groups, activeTag) {
  const normalizedTag = normalizeFanTag(activeTag);
  if (!normalizedTag) {
    return groups;
  }

  return groups.filter((group) =>
    group.tags.some((tag) => normalizeFanTag(tag) === normalizedTag),
  );
}

/** @param {FansListHrefOptions} options */
export function getFansListHref({
  channel = "all",
  searchQuery = "",
  tag = "",
  locale = "de",
  edit = "",
  mergeWith = "",
  archive = false,
  list = "",
} = {}) {
  const params = new URLSearchParams();
  if (channel !== "all") {
    params.set("channel", channel);
  }
  if (searchQuery.trim()) {
    params.set("q", searchQuery.trim());
  }
  if (tag.trim()) {
    params.set("tag", tag.trim());
  }
  if (list) params.set("list", list);
  if (locale === "en") {
    params.set("lang", locale);
  }

  if (archive) params.set("view", "archive");
  if (edit) params.set("edit", edit);
  if (edit && mergeWith) params.set("merge", mergeWith);

  const queryString = params.toString();
  return queryString ? `/fans?${queryString}#fans-list` : "/fans#fans-list";
}

/**
 * A sender id from a provider. Incoming messages find their contact by it, so
 * it is neither shown as a name nor changed by hand.
 * @param {string | null | undefined} handle
 * @param {string | null | undefined} [platform]
 */
export function isProviderHandle(handle, platform) {
  const value = handle?.trim() ?? "";
  return (
    /^(?:[0-9a-f-]{36}:\d+|\d{14,})$/iu.test(value) ||
    (platform === "whatsapp" && /^\+?\d{6,}$/u.test(value))
  );
}

/** @param {string | null | undefined} value */
function comparableText(value) {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Names that FanMind gives senders without a name; they say nothing about the person.
const PLACEHOLDER_NAME = /^(?:(?:facebook|instagram|tiktok|telegram) nutzer|whatsapp kontakt|website besucher)(?: |$)/u;

/**
 * Fans that share a name or a handle but are stored apart. Only a hint: nothing
 * is merged without the user.
 * @template {FanLookalike} T
 * @param {T[]} fans
 * @returns {T[][]}
 */
export function findPossibleDuplicates(fans) {
  const byText = new Map();
  for (const fan of fans) {
    const name = comparableText(fan.name);
    const keys = new Set();
    if (name.length > 1 && !PLACEHOLDER_NAME.test(name)) keys.add(`name:${name}`);
    for (const handle of fan.handles) {
      const text = comparableText(handle);
      if (text.length > 1 && !isProviderHandle(handle)) keys.add(`handle:${text}`);
    }
    for (const key of keys) byText.set(key, [...(byText.get(key) ?? []), fan]);
  }

  const seen = new Set();
  return [...byText.values()].filter((group) => {
    const id = group.map(({ key }) => key).sort().join("\n");
    if (group.length < 2 || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/**
 * @type {Record<string, string>}
 * The status values that FanMind offers, with their German label.
 */
export const FAN_STATUS_LABELS = {
  new: "Neu",
  warm: "Warm",
  vip: "VIP",
  buyer: "Käufer",
  inactive: "Inaktiv",
  do_not_push: "Nicht drängen",
  active: "Aktiv",
  follow_up: "Follow-up",
  paused: "Pausiert",
};

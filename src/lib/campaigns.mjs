// Campaigns: one text for several fans. FanMind sends nothing; the owner copies
// every text, sends it in the channel and marks the fan as done.

export const CAMPAIGN_LISTS = ["all", "new", "quiet", "top"];
export const CAMPAIGN_LIMITS = { name: 80, message: 2000, fans: 500 };
const TAG = "tag:";

/** @param {unknown} value */
export function parseAudience(value) {
  const audience = typeof value === "string" ? value.trim() : "";
  if (CAMPAIGN_LISTS.includes(audience)) return audience;
  const tag = audience.startsWith(TAG) ? audience.slice(TAG.length).trim() : "";
  return tag && tag.length <= 100 ? `${TAG}${tag}` : "";
}

export const audienceTag = (audience) => (audience.startsWith(TAG) ? audience.slice(TAG.length) : "");

/** @param {string | null | undefined} status */
const wantsRest = (status) => ["do_not_push", "paused"].includes(String(status ?? "").trim().toLowerCase());

/** Fans who should get no message right now, whatever channel entry says so. */
export const needsRest = (group) => group.contacts.some(({ status }) => wantsRest(status));

/**
 * @returns the fans of an audience and how many were left out because they want no push.
 * Null when the list is unknown right now ("quiet" needs enough loaded messages).
 */
export function selectAudience({ groups, audience, lists, normalizeTag }) {
  let members;
  const tag = audienceTag(audience);
  if (tag) {
    const key = normalizeTag(tag);
    members = groups.filter((group) =>
      group.contacts.some(({ tags }) => (tags ?? []).some((entry) => normalizeTag(entry) === key)),
    );
  } else if (audience === "all") {
    members = groups;
  } else {
    const keys = lists[audience];
    if (!keys) return null;
    members = groups.filter(({ key }) => keys.has(key));
  }
  const fans = members.filter((group) => !needsRest(group));
  return { fans, resting: members.length - fans.length };
}

// Names that FanMind gives to people whose real name is unknown.
const PLACEHOLDER_NAME = /^(?:(?:facebook|instagram|whatsapp|tiktok|telegram|threads|website)[\s-]|@|\+?\d)|\d{5,}/iu;

/** Replaces {Vorname} and {Name}; without a known name the gap is closed. */
export function personalize(message, displayName) {
  const name = (displayName ?? "").trim();
  const known = name && !PLACEHOLDER_NAME.test(name) ? name : "";
  const text = message
    .replace(/\{\s*(vorname|first name)\s*\}/giu, () => known.split(/\s+/u)[0] ?? "")
    .replace(/\{\s*name\s*\}/giu, () => known);
  return known ? text : text.replace(/[^\S\n]+([,!.?])/gu, "$1").replace(/[^\S\n]{2,}/gu, " ");
}

/** Curly brackets that stay in the text, for example a misspelled {Vornahme}. */
export function unknownPlaceholders(message) {
  return [...new Set(message.match(/\{[^{}\n]*\}/gu) ?? [])].filter(
    (entry) => !/^\{\s*(vorname|first name|name)\s*\}$/iu.test(entry),
  );
}

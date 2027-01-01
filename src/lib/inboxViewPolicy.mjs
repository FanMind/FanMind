export function normalizeInboxView(value) {
  return value === "chats" || value === "comments" ? value : "all";
}

export function matchesInboxView(item, view) {
  if (view === "all") return true;
  if (!item.conversationId) return false;
  return view === "comments"
    ? item.sourceType === "comment" || item.sourceType === "post"
    : item.sourceType === "dm";
}

/** @param {unknown} value @returns {"all" | "facebook" | "instagram"} */
export function normalizeInboxChannel(value) {
  return value === "facebook" || value === "instagram" ? value : "all";
}

/**
 * @param {{conversationPlatform?: string | null}} item
 * @param {"all" | "facebook" | "instagram"} channel
 */
export function matchesInboxChannel(item, channel) {
  return channel === "all" || item.conversationPlatform === channel;
}

/**
 * Comments are read newest first; the other views keep the queue order.
 *
 * @template {{lastMessageAt?: string}} T
 * @param {T[]} items
 * @param {string} view
 * @returns {T[]}
 */
export function sortInboxItemsForView(items, view) {
  if (view !== "comments") return items;
  const time = (item) => Date.parse(item.lastMessageAt ?? "") || 0;
  return [...items].sort((left, right) => time(right) - time(left));
}

/**
 * Returns the texts of a queue row without repeating the same message.
 * A stored preview ends after 240 characters, the original excerpt later.
 *
 * @param {string} preview
 * @param {string | undefined} original
 * @returns {string[]}
 */
export function getInboxMessageTexts(preview, original) {
  const short = preview.trim();
  const full = original?.trim();
  if (!full || full === short) return [preview];
  if (preview.length >= 240 && full.startsWith(short)) return [full];
  return [preview, full];
}

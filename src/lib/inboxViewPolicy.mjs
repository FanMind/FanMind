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

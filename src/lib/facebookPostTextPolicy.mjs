// Text of the own Page posts that have comments (pages_read_engagement).
// Read on demand for the contact page; nothing is stored or logged.
import { META_GRAPH_API_VERSION } from "./metaIntegrationPolicy.mjs";

export const FACEBOOK_POST_TEXT_MAX_POSTS = 5;
export const FACEBOOK_POST_TEXT_MAX_LENGTH = 1000;
const REQUEST_TIMEOUT_MILLISECONDS = 4_000;

/** Newest posts first; only post IDs under the connected Page. */
export function commentPostIds(messages, pageId) {
  if (!/^\d+$/u.test(pageId ?? "")) return [];
  const own = new RegExp(`^${pageId}_\\d+$`, "u");
  const ids = new Set();
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (
      message?.source_platform === "facebook" &&
      message.message_type === "comment" &&
      typeof message.external_post_id === "string" &&
      own.test(message.external_post_id)
    ) {
      ids.add(message.external_post_id);
      if (ids.size >= FACEBOOK_POST_TEXT_MAX_POSTS) break;
    }
  }
  return [...ids];
}

/** Visitor posts share the Page's ID prefix, so the author is checked too. */
export async function loadFacebookPostTexts({ pageId, postIds, token, fetch: fetchImpl }) {
  const texts = {};
  if (!token || !/^\d+$/u.test(pageId ?? "")) return texts;
  await Promise.all(
    postIds.slice(0, FACEBOOK_POST_TEXT_MAX_POSTS).map(async (postId) => {
      if (!/^\d+_\d+$/u.test(postId)) return;
      try {
        const response = await fetchImpl(
          `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${postId}?fields=message,from`,
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS),
          },
        );
        if (!response.ok) return;
        const post = await response.json();
        if (String(post?.from?.id ?? "") !== pageId) return;
        const message = post.message;
        if (typeof message !== "string" || !message.trim()) return;
        const characters = [...message.trim()];
        texts[postId] =
          characters.length > FACEBOOK_POST_TEXT_MAX_LENGTH
            ? `${characters.slice(0, FACEBOOK_POST_TEXT_MAX_LENGTH).join("")}…`
            : characters.join("");
      } catch {
        // The comment stays readable without the post text.
      }
    }),
  );
  return texts;
}

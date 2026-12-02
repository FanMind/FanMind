/** @param {unknown} permalink */
function parseInstagramPostPermalink(permalink) {
  if (typeof permalink !== "string" || permalink.length > 2048) return null;

  try {
    const url = new URL(permalink);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !["instagram.com", "www.instagram.com"].includes(url.hostname) ||
      !/^\/(?:p|reel)\/[A-Za-z0-9_-]+\/?$/u.test(url.pathname)
    ) return null;
    return url;
  } catch {
    return null;
  }
}

/** @param {unknown} permalink */
export function normalizeInstagramPostPermalink(permalink) {
  const url = parseInstagramPostPermalink(permalink);
  return url
    ? new URL(url.pathname.replace(/\/?$/u, "/"), "https://www.instagram.com").href
    : null;
}

/**
 * Preserves the stored comment ID and removes unrelated URL data before display.
 * @param {unknown} permalink
 * @param {unknown} commentId
 */
export function instagramCommentTarget(permalink, commentId) {
  if (typeof commentId !== "string" || !/^\d{1,40}$/u.test(commentId)) return null;
  const url = parseInstagramPostPermalink(permalink);
  if (!url || url.searchParams.getAll("comment_id").some((id) => id !== commentId)) return null;

  const target = new URL("https://www.instagram.com");
  target.pathname = url.pathname.replace(/\/?$/u, "/");
  target.searchParams.set("comment_id", commentId);
  return target.href;
}

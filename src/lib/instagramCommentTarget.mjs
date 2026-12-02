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
    ? new URL(postPath(url), "https://www.instagram.com").href
    : null;
}

/**
 * Preserves the stored comment ID and removes unrelated URL data before display.
 * @param {unknown} permalink
 * @param {unknown} commentId
 * @param {unknown} [postPermalink]
 */
export function instagramCommentTarget(permalink, commentId, postPermalink) {
  if (typeof commentId !== "string" || !/^\d{1,40}$/u.test(commentId)) return null;
  const explicitUrl = parseInstagramPostPermalink(permalink);
  const postUrl = parseInstagramPostPermalink(postPermalink);
  const targetUrl = explicitUrl ?? postUrl;
  if (!targetUrl) return null;
  const path = postPath(targetUrl);
  for (const url of [explicitUrl, postUrl]) {
    if (url && (postPath(url) !== path || url.searchParams.getAll("comment_id").some((id) => id !== commentId))) {
      return null;
    }
  }

  const target = new URL(path, "https://www.instagram.com");
  target.searchParams.set("comment_id", commentId);
  return target.href;
}

/** @param {URL} url */
function postPath(url) {
  return url.pathname.replace(/\/?$/u, "/");
}

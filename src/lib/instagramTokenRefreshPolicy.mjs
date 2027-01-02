// Instagram Login tokens live 60 days and can be renewed for another 60 days,
// once they are at least 24 hours old. An expired token cannot be renewed, the
// creator then has to connect again.
// GET https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token
// https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login

const DAY_MS = 24 * 60 * 60 * 1_000;
export const INSTAGRAM_TOKEN_REFRESH_WINDOW_MS = 30 * DAY_MS;
// Two weeks of failed renewals have passed before the creator is asked to act.
const RECONNECT_NOTICE_MS = 14 * DAY_MS;
export const INSTAGRAM_TOKEN_REFRESH_START_DELAY_MS = 5 * 60 * 1_000;
export const INSTAGRAM_TOKEN_REFRESH_INTERVAL_MS = 12 * 60 * 60 * 1_000;

// A longer run stops here; the rest is first in line at the next check.
const MAX_RUN_MS = 30 * 60 * 1_000;

/** What the channel page tells the creator about the expiry of the connection. */
export function instagramReconnectNotice(tokenExpiresAt, now) {
  const expiresAt = Date.parse(tokenExpiresAt ?? "");
  if (Number.isNaN(expiresAt) || expiresAt > now + RECONNECT_NOTICE_MS) return null;
  return expiresAt > now ? "soon" : "expired";
}

/** PostgREST range for connections that expire within the window, not before now. */
export function instagramTokenRefreshRange(now) {
  return {
    from: new Date(now).toISOString(),
    to: new Date(now + INSTAGRAM_TOKEN_REFRESH_WINDOW_MS).toISOString(),
  };
}

export function isInstagramTokenRefreshDue(connection, now) {
  if (
    connection?.platform !== "instagram" ||
    connection.status !== "connected" ||
    connection.oauth_login_type !== "instagram_login" ||
    !connection.page_access_token_encrypted ||
    !connection.page_id
  ) {
    return false;
  }
  const expiresAt = Date.parse(connection.token_expires_at ?? "");
  const connectedAt = Date.parse(connection.connected_at ?? "");
  return (
    expiresAt > now &&
    expiresAt <= now + INSTAGRAM_TOKEN_REFRESH_WINDOW_MS &&
    !(connectedAt > now - DAY_MS)
  );
}

/**
 * Renews every due token once. Each connection stands alone: a refusal by Meta
 * keeps the stored token, which stays valid until its own expiry. Only counts
 * leave this function, never tokens or provider texts. Accounts left over when
 * the time is up are counted as deferred.
 */
export async function refreshDueInstagramTokens(deps) {
  const clock = deps.now ?? Date.now;
  const now = clock();
  const counts = { due: 0, skipped: 0, refreshed: 0, failed: 0, deferred: 0 };
  const state = deps.state ?? { resumeAfterId: "" };
  const loaded = await deps.loadDue(now);
  const isLeftOver = ({ id }) => id > state.resumeAfterId;
  const queue = [...loaded.filter(isLeftOver), ...loaded.filter((row) => !isLeftOver(row))];
  for (const [index, connection] of queue.entries()) {
    if (clock() - now >= MAX_RUN_MS) {
      counts.deferred = queue.length - index;
      return counts;
    }
    state.resumeAfterId = connection.id;
    if (!isInstagramTokenRefreshDue(connection, now)) continue;
    counts.due += 1;
    try {
      // Before the token is read. An unreadable entitlement counts as a failure.
      if (!(await deps.mayProcess(connection))) {
        counts.skipped += 1;
        continue;
      }
      const token = deps.decrypt(connection);
      if (!token) throw new Error("instagram_token_unreadable");
      const renewed = await deps.refresh(token);
      const expiresAt = now + renewed.expiresIn * 1_000;
      if (!(expiresAt > Date.parse(connection.token_expires_at))) {
        throw new Error("instagram_token_not_extended");
      }
      const encrypted = deps.encrypt(renewed.accessToken);
      if (!encrypted) throw new Error("instagram_token_encryption");
      // Saved only if nobody reconnected or disconnected in the meantime.
      const saved = await deps.save(connection, {
        encrypted,
        lastFour: renewed.accessToken.slice(-4),
        expiresAt: new Date(expiresAt).toISOString(),
      });
      if (!saved) throw new Error("instagram_token_save");
      counts.refreshed += 1;
    } catch {
      counts.failed += 1;
    }
  }
  state.resumeAfterId = "";
  return counts;
}

/**
 * Runs soon after the server start and then twice a day, without any visitor or
 * webhook. The timers never keep the process alive.
 */
export function scheduleInstagramTokenRefresh(run, timers = { setTimeout, setInterval }) {
  timers.setTimeout(run, INSTAGRAM_TOKEN_REFRESH_START_DELAY_MS).unref();
  timers.setInterval(run, INSTAGRAM_TOKEN_REFRESH_INTERVAL_MS).unref();
}

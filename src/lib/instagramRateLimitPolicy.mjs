import { assertMetaConversationSyncBudget } from "./metaConversationPaginationPolicy.mjs";
import { readMetaThrottleUntil } from "./metaProviderErrorPolicy.mjs";

// Meta allows two Conversations API calls per second and Instagram account.
export const INSTAGRAM_CALL_SPACING_MS = 600;

/**
 * Call spacing and throttle pause of the running server process. The pause of a
 * full fetch is also part of the stored sync error and so survives a restart.
 */
export function createInstagramRateLimiter({
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  state = { lastCallAt: new Map(), pauses: new Map() },
} = {}) {
  const remember = (connection, until) => {
    const known = state.pauses.get(connection.id)?.until ?? 0;
    state.pauses.set(connection.id, {
      workspaceId: connection.workspace_id,
      until: Math.max(known, until),
    });
  };
  const pausedUntil = (connection) => {
    const stored = readMetaThrottleUntil(
      connection.last_messenger_sync_error,
      now(),
    );
    if (stored) remember(connection, stored);
    const until = state.pauses.get(connection.id)?.until ?? 0;
    return until > now() ? until : null;
  };
  return {
    remember,
    pausedUntil,
    workspacePausedUntil(workspaceId) {
      let latest = null;
      for (const pause of state.pauses.values()) {
        if (pause.workspaceId === workspaceId && pause.until > now()) {
          latest = Math.max(latest ?? 0, pause.until);
        }
      }
      return latest;
    },
    /** Resolves when the next call of this account may start. */
    async waitForCallSlot(accountId, deadlineMs) {
      const current = now();
      const slot = Math.max(
        current,
        (state.lastCallAt.get(accountId) ?? -Infinity) +
          INSTAGRAM_CALL_SPACING_MS,
      );
      assertMetaConversationSyncBudget(deadlineMs, slot);
      // Reserved before waiting, so parallel fetches queue behind each other.
      state.lastCallAt.set(accountId, slot);
      if (slot > current) await sleep(slot - current);
    },
  };
}

// Server actions, pages and route handlers may load separate module copies.
const shared = Symbol.for("fanmind.instagramRateLimit");
globalThis[shared] ??= { lastCallAt: new Map(), pauses: new Map() };

export const instagramRateLimiter = createInstagramRateLimiter({
  state: globalThis[shared],
});

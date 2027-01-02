export const INSTAGRAM_TOKEN_REFRESH_WINDOW_MS: number;
export const INSTAGRAM_TOKEN_REFRESH_START_DELAY_MS: number;
export const INSTAGRAM_TOKEN_REFRESH_INTERVAL_MS: number;

export type InstagramReconnectNotice = "soon" | "expired" | null;
export function instagramReconnectNotice(
  tokenExpiresAt: string | null | undefined,
  now: number,
): InstagramReconnectNotice;

export type RefreshableInstagramConnection = {
  id: string;
  platform: string;
  status: string;
  oauth_login_type?: string | null;
  page_id: string | null;
  page_access_token_encrypted?: string | null;
  token_expires_at?: string | null;
  connected_at: string | null;
};

export function instagramTokenRefreshRange(now: number): { from: string; to: string };
export function isInstagramTokenRefreshDue(
  connection: RefreshableInstagramConnection | null | undefined,
  now: number,
): boolean;

export function refreshDueInstagramTokens<T extends RefreshableInstagramConnection>(deps: {
  now?: () => number;
  state?: { resumeAfterId: string };
  loadDue: (now: number) => Promise<T[]>;
  mayProcess: (connection: T) => Promise<boolean>;
  decrypt: (connection: T) => string | null;
  refresh: (token: string) => Promise<{ accessToken: string; expiresIn: number }>;
  encrypt: (token: string) => string | null;
  save: (
    connection: T,
    value: { encrypted: string; lastFour: string; expiresAt: string },
  ) => Promise<boolean>;
}): Promise<{ due: number; skipped: number; refreshed: number; failed: number; deferred: number }>;

type Timer = (run: () => void, ms: number) => { unref(): unknown };
export function scheduleInstagramTokenRefresh(
  run: () => void,
  timers?: { setTimeout: Timer; setInterval: Timer },
): void;

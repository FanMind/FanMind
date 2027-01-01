export type MetaProviderErrorDiagnostic = Readonly<{
  code: number | null;
  type: string | null;
}>;

export function sanitizeMetaProviderError(
  value: unknown,
): MetaProviderErrorDiagnostic;

export function describeMetaSyncFailure(error: unknown): string;

export function readMetaSyncFailureDetail(
  stored: unknown,
  locale: string,
): string | null;

export type MetaThrottleFailure = {
  status?: number;
  code?: unknown;
  retryAfterSeconds?: number | null;
  regainAccessMinutes?: number | null;
};

export function isMetaThrottleFailure(failure: unknown): boolean;

export function readMetaRetryHints(headers: unknown): {
  retryAfterSeconds: number | null;
  regainAccessMinutes: number | null;
};

export function resolveMetaThrottleUntil(
  failure: MetaThrottleFailure | null | undefined,
  now?: number,
): number;

export function formatMetaThrottleMarker(until: number): string;

export function readMetaThrottleUntil(
  stored: unknown,
  now?: number,
): number | null;

export function formatMetaThrottleNotice(
  until: number,
  locale: string,
  timeZone?: string,
  now?: number,
): string;

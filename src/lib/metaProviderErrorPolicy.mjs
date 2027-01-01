const META_PROVIDER_ERROR_TYPE = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/u;

export function sanitizeMetaProviderError(value) {
  const error =
    value && typeof value === "object" && !Array.isArray(value) ? value : null;
  const code =
    Number.isSafeInteger(error?.code) && error.code >= 0 && error.code <= 999_999
      ? error.code
      : null;
  const candidateType =
    typeof error?.type === "string" ? error.type.trim() : "";
  const type = META_PROVIDER_ERROR_TYPE.test(candidateType)
    ? candidateType
    : null;
  return Object.freeze({ code, type });
}

// Short failure detail of a conversation fetch. It is built from fixed words and
// bounded integers only, so it may be stored and shown. Never provider texts.
const META_SYNC_STEPS = Object.freeze({
  conversations: "Gesprächsliste",
  messages: "Nachrichten",
});
const META_SYNC_ENGLISH = Object.freeze({
  Gesprächsliste: "Conversation list",
  Nachrichten: "Messages",
  FanMind: "FanMind",
  Zeitüberschreitung: "timeout",
  Verbindungsfehler: "connection error",
});
const META_SYNC_DETAIL_PATTERN =
  / \((Gesprächsliste|Nachrichten|FanMind)(?:, (Zeitüberschreitung|Verbindungsfehler)|(?:, Meta-Fehler (\d{1,6}(?:\/\d{1,9})?))?, HTTP ([1-5]\d\d))?\)$/u;

const boundedInteger = (value, min, max) =>
  Number.isSafeInteger(value) && value >= min && value <= max ? value : null;

/** German suffix for the stored sync error, derived from a caught error. */
export function describeMetaSyncFailure(error) {
  const failure = error?.metaFetchFailure;
  const parts = [META_SYNC_STEPS[failure?.step] ?? "FanMind"];
  const status = boundedInteger(failure?.status, 100, 599);
  if (
    error?.metaSyncBudgetExhausted === true ||
    failure?.reason === "timeout"
  ) {
    parts.push("Zeitüberschreitung");
  } else if (failure?.reason === "connection") {
    parts.push("Verbindungsfehler");
  } else if (status !== null) {
    const code = boundedInteger(failure.code, 0, 999_999);
    const subcode = boundedInteger(failure.subcode, 0, 999_999_999);
    if (code !== null) {
      parts.push(`Meta-Fehler ${code}${subcode === null ? "" : `/${subcode}`}`);
    }
    parts.push(`HTTP ${status}`);
  }
  return `(${parts.join(", ")})`;
}

/** Localized detail of a stored sync error, or null if it carries none. */
export function readMetaSyncFailureDetail(stored, locale) {
  const match =
    typeof stored === "string" ? META_SYNC_DETAIL_PATTERN.exec(stored) : null;
  if (!match) return null;
  const [, step, reason, code, status] = match;
  const word = (value) => (locale === "en" ? META_SYNC_ENGLISH[value] : value);
  const parts = [word(step)];
  if (reason) parts.push(word(reason));
  if (code) parts.push(`${locale === "en" ? "Meta error" : "Meta-Fehler"} ${code}`);
  if (status) parts.push(`HTTP ${status}`);
  return parts.join(", ");
}

// Throttling of the provider (app, user, page, custom and business use case).
const META_THROTTLE_CODES = new Set([4, 17, 32, 613, 80002, 80006]);
const META_THROTTLE_DEFAULT_MS = 60 * 60 * 1_000;
const META_THROTTLE_MAX_MS = 24 * 60 * 60 * 1_000;
// Fixed words and one bounded number (epoch minute) of a stored sync error.
const META_THROTTLE_STORED_PATTERN = / \(Sperre bis Minute (\d{8})\)/u;

export function isMetaThrottleFailure(failure) {
  return failure?.status === 429 || META_THROTTLE_CODES.has(failure?.code);
}

const shortNumber = (value) =>
  typeof value === "string" && /^\d{1,6}$/u.test(value.trim())
    ? Number(value.trim())
    : null;

/** Wait hints of a throttled response as bounded numbers, never header texts. */
export function readMetaRetryHints(headers) {
  const retryAfterSeconds = shortNumber(headers?.get?.("retry-after"));
  let regainAccessMinutes = null;
  const usage = headers?.get?.("x-business-use-case-usage");
  if (typeof usage === "string" && usage.length <= 8_192) {
    try {
      for (const entry of Object.values(JSON.parse(usage)).flat()) {
        const minutes = boundedInteger(
          entry?.estimated_time_to_regain_access,
          1,
          999_999,
        );
        if (minutes !== null) {
          regainAccessMinutes = Math.max(regainAccessMinutes ?? 0, minutes);
        }
      }
    } catch {
      // A malformed usage header carries no hint.
    }
  }
  return { retryAfterSeconds, regainAccessMinutes };
}

/** End of the pause after a throttled call, rounded up to a full minute. */
export function resolveMetaThrottleUntil(failure, now = Date.now()) {
  const hint = Math.max(
    (failure?.retryAfterSeconds ?? 0) * 1_000,
    (failure?.regainAccessMinutes ?? 0) * 60_000,
  );
  const duration = Math.min(
    hint > 0 ? hint : META_THROTTLE_DEFAULT_MS,
    META_THROTTLE_MAX_MS,
  );
  return Math.ceil((now + duration) / 60_000) * 60_000;
}

export function formatMetaThrottleMarker(until) {
  return `(Sperre bis Minute ${Math.ceil(until / 60_000)})`;
}

/** Still running pause of a stored sync error, or null. */
export function readMetaThrottleUntil(stored, now = Date.now()) {
  const match =
    typeof stored === "string" ? META_THROTTLE_STORED_PATTERN.exec(stored) : null;
  if (!match) return null;
  const until = Number(match[1]) * 60_000;
  return until > now && until - now <= META_THROTTLE_MAX_MS + 60_000
    ? until
    : null;
}

/** Without a time zone the zone of the running browser or server is used. */
export function formatMetaThrottleNotice(until, locale, timeZone, now = Date.now()) {
  const language = locale === "en" ? "en-US" : "de-CH";
  const format = (options, value) =>
    new Intl.DateTimeFormat(language, { ...options, timeZone }).format(
      new Date(value),
    );
  const day = (value) =>
    format({ year: "numeric", month: "2-digit", day: "2-digit" }, value);
  const clock = format({ timeStyle: "short" }, until);
  // A pause that ends on another day names the date as well.
  const time =
    day(until) === day(now)
      ? clock
      : `${format(
          locale === "en"
            ? { month: "short", day: "numeric" }
            : { day: "2-digit", month: "2-digit" },
          until,
        )}, ${clock}`;
  return locale === "en"
    ? `Meta is currently throttling the requests. Please try again from ${time}.`
    : `Meta bremst gerade die Abfragen. Bitte ab ${time} Uhr erneut versuchen.`;
}

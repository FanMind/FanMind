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

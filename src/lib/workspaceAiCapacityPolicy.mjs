import { AI_CAPACITY_PACKAGE_IDS } from "../config/aiCapacityPackages.mjs";

export class AiCapacityUnavailableError extends Error {
  /** @param {"exhausted" | "unavailable" | "paused"} reason @param {string | null} [periodEnd] @param {boolean} [freeAccess] */
  constructor(reason, periodEnd = null, freeAccess = false) {
    super(`ai_capacity_${reason}`);
    this.name = "AiCapacityUnavailableError";
    this.code = `ai_capacity_${reason}`;
    this.reason = reason;
    this.periodEnd = periodEnd;
    this.freeAccess = freeAccess;
    this.publicStatus = reason === "exhausted" ? 402 : 503;
  }
}

/** @param {{ reason: string, periodEnd: string | null, freeAccess?: boolean }} error */
export function aiCapacityMessage(error, language = "de") {
  const english = language === "en";
  if (error.reason === "paused") {
    return english
      ? "The AI is paused for all customers right now. You can keep writing replies yourself, and everything else in FanMind keeps working."
      : "Die KI ist gerade für alle Kunden angehalten. Antworten kannst du weiter selbst schreiben, und alles andere in FanMind funktioniert weiter.";
  }
  if (error.reason !== "exhausted") {
    return english
      ? "Your AI credit cannot be checked right now. Please try again in a few minutes. Everything else in FanMind keeps working."
      : "Dein KI-Guthaben kann gerade nicht geprüft werden. Bitte versuche es in ein paar Minuten noch einmal. Alles andere in FanMind funktioniert weiter.";
  }
  const end = error.periodEnd ? new Date(error.periodEnd) : null;
  const date = end && Number.isFinite(end.getTime())
    ? new Intl.DateTimeFormat(english ? "en-GB" : "de-AT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Vienna" }).format(end)
    : null;
  if (error.freeAccess) {
    return english
      ? `The AI included in your free access is used up for this month. ${date ? `It is available again on ${date}.` : "It is available again next month."} You can keep writing replies yourself, and everything else in FanMind keeps working.`
      : `Die KI in deinem kostenlosen Zugang ist für diesen Monat aufgebraucht. ${date ? `Ab ${date} kannst du sie wieder nutzen.` : "Ab nächstem Monat kannst du sie wieder nutzen."} Antworten kannst du weiter selbst schreiben, und alles andere in FanMind funktioniert weiter.`;
  }
  return english
    ? `Your AI credit for this month is not enough for this request. ${date ? `New credit arrives when your package renews on ${date}.` : "New credit arrives when your package renews."} You can keep writing replies yourself, and everything else in FanMind keeps working.`
    : `Dein KI-Guthaben für diesen Monat reicht für diese Anfrage nicht mehr. ${date ? `Neues Guthaben gibt es, wenn sich dein Paket am ${date} verlängert.` : "Neues Guthaben gibt es, wenn sich dein Paket verlängert."} Antworten kannst du weiter selbst schreiben, und alles andere in FanMind funktioniert weiter.`;
}

const text = (value, limit) => typeof value === "string" && value.trim() !== "" && value.length <= limit;
const positive = value => Number.isSafeInteger(value) && value > 0;

/** @param {unknown} rows @param {string} workspaceId @param {number} now */
export function parseAiCapacityEntitlement(rows, workspaceId, now) {
  const row = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
  if (!row || row.workspace_id !== workspaceId || row.billing_contract_version !== "capacity_v2" || row.active !== true ||
    !AI_CAPACITY_PACKAGE_IDS.includes(row.package_id) || !text(row.billing_period_key, 500) || !positive(row.revision) ||
    !(Date.parse(row.period_start) <= now) || !(Date.parse(row.period_end) > now)) {
    throw new Error("ai_capacity_entitlement_unavailable");
  }
  return {
    packageId: /** @type {"capacity_99" | "capacity_199" | "capacity_312"} */ (row.package_id),
    billingPeriodKey: /** @type {string} */ (row.billing_period_key),
    revision: /** @type {number} */ (row.revision),
    periodEnd: /** @type {string} */ (row.period_end),
  };
}

// There is deliberately no default rate: a missing or expired rate stops the call.
/** @param {string | undefined} value @param {number} now */
export function parseAiCapacityFxSnapshot(value, now) {
  let fx = null;
  try { fx = JSON.parse(value ?? "null"); } catch { /* rejected below */ }
  if (!fx || !positive(fx.eurPerUsdNanos) || !text(fx.version, 160) ||
    !(Date.parse(fx.validFrom) <= now) || !(Date.parse(fx.validUntil) > now)) {
    throw new Error("ai_capacity_fx_unavailable");
  }
  return { eurPerUsdNanos: /** @type {number} */ (fx.eurPerUsdNanos), version: /** @type {string} */ (fx.version) };
}

// The ECB publishes one rate per working day. Seven days bridge the longest gap
// without a new rate (Easter, Christmas) and still stop a rate that is stuck.
const ECB_RATE_VALID_MS = 7 * 86_400_000;

/** @param {string} xml @param {number} now */
export function parseEcbUsdRate(xml, now) {
  const dates = typeof xml === "string" && xml.length <= 16_384
    ? [...xml.matchAll(/<Cube time=['"](\d{4}-\d{2}-\d{2})['"]/gu)] : [];
  const rates = dates.length === 1
    ? [...xml.matchAll(/<Cube currency=['"]USD['"] rate=['"]((\d{1,3})\.(\d{1,9}))['"]/gu)] : [];
  const validFrom = dates.length === 1 ? Date.parse(`${dates[0][1]}T00:00:00.000Z`) : Number.NaN;
  const validUntil = validFrom + ECB_RATE_VALID_MS;
  if (rates.length !== 1 || !(validFrom <= now) || !(validUntil > now)) throw new Error("ai_capacity_fx_unavailable");
  const [, rate, whole, fraction] = rates[0];
  // Integer arithmetic only: EUR per USD in nano units, rounded to the nearest.
  const scale = 10n ** BigInt(fraction.length);
  const usdPerEur = BigInt(whole) * scale + BigInt(fraction);
  // A value far outside the historic range is a broken file, not a rate.
  if (usdPerEur * 2n < scale || usdPerEur > scale * 2n) throw new Error("ai_capacity_fx_unavailable");
  return {
    eurPerUsdNanos: Number((1_000_000_000n * scale + usdPerEur / 2n) / usdPerEur),
    version: `ecb-usd-eur-${dates[0][1]}-${rate}`,
    validUntil,
  };
}

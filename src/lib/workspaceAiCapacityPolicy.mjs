import { AI_CAPACITY_PACKAGE_IDS } from "../config/aiCapacityPackages.mjs";

export class AiCapacityUnavailableError extends Error {
  /** @param {"exhausted" | "unavailable"} reason @param {string | null} [periodEnd] */
  constructor(reason, periodEnd = null) {
    super(`ai_capacity_${reason}`);
    this.name = "AiCapacityUnavailableError";
    this.code = `ai_capacity_${reason}`;
    this.reason = reason;
    this.periodEnd = periodEnd;
    this.publicStatus = reason === "exhausted" ? 402 : 503;
  }
}

/** @param {{ reason: string, periodEnd: string | null }} error */
export function aiCapacityMessage(error, language = "de") {
  const english = language === "en";
  if (error.reason !== "exhausted") {
    return english
      ? "Your AI credit cannot be checked right now. Please try again in a few minutes. Everything else in FanMind keeps working."
      : "Dein KI-Guthaben kann gerade nicht geprüft werden. Bitte versuche es in ein paar Minuten noch einmal. Alles andere in FanMind funktioniert weiter.";
  }
  const end = error.periodEnd ? new Date(error.periodEnd) : null;
  const date = end && Number.isFinite(end.getTime())
    ? new Intl.DateTimeFormat(english ? "en-GB" : "de-AT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Vienna" }).format(end)
    : null;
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

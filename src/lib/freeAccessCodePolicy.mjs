// No 0, 1, I or O: the codes are read aloud and typed by hand.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const FREE_ACCESS_MAX_DAYS = 730;

// What one free customer may cost FanMind in AI per calendar month (UTC).
// Proposed value; the Owner decides it before the codes are switched on.
export const FREE_ACCESS_MONTHLY_AI_USD_CENTS = 500;
// Used only when no model price is configured, so that the limit still works.
const FALLBACK_USD_CENTS_PER_MILLION_TOKENS = 1_000;

/** Off until the controlled SQL is installed. @param {Record<string, string | undefined>} env */
export function isFreeAccessCodesEnabled(env = process.env) {
  return env.FANMIND_FREE_ACCESS_CODES_ENABLED === "true";
}

/** @param {Uint8Array} bytes 16 random bytes; 32 letters divide 256 evenly. */
export function formatFreeAccessCode(bytes) {
  if (bytes.length !== 16) throw new Error("free_access_code_entropy_invalid");
  const letters = Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
  return `FM-${letters.match(/.{4}/gu)?.join("-")}`;
}

/** Accepts lower case, spaces and missing dashes. @param {unknown} value */
export function normalizeFreeAccessCode(value) {
  if (typeof value !== "string" || value.length > 64) return null;
  const match = /^FM([A-HJ-NP-Z2-9]{16})$/u.exec(value.toUpperCase().replace(/[\s-]/gu, ""));
  return match ? `FM-${match[1].match(/.{4}/gu)?.join("-")}` : null;
}

/** null days mean permanent. @param {unknown} mode @param {unknown} days */
export function parseFreeAccessDuration(mode, days) {
  if (mode === "permanent") return { accessDays: null };
  if (mode !== "temporary" || typeof days !== "string" || !/^\d{1,3}$/u.test(days)) return null;
  const accessDays = Number(days);
  return accessDays >= 1 && accessDays <= FREE_ACCESS_MAX_DAYS ? { accessDays } : null;
}

/** @param {{ redeemed_at: string | null, revoked_at: string | null }} row @returns {"open" | "used" | "revoked"} */
export function freeAccessCodeState(row) {
  return row.redeemed_at ? "used" : row.revoked_at ? "revoked" : "open";
}

/** @param {number} now */
export function freeAccessAiMonth(now) {
  const date = new Date(now);
  return {
    start: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString(),
    end: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).toISOString(),
  };
}

/** @param {unknown} rows */
export function freeAccessAiCostCents(rows) {
  if (!Array.isArray(rows)) throw new Error("free_access_ai_usage_invalid");
  return rows.reduce((sum, row) => {
    const cost = Number(row?.estimated_cost_cents);
    const tokens = Number(row?.estimated_total_tokens);
    if (!(cost >= 0) || !(tokens >= 0)) throw new Error("free_access_ai_usage_invalid");
    return sum + (cost > 0 ? cost : tokens / 1_000_000 * FALLBACK_USD_CENTS_PER_MILLION_TOKENS);
  }, 0);
}

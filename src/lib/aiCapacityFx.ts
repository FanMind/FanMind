import "server-only";

import { parseAiCapacityFxSnapshot, parseEcbUsdRate } from "@/lib/workspaceAiCapacityPolicy.mjs";

// Public reference rates. The request carries no customer or FanMind data.
const ECB_DAILY_RATES_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const REFRESH_MS = 6 * 3_600_000;
const RETRY_MS = 5 * 60_000;

let current: ReturnType<typeof parseEcbUsdRate> | null = null;
let nextLoadAt = 0;
let loading: Promise<void> | null = null;

async function load() {
  try {
    const response = await fetch(ECB_DAILY_RATES_URL, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error("ai_capacity_fx_unavailable");
    current = parseEcbUsdRate(await response.text(), Date.now());
    nextLoadAt = Date.now() + REFRESH_MS;
  } catch {
    // Keep the last rate while it is valid and do not ask again right away.
    nextLoadAt = Date.now() + RETRY_MS;
    console.error("AI capacity exchange rate could not be refreshed");
  }
}

/**
 * Current EUR/USD rate for AI credit. A valid rate is used at once and renewed
 * in the background. Without one, the reviewed rate from the environment
 * counts. If that is missing or expired too, this throws and the AI call stops.
 */
export async function currentAiCapacityFx() {
  if (Date.now() >= nextLoadAt) {
    loading ??= load().finally(() => { loading = null; });
  }
  if (!(current && current.validUntil > Date.now()) && loading) await loading;
  if (current && current.validUntil > Date.now()) {
    return { eurPerUsdNanos: current.eurPerUsdNanos, version: current.version };
  }
  return parseAiCapacityFxSnapshot(process.env.FANMIND_AI_CAPACITY_FX_SNAPSHOT, Date.now());
}

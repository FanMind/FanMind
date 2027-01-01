// Sums of the events a person confirmed for one fan. Nothing is estimated and currencies are never mixed.

/** More events than this are not loaded for one fan; the page then says so. */
export const CREATOR_EVENT_LIMIT = 500;

/** @param {Array<{ kind: string, occurred_at: string, amount_minor: number | null, currency: string | null }>} events */
export function summarizeCreatorEvents(events) {
  const totals = new Map();
  const latest = { purchase: null, offer: null, offer_declined: null };
  let offers = 0;
  let declined = 0;
  for (const { kind, occurred_at: at, amount_minor: amount, currency } of events) {
    if (!(kind in latest)) continue;
    if (!latest[kind] || Date.parse(at) > Date.parse(latest[kind])) latest[kind] = at;
    if (kind === "offer") offers += 1;
    if (kind === "offer_declined") declined += 1;
    if (kind !== "purchase" || !currency || !Number.isSafeInteger(amount)) continue;
    const total = totals.get(currency) ?? { currency, purchases: 0, totalMinor: 0 };
    total.purchases += 1;
    total.totalMinor += amount;
    totals.set(currency, total);
  }
  return {
    purchases: [...totals.values()]
      .map((total) => ({ ...total, averageMinor: Math.round(total.totalMinor / total.purchases) }))
      .sort((a, b) => b.purchases - a.purchases || a.currency.localeCompare(b.currency)),
    lastPurchaseAt: latest.purchase,
    lastOfferAt: latest.offer,
    offers,
    declined,
    truncated: events.length >= CREATOR_EVENT_LIMIT,
  };
}

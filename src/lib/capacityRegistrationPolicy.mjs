import { STRIPE_AI_TOPUP_OPTIONS } from "./stripeAiTopupPolicy.mjs";
import { AI_CAPACITY_PUBLIC_PACKAGES, AI_CAPACITY_PACKAGE_IDS, CAPACITY_START_PRICE, isCapacityPackageReadyForSale } from "../config/aiCapacityPackages.mjs";

// A public selection is an account preference, never a paid entitlement.
export function isCapacityRegistrationPackage(value) {
  return AI_CAPACITY_PACKAGE_IDS.includes(value);
}

export function resolveCapacityRegistrationPackage(value) {
  return isCapacityRegistrationPackage(value) ? value : "capacity_99";
}

export function capacityRegistrationPackages(language = "de") {
  const english = language === "en";
  return AI_CAPACITY_PACKAGE_IDS.map((id) => {
    const price = AI_CAPACITY_PUBLIC_PACKAGES[id].monthlyPriceCents / 100;
    return Object.freeze({
      id,
      name: `FanMind ${price}`,
      price: english ? `€${price}/month` : `${price} €/Monat`,
      setup: english ? "€0 setup" : "0 € Einrichtung",
      status: english ? "Paid activation in preparation" : "Bezahlte Aktivierung in Vorbereitung",
    });
  });
}

/**
 * The start price never appears without the later price next to it.
 * Returns null while the offer is switched off.
 */
export function capacityStartPriceNotice(packageId, language = "de", offer = CAPACITY_START_PRICE) {
  if (!offer.enabled || packageId !== offer.packageId) return null;
  const english = language === "en";
  const format = (cents) => new Intl.NumberFormat(english ? "en-IE" : "de-DE", {
    style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
  const start = format(offer.monthlyPriceCents);
  const regular = format(AI_CAPACITY_PUBLIC_PACKAGES[packageId].monthlyPriceCents);
  return english
    ? `Start price for the first ${offer.maximumCustomers} customers: ${start} per month for ${offer.months} months, then ${regular} per month. Net prices, same content, cancel monthly.`
    : `Startpreis für die ersten ${offer.maximumCustomers} Kunden: ${start} im Monat für ${offer.months} Monate, danach ${regular} im Monat. Nettopreise, gleicher Inhalt, monatlich kündbar.`;
}

/** Says what is still missing, so nobody expects it in the package today. */
export function capacityPackageComingNotice(packageId, language = "de") {
  if (packageId !== "capacity_199" || isCapacityPackageReadyForSale(packageId)) return null;
  return language === "en"
    ? "Available once detailed analytics and campaigns are finished"
    : "Erhältlich, sobald genaue Auswertungen und Kampagnen fertig sind";
}

export function capacityRegistrationHref({ packageId, language = "de", referralCode = "" } = {}) {
  const query = new URLSearchParams({ plan: resolveCapacityRegistrationPackage(packageId) });
  if (language === "en") query.set("lang", "en");
  if (typeof referralCode === "string" && referralCode.trim()) query.set("ref", referralCode.trim());
  return `/register?${query}`;
}

export function capacityLandingPlans(language = "de") {
  const english = language === "en";
  return capacityRegistrationPackages(language).map((plan, index) => ({
    icon: ["♙", "◎", "◇"][index],
    name: plan.name,
    eyebrow: plan.setup,
    audience: english ? "Create your free account and save your package preference." : "Lege dein kostenloses Konto an und merke dein gewünschtes Paket vor.",
    pricePrefix: "",
    price: plan.price,
    cadence: english ? "monthly · no setup fee" : "monatlich · keine Einrichtungsgebühr",
    cta: english ? "Create free account" : "Kostenloses Konto anlegen",
    href: capacityRegistrationHref({ packageId: plan.id, language }),
    tone: ["blue", "green", "purple"][index],
    featured: plan.id === "capacity_99",
    status: english ? "Preview" : "Vorschau",
    features: [plan.setup, plan.status,
      ...[capacityStartPriceNotice(plan.id, language), capacityPackageComingNotice(plan.id, language)].filter((note) => note !== null),
      english ? "No subscription starts with registration" : "Kein Abo durch die Registrierung",
      english ? "No automatic sending" : "Kein automatischer Versand"],
  }));
}

export function capacityDataPackages(language = "de") {
  return Object.entries(STRIPE_AI_TOPUP_OPTIONS).map(([id, option]) => ({
    id, name: language === "en" ? `FanMind data package ${id.slice(6)}` : `FanMind Datenpaket ${id.slice(6)}`,
    price: new Intl.NumberFormat(language === "en" ? "en-IE" : "de-DE", {style: "currency", currency: "EUR"}).format(option.saleAmountCents / 100),
    type: "one_time",
  }));
}

export function capacityPricingKnowledge() {
  return `${capacityRegistrationPackages().map(p => `${p.name}: ${p.price}`).join("; ")}. Alle drei Monatspakete ohne Einrichtungsgebühr und monatlich zum Ende des bezahlten Monats kündbar. Zahlung nur mit Kreditkarte. Nettopreise; anwendbare Steuern werden vor Zahlung ausgewiesen. ${capacityDataPackages().map(p => `${p.name}: ${p.price} einmalig`).join("; ")}. Registrierung kostenlos, kein Abo. Kostenpflichtige Aktivierung und Datenpaketverkauf werden vorbereitet und benötigen gesonderte Bestätigung. Bestehende Verträge bleiben unverändert. Keine zugesagten Nachrichtenmengen, keine Mindestlaufzeit.`;
}

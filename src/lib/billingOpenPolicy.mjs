export const BILLING_CLOSED_CODE = "billing_closed";

// New payments are closed unless they are opened on purpose. Staging keeps its
// test payments. This never affects webhooks, cancellations or invoices.
export function isBillingOpen(environment = process.env) {
  return environment?.FANMIND_BILLING_OPEN === "true" ||
    environment?.FANMIND_RUNTIME_ENVIRONMENT === "staging";
}

export function billingClosedMessage(language = "de") {
  return language === "en"
    ? "The test phase is free of charge. Payment is not available yet. We activate your access personally."
    : "Die Testphase ist kostenlos. Die Bezahlung ist noch nicht freigeschaltet. Wir schalten deinen Zugang persönlich frei.";
}

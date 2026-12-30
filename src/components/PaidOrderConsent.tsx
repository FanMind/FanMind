import { CURRENT_PAYMENT_TERMS_VERSION } from "@/lib/paymentTermsActivationPolicy.mjs";

// One wording for every place that orders a paid package. The server accepts it
// only together with the exact current version (see paymentTermsActivationPolicy).
export function PaidOrderConsent({
  language,
  disabled,
}: {
  language: "de" | "en";
  disabled?: boolean;
}) {
  const english = language === "en";
  const terms = (
    <a href={english ? "/agb?lang=en" : "/agb"} target="_blank" rel="noreferrer">
      {english ? "Terms and Conditions" : "AGB"}
    </a>
  );
  const paymentTerms = (
    <a
      href={english ? "/zahlungsbedingungen?lang=en" : "/zahlungsbedingungen"}
      target="_blank"
      rel="noreferrer"
    >
      {english ? "Payment Terms" : "Zahlungsbedingungen"}
    </a>
  );
  return (
    <div style={{ margin: "10px 0", textAlign: "left", fontSize: 13, lineHeight: 1.45 }}>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
        <input
          type="checkbox"
          name="paymentTermsAccepted"
          required
          disabled={disabled}
          style={{ width: 18, height: 18, flex: "0 0 auto", marginTop: 1 }}
        />
        <span>
          {english ? <>I accept the {terms} and the {paymentTerms} and I am ordering as a business, not as a consumer.</>
            : <>Ich akzeptiere die {terms} und die {paymentTerms} und bestelle als Unternehmer, nicht als Verbraucher.</>}
        </span>
      </label>
      <small style={{ display: "block", marginLeft: 26, opacity: 0.75 }}>
        {english ? "Payment terms version " : "Stand der Zahlungsbedingungen: "}
        {CURRENT_PAYMENT_TERMS_VERSION}
        {english ? " · linked documents in German only" : ""}
      </small>
    </div>
  );
}

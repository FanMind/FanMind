import Link from "next/link";
import { CapacityPackageSelection } from "@/components/CapacityPackageSelection";
import { CURRENT_PAYMENT_TERMS_VERSION } from "@/lib/paymentTermsActivationPolicy.mjs";

/** Package choice plus explicit terms consent. The payment itself follows on Stripe. */
export function CapacityPurchaseForm({ action, buttonClassName, language = "de", live, preference }: {
  action: (formData: FormData) => Promise<void>;
  buttonClassName: string;
  language?: string;
  live: boolean;
  preference?: unknown;
}) {
  const english = language === "en";
  return <form action={action}>
    <CapacityPackageSelection language={language} preference={preference} purchasable />
    <input type="hidden" name="paymentTermsVersion" value={CURRENT_PAYMENT_TERMS_VERSION} />
    <label>
      <input type="checkbox" name="paymentTermsAccepted" required />{" "}
      {live
        ? english ? "I confirm the selected package and accept the payment terms." : "Ich bestätige das gewählte Paket und akzeptiere die Zahlungsbedingungen."
        : english ? "I confirm the selected package and terms for this Sandbox test." : "Ich bestätige das gewählte Paket und die Bedingungen für diesen Sandbox-Test."}
    </label>
    <p><Link href={english ? "/zahlungsbedingungen?lang=en" : "/zahlungsbedingungen"}>{english ? "Open payment terms" : "Zahlungsbedingungen öffnen"}</Link></p>
    <button type="submit" className={buttonClassName}>{live
      ? english ? "Continue to order overview" : "Weiter zur Bestellübersicht"
      : english ? "Continue to Sandbox checkout" : "Weiter zum Sandbox-Checkout"}</button>
  </form>;
}

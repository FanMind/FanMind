import { CapacityPackageSelection } from "@/components/CapacityPackageSelection";
import { PaidOrderConsent } from "@/components/PaidOrderConsent";
import { CURRENT_PAYMENT_TERMS_VERSION } from "@/lib/paymentTermsActivationPolicy.mjs";

/** Package choice plus explicit terms consent. The payment itself follows on Stripe. */
export function CapacityPurchaseForm({ action, buttonClassName, language, live, preference }: {
  action: (formData: FormData) => Promise<void>;
  buttonClassName: string;
  language: "de" | "en";
  live: boolean;
  preference?: unknown;
}) {
  const english = language === "en";
  return <form action={action}>
    <CapacityPackageSelection language={language} preference={preference} purchasable realSale={live} />
    <input type="hidden" name="paymentTermsVersion" value={CURRENT_PAYMENT_TERMS_VERSION} />
    <PaidOrderConsent language={language} />
    <button type="submit" className={buttonClassName}>{live
      ? english ? "Continue to order overview" : "Weiter zur Bestellübersicht"
      : english ? "Continue to Sandbox checkout" : "Weiter zum Sandbox-Checkout"}</button>
  </form>;
}

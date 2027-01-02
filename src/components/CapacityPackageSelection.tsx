"use client";

import { useState } from "react";
import { capacityPackageComingNotice, capacityRegistrationPackages, capacityDataPackages, capacityStartPriceNotice, resolveCapacityRegistrationPackage } from "@/lib/capacityRegistrationPolicy.mjs";
import { isCapacityPackageReadyForSale } from "@/config/aiCapacityPackages.mjs";
import styles from "@/app/register/register.module.css";

/** Local preference only. No Workspace write, payment consent or Checkout. */
export function CapacityPackageSelection({ language = "de", preference, purchasable = false, realSale = false }: { language?: string; preference?: unknown; purchasable?: boolean; realSale?: boolean }) {
  const [selected, setSelected] = useState(() => {
    const preferred = resolveCapacityRegistrationPackage(preference);
    return realSale && !isCapacityPackageReadyForSale(preferred) ? "capacity_99" : preferred;
  });
  const english = language === "en";
  return <section className={styles.capacitySelection}>
    <fieldset className={styles.commercialOptions}>
      <legend>{english ? "Monthly packages" : "Monatspakete"}</legend>
      {capacityRegistrationPackages(language).map(plan => <label key={plan.id} className={`${styles.optionCard} ${selected === plan.id ? styles.optionCardSelected : ""}`}>
        <input type="radio" name="capacityPackagePreference" value={plan.id} checked={selected === plan.id} disabled={realSale && !isCapacityPackageReadyForSale(plan.id)} onChange={() => setSelected(plan.id)} />
        <span className={styles.optionMarker} aria-hidden="true">✓</span>
        <span><strong>{plan.name} · {plan.price}</strong><small>{plan.setup}</small>
          {[capacityStartPriceNotice(plan.id, language), capacityPackageComingNotice(plan.id, language)].map(note => note && <small key={note}>{note}</small>)}
          {selected === plan.id && <em className={styles.selectedOptionLabel}>{english ? "Selected" : "Ausgewählt"}</em>}
        </span>
      </label>)}
    </fieldset>
    <p>{purchasable ? english ? "Cancel monthly, effective at the end of the paid month. Payment by credit card only. Net prices; applicable tax is shown before payment. This selection starts no subscription yet. The subscription starts only after payment on Stripe." : "Monatlich zum Ende des bezahlten Monats kündbar. Zahlung nur mit Kreditkarte. Nettopreise; anwendbare Steuern werden vor der Zahlung ausgewiesen. Diese Auswahl startet noch kein Abo. Das Abo beginnt erst mit der Zahlung bei Stripe." : english ? "Cancel monthly, effective at the end of the paid month. Payment by credit card only. Net prices; applicable tax is shown before payment. Paid activation is being prepared. This selection starts no subscription and does not change your existing contract." : "Monatlich zum Ende des bezahlten Monats kündbar. Zahlung nur mit Kreditkarte. Nettopreise; anwendbare Steuern werden vor der Zahlung ausgewiesen. Die bezahlte Aktivierung wird vorbereitet. Diese Auswahl startet kein Abo und ändert keinen bestehenden Vertrag."}</p>
    <p>{english ? "The packages include monthly AI capacity. The quality levels Fast, Balanced and Premium are planned and not active yet. No fixed number of messages is promised." : "Die Pakete enthalten monatliche KI-Kapazität. Die Qualitätsstufen Schnell, Ausgewogen und Premium sind geplant und noch nicht aktiv. Es wird keine feste Anzahl an Nachrichten zugesagt."}</p>
    <h3>{english ? "One-time data packages" : "Einmalige Datenpakete"}</h3>
    <ul>{capacityDataPackages(language).map(plan => <li key={plan.id}>{plan.name}: {plan.price} · {english ? "one-time, no subscription" : "einmalig, kein Abo"}</li>)}</ul>
    <p>{english ? "Data package sales are being prepared and require separate confirmation." : "Der Verkauf der Datenpakete wird vorbereitet und erfordert eine gesonderte Bestätigung."}</p>
  </section>;
}

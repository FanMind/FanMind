import type { ReactNode } from "react";
import { readableText } from "@/lib/adminCustomerList";
import buttons from "./adminBilling.module.css";
import styles from "./adminCustomers.module.css";

/** `name` and `email` belong to the account; an unknown e-mail address is null. */
export type ConfirmedCustomer = { name: string; email: string | null };

export const LOCK_QUESTION = "Die Person kommt danach nicht mehr in FanMind. Ihre Daten bleiben erhalten. Neue Fan-Nachrichten werden in dieser Zeit nicht gespeichert.";

/** Opens first and acts on the second click. Names the customer, so nobody acts on the wrong one. */
export function ConfirmedAction({ label, yes, who, question, action, children }: { label: string; yes: string; who: ConfirmedCustomer; question: string; action: string; children?: ReactNode }) {
  return (
    <details className={styles.confirm}>
      <summary>
        <span data-when="closed">{label}</span>
        <span data-when="open">Abbrechen</span>
      </summary>
      <form action={action} method="post">
        {children}
        <p>Name: <strong><bdi>{readableText(who.name) || "Ohne Namen"}</bdi></strong></p>
        <p>E-Mail: <strong>{who.email ? <bdi>{readableText(who.email)}</bdi> : "Gerade nicht abrufbar"}</strong></p>
        <p>{question}</p>
        <button className={buttons.buttonDanger}>{yes}</button>
      </form>
    </details>
  );
}

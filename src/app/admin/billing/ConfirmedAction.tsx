import type { ReactNode } from "react";
import buttons from "./adminBilling.module.css";
import styles from "./adminCustomers.module.css";

/** Opens first and acts on the second click. Names the customer, so nobody acts on the wrong one. */
export function ConfirmedAction({ label, yes, who, question, action, children }: { label: string; yes: string; who: string; question: string; action: string; children?: ReactNode }) {
  return (
    <details className={styles.confirm}>
      <summary>
        <span data-when="closed">{label}</span>
        <span data-when="open">Abbrechen</span>
      </summary>
      <form action={action} method="post">
        {children}
        <p><strong>{who}</strong></p>
        <p>{question}</p>
        <button className={buttons.buttonDanger}>{yes}</button>
      </form>
    </details>
  );
}

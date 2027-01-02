import Link from "next/link";
import type { AdminBillingWorkspace } from "@/lib/adminBilling";
import { getOpenPaymentAlerts } from "@/lib/operations";
import { readForeignDiscountAlert } from "@/lib/paymentAlerts.mjs";
import { settlePaymentAlertAction } from "./paymentAlertActions";
import styles from "./paymentAlerts.module.css";

/** Purchases with a foreign discount, so without a package. Stays until an admin settles it. */
export async function PaymentAlerts({ workspaces, failed }: { workspaces: AdminBillingWorkspace[]; failed: boolean }) {
  const { data, error } = await getOpenPaymentAlerts().catch(() => ({ data: null, error: "unavailable" }));
  if (error || !data) return <p className={styles.unavailable} role="status">Ob Käufe ohne freigeschaltetes Paket warten, ist gerade nicht abrufbar.</p>;
  if (!data.length) return failed ? <p className={styles.unavailable} role="status">Das hat nicht geklappt. Bitte lade die Seite neu.</p> : null;
  return (
    <section className={styles.alerts} aria-labelledby="payment-alerts">
      <h2 id="payment-alerts">Gekauft, aber nicht freigeschaltet</h2>
      <p>Hier wurde ein fremder Rabatt verwendet. Deshalb ist das Paket gesperrt. Du hast bei Stripe zwei Möglichkeiten:</p>
      <ul className={styles.choices}>
        <li>Rabatt vom Abo entfernen. Freigeschaltet wird erst mit der nächsten bezahlten Rechnung ohne fremden Rabatt, nicht sofort.</li>
        <li>Abo kündigen und bezahltes Geld dort erstatten. Ein neuer Kauf ist in diesem Workspace danach derzeit nicht möglich.</li>
      </ul>
      <p>„Erledigt“ blendet nur diese Meldung aus. Es schaltet nichts frei und erstattet nichts.</p>
      {failed ? <p role="alert">„Erledigt“ konnte nicht gespeichert werden. Bitte versuche es erneut.</p> : null}
      <ul className={styles.cases}>
        {data.map(readForeignDiscountAlert).map((alert) => {
          const name = workspaces.find((item) => item.id === alert.workspaceId)?.name || "Kunde ohne Namen";
          return (
            <li key={alert.id}>
              <span>
                {alert.workspaceId ? <Link href={`/admin/billing/workspaces/${alert.workspaceId}`}>{name}</Link> : name}
                <small>{new Date(alert.createdAt).toLocaleDateString("de-AT", { timeZone: "Europe/Vienna" })}</small>
              </span>
              <strong>{alert.amount ?? "Betrag unbekannt"}</strong>
              {alert.stripeUrl ? <a href={alert.stripeUrl} target="_blank" rel="noreferrer">Bei Stripe öffnen</a> : <span>Kein Link</span>}
              <form action={settlePaymentAlertAction}>
                <input type="hidden" name="id" value={alert.id} />
                <button aria-label={`Meldung zu ${name} als erledigt markieren`}>Erledigt</button>
              </form>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

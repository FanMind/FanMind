import Link from "next/link";
import type { AdminBillingWorkspace } from "@/lib/adminBilling";
import { getOpenPaymentAlerts } from "@/lib/operations";
import { readForeignDiscountAlert } from "@/lib/paymentAlerts.mjs";
import { activatePaymentAlertAction, allowRepurchaseAction, settlePaymentAlertAction } from "./paymentAlertActions";
import styles from "./paymentAlerts.module.css";

const RESULTS: Record<string, string> = {
  failed: "„Erledigt“ konnte nicht gespeichert werden. Bitte versuche es erneut.",
  activated: "Das Paket ist freigeschaltet.",
  activation_failed: "Das Paket konnte nicht freigeschaltet werden. Prüfe bei Stripe, ob das Abo aktiv und die Rechnung bezahlt ist, und versuche es erneut.",
  activation_not_intact: "Nicht freigeschaltet: Die Zahlung wurde bei Stripe erstattet oder zurückgefordert, oder sie ist dort nicht zu finden.",
  repurchase_released: "Der Kunde kann jetzt neu kaufen.",
  repurchase_not_canceled: "Das Abo läuft bei Stripe noch. Kündige es dort zuerst sofort.",
  repurchase_not_refunded: "Das Geld ist bei Stripe noch nicht vollständig erstattet.",
  repurchase_invoice_open: "Bei Stripe ist noch eine Rechnung offen. Storniere sie dort zuerst.",
  repurchase_not_reported: "Stripe hat FanMind die Kündigung noch nicht gemeldet. Versuche es in ein paar Minuten noch einmal.",
  repurchase_not_possible: "Ob ein neuer Kauf erlaubt ist, steht nicht fest. Bitte Seite neu laden und prüfen.",
};

/** Purchases with a foreign discount, so without a package. Stays until an admin settles it. */
export async function PaymentAlerts({ workspaces, result }: { workspaces: AdminBillingWorkspace[]; result?: string }) {
  const message = result ? RESULTS[result] : undefined;
  const { data, error } = await getOpenPaymentAlerts().catch(() => ({ data: null, error: "unavailable" }));
  if (error || !data) return <p className={styles.unavailable} role="status">Ob Käufe ohne freigeschaltetes Paket warten, ist gerade nicht abrufbar.</p>;
  if (!data.length) return message ? <p className={styles.unavailable} role="status">{message}</p> : null;
  return (
    <section className={styles.alerts} aria-labelledby="payment-alerts">
      <h2 id="payment-alerts">Gekauft, aber nicht freigeschaltet</h2>
      <p>Hier wurde ein fremder Rabatt verwendet. Deshalb ist das Paket gesperrt. Du hast drei Möglichkeiten:</p>
      <ul className={styles.choices}>
        <li>„Trotzdem freischalten“: Der Kunde bekommt das Paket sofort. Der fremde Rabatt gilt weiter, solange er bei Stripe läuft.</li>
        <li>Bei Stripe den Rabatt vom Abo entfernen. Freigeschaltet wird erst mit der nächsten bezahlten Rechnung ohne fremden Rabatt, nicht sofort.</li>
        <li>Bei Stripe das Abo kündigen und bezahltes Geld erstatten. Danach „Neuen Kauf erlauben“, dann kann der Kunde neu kaufen.</li>
      </ul>
      <p>„Erledigt“ blendet diese Meldung samt allen Knöpfen dauerhaft aus. Es schaltet nichts frei und erstattet nichts. Soll der Kunde neu kaufen können, klicke zuerst auf „Neuen Kauf erlauben“.</p>
      {message ? <p role={result === "activated" || result === "repurchase_released" ? "status" : "alert"}>{message}</p> : null}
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
              {alert.canActivate ? (
                <form action={activatePaymentAlertAction}>
                  <input type="hidden" name="id" value={alert.id} />
                  <button aria-label={`Paket von ${name} trotzdem freischalten`}>Trotzdem freischalten</button>
                </form>
              ) : <span>Ohne Zahlung nicht freischaltbar</span>}
              {alert.workspaceId && alert.invoiceId ? (
                <form action={allowRepurchaseAction}>
                  <input type="hidden" name="id" value={alert.id} />
                  <button aria-label={`Neuen Kauf für ${name} erlauben`}>Neuen Kauf erlauben</button>
                </form>
              ) : null}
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

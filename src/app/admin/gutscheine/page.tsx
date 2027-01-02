import { randomUUID } from "node:crypto";
import { ReferralCopyButton } from "@/app/settings/ReferralCopyButton";
import { CAPACITY_START_PRICE } from "@/config/aiCapacityPackages.mjs";
import { requirePlatformAdmin } from "@/lib/admin";
import { listStartCodes } from "@/lib/capacityStartCodes.mjs";
import { getStripeClient } from "@/lib/stripeClient";
import { AdminBillingShell } from "../billing/AdminBillingShell";
import { AdminTabs } from "../billing/AdminTabs";
import styles from "../billing/adminBilling.module.css";
import { createStartCodeAction, revokeStartCodeAction } from "./actions";

export const dynamic = "force-dynamic";

const messages: Record<string, { text: string; ok?: true }> = {
  created: { text: "Der Gutschein ist erstellt. Du kannst ihn jetzt kopieren und weitergeben.", ok: true },
  revoked: { text: "Der Gutschein ist gesperrt.", ok: true },
  limit: { text: "Alle 20 Plätze sind vergeben. Sperre einen offenen Gutschein, um einen neuen zu erstellen." },
  used: { text: "Dieser Gutschein ist schon eingelöst und lässt sich nicht mehr sperren." },
  coupon: { text: "Der Rabatt bei Stripe fehlt oder passt nicht zum Startpreis. Es wurde nichts erstellt." },
  locked: { text: "Stripe ist gerade nicht verbunden oder gesperrt. Es wurde nichts geändert." },
  failed: { text: "Das hat nicht geklappt. Bitte sieh in der Liste nach, bevor du es noch einmal versuchst." },
};
const states = {
  open: { label: "Offen", style: styles.badgeWarn },
  used: { label: "Eingelöst", style: styles.badgeOk },
  revoked: { label: "Gesperrt", style: styles.badgeBad },
};

async function readList() {
  const stripe = getStripeClient();
  if (!stripe) return null;
  try {
    return await listStartCodes(stripe);
  } catch {
    return null;
  }
}

export default async function AdminStartCodesPage({ searchParams }: { searchParams: Promise<{ result?: string | string[] }> }) {
  const user = await requirePlatformAdmin();
  const result = [(await searchParams).result].flat()[0];
  const message = result && Object.hasOwn(messages, result) ? messages[result] : null;
  const list = await readList();

  return (
    <AdminBillingShell user={user} title="Gutscheine" subtitle="Startpreis für die ersten 20 Kunden">
      <div className={styles.adminStack}>
        <AdminTabs activeTab="start-codes" />
        {message ? <p role="status" className={message.ok ? styles.badgeOk : styles.badgeWarn}>{message.text}</p> : null}

        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <span className={styles.eyebrow}>FanMind 99</span>
              <h2>49,90 € statt 99 € im Monat, 12 Monate lang</h2>
            </div>
            {list ? <span className={styles.badge}>{list.used} eingelöst · {list.open} offen · {list.free} frei</span> : null}
          </div>
          <p className={styles.muted}>
            Jeder Gutschein gilt für einen Kunden. Der Kunde gibt ihn beim Bezahlen ein. Danach kostet das Paket 99 € im Monat. Alle Preise sind netto.
          </p>
          {CAPACITY_START_PRICE.enabled ? null : (
            <p className={styles.muted}>Der Verkauf ist noch gesperrt. Gutscheine lassen sich erst einlösen, wenn er geöffnet ist.</p>
          )}
          <form action={createStartCodeAction}>
            <input type="hidden" name="requestId" value={randomUUID()} />
            <button className={styles.buttonPrimary} type="submit" disabled={!list || list.free < 1}>Neuen Gutschein erstellen</button>
          </form>
        </section>

        <section className={styles.card}>
          <div className={styles.cardHeader}><h2>Deine Gutscheine</h2></div>
          {!list ? (
            <div className={styles.emptyState}>Die Gutscheine konnten nicht geladen werden. Bitte lade die Seite neu.</div>
          ) : list.codes.length === 0 ? (
            <div className={styles.emptyState}>Noch kein Gutschein erstellt.</div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Code</th><th>Stand</th><th>Erstellt</th><th>Aktion</th></tr></thead>
                <tbody>
                  {list.codes.map((code) => (
                    <tr key={code.id}>
                      <td><strong>{code.code}</strong></td>
                      <td><span className={states[code.state].style}>{states[code.state].label}</span></td>
                      <td>{new Date(code.created * 1000).toLocaleDateString("de-AT", { timeZone: "Europe/Vienna" })}</td>
                      <td>
                        {code.state === "open" ? (
                          <div className={styles.actions}>
                            <ReferralCopyButton value={code.code} label="Kopieren" />
                            <form action={revokeStartCodeAction}>
                              <input type="hidden" name="id" value={code.id} />
                              <button className={styles.buttonDanger} type="submit" aria-label={`Gutschein ${code.code} sperren`}>Sperren</button>
                            </form>
                          </div>
                        ) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AdminBillingShell>
  );
}

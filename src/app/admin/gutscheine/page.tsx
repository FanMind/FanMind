import { randomUUID } from "node:crypto";
import { ReferralCopyButton } from "@/app/settings/ReferralCopyButton";
import { CAPACITY_START_PRICE } from "@/config/aiCapacityPackages.mjs";
import { requirePlatformAdmin } from "@/lib/admin";
import { hasOnlyStartCodes, listStartCodes } from "@/lib/capacityStartCodes.mjs";
import { FREE_ACCESS_MAX_DAYS, FREE_ACCESS_MONTHLY_AI_USD_CENTS, isFreeAccessCodesEnabled } from "@/lib/freeAccessCodePolicy.mjs";
import { listFreeAccessCodes } from "@/lib/freeAccessCodes";
import { getStripeClient } from "@/lib/stripeClient";
import { AdminBillingShell } from "../billing/AdminBillingShell";
import { AdminTabs } from "../billing/AdminTabs";
import styles from "../billing/adminBilling.module.css";
import { createFreeAccessCodeAction, createStartCodeAction, revokeFreeAccessCodeAction, revokeStartCodeAction } from "./actions";

export const dynamic = "force-dynamic";

const messages: Record<string, { text: string; ok?: true }> = {
  created: { text: "Der Gutschein ist erstellt. Du kannst ihn jetzt kopieren und weitergeben.", ok: true },
  "start-created": {
    text: CAPACITY_START_PRICE.enabled
      ? "Der Gutschein ist erstellt. Du kannst ihn jetzt kopieren und weitergeben."
      : "Der Gutschein ist erstellt. Er gilt erst, wenn der Verkauf geöffnet ist. Sag das bitte dazu, wenn du ihn weitergibst.",
    ok: true,
  },
  revoked: { text: "Der Gutschein ist gesperrt.", ok: true },
  limit: { text: "Alle 20 Plätze sind vergeben. Sperre einen offenen Gutschein, um einen neuen zu erstellen." },
  used: { text: "Dieser Gutschein ist schon eingelöst und lässt sich nicht mehr sperren." },
  coupon: { text: "Der Rabatt bei Stripe fehlt oder passt nicht zum Startpreis. Es wurde nichts erstellt." },
  locked: { text: "Stripe ist gerade nicht verbunden oder gesperrt. Es wurde nichts geändert." },
  days: { text: `Bitte gib eine Dauer von 1 bis ${FREE_ACCESS_MAX_DAYS} Tagen an oder wähle „dauerhaft“.` },
  "free-off": { text: "Kostenlose Gutscheine sind noch nicht eingeschaltet. Es wurde nichts geändert." },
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
    const [list, onlyOurs] = await Promise.all([listStartCodes(stripe), hasOnlyStartCodes(stripe)]);
    return { ...list, onlyOurs };
  } catch {
    return null;
  }
}

export default async function AdminStartCodesPage({ searchParams }: { searchParams: Promise<{ result?: string | string[] }> }) {
  const user = await requirePlatformAdmin();
  const result = [(await searchParams).result].flat()[0];
  const message = result && Object.hasOwn(messages, result) ? messages[result] : null;
  const freeEnabled = isFreeAccessCodesEnabled();
  const [list, freeCodes] = await Promise.all([readList(), freeEnabled ? listFreeAccessCodes().catch(() => null) : []]);

  return (
    <AdminBillingShell user={user} title="Gutscheine" subtitle="Startpreis und kostenloser Zugang">
      <div className={`${styles.adminStack} ${styles.voucherStack}`}>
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
          {list && !list.onlyOurs ? (
            <p role="alert" className={styles.badgeWarn}>
              Bei Stripe ist noch ein anderer Gutschein aktiv. Solange das so ist, kann niemand das Paket 99 kaufen. Bitte schalte ihn bei Stripe aus.
            </p>
          ) : null}
          {CAPACITY_START_PRICE.enabled ? null : (
            <p className={styles.badgeWarn}>Der Verkauf ist noch gesperrt. Ein neuer Gutschein gilt erst, wenn der Verkauf geöffnet ist.</p>
          )}
          <form action={createStartCodeAction}>
            <input type="hidden" name="requestId" value={randomUUID()} />
            <button className={styles.buttonPrimary} type="submit" disabled={!list || list.free < 1}>Neuen Gutschein erstellen</button>
          </form>
        </section>

        <section className={styles.card}>
          <div className={styles.cardHeader}><h2>Deine Gutscheine für den Startpreis</h2></div>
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

        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div>
              <span className={styles.eyebrow}>Kostenloser Zugang</span>
              <h2>FanMind komplett kostenlos</h2>
            </div>
          </div>
          <p className={styles.muted}>
            Jeder Gutschein gilt für einen neuen Kunden, ohne Zahlungsdaten. Der Kunde legt ein Konto an, bestätigt seine E-Mail und gibt den Gutschein danach ein. Die Tage zählen ab dem Einlösen. FanMind zahlt die KI bis {FREE_ACCESS_MONTHLY_AI_USD_CENTS / 100} US-Dollar je Kunde und Monat.{freeEnabled ? " Die Grenze lässt sich je Kunde unter „Kunden & Nutzer“ ändern." : null}
          </p>
          {freeEnabled ? null : <p className={styles.muted}>Kostenlose Gutscheine sind noch nicht eingeschaltet.</p>}
          <form action={createFreeAccessCodeAction} className={styles.formGrid}>
            <label>Gültigkeit
              <select className={styles.select} name="mode" defaultValue="temporary">
                <option value="temporary">Befristet</option>
                <option value="permanent">Dauerhaft</option>
              </select>
            </label>
            <label>Tage (nur bei „Befristet“)
              <input className={styles.input} name="days" type="number" min={1} max={FREE_ACCESS_MAX_DAYS} defaultValue={30} />
            </label>
            <button className={styles.buttonPrimary} type="submit" disabled={!freeEnabled || !freeCodes}>Kostenlosen Gutschein erstellen</button>
          </form>
          {!freeCodes ? (
            <div className={styles.emptyState}>Die Gutscheine konnten nicht geladen werden. Bitte lade die Seite neu.</div>
          ) : freeCodes.length === 0 ? (
            <div className={styles.emptyState}>Noch kein kostenloser Gutschein erstellt.</div>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Code</th><th>Dauer</th><th>Stand</th><th>Erstellt</th><th>Aktion</th></tr></thead>
                <tbody>
                  {freeCodes.map((code) => (
                    <tr key={code.id}>
                      <td><strong>{code.code}</strong></td>
                      <td>{code.access_days === null ? "Dauerhaft" : code.access_days === 1 ? "1 Tag" : `${code.access_days} Tage`}</td>
                      <td><span className={states[code.state].style}>{states[code.state].label}</span></td>
                      <td>{new Date(code.created_at).toLocaleDateString("de-AT", { timeZone: "Europe/Vienna" })}</td>
                      <td>
                        {code.state === "open" ? (
                          <div className={styles.actions}>
                            <ReferralCopyButton value={code.code} label="Kopieren" />
                            <form action={revokeFreeAccessCodeAction}>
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
          <p className={styles.muted}>Ist ein Gutschein schon eingelöst, sperrst oder verlängerst du den Zugang unter „Kunden &amp; Nutzer“.</p>
        </section>
      </div>
    </AdminBillingShell>
  );
}

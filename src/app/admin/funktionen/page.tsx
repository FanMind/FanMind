import { requirePlatformAdmin } from "@/lib/admin";
import { featureSwitches, getSavedSwitches, type FeatureKey } from "@/lib/featureSwitches";
import { AdminBillingShell } from "../billing/AdminBillingShell";
import { AdminTabs } from "../billing/AdminTabs";
import styles from "../billing/adminBilling.module.css";
import { switchFeature } from "./actions";
import { isFeatureReady } from "./readiness";

const results: Record<string, { text: string; ok: boolean }> = {
  on: { text: "Eingeschaltet. Alle Kunden sehen den Bereich ab sofort.", ok: true },
  off: { text: "Ausgeschaltet. Gespeicherte Daten bleiben erhalten.", ok: true },
  not_ready: { text: "Nicht eingeschaltet: In der Datenbank fehlt noch etwas dafür.", ok: false },
  failed: { text: "Nicht gespeichert. Bitte versuche es noch einmal.", ok: false },
  invalid: { text: "Diese Auswahl gibt es nicht. Es wurde nichts geändert.", ok: false },
};

const changedAt = new Intl.DateTimeFormat("de-AT", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Vienna",
});

function lastChange(value: string | undefined) {
  const date = new Date(value ?? "");
  return Number.isNaN(date.getTime()) ? "Noch nie geändert" : `Zuletzt geändert: ${changedAt.format(date)}`;
}

export default async function AdminFeaturesPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string | string[] }>;
}) {
  const user = await requirePlatformAdmin();
  const { result } = await searchParams;
  const message = typeof result === "string" && Object.hasOwn(results, result) ? results[result] : null;
  const saved = getSavedSwitches();
  const features = await Promise.all(
    (Object.keys(featureSwitches) as FeatureKey[]).map(async (key) => ({
      key,
      ...featureSwitches[key],
      enabled: saved?.[key]?.enabled === true,
      updatedAt: saved?.[key]?.updatedAt,
      ready: await isFeatureReady(key),
    })),
  );

  return (
    <AdminBillingShell user={user} title="Funktionen" subtitle="Neue Bereiche für alle Kunden ein- und ausschalten">
      <main className={styles.adminStack}>
        <AdminTabs activeTab="features" />
        {message ? (
          <p className={message.ok ? styles.badgeOk : styles.badgeWarn} role="status">{message.text}</p>
        ) : null}
        {saved ? null : (
          <p className={styles.badgeWarn} role="alert">
            Die gespeicherten Schalter sind nicht lesbar. Bis zum nächsten Speichern ist alles aus.
          </p>
        )}
        {features.map(({ key, name, description, enabled, updatedAt, ready }) => (
          <section className={styles.card} key={key} aria-labelledby={`feature-${key}`}>
            <div className={styles.cardHeader}>
              <div>
                <h2 id={`feature-${key}`}>{name}</h2>
                <p className={styles.cardSubtitle}>{description}</p>
              </div>
              <span className={enabled ? styles.badgeOk : styles.badge}>{enabled ? "Ein" : "Aus"}</span>
            </div>
            {enabled || ready ? (
              <form action={switchFeature}>
                <input type="hidden" name="feature" value={key} />
                <input type="hidden" name="enabled" value={enabled ? "false" : "true"} />
                <button
                  className={enabled ? styles.buttonDanger : styles.buttonPrimary}
                  type="submit"
                >
                  {name} {enabled ? "ausschalten" : "einschalten"}
                </button>
              </form>
            ) : null}
            <p className={styles.muted}>
              {ready
                ? lastChange(updatedAt)
                : enabled
                  ? "Achtung: In der Datenbank fehlt etwas dafür. Bitte ausschalten."
                  : "Noch nicht möglich: In der Datenbank fehlt noch etwas dafür."}
            </p>
          </section>
        ))}
      </main>
    </AdminBillingShell>
  );
}

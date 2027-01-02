import { requirePlatformAdmin } from "@/lib/admin";
import {
  getOpenAdminWarnings,
  getOperationsOverviewData,
  groupOpenWarnings,
  runOperationsHealthChecks,
} from "@/lib/operations";
import { getStripeConfigStatus } from "@/lib/stripeBilling";
import { AdminBillingShell } from "../billing/AdminBillingShell";
import { AdminTabs } from "../billing/AdminTabs";
import { BackupJobActions } from "./BackupJobActions";
import { acknowledgeWarningsAction } from "./actions";
import { NotificationActions } from "./NotificationActions";
import { OperationsAutoRefresh } from "./OperationsAutoRefresh";
import { ServerErrorGroupsCard } from "./ServerErrorGroupsCard";
import styles from "../billing/adminBilling.module.css";

function badge(status: string) {
  if (
    ["healthy", "completed", "succeeded", "uploaded", "passed", "success"].includes(
      status,
    )
  ) {
    return styles.badgeOk;
  }
  if (
    [
      "degraded",
      "running",
      "warning",
      "queued",
      "claimed",
      "offsite_pending",
      "not_configured",
      "noop",
    ].includes(status)
  ) {
    return styles.badgeWarn;
  }
  if (["unavailable", "failed", "failure", "critical", "blocked"].includes(status)) {
    return styles.badgeBad;
  }
  return styles.badge;
}

function safeCommit() {
  return (
    process.env.FANMIND_RELEASE_COMMIT ??
    process.env.VERCEL_GIT_COMMIT_SHA ??
    process.env.GITHUB_SHA ??
    "nicht gesetzt"
  );
}

function formatDate(value: unknown) {
  if (typeof value !== "string" || !value) return "Zeit offen";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Zeit offen"
    : date.toLocaleString("de-DE");
}

type AdminOperationsPageProps = {
  searchParams: Promise<{ acknowledged?: string | string[]; failed?: string | string[] }>;
};

export default async function AdminOperationsPage({ searchParams }: AdminOperationsPageProps) {
  const user = await requirePlatformAdmin();
  const params = await searchParams;
  const acknowledged = typeof params.acknowledged === "string" && /^\d{1,4}$/u.test(params.acknowledged) ? Number(params.acknowledged) : null;
  const [health, data, warnings] = await Promise.all([
    runOperationsHealthChecks(true),
    getOperationsOverviewData(),
    getOpenAdminWarnings().catch(() => ({ data: null, error: "unavailable" })),
  ]);
  const openWarnings = warnings.data ? groupOpenWarnings(warnings.data) : null;
  const commit = safeCommit();
  const stripe = getStripeConfigStatus();
  // Names only: never show a key, price id or secret here.
  const stripeParts = [
    ["Stripe-Schlüssel", stripe.hasSecretKey],
    ["Empfang von Stripe-Meldungen", stripe.hasWebhookSecret],
    ["Preis für Paket 99", stripe.hasCapacity99Price],
    ["Preis für Paket 199", stripe.hasCapacity199Price],
    ["Preis für Paket 312 oder Starter", stripe.hasStarterMonthlyPrice],
    ["Adresse der App", stripe.hasAppUrl],
    ["Steuer", stripe.readyForTax],
  ] as const;
  const hasActiveJobs = (data.jobs.data ?? []).some((job) =>
    ["queued", "claimed", "running"].includes(String(job.status ?? "")),
  );

  return (
    <AdminBillingShell
      user={user}
      title="Operations Center"
      subtitle="Sichere Grundlage für Healthchecks, Admin-Meldungen und Backup-Transparenz."
    >
      <OperationsAutoRefresh enabled={hasActiveJobs} />
      <div className={styles.adminStack}>
        <AdminTabs activeTab="operations" />

        <section className={styles.hero}>
          <div>
            <span className={styles.eyebrow}>Betriebsübersicht</span>
            <h1>Admin Operations Center</h1>
            <p>
              Keine Shell-Befehle, kein Restore und keine Production-Migration aus
              der Web-App. Diese Ansicht liest nur datenschutzsparsame Betriebsdaten.
            </p>
          </div>
          <span className={badge(health.status)}>{health.status}</span>
        </section>

        <section className={styles.card} aria-labelledby="open-warnings">
          <div className={styles.cardHeader}>
            <h2 id="open-warnings">Offene Warnungen</h2>
            {openWarnings ? (
              <span className={openWarnings.groups.length ? styles.badgeWarn : styles.badgeOk}>
                {openWarnings.groups.length}{openWarnings.more ? "+" : ""}
              </span>
            ) : null}
          </div>
          {acknowledged === null ? null : (
            <p role="status" className={params.failed ? styles.badgeBad : styles.badgeOk}>
              {params.failed ? `Nicht alles gespeichert, ${acknowledged} quittiert.` : `${acknowledged} quittiert.`}
            </p>
          )}
          {openWarnings?.groups.length ? (
            openWarnings.groups.map(({ latest, ids, firstAt, lastAt, seenUntil }) => (
              <article className={styles.notificationItem} key={latest.id}>
                <strong>{latest.title}</strong>
                <span className={badge(latest.severity)}>
                  {latest.severity === "critical" ? "Kritisch, bleibt bis zum Quittieren" : "Warnung"}
                </span>
                <span>
                  {ids.length === 1 ? formatDate(lastAt) : `${ids.length}${openWarnings.more ? "+" : ""} gleiche Meldungen, ${formatDate(firstAt)} bis ${formatDate(lastAt)}`}
                </span>
                <p>{latest.message}</p>
                {ids.length === 1 ? <NotificationActions item={latest} /> : (
                  <details className={styles.confirmGroup}>
                    <summary>Alle {ids.length} quittieren</summary>
                    <form action={acknowledgeWarningsAction}>
                      <input type="hidden" name="ids" value={ids.join(",")} />
                      <input type="hidden" name="severity" value={latest.severity} />
                      <input type="hidden" name="seenUntil" value={seenUntil} />
                      <input type="hidden" name="confirmed" value="yes" />
                      <p>Diese {ids.length} Meldungen gelten danach als erledigt. Gelöscht wird nichts, und neue Meldungen bleiben offen.</p>
                      <button className={styles.buttonPrimary}>Ja, alle {ids.length} quittieren</button>
                    </form>
                  </details>
                )}
              </article>
            ))
          ) : (
            <p className={styles.emptyState}>
              {openWarnings ? "Gerade ist keine Warnung offen." : "Die offenen Warnungen sind gerade nicht abrufbar."}
            </p>
          )}
        </section>

        <section className={styles.kpiGrid}>
          {health.checks.map((check) => (
            <div className={styles.kpiCard} key={check.component}>
              <span>{check.component}</span>
              <strong>{check.status}</strong>
              <small>
                {check.publicMessage}
                {check.latencyMs ? ` · ${check.latencyMs} ms` : ""}
              </small>
            </div>
          ))}
          <div className={styles.kpiCard}>
            <span>Produktions-Commit</span>
            <strong>{commit.slice(0, 12)}</strong>
            <small>Sicher nur aus der Release-Umgebung ermittelt.</small>
          </div>
        </section>

        <section className={styles.operationsGrid}>
          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <span className={styles.eyebrow}>Zahlungen</span>
                <h2>Stripe-Einrichtung</h2>
              </div>
            </div>
            {stripeParts.map(([label, ready]) => (
              <p className={styles.statusItem} key={label}>
                <span>{label}</span>
                <span className={ready ? styles.badgeOk : styles.badgeWarn}>{ready ? "Eingerichtet" : "Fehlt"}</span>
              </p>
            ))}
            <p className={styles.muted}>Zeigt nur, ob etwas eingetragen ist. Der Verkauf wird hier nicht geöffnet.</p>
          </article>

          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <span className={styles.eyebrow}>Health</span>
                <h2>Letzte Health-Events</h2>
              </div>
            </div>
            {(data.healthEvents.data ?? []).length ? (
              (data.healthEvents.data ?? []).map((event) => (
                <p className={styles.statusItem} key={String(event.id)}>
                  <span>
                    {String(event.component ?? "system")}
                    <small>{formatDate(event.created_at ?? event.checked_at)}</small>
                  </span>
                  <span className={badge(String(event.status ?? "unknown"))}>
                    {String(event.status ?? "unknown")}
                  </span>
                </p>
              ))
            ) : (
              <p className={styles.emptyState}>
                {data.healthEvents.error ?? "Noch keine Health-Events gespeichert."}
              </p>
            )}
          </article>

          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <span className={styles.eyebrow}>Meldungen</span>
                <h2>Letzte Benachrichtigungen</h2>
              </div>
            </div>
            {(data.notifications.data ?? []).length ? (
              (data.notifications.data ?? []).map((notification) => (
                <p className={styles.statusItem} key={notification.id}>
                  <span>
                    {notification.title}
                    <small>
                      {notification.message} · {formatDate(notification.created_at)}
                    </small>
                  </span>
                  <span className={badge(notification.severity)}>
                    {notification.severity}
                  </span>
                </p>
              ))
            ) : (
              <p className={styles.emptyState}>
                {data.notifications.error ?? "Keine Benachrichtigungen vorhanden."}
              </p>
            )}
          </article>

          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <span className={styles.eyebrow}>Backups</span>
                <h2>Backupstatus</h2>
              </div>
            </div>
            {(data.backups.data ?? []).length ? (
              (data.backups.data ?? []).map((run) => (
                <p className={styles.statusItem} key={String(run.id)}>
                  <span>
                    {String(run.backup_type ?? "backup")}
                    <small>
                      {formatDate(run.started_at)} · Größe {String(run.size_bytes ?? "offen")}
                      {run.sha256 ? ` · SHA256 ${String(run.sha256).slice(0, 12)}…` : ""}
                      {run.offsite_status ? ` · Offsite ${String(run.offsite_status)}` : ""}
                    </small>
                  </span>
                  <span className={badge(String(run.status ?? "unknown"))}>
                    {String(run.status ?? "unknown")}
                  </span>
                </p>
              ))
            ) : (
              <p className={styles.emptyState}>
                {data.backups.error ??
                  "Backup-Worker vorbereitet; noch keine Läufe gespeichert."}
              </p>
            )}
            <BackupJobActions />
          </article>

          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <span className={styles.eyebrow}>Jobs</span>
                <h2>Admin-Operationen</h2>
              </div>
            </div>
            {(data.jobs.data ?? []).length ? (
              (data.jobs.data ?? []).map((job) => (
                <p className={styles.statusItem} key={String(job.id)}>
                  <span>
                    {String(job.job_type ?? "operation")}
                    <small>
                      Worker {String(job.worker_id ?? "wartet")} · Lease{" "}
                      {String(job.lease_until ?? "-")} · Ergebnis{" "}
                      {String(job.result_reference ?? "-")}
                    </small>
                  </span>
                  <span className={badge(String(job.status ?? "unknown"))}>
                    {String(job.status ?? "unknown")}
                  </span>
                </p>
              ))
            ) : (
              <p className={styles.emptyState}>
                {data.jobs.error ?? "Keine Operation-Jobs gespeichert."}
              </p>
            )}
          </article>

          <ServerErrorGroupsCard result={data.serverErrors} />

          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <span className={styles.eyebrow}>Audit</span>
                <h2>Letzte Admin-Aktionen</h2>
              </div>
            </div>
            {(data.audits.data ?? []).length ? (
              (data.audits.data ?? []).map((entry) => (
                <p className={styles.statusItem} key={String(entry.id)}>
                  <span>
                    {String(entry.action ?? "operation")}
                    <small>
                      {String(entry.actor_email ?? "System")} · {formatDate(entry.created_at)}
                    </small>
                  </span>
                  <span className={badge(String(entry.outcome ?? "unknown"))}>
                    {String(entry.outcome ?? "unknown")}
                  </span>
                </p>
              ))
            ) : (
              <p className={styles.emptyState}>
                {data.audits.error ?? "Noch keine Audit-Einträge gespeichert."}
              </p>
            )}
          </article>

          <article className={`${styles.card} ${styles.operationsWide}`}>
            <div className={styles.cardHeader}>
              <div>
                <span className={styles.eyebrow}>Konfiguration</span>
                <h2>Bekannte Zustände</h2>
              </div>
            </div>
            <div className={styles.statusList}>
              {health.checks.map((check) => (
                <div className={styles.statusItem} key={`cfg-${check.component}`}>
                  <span>{check.component}</span>
                  <span className={badge(check.status)}>{check.status}</span>
                </div>
              ))}
            </div>
          </article>
        </section>
      </div>
    </AdminBillingShell>
  );
}

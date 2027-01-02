import Link from "next/link";
import type { AdminBillingWorkspace } from "@/lib/adminBilling";
import { adminCrmAccessLabel } from "@/lib/adminCrmAccessPolicy.mjs";
import { getBillingStatusLabel } from "@/lib/billing";
import { listPilotInquiries } from "@/lib/inquiries";
import { getOpenAdminWarnings, groupOpenWarnings } from "@/lib/operations";
import { resolvePublicWorkspacePlanId } from "@/lib/publicDailyPlanPolicy.mjs";
import { findSwitchProblem } from "@/app/admin/settings/switchProblem";
import styles from "./adminOverview.module.css";

/** `count: null` means "could not be read" and is never shown as zero. */
type Task = { count: number | null; more?: boolean; one: string; many: string; href: string; action: string };

const paymentProblems = new Set(["past_due", "payment_failed"]);

const shortcuts = [
  { label: "Kunden freischalten oder sperren", href: "/admin/billing?tab=customers" },
  { label: "Neuen Kunden anlegen", href: "/register" },
  { label: "KI und Pakete einstellen", href: "/admin/settings" },
  { label: "Sicherung starten", href: "/admin/operations" },
  { label: "Kostenlose Demo öffnen", href: "/login" },
];

function accessLabel(workspace: AdminBillingWorkspace) {
  const label = adminCrmAccessLabel(workspace);
  return label === "Nicht freigeschaltet" && workspace.billing_status ? getBillingStatusLabel(workspace.billing_status) : label;
}

function date(value?: string | null) {
  return value ? new Date(value).toLocaleDateString("de-AT", { timeZone: "Europe/Vienna" }) : "—";
}

export async function AdminOverview({
  workspaces,
  error,
  waitingUsers,
  moreUsers,
  customerCount,
}: {
  workspaces: AdminBillingWorkspace[];
  error: string | null;
  waitingUsers: number | null;
  moreUsers: boolean;
  /** The same rows as in the customer list; `null` means "could not be read". */
  customerCount: string | null;
}) {
  const [inquiries, warnings, switchProblem] = await Promise.all([
    listPilotInquiries().catch(() => ({ inquiries: [], error: "unavailable" })),
    getOpenAdminWarnings().catch(() => ({ data: null, error: "unavailable" })),
    findSwitchProblem(),
  ]);

  const openWarnings = warnings.data ? groupOpenWarnings(warnings.data) : null;

  const tasks: Task[] = [
    {
      count: waitingUsers,
      more: moreUsers,
      one: "Konto wartet auf Freischaltung",
      many: "Konten warten auf Freischaltung",
      href: "/admin/billing?tab=customers&status=waiting",
      action: "Freischalten",
    },
    {
      count: inquiries.error ? null : inquiries.inquiries.filter((item) => item.status === "new").length,
      one: "neue Anfrage",
      many: "neue Anfragen",
      href: "/admin/inquiries",
      action: "Lesen",
    },
    {
      count: error ? null : workspaces.filter((item) => paymentProblems.has(item.billing_status ?? "")).length,
      one: "Zahlung mit Problem",
      many: "Zahlungen mit Problem",
      href: "/admin/billing?tab=payments",
      action: "Ansehen",
    },
    {
      count: openWarnings ? openWarnings.groups.length : null,
      more: openWarnings?.more,
      one: "offene Warnung",
      many: "offene Warnungen",
      href: "/admin/operations",
      action: "Ansehen",
    },
  ];
  if (switchProblem) {
    tasks.unshift({ count: 1, one: "Problem bei den gespeicherten Schaltern", many: "", href: "/admin/settings", action: "Prüfen" });
  }
  const open = tasks.filter((task) => task.count === null || task.count > 0);
  const newest = [...workspaces]
    .sort((left, right) => new Date(right.created_at ?? 0).getTime() - new Date(left.created_at ?? 0).getTime())
    .slice(0, 5);
  const touched = workspaces
    .filter((item) => item.billing_updated_at || item.billing_admin_note)
    .sort((left, right) => new Date(right.billing_updated_at ?? 0).getTime() - new Date(left.billing_updated_at ?? 0).getTime());
  const figures = [
    { label: "Aktive Workspaces", value: workspaces.filter((item) => item.billing_status === "active").length },
    {
      label: "Pilot-Demos",
      value: workspaces.filter((item) => resolvePublicWorkspacePlanId(item) !== "daily" && (item.plan_id === "pilot" || item.commercial_option === "pilot")).length,
    },
    {
      label: "Offene Zahlungen",
      value: workspaces.filter((item) => item.billing_status?.startsWith("pending") || paymentProblems.has(item.billing_status ?? "")).length,
    },
    { label: "Letzte Admin-Aktionen", value: touched.length },
  ];

  return (
    <div className={styles.overview}>
      <section className={styles.card} aria-labelledby="admin-tasks">
        <h2 id="admin-tasks">Das wartet auf dich</h2>
        {open.length ? (
          <ul className={styles.tasks}>
            {open.map((task) => (
              <li key={task.href} data-unknown={task.count === null || undefined}>
                <strong>{task.count === null ? "?" : `${task.count}${task.more ? "+" : ""}`}</strong>
                <span>{task.count === null ? `${task.many}: gerade nicht abrufbar` : task.count === 1 && !task.more ? task.one : task.many}</span>
                <Link href={task.href}>{task.action}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.done}>Alles erledigt. Gerade wartet nichts auf dich.</p>
        )}
      </section>

      <section className={styles.card} aria-labelledby="admin-shortcuts">
        <h2 id="admin-shortcuts">Schnell erledigen</h2>
        <div className={styles.shortcuts}>
          {shortcuts.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}
        </div>
      </section>

      <section className={`${styles.card} ${styles.wide}`} aria-labelledby="admin-newest">
        <div className={styles.head}>
          <h2 id="admin-newest">Neueste Kunden</h2>
          <Link href="/admin/billing?tab=customers">{customerCount === null ? "Zur Kundenliste" : `Zur Kundenliste (${customerCount})`}</Link>
        </div>
        {error ? <p role="status">{error}</p> : newest.length ? (
          <ul className={styles.customers}>
            {newest.map((workspace) => (
              <li key={workspace.id}>
                <Link href={`/admin/billing/workspaces/${workspace.id}`}>{workspace.name || "Ohne Namen"}</Link>
                <span>{accessLabel(workspace)}</span>
                <time>{date(workspace.created_at)}</time>
              </li>
            ))}
          </ul>
        ) : <p>Noch keine Kunden.</p>}
      </section>

      <details className={`${styles.card} ${styles.wide} ${styles.more}`}>
        <summary>Zahlen und letzte Aktivitäten</summary>
        {error ? <p role="status">Gerade nicht abrufbar.</p> : (
          <>
            <dl className={styles.figures}>
              {figures.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
            </dl>
            <h3>Letzte Aktivitäten</h3>
            {touched.length ? (
              <ul className={styles.customers}>
                {touched.slice(0, 5).map((workspace) => (
                  <li key={workspace.id}>
                    <Link href={`/admin/billing/workspaces/${workspace.id}`}>{workspace.name || "Ohne Namen"}</Link>
                    <span>{workspace.billing_admin_note ? "Admin-Notiz gespeichert" : "Zahlungsdaten aktualisiert"}</span>
                    <time>{date(workspace.billing_updated_at)}</time>
                  </li>
                ))}
              </ul>
            ) : <p>Noch keine Aktivitäten gespeichert.</p>}
          </>
        )}
      </details>
    </div>
  );
}

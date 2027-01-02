import { capacityRegistrationPackages } from "@/lib/capacityRegistrationPolicy.mjs";
import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/admin";
import { ADMIN_WORKSPACE_LIST_LIMIT, listAdminBillingMembers, listAdminBillingWorkspaces, listAllAdminRegisteredUsers, type AdminBillingMember, type AdminBillingWorkspace } from "@/lib/adminBilling";
import { buildCustomerList } from "@/lib/adminCustomerList";
import { PLANS, type FeatureKey, type FeatureStatus, type PlanId } from "@/config/plans";
import { getCommercialOptionLabel } from "@/lib/dashboardFeatures";
import { AdminBillingShell } from "./AdminBillingShell";
import { AdminCustomers } from "./AdminCustomers";
import { AdminOverview } from "./AdminOverview";
import { AdminTabs } from "./AdminTabs";
import { PaymentAlerts, ReversalAlerts } from "./PaymentAlerts";
import styles from "./adminBilling.module.css";

type AdminBillingPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function date(value?: string | null) {
  return value ? new Date(value).toLocaleDateString("de-DE") : "—";
}

function getLastActivityDate(workspace: AdminBillingWorkspace) {
  return workspace.billing_updated_at ?? workspace.billing_last_payment_at ?? workspace.billing_last_payment_failed_at ?? workspace.created_at ?? null;
}

function planLabel(planId?: string | null) {
  if (planId === "pilot") return "Interne Demo";
  if (planId === "starter") return "Starter";
  if (planId === "growth") return "Growth";
  if (planId === "agency") return "Agency";
  return planId ?? "—";
}

function compactOptionLabel(option?: string | null) {
  if (option === "pilot") return "Legacy-/Demo-Zugang";
  if (option === "starter_flex" || option === "starter_paid_setup") return "Starter Flex";
  if (option === "starter_12m" || option === "starter_no_setup_commitment") return "Starter 12 Monate";
  const label = getCommercialOptionLabel(option ?? "");
  return label.length > 18 ? `${label.slice(0, 15)}…` : label;
}

function readablePlan(workspace: AdminBillingWorkspace) {
  if (workspace.plan_id === "growth") return "Growth";
  if (workspace.plan_id === "agency") return "Agency";
  return compactOptionLabel(workspace.commercial_option) || planLabel(workspace.plan_id);
}

function getSingleParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function StatCard({ icon, label, value, hint, trend, tone }: { icon: string; label: string; value: string | number; hint: string; trend: string; tone: string }) {
  return (
    <article className={styles.crmKpiCard}>
      <span className={`${styles.crmKpiIcon} ${tone}`}>{icon}</span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{hint}</small>
        <em>{trend}</em>
      </div>
    </article>
  );
}

const packagePlanIds: PlanId[] = ["pilot", "starter", "growth", "agency"];
const matrixFeatures: Array<{ key: FeatureKey; label: string }> = [
  { key: "dashboard", label: "Dashboard" },
  { key: "contacts", label: "Kontakte / Fans" },
  { key: "contact_detail", label: "Manuelle Kontakte" },
  { key: "memory", label: "Kontaktwissen" },
  { key: "ai_replies", label: "KI-Antwortvorschläge" },
  { key: "followups", label: "Follow-ups" },
  { key: "analytics", label: "Kommunikationsübersicht" },
  { key: "roadmap", label: "Kanäle-Roadmap" },
  { key: "basic_segments", label: "Segmente" },
  { key: "campaigns", label: "Kampagnen" },
  { key: "analytics", label: "Analytics / Reporting" },
  { key: "integrations", label: "Integrationen" },
  { key: "automatic_sending", label: "Automatisches Senden" },
  { key: "payments", label: "Zahlungen / Billing" },
];

function packageStatusLabel(status: FeatureStatus, planId: PlanId, featureKey: FeatureKey) {
  if (featureKey === "automatic_sending") return "Hidden";
  if (planId === "growth" || planId === "agency") {
    if (status === "hidden") return "Hidden";
    if (status === "coming_soon") return "Coming Soon";
    return "Roadmap";
  }
  if (featureKey === "integrations") return status === "hidden" ? "Hidden" : "Roadmap";
  if (status === "active" || status === "demo") return "Aktiv";
  if (status === "limited" || status === "preview") return "Limitiert";
  if (status === "coming_soon") return "Coming Soon";
  if (status === "hidden") return "Hidden";
  return "Nicht aktiv";
}

function matrixChipClass(label: string) {
  if (label === "Aktiv") return styles.matrixActive;
  if (label === "Limitiert") return styles.matrixLimited;
  if (label === "Coming Soon") return styles.matrixSoon;
  if (label === "Roadmap") return styles.matrixRoadmap;
  if (label === "Hidden") return styles.matrixHidden;
  return styles.matrixInactive;
}

function PackagesContent() {
  const activePackages = 0;
  const hiddenFeatures = packagePlanIds.reduce((count, planId) => count + Object.values(PLANS[planId].featureConfig).filter((feature) => feature.status === "hidden" || feature.visibility === "hidden").length, 0);
  const comingSoonFeatures = packagePlanIds.reduce((count, planId) => count + Object.values(PLANS[planId].featureConfig).filter((feature) => feature.status === "coming_soon" || feature.status === "preview").length, 0);
  const packageCards = [
    ...capacityRegistrationPackages().map(plan => ({ id: plan.id, icon: "F", title: plan.name, price: plan.price, meta: [plan.setup, plan.status], status: "In Vorbereitung", tone: styles.packageStarter })),
    { id: "pilot" as PlanId, icon: "D", title: "Interne Demo / Legacy", price: "Nicht öffentlich buchbar", meta: ["kostenloser Demo-/Legacy-Zugang", "keine normale Kundenbuchung"], status: "Intern", tone: styles.packagePilot },
    { id: "starter" as PlanId, icon: "S", title: "Starter (Bestandsvertrag)", price: "312 €/Monat", meta: ["Starter Flex: monatlich kündbar", "Starter 12 Monate: 12 Monate Bindung", "wird nicht mehr angeboten"], status: "Legacy", tone: styles.packageStarter },
    { id: "growth" as PlanId, icon: "G", title: "Growth", price: "Coming Soon", meta: ["Vorschau / Roadmap", "noch nicht produktiv buchbar"], status: "Coming Soon", tone: styles.packageGrowth },
    { id: "agency" as PlanId, icon: "A", title: "Agency", price: "Coming Soon", meta: ["Roadmap / Agenturen", "noch nicht produktiv buchbar"], status: "Coming Soon", tone: styles.packageAgency },
  ];

  return <>
    <section className={styles.crmKpiGrid} aria-label="Paket- und Feature-Kennzahlen">
      <StatCard icon="◆" label="Aktive Pakete" value={activePackages} hint="Neue Pakete: Aktivierung in Vorbereitung" trend="Aus Plan-Konfiguration" tone={styles.toneGreen} />
      <StatCard icon="◌" label="Versteckte Features" value={hiddenFeatures} hint="Hidden Status/Sichtbarkeit" trend="Keine UI-Secrets" tone={styles.toneRed} />
      <StatCard icon="↗" label="Coming Soon Features" value={comingSoonFeatures} hint="Preview oder Coming Soon" trend="Roadmap ehrlich markiert" tone={styles.toneAmber} />
    </section>
    <section className={styles.packageLayout}>
      <div className={styles.packageMain}>
        <article className={styles.card}><div className={styles.cardHeader}><div><span className={styles.eyebrow}>Pakete</span><h2>Paketübersicht</h2></div><span className={styles.badge}>{packageCards.length} Einträge</span></div><div className={styles.packageGrid}>{packageCards.map((item) => <div className={`${styles.packageCard} ${item.tone}`} key={item.id}><div className={styles.packageTopline}><span className={styles.packageIcon}>{item.icon}</span><span className={item.status === "Aktiv" ? styles.badgeOk : styles.badgeWarn}>{item.status}</span></div><h3>{item.title}</h3><strong>{item.price}</strong><ul>{item.meta.map((line) => <li key={line}>{line}</li>)}</ul></div>)}</div></article>
        <article className={styles.card}><div className={styles.cardHeader}><div><span className={styles.eyebrow}>Freigaben</span><h2>Feature-Matrix</h2></div><span className={styles.badge}>Admin-Übersicht</span></div><div className={styles.featureMatrix}><div className={styles.featureMatrixHead}><span>Feature</span>{packagePlanIds.map((planId) => <span key={planId}>{PLANS[planId].name}</span>)}</div>{matrixFeatures.map((feature, index) => <div className={styles.featureMatrixRow} key={`${feature.key}-${index}`}><strong>{feature.label}</strong>{packagePlanIds.map((planId) => { const label = packageStatusLabel(PLANS[planId].featureConfig[feature.key].status, planId, feature.key); return <span className={matrixChipClass(label)} key={planId}>{label}</span>; })}</div>)}</div><div className={styles.legendRow}><span className={styles.matrixActive}>Aktiv</span><span className={styles.matrixLimited}>Limitiert</span><span className={styles.matrixSoon}>Coming Soon</span><span className={styles.matrixHidden}>Hidden</span><span className={styles.matrixRoadmap}>Roadmap Only</span></div></article>
      </div>
      <aside className={styles.packageAside}>
        <article className={`${styles.card} ${styles.noticeCard}`}><div className={styles.cardHeader}><div><span className={styles.eyebrow}>Hinweis</span><h2>Hinweis</h2></div></div><p>Neue Pakete und Features benötigen vor kostenpflichtiger Aktivierung eine gesonderte Abnahme. Für bestehende Kunden gelten Bestandsschutz-Regeln, sofern vertraglich vereinbart.</p><p>Produktive Freigaben erfolgen erst nach Zahlungs- und Admin-Prüfung.</p></article>
      </aside>
    </section>
  </>;
}

function cents(value?: number | null) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format((value ?? 0) / 100);
}

function invoiceStatusLabel(status?: string | null) {
  if (status === "paid" || status === "bezahlt" || status === "active") return "Bezahlt";
  if (status === "open" || status === "pending" || status?.startsWith("pending")) return "Offen";
  if (status === "past_due") return "Überfällig";
  if (status === "payment_failed") return "Fehlgeschlagen";
  if (status === "suspended" || status === "manual_suspended") return "Gesperrt";
  return "Unbekannt";
}

function invoiceStatusClass(status?: string | null) {
  const label = invoiceStatusLabel(status);
  if (label === "Bezahlt") return styles.badgeOk;
  if (label === "Offen") return styles.badgeWarn;
  if (label === "Überfällig" || label === "Fehlgeschlagen" || label === "Gesperrt") return styles.badgeBad;
  return styles.badge;
}

function invoiceStatus(workspace: AdminBillingWorkspace) {
  return workspace.last_invoice_status ?? workspace.billing_status;
}

function invoiceAmountDue(workspace: AdminBillingWorkspace) {
  return workspace.last_invoice_amount_due_cents ?? workspace.last_invoice_amount_paid_cents ?? 0;
}

function invoiceAmountPaid(workspace: AdminBillingWorkspace) {
  return workspace.last_invoice_amount_paid_cents ?? (invoiceStatusLabel(invoiceStatus(workspace)) === "Bezahlt" ? workspace.last_invoice_amount_due_cents : null) ?? 0;
}

function hasInvoiceSignal(workspace: AdminBillingWorkspace) {
  return Boolean(workspace.billing_status === "past_due" || workspace.billing_status === "payment_failed" || workspace.last_invoice_id || workspace.last_invoice_status || workspace.last_invoice_amount_due_cents || workspace.last_invoice_amount_paid_cents || workspace.last_invoice_hosted_url || workspace.last_invoice_pdf_url || workspace.billing_last_payment_at || workspace.billing_last_payment_failed_at);
}

function isThisMonth(value?: string | null) {
  if (!value) return false;
  const dateValue = new Date(value);
  const now = new Date();
  return dateValue.getFullYear() === now.getFullYear() && dateValue.getMonth() === now.getMonth();
}

function PaymentsContent({ workspaces, members, selectedWorkspaceId, error, memberError }: { workspaces: AdminBillingWorkspace[]; members: AdminBillingMember[]; selectedWorkspaceId?: string; error: string | null; memberError: string | null }) {
  const invoices = workspaces.filter(hasInvoiceSignal).sort((left, right) => new Date(getLastActivityDate(right) ?? 0).getTime() - new Date(getLastActivityDate(left) ?? 0).getTime());
  const selected = invoices.find((workspace) => workspace.id === selectedWorkspaceId) ?? invoices[0] ?? null;
  const selectedOwner = selected ? members.find((member) => member.workspace_id === selected.id && member.user_id === selected.owner_user_id) ?? members.find((member) => member.workspace_id === selected.id) : null;
  const openInvoices = invoices.filter((workspace) => invoiceStatusLabel(invoiceStatus(workspace)) === "Offen");
  const overdueInvoices = invoices.filter((workspace) => invoiceStatusLabel(invoiceStatus(workspace)) === "Überfällig");
  const paidInvoices = invoices.filter((workspace) => invoiceStatusLabel(invoiceStatus(workspace)) === "Bezahlt");
  const monthlyRevenue = invoices.filter((workspace) => isThisMonth(workspace.billing_last_payment_at)).reduce((sum, workspace) => sum + invoiceAmountPaid(workspace), 0);
  const totalDue = invoices.reduce((sum, workspace) => sum + invoiceAmountDue(workspace), 0);
  const totalPaid = invoices.reduce((sum, workspace) => sum + invoiceAmountPaid(workspace), 0);
  const openAmount = openInvoices.reduce((sum, workspace) => sum + Math.max(0, invoiceAmountDue(workspace) - invoiceAmountPaid(workspace)), 0);
  const overdueAmount = overdueInvoices.reduce((sum, workspace) => sum + Math.max(0, invoiceAmountDue(workspace) - invoiceAmountPaid(workspace)), 0);
  const history = selected ? [
    selected.created_at ? `Rechnung erstellt: ${date(selected.created_at)}` : null,
    invoiceStatusLabel(invoiceStatus(selected)) === "Offen" ? "Zahlung erwartet" : null,
    selected.billing_last_payment_at ? `Zahlung eingegangen: ${date(selected.billing_last_payment_at)}` : null,
    selected.billing_last_payment_failed_at ? `Zahlungsfehler: ${date(selected.billing_last_payment_failed_at)}` : null,
  ].filter(Boolean) : [];

  return <>
    <section className={styles.crmKpiGrid} aria-label="Zahlungskennzahlen">
      <StatCard icon="€" label="Umsatz diesen Monat" value={cents(monthlyRevenue)} hint={invoices.length ? "Aus bestätigten Zahlungsdaten" : "Keine Rechnungen vorhanden"} trend="Echte Billing-Daten" tone={styles.toneGreen} />
      <StatCard icon="◷" label="Offene Rechnungen" value={openInvoices.length} hint="Status offen/pending" trend="Keine Demo-Rechnungen" tone={styles.toneAmber} />
      <StatCard icon="!" label="Überfällige Zahlungen" value={overdueInvoices.length} hint="Status past_due" trend="Aus Billing-Status" tone={styles.toneRed} />
      <StatCard icon="✓" label="Erfolgreiche Zahlungen" value={paidInvoices.length} hint="Status paid/active" trend="Echt verbucht" tone={styles.toneCyan} />
    </section>
    {error ? <p className={styles.badgeWarn}>{error}</p> : null}
    {memberError ? <p className={styles.badgeWarn}>{memberError}</p> : null}
    <section className={styles.paymentsLayout}>
      <article className={`${styles.card} ${styles.paymentsTableCard}`}><div className={styles.cardHeader}><div><span className={styles.eyebrow}>Billing</span><h2>Zahlungen &amp; Rechnungen</h2></div><span className={styles.badge}>{invoices.length} Einträge</span></div>{invoices.length ? <div className={styles.paymentTable}><div className={styles.paymentTableHead}><span>Kunde</span><span>Rechnungs-Nr.</span><span>Betrag</span><span>Fälligkeitsdatum</span><span>Status</span><span>Zahlungsmethode</span><span>Aktion</span></div>{invoices.map((workspace) => <div className={styles.paymentTableRow} key={workspace.id}><span><strong>{workspace.name}</strong><small>{workspace.id}</small></span><span>{workspace.last_invoice_id ?? "—"}</span><span>{cents(invoiceAmountDue(workspace))}</span><span>—</span><span><span className={invoiceStatusClass(invoiceStatus(workspace))}>{invoiceStatusLabel(invoiceStatus(workspace))}</span></span><span>—</span><span><Link className={styles.buttonSecondary} href={`/admin/billing?tab=payments&workspace=${workspace.id}`}>Details</Link></span></div>)}</div> : <div className={styles.emptyState}>Noch keine Rechnungen vorhanden. Sobald Stripe Rechnungen liefert oder Zahlungen verbucht wurden, erscheinen sie hier.</div>}</article>
      <aside className={`${styles.card} ${styles.paymentDetailPanel}`}><div className={styles.cardHeader}><div><span className={styles.eyebrow}>Details</span><h2>{selected?.last_invoice_id ? `Rechnung ${selected.last_invoice_id}` : "Rechnungsdetails"}</h2></div>{selected ? <span className={invoiceStatusClass(invoiceStatus(selected))}>{invoiceStatusLabel(invoiceStatus(selected))}</span> : null}</div>{selected ? <><dl className={styles.paymentDetailList}><div><dt>Rechnungsempfänger</dt><dd>{selected.name}<small>{selectedOwner?.display_name ?? selectedOwner?.email ?? selected.owner_user_id ?? "Owner nicht hinterlegt"}</small><small>{selectedOwner?.email ?? (memberError ? "E-Mail gerade nicht abrufbar" : "E-Mail nicht hinterlegt")}</small></dd></div><div><dt>Paket &amp; Abrechnung</dt><dd>{readablePlan(selected)}<small>{getCommercialOptionLabel(selected.commercial_option ?? "") || "—"}</small><small>Betrag: {cents(invoiceAmountDue(selected))}</small><small>Zeitraum: —</small></dd></div><div><dt>Zahlungshistorie</dt><dd>{history.length ? history.map((item) => <small key={item}>{item}</small>) : <small>Noch kein Zahlungsverlauf gespeichert.</small>}</dd></div><div><dt>Notizen</dt><dd>{selected.billing_admin_note || "Noch keine Zahlungsnotiz vorhanden."}</dd></div></dl><div className={styles.panelActions}>{selected.last_invoice_hosted_url ? <a className={styles.buttonPrimary} href={selected.last_invoice_hosted_url} target="_blank" rel="noreferrer">Rechnung öffnen</a> : <button className={styles.buttonSecondary} disabled>Rechnung öffnen · nicht verfügbar</button>}{selected.last_invoice_pdf_url ? <a className={styles.buttonSecondary} href={selected.last_invoice_pdf_url} target="_blank" rel="noreferrer">PDF öffnen</a> : <button className={styles.buttonSecondary} disabled>PDF öffnen · nicht verfügbar</button>}<Link className={styles.buttonSecondary} href={`/admin/billing/workspaces/${selected.id}`}>Zahlung verbuchen</Link></div></> : <div className={styles.emptyState}>Wähle eine echte Rechnung aus, sobald Billing-Daten vorhanden sind.</div>}</aside>
    </section>
    <section className={styles.paymentBottomGrid}><article className={styles.card}><div className={styles.cardHeader}><div><span className={styles.eyebrow}>Zahlungsarten</span><h2>Zahlungsmethoden</h2></div></div><div className={styles.methodList}><div><strong>Kreditkarte</strong><span>Einzige Zahlungsart, über Stripe</span></div></div><p className={styles.muted}>Noch keine Zahlungsstatistik vorhanden.</p></article><article className={styles.card}><div className={styles.cardHeader}><div><span className={styles.eyebrow}>Aktueller Zeitraum</span><h2>Zahlungsübersicht</h2></div></div><div className={styles.summaryList}><div><span>Gesamtumsatz</span><strong>{cents(totalDue)}</strong></div><div><span>Erfolgreich vereinnahmt</span><strong>{cents(totalPaid)}</strong></div><div><span>Offene Beträge</span><strong>{cents(openAmount)}</strong></div><div><span>Überfällige Beträge</span><strong>{cents(overdueAmount)}</strong></div></div>{invoices.length ? null : <p className={styles.muted}>Noch keine bestätigten Zahlungsdaten vorhanden.</p>}</article></section>
  </>;
}

export default async function AdminBillingPage({ searchParams }: AdminBillingPageProps) {
  const user = await requirePlatformAdmin();
  const params = await searchParams;
  const tabParam = getSingleParam(params.tab);
  const activeTab = tabParam === "customers" ? "customers" : tabParam === "packages" ? "packages" : tabParam === "payments" ? "payments" : "overview";
  const selectedWorkspaceId = getSingleParam(params.workspace);
  const crmAccessStatus = getSingleParam(params.crm_access);
  const notice = crmAccessStatus === "updated"
    ? { ok: true, text: "Gespeichert und protokolliert." }
    : crmAccessStatus === "failed"
      ? { ok: false, text: "Nicht gespeichert oder nur teilweise. Bitte prüfe den Stand und versuche es noch einmal." }
      : crmAccessStatus === "saved"
        ? { ok: true, text: "Gespeichert." }
        : crmAccessStatus === "not-saved"
          ? { ok: false, text: "Nicht gespeichert. Bitte versuche es noch einmal." }
          : crmAccessStatus === "changed"
            ? { ok: false, text: "Nicht gespeichert. Der Zugang wurde inzwischen geändert. Hier steht jetzt der neue Stand." }
            : null;
  const needsCustomers = activeTab === "customers" || activeTab === "overview";
  const [accounts, { workspaces, error }, { members, complete: membersLoaded, error: memberError }] = await Promise.all([
    needsCustomers ? listAllAdminRegisteredUsers() : { users: [], complete: true, error: null },
    listAdminBillingWorkspaces(),
    listAdminBillingMembers(),
  ]);
  const workspacesComplete = !error && workspaces.length < ADMIN_WORKSPACE_LIST_LIMIT;
  const complete = accounts.complete && workspacesComplete;
  const customers = needsCustomers ? buildCustomerList(accounts.users, workspaces, members, { workspacesComplete, membersComplete: membersLoaded }) : [];
  const waiting = customers.filter((customer) => customer.status === "waiting").length;
  const readable = !accounts.error && !error;
  // A gap never looks like "nobody is waiting", and without all memberships the number would be too small.
  const waitingKnown = readable && membersLoaded && (waiting > 0 || complete);

  return (
    <AdminBillingShell user={user} title="Adminbereich" subtitle="Kunden, Geld, Einstellungen und Technik an einem Ort.">
      <div className={styles.adminStack}>
        <AdminTabs activeTab={activeTab} />
        {activeTab === "overview" ? <PaymentAlerts workspaces={workspaces} result={getSingleParam(params.payment_alert)} /> : null}
        {activeTab === "overview" ? <ReversalAlerts workspaces={workspaces} result={getSingleParam(params.payment_alert)} /> : null}
        {activeTab === "customers" ? <AdminCustomers customers={customers} members={members} membersComplete={membersLoaded} errors={[accounts.error, error, memberError].filter((item) => item !== null)} complete={complete} selectedId={getSingleParam(params.customer) ?? selectedWorkspaceId} status={getSingleParam(params.status)} notice={notice} planLabel={readablePlan} /> : activeTab === "packages" ? <PackagesContent /> : activeTab === "payments" ? <PaymentsContent workspaces={workspaces} members={members} selectedWorkspaceId={selectedWorkspaceId} error={error} memberError={memberError} /> : <AdminOverview workspaces={workspaces} error={error} waitingUsers={waitingKnown ? waiting : null} moreUsers={!complete} customerCount={readable && membersLoaded ? `${customers.filter((customer) => customer.status !== "team").length}${complete ? "" : "+"}` : null} />}
      </div>
    </AdminBillingShell>
  );
}

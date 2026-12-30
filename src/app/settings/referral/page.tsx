import Link from "next/link";
import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { isPlatformAdminEmail } from "@/lib/admin";
import { isWorkspaceBillingSuspended } from "@/lib/billing";
import { getPreActivationRedirect } from "@/lib/preActivation";
import {
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
  getWorkspaceContacts,
  signOutSupabaseServerSession,
} from "@/lib/supabase/server";
import {
  getWorkspaceReferralSummary,
  type WorkspaceReferral,
} from "@/lib/referrals";
import { getWorkspaceNavigation } from "@/lib/workspaceNavigation";
import { st } from "@/lib/settingsCopy";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { AccountTabs } from "../AccountTabs";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import {
  getWorkspaceFollowupKpis,
  getWorkspaceKpiStatsFromContacts,
} from "@/lib/workspaceKpiStats";
import { ReferralCopyButton } from "../ReferralCopyButton";
import dashboardStyles from "../../dashboard/dashboard.module.css";
import styles from "./referral.module.css";

export { generateAccountMetadata as generateMetadata } from "../accountMetadata";

async function logout() {
  "use server";
  await signOutSupabaseServerSession();
  redirect("/");
}

export default async function ReferralSettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string | string[] }>;
}) {
  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login");
  if (!showUnfinished.referralProgram) redirect("/settings");

  const locale = await resolveWorkspaceLocale({ user: data.user, lang: (await searchParams)?.lang });
  const t = (text: string) => st(locale, text);
  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") {
    redirect("/login?demo_deleted=1");
  }

  const workspace = workspaceResult.workspace;
  if (!workspace) redirect("/dashboard");

  const preActivationRedirect = getPreActivationRedirect(workspace, data.user.email);
  if (preActivationRedirect) redirect(preActivationRedirect);
  if (isWorkspaceBillingSuspended(workspace)) redirect("/billing/suspended");

  const [contactsResult, followupKpis, referralSummary] = await Promise.all([
    getWorkspaceContacts(workspace.id),
    getWorkspaceFollowupKpis(workspace.id),
    getWorkspaceReferralSummary(workspace.id, data.user.id),
  ]);
  const contactCount = getWorkspaceKpiStatsFromContacts(
    contactsResult.contacts ?? [],
  ).totalFans;
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigation(
      "referral",
      locale,
      0,
      isPlatformAdminEmail(data.user.email),
    );
  const displayName =
    typeof data.user.user_metadata?.display_name === "string" &&
    data.user.user_metadata.display_name.trim()
      ? data.user.user_metadata.display_name.trim()
      : data.user.email || workspace.name;
  const activeCount = referralSummary.activeReferralCount;
  const pendingCount = countStatuses(referralSummary.referrals, [
    "pending",
    "qualified",
  ]);
  const inactiveCount = countStatuses(referralSummary.referrals, [
    "inactive",
    "rejected",
    "locked_after_window_closed",
  ]);
  const capCount = referralSummary.state?.active_paid_workspace_count ?? 0;
  const cap = referralSummary.state?.active_paid_workspace_cap ?? 2000;
  const capPercent = Math.max(0, Math.min((capCount / Math.max(cap, 1)) * 100, 100));
  const monthlyBefore = workspace.monthly_fee_cents ?? 0;
  const monthlyDiscount = Math.round(
    monthlyBefore * (referralSummary.discountPercent / 100),
  );
  const monthlyAfter = Math.max(monthlyBefore - monthlyDiscount, 0);

  return (
    <main className={dashboardStyles.page}>
      <WorkspaceShell
        workspaceName={workspace.name}
        userLabel={displayName}
        planLabel={workspace.plan_id}
        planMeta={workspace.commercial_option}
        planStatus={workspace.billing_status ?? "—"}
        mainNavigation={mainNavigation}
        settingsNavigation={settingsNavigation}
        savedViews={savedViews}
        header={{
          title: locale === "en" ? "Recommendations" : "Empfehlungen",
          subtitle:
            locale === "en"
              ? "Your personal recommendation link and current discount status."
              : "Persönlicher Empfehlungslink und aktueller Rabattstatus.",
          searchPlaceholder:
            locale === "en"
              ? "Search contacts and messages ..."
              : "Fans und Nachrichten suchen ...",
          primaryActionLabel:
            locale === "en" ? "Package" : "Zum Paket",
          primaryActionHref: "/settings/package",
        }}
        contactCount={contactCount}
        openFollowupCount={followupKpis.openFollowupCount}
        followupCompletionRate={followupKpis.followupCompletionRate}
        logoutAction={logout}
        locale={locale}
      >
        <div className={styles.stack}>
          <AccountTabs activePage="referral" locale={locale} />

          <section className={styles.hero} aria-labelledby="referral-title">
            <div>
              <h2 id="referral-title">Referral Growth Window</h2>
              <p>
                {t("Teile deinen persönlichen Link. Für jeden aktiven, zahlenden geworbenen Workspace erhältst du 5 % Rabatt auf die Starter-Grundgebühr von 312 €/Monat – maximal 20 aktive Empfehlungen beziehungsweise 100 %. Einrichtung und KI-Add-ons sind nicht rabattfähig.")}
              </p>
            </div>
            <span
              className={
                referralSummary.eligible
                  ? styles.statusActive
                  : styles.statusWarning
              }
            >
              {referralSummary.eligible
                ? t("Teilnahme aktiv")
                : t("Noch nicht freigeschaltet")}
            </span>
          </section>

          {referralSummary.error ? (
            <p className={styles.errorNotice}>{t(referralSummary.error)}</p>
          ) : null}
          {!referralSummary.eligible ? (
            <p className={styles.notice}>
              {t(referralSummary.eligibilityReason ??
                "Der Empfehlungslink wird nach erfolgreicher Freischaltung eines zahlenden Workspaces aktiviert.")}
            </p>
          ) : null}

          <section className={styles.codeGrid} aria-label={t("Empfehlungscode und Link")}>
            <article className={styles.codeCard}>
              <span>{t("Empfehlungscode")}</span>
              <strong>
                {referralSummary.eligible
                  ? referralSummary.member?.referral_code ?? t("Wird erstellt")
                  : t("Nach Freischaltung verfügbar")}
              </strong>
              <ReferralCopyButton
                value={
                  referralSummary.eligible
                    ? referralSummary.member?.referral_code
                    : null
                }
                label={t("Code kopieren")}
                locale={locale}
              />
            </article>
            <article className={styles.codeCard}>
              <span>{t("Persönlicher Empfehlungslink")}</span>
              <strong>
                {referralSummary.referralUrl ??
                  t("Nach erfolgreicher Freischaltung verfügbar")}
              </strong>
              <ReferralCopyButton
                value={referralSummary.referralUrl}
                label={t("Link kopieren")}
                locale={locale}
              />
            </article>
          </section>

          <section className={styles.metricGrid} aria-label={t("Empfehlungsstatus")}>
            <article className={styles.metric}>
              <span>{t("Aktiv")}</span>
              <strong>{activeCount} / 20</strong>
              <small>{t("Zählen aktuell für deinen Rabatt.")}</small>
            </article>
            <article className={styles.metric}>
              <span>{t("In Prüfung")}</span>
              <strong>{pendingCount}</strong>
              <small>{t("Registriert, aber noch nicht zahlend aktiv.")}</small>
            </article>
            <article className={styles.metric}>
              <span>{t("Aktueller Rabatt")}</span>
              <strong>{referralSummary.discountPercent} %</strong>
              <small>{t("Maximal 100 %, keine Barauszahlung.")}</small>
            </article>
            <article className={styles.metric}>
              <span>{t("Voraussichtlicher Monatsbetrag")}</span>
              <strong>{formatMoney(monthlyAfter, locale)}</strong>
              <small>
                {t("Vorher")} {formatMoney(monthlyBefore, locale)} {t("· Vorteil")} {formatMoney(monthlyDiscount, locale)}
              </small>
            </article>
          </section>

          <section className={styles.card} aria-labelledby="growth-cap-title">
            <h3 id="growth-cap-title">{t("Globaler Programmstand")}</h3>
            <div className={styles.progressTrack} aria-hidden="true">
              <div
                className={styles.progressValue}
                style={{ width: `${capPercent}%` }}
              />
            </div>
            <div className={styles.progressCopy}>
              <span>{capCount.toLocaleString(locale === "en" ? "en-GB" : "de-DE")} {t("aktive zahlende Workspaces")}</span>
              <strong>{cap.toLocaleString(locale === "en" ? "en-GB" : "de-DE")}</strong>
            </div>
            <p>
              {t("Programmstatus:")} {t(formatProgramStatus(referralSummary.state?.status))}{t(". Neue rabattwirksame Empfehlungen entstehen nur, solange das Growth Window offen ist. Bereits aktive Ansprüche bleiben nach den Teilnahmebedingungen erhalten.")}
            </p>
          </section>

          <section className={styles.tableCard} aria-labelledby="referral-list-title">
            <h3 id="referral-list-title">{t("Deine Empfehlungen")}</h3>
            <p>
              {t("Es werden nur Status- und Abrechnungsinformationen angezeigt, keine fremden Kontakt- oder Zahlungsdaten.")}
            </p>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>{t("Erfasst")}</th>
                    <th>{t("Aktiviert")}</th>
                    <th>{t("Abrechnungsstatus")}</th>
                    <th>{t("Hinweis")}</th>
                  </tr>
                </thead>
                <tbody>
                  {referralSummary.referrals.length ? (
                    referralSummary.referrals.map((referral) => (
                      <tr key={referral.id}>
                        <td>{t(formatReferralStatus(referral.status))}</td>
                        <td>{formatDate(referral.first_seen_at, locale)}</td>
                        <td>{formatDate(referral.activated_at, locale)}</td>
                        <td>{t(formatBillingStatus(referral.billing_status_snapshot))}</td>
                        <td>
                          {t(referral.deactivation_reason ||
                            referral.locked_reason ||
                            "—")}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5}>{t("Noch keine Empfehlungen erfasst.")}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {inactiveCount > 0 ? (
              <p>{inactiveCount} {t("Empfehlung(en) zählen derzeit nicht für den Rabatt.")}</p>
            ) : null}
          </section>

          <section className={styles.card} aria-labelledby="referral-rules-title">
            <h3 id="referral-rules-title">{t("Kurzregeln")}</h3>
            <ul className={styles.rules}>
              <li>{t("5 % Rabatt je aktivem, zahlendem geworbenen Workspace.")}</li>
              <li>{t("Maximal 20 aktive Empfehlungen beziehungsweise 100 % Rabatt.")}</li>
              <li>{t("Der Rabatt gilt ausschließlich auf die Starter-Grundgebühr von 312 €/Monat.")}</li>
              <li>{t("Einrichtung, KI Plus, KI Ultra und andere Add-ons sind nicht rabattfähig.")}</li>
              <li>{t("Bei Kündigung, dauerhaftem Zahlungsausfall oder Rückerstattung entfällt der jeweilige 5-%-Anteil für künftige Rechnungen.")}</li>
              <li>{t("Keine Barauszahlung, kein negativer Rechnungsbetrag und kein mehrstufiges Referral-System.")}</li>
            </ul>
            <p>
              {t("Die vollständige Programmlogik steht in den")}{" "}
              <Link href="/referral-bedingungen">{t("Referral-Teilnahmebedingungen")}</Link>.
            </p>
          </section>
        </div>
      </WorkspaceShell>
    </main>
  );
}

function countStatuses(referrals: WorkspaceReferral[], statuses: string[]): number {
  const allowed = new Set(statuses);
  return referrals.filter((referral) => allowed.has(referral.status)).length;
}

function formatMoney(cents: number, locale: FanMindLanguage): string {
  return (cents / 100).toLocaleString(locale === "en" ? "en-GB" : "de-DE", {
    style: "currency",
    currency: "EUR",
  });
}

function formatDate(value: string | null, locale: FanMindLanguage): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString(locale === "en" ? "en-GB" : "de-DE");
}

function formatProgramStatus(status?: string | null): string {
  if (status === "open") return "offen";
  if (status === "reopened") return "wieder geöffnet";
  if (status === "closing") return "wird geschlossen";
  if (status === "closed") return "geschlossen";
  return "wird geprüft";
}

function formatReferralStatus(status: string): string {
  if (status === "active") return "Aktiv";
  if (status === "qualified") return "Qualifiziert";
  if (status === "pending") return "In Prüfung";
  if (status === "inactive") return "Inaktiv";
  if (status === "rejected") return "Abgelehnt";
  if (status === "locked_after_window_closed") return "Nach Programmschluss gesperrt";
  return status;
}

function formatBillingStatus(status: string | null): string {
  if (!status) return "—";
  if (status === "active") return "Aktiv";
  if (status === "pending_payment_setup") return "Zahlung ausstehend";
  if (status === "cancelled") return "Gekündigt";
  if (status === "refunded") return "Rückerstattet";
  if (status === "payment_failed") return "Zahlung fehlgeschlagen";
  return status;
}

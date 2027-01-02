import { CapacityPackageSelection } from "@/components/CapacityPackageSelection";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BillingCheckoutButton } from "@/components/BillingCheckoutButton";
import { FirstStepsList } from "@/components/FirstSteps";
import {
  getFirstSteps,
  NO_FIRST_STEP_SIGNALS,
  type FirstStepSignals,
} from "@/lib/firstSteps";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { getWorkspaceNavigationForUser } from "@/lib/workspaceNavigation";
import {
  getWorkspaceFollowupKpis,
  getWorkspaceKpiStatsFromContacts,
  type FollowupCompletionRate,
} from "@/lib/workspaceKpiStats";
import {
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
  getWorkspaceContacts,
  getWorkspaceFirstStepSignals,
  signOutSupabaseServerSession,
  type ContactRow,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import { getPreActivationRedirect } from "@/lib/preActivation";
import { getBillingCheckoutActionLabel, isWorkspaceManuallyLocked, shouldShowBillingCheckoutAction } from "@/lib/billing";
import { getCustomerOptionLabel, getWorkspacePlanLabel, getWorkspacePlanStatus } from "@/lib/dashboardFeatures";
import styles from "../dashboard/dashboard.module.css";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt, wtError } from "@/lib/workspaceCopy";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { st } from "@/lib/settingsCopy";

export { generateAccountMetadata as generateMetadata } from "../settings/accountMetadata";

type OnboardingWorkspaceProps = {
  workspace: WorkspaceDashboardRow;
  contacts: ContactRow[];
  contactsError?: string;
  openFollowupCount: number;
  followupCompletionRate: FollowupCompletionRate | null;
  userDisplayName: string;
  userEmail: string | null | undefined;
  signals: FirstStepSignals | null;
  locale: FanMindLanguage;
};

async function logout() {
  "use server";

  await signOutSupabaseServerSession();
  redirect("/");
}

function stringMetadataValue(
  metadata: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  const value = metadata?.[key];

  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function getUserDisplayName(
  metadata: Record<string, unknown> | undefined,
  workspaceName: string,
): string {
  return (
    stringMetadataValue(metadata, "display_name") ??
    stringMetadataValue(metadata, "name") ??
    stringMetadataValue(metadata, "full_name") ??
    workspaceName ??
    "Nutzer"
  );
}

function OnboardingWorkspace({
  workspace,
  contacts,
  contactsError,
  openFollowupCount,
  followupCompletionRate,
  userDisplayName,
  userEmail,
  signals,
  locale,
}: OnboardingWorkspaceProps) {
  const t = (text: string) => wt(locale, text);
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigationForUser(
      "onboarding",
      userEmail,
      locale,
      0,
      workspace.role,
    );
  const planLabel = getWorkspacePlanLabel(workspace);
  const planStatus = getWorkspacePlanStatus(workspace);
  const optionLabel = getCustomerOptionLabel(workspace.commercial_option);
  const packageDone = Boolean(workspace.plan_id || workspace.commercial_option);
  const steps = getFirstSteps(contacts, signals ?? NO_FIRST_STEP_SIGNALS);
  const completedCount = steps.filter((step) => step.done).length;
  const allDone = packageDone && completedCount === steps.length;

  return (
    <WorkspaceShell
      workspaceName={workspace.name}
      userLabel={userDisplayName}
      planLabel={t(planLabel)}
      planMeta={st(locale, t(optionLabel))}
      planStatus={t(planStatus)}
      mainNavigation={mainNavigation}
      settingsNavigation={settingsNavigation}
      savedViews={savedViews}
      header={{
        title: t("Erste Schritte"),
        subtitle: t("In drei Schritten zur ersten Antwort."),
        searchPlaceholder:
          t("Suche nach Name, Tag, Kanal, Sprache ..."),
        primaryActionLabel: t("Zum Dashboard"),
        primaryActionHref: "/dashboard",
      }}
      contactCount={getWorkspaceKpiStatsFromContacts(contacts).totalFans}
      openFollowupCount={openFollowupCount}
      followupCompletionRate={followupCompletionRate}
      logoutAction={logout}
      locale={locale}
    >
      <section
        className={styles.onboardingHero}
        aria-labelledby="onboarding-title"
      >
        <div>
          <p className={styles.eyebrow}>{t("Erste Schritte")}</p>
          <h2 id="onboarding-title">
            {t(allDone ? "Alles ausprobiert" : "So funktioniert FanMind")}
          </h2>
          <p>
            {allDone
              ? t("Du kennst jetzt die wichtigsten Handgriffe.")
              : t("Fan anlegen, Nachricht eintragen, Antwort vorschlagen lassen: mehr ist es nicht.")}
          </p>
        </div>
        <div
          className={styles.onboardingProgress}
          aria-label={t("Dein Fortschritt")}
        >
          <strong>
            {completedCount}/{steps.length}
          </strong>
          <span>{t("Erledigt")}</span>
        </div>
      </section>

      <section
        className={styles.onboardingGrid}
        aria-label={t("Erste Schritte")}
      >
        <article className={styles.moduleCard}>
          <div className={styles.moduleHeader}>
            <div>
              <p className={styles.eyebrow}>{t("Schritt für Schritt")}</p>
              <h2>{t("Probier es aus")}</h2>
            </div>
          </div>
          {contactsError ? (
            <p className={styles.error}>
              <strong>{t("Kontakte konnten nicht geladen werden.")}</strong>
              <span>{wtError(locale, contactsError, "Kontakte konnten nicht geladen werden.")}</span>
            </p>
          ) : null}
          {signals ? null : (
            <p className={styles.error}>
              <strong>{t("Dein Fortschritt konnte nicht geladen werden.")}</strong>
            </p>
          )}
          {packageDone ? null : (
            <div className={styles.emptyState}>
              <strong>{t("Zuerst: Paket auswählen")}</strong>
              <div className={styles.emptyActions}>
                <a className={styles.primaryButton} href="#onboarding-pakete">
                  {t("Pakete ansehen")}
                </a>
              </div>
            </div>
          )}
          <FirstStepsList blocked={!packageDone} locale={locale} steps={steps} />
        </article>

        <aside className={styles.moduleCard} aria-label={t("Workspace Status")}>
          <div className={styles.moduleHeader}>
            <div>
              <p className={styles.eyebrow}>{t("Workspace")}</p>
              <h2>{t("Status")}</h2>
            </div>
            <span>{t(planStatus)}</span>
          </div>
          <dl className={styles.onboardingFacts}>
            <div>
              <dt>{t("Workspace")}</dt>
              <dd>{workspace.name}</dd>
            </div>
            <div>
              <dt>{t("Paket")}</dt>
              <dd>{t(planLabel)}</dd>
            </div>
            {optionLabel === planLabel ? null : (
              <div>
                <dt>{t("Zahlungsmodell")}</dt>
                <dd>{st(locale, t(optionLabel))}</dd>
              </div>
            )}
            <div>
              <dt>{t("Gespeicherte Fans")}</dt>
              <dd>{contacts.length.toLocaleString(locale === "en" ? "en-GB" : "de-DE")}</dd>
            </div>
          </dl>
          {shouldShowBillingCheckoutAction(workspace) ? (
            <div className={styles.emptyState}>
              <strong>{t("Dein Zugang wurde erstellt. Starte jetzt die Zahlung, um FanMind freizuschalten.")}</strong>
              <p>{t("Öffne die sichere Zahlungsseite, damit FanMind deinen Zugang nach bestätigter Zahlung aktualisieren kann.")}</p>
              <BillingCheckoutButton planId={workspace.plan_id} commercialOption={workspace.commercial_option} label={t(getBillingCheckoutActionLabel(workspace.billing_status))} locale={locale} />
              <Link className={styles.secondaryButton} href="/billing/start">{t("Paket & Zahlung ansehen")}</Link>
            </div>
          ) : null}
          {packageDone ? null : (
            <div id="onboarding-pakete">
              <CapacityPackageSelection language={locale} />
            </div>
          )}
          <div className={styles.emptyActions}>
            <Link className={styles.primaryButton} href="/fans#fans-list">
              {(locale === "en" ? "Go to fan list" : "Zur Fanliste")}
            </Link>
            <Link className={styles.secondaryButton} href="/dashboard">
              {t("Zum Dashboard")}
            </Link>
          </div>
        </aside>
      </section>

      <div className={styles.safetyNote} role="note">
        <strong>{t("Sichere Zahlung")}</strong>
        <span>
          {t("FanMind speichert keine Bankdaten. Automatisches Senden bleibt deaktiviert; der Mensch prüft und sendet final selbst.")}
        </span>
      </div>
    </WorkspaceShell>
  );
}

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string | string[] }>;
} = {}) {
  const { data } = await getSupabaseServerUser();

  if (!data.user) {
    redirect("/login");
  }

  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") {
    redirect("/login?demo_deleted=1");
  }
  if (isWorkspaceManuallyLocked(workspaceResult.workspace)) {
    redirect(getPreActivationRedirect(workspaceResult.workspace, data.user.email) ?? "/billing/suspended");
  }

  const locale = await resolveWorkspaceLocale({ user: data.user, lang: (await searchParams)?.lang });
  const t = (text: string) => wt(locale, text);
  const workspace = workspaceResult.workspace;
  const contactsResult = workspace
    ? await getWorkspaceContacts(workspace.id)
    : null;
  const signals = workspace
    ? await getWorkspaceFirstStepSignals(workspace.id)
    : null;
  const followupKpis = workspace
    ? await getWorkspaceFollowupKpis(workspace.id)
    : null;

  return (
    <main className={styles.page}>
      {workspace ? (
        <OnboardingWorkspace
          workspace={workspace}
          contacts={contactsResult?.contacts ?? []}
          contactsError={contactsResult?.error?.message}
          openFollowupCount={followupKpis?.openFollowupCount ?? 0}
          followupCompletionRate={followupKpis?.followupCompletionRate ?? null}
          userDisplayName={getUserDisplayName(
            data.user.user_metadata,
            workspace.name,
          )}
          userEmail={data.user.email}
          signals={signals}
          locale={locale}
        />
      ) : (
        <section
          className={styles.fallbackCard}
          aria-label={t("FanMind Onboarding")}
        >
          <div>
            <p className={styles.eyebrow}>{t("FanMind Onboarding")}</p>
            <h1>{t("Workspace-Status")}</h1>
            <p>
              {t("Du bist angemeldet, aber zu deinem Konto gibt es noch keinen Workspace.")}
            </p>
          </div>
          {workspaceResult.error ? (
            <p className={styles.error}>
              <strong>{t("Workspace-Daten konnten nicht geladen werden.")}</strong>
              <span>{wtError(locale, workspaceResult.error.message, "Workspace-Daten konnten nicht geladen werden.")}</span>
            </p>
          ) : null}
          <form action={logout}>
            <button type="submit" className={styles.secondaryButton}>
              {t("Abmelden")}
            </button>
          </form>
        </section>
      )}
    </main>
  );
}

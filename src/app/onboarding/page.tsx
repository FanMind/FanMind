import { CapacityPackageSelection } from "@/components/CapacityPackageSelection";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BillingCheckoutButton } from "@/components/BillingCheckoutButton";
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
  signOutSupabaseServerSession,
  type ContactRow,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import { billingClosedMessage, isBillingOpen } from "@/lib/billingOpenPolicy.mjs";
import { isUnpaidAccountWorkspace } from "@/lib/accountWorkspace";
import { getBillingCheckoutActionLabel, shouldShowBillingCheckoutAction } from "@/lib/billing";
import { getCustomerOptionLabel, getWorkspacePlanLabel, getWorkspacePlanStatus } from "@/lib/dashboardFeatures";
import styles from "../dashboard/dashboard.module.css";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt, wtError } from "@/lib/workspaceCopy";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { st } from "@/lib/settingsCopy";

export { generateAccountMetadata as generateMetadata } from "../settings/accountMetadata";

type OnboardingAction = {
  label: string;
  href: string;
};

type OnboardingStep = {
  title: string;
  description: string;
  status: "done" | "next" | "recommended";
  statusLabel: string;
  actions?: OnboardingAction[];
};

type OnboardingWorkspaceProps = {
  workspace: WorkspaceDashboardRow;
  contacts: ContactRow[];
  contactsError?: string;
  openFollowupCount: number;
  followupCompletionRate: FollowupCompletionRate | null;
  userDisplayName: string;
  userEmail: string | null | undefined;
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

function getOnboardingSteps({
  workspace,
  contacts,
  locale,
}: {
  workspace: WorkspaceDashboardRow;
  contacts: ContactRow[];
  locale: FanMindLanguage;
}): OnboardingStep[] {
  const t = (text: string) => wt(locale, text);
  const workspaceDone = Boolean(workspace.id);
  const packageDone = Boolean(workspace.plan_id || workspace.commercial_option);
  const hasContact = contacts.length > 0;
  return [
    {
      title: t("Workspace eingerichtet"),
      description:
        t("Dein geschützter FanMind-Workspace ist eingerichtet und kann genutzt werden."),
      status: workspaceDone ? "done" : "next",
      statusLabel: workspaceDone ? t("Erledigt") : t("Nächster Schritt"),
    },
    {
      title: t("Paket bestätigt"),
      description:
        t("Dein bestätigtes Paket legt den Rahmen für die Einrichtung fest."),
      status: packageDone ? "done" : "next",
      statusLabel: packageDone ? t("Erledigt") : t("Nächster Schritt"),
      actions: packageDone ? [] : [{ label: t("Pakete ansehen"), href: "#onboarding-pakete" }],
    },
    {
      title: t("Ersten Fan anlegen"),
      description:
        t("Lege mindestens einen Kontakt an, damit Fanliste und Kontaktdetails mit Workspace-Daten arbeiten. Im Test nur erfundene Angaben."),
      status: hasContact ? "done" : "next",
      statusLabel: hasContact ? t("Erledigt") : t("Nächster Schritt"),
      actions: [
        { label: (locale === "en" ? "Go to fan list" : "Zur Fanliste"), href: "/fans#fans-list" },
        { label: t("Neuen Fan anlegen"), href: "/fans#new-fan-modal" },
      ],
    },
    {
      title: t("Chatverlauf manuell einfügen"),
      description:
        t("Trage auf der Kontaktseite eine Nachricht ein. Im Test nur erfundene Nachrichten. Von Hand eingetragene Nachrichten werden nicht mit externen Plattformen abgeglichen."),
      status: hasContact ? "next" : "recommended",
      statusLabel: hasContact ? t("Nächster Schritt") : t("Nach erstem Fan"),
      actions: [
        {
          label: hasContact ? t("Fan öffnen") : (locale === "en" ? "Go to fan list" : "Zur Fanliste"),
          href: hasContact ? `/fans/${contacts[0].id}` : "/fans#fans-list",
        },
      ],
    },
    {
      title: t("KI-Vorschläge testen"),
      description:
        t("FanMind erzeugt Antwortvorschläge. Der Mensch prüft und sendet final selbst."),
      status: "recommended",
      statusLabel: hasContact ? t("Empfohlen") : t("Nach erstem Fan"),
      actions: [
        {
          label: hasContact ? t("KI im Fan testen") : (locale === "en" ? "Go to fan list" : "Zur Fanliste"),
          href: hasContact ? `/fans/${contacts[0].id}` : "/fans#fans-list",
        },
      ],
    },
    {
      title: t("Dashboard prüfen"),
      description:
        t("Das Dashboard zeigt die Daten deines Workspace und offene Follow-ups."),
      status: "recommended",
      statusLabel: t("Empfohlen"),
      actions: [{ label: t("Zum Dashboard"), href: "/dashboard" }],
    },
  ];
}

function OnboardingWorkspace({
  workspace,
  contacts,
  contactsError,
  openFollowupCount,
  followupCompletionRate,
  userDisplayName,
  userEmail,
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
  const steps = getOnboardingSteps({ workspace, contacts, locale });
  const completedCount = steps.filter((step) => step.status === "done").length;

  const nextStep = steps.find((step) => step.status === "next");
  const nextAction = nextStep?.actions?.find((action) => action.href === "/fans#new-fan-modal")
    ?? nextStep?.actions?.[0];
  const billingOpen = isBillingOpen();
  const awaitingActivation = !billingOpen && (isUnpaidAccountWorkspace(workspace) || shouldShowBillingCheckoutAction(workspace));
  const allDone = steps.length > 0 && completedCount === steps.length;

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
        title: t("Onboarding"),
        subtitle: t("Richte deinen FanMind-Workspace Schritt für Schritt ein."),
        searchPlaceholder:
          t("Onboarding-Schritte, Fans oder Workspace suchen ..."),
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
          <p className={styles.eyebrow}>{t("Begleitete Einrichtung")}</p>
          <h2 id="onboarding-title">
            {allDone ? t("Onboarding abgeschlossen") : t("Dein Onboarding")}
          </h2>
          <p>
            {allDone
              ? t("Alle Schritte sind erledigt.")
              : t("Die Checkliste zeigt den Fortschritt deines Workspaces.")}
          </p>
        </div>
        <div
          className={styles.onboardingProgress}
          aria-label={t("Onboarding Fortschritt")}
        >
          <strong>
            {completedCount}/{steps.length}
          </strong>
          <span>{t("aus Workspace-Daten erledigt")}</span>
        </div>
      </section>

      <section
        className={styles.onboardingGrid}
        aria-label={t("Onboarding Checkliste")}
      >
        <article className={styles.moduleCard}>
          <div className={styles.moduleHeader}>
            <div>
              <p className={styles.eyebrow}>{t("Checkliste")}</p>
              <h2>{t("Produkt-Schritte")}</h2>
            </div>
            <span>{contacts.length ? t("Kontakt vorhanden") : t("Kontakt fehlt")}</span>
          </div>
          {contactsError ? (
            <p className={styles.error}>
              <strong>{t("Kontakte konnten nicht geladen werden.")}</strong>
              <span>{wtError(locale, contactsError, "Kontakte konnten nicht geladen werden.")}</span>
            </p>
          ) : null}
          <ol className={styles.onboardingChecklist}>
            {steps.map((step, index) => (
              <li
                key={step.title}
                aria-current={step === nextStep ? "step" : undefined}
                className={styles[`onboarding-${step.status === "next" && step !== nextStep ? "recommended" : step.status}`]}
              >
                <div className={styles.onboardingStepIndex}>{index + 1}</div>
                <div>
                  <div className={styles.onboardingStepHeader}>
                    <h3>{step.title}</h3>
                    <span>{step.status === "next" && step !== nextStep ? t("Offen") : step.statusLabel}</span>
                  </div>
                  <p>{step.description}</p>
                  {!allDone && step.statusLabel !== t("Nach erstem Fan") && step.actions?.length ? (
                    <div className={styles.emptyActions}>
                      {step === nextStep && nextAction?.href === "/fans#new-fan-modal" ? (
                        <a className={styles.primaryButton} href={nextAction.href}>
                          {nextAction.label}
                        </a>
                      ) : step.actions.map((action) => (
                        <Link
                          className={action === nextAction ? styles.primaryButton : styles.secondaryButton}
                          href={action.href}
                          key={action.label}
                        >
                          {action.label}
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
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
          {awaitingActivation ? (
            <div className={styles.emptyState} role="status">
              <strong>{locale === "en" ? "Your access is waiting for activation" : "Dein Zugang wartet auf die Freischaltung"}</strong>
              <p>{billingClosedMessage(locale)}</p>
            </div>
          ) : null}
          {billingOpen && shouldShowBillingCheckoutAction(workspace) ? (
            <div className={styles.emptyState}>
              <strong>{t("Dein Zugang wurde erstellt. Starte jetzt die Zahlung, um FanMind freizuschalten.")}</strong>
              <p>{t("Öffne die sichere Zahlungsseite, damit FanMind deinen Zugang nach bestätigter Zahlung aktualisieren kann.")}</p>
              <BillingCheckoutButton planId={workspace.plan_id} commercialOption={workspace.commercial_option} label={t(getBillingCheckoutActionLabel(workspace.billing_status))} locale={locale} />
              <Link className={styles.secondaryButton} href="/billing/start">{t("Paket & Zahlung ansehen")}</Link>
            </div>
          ) : null}
          <div id="onboarding-pakete">
            <CapacityPackageSelection language={locale} />
          </div>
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

  const locale = await resolveWorkspaceLocale({ user: data.user, lang: (await searchParams)?.lang });
  const t = (text: string) => wt(locale, text);
  const workspace = workspaceResult.workspace;
  const contactsResult = workspace
    ? await getWorkspaceContacts(workspace.id)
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

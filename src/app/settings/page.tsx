import { FanMindFunctionIcon } from "@/components/FanMindFunctionIcon";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isWorkspaceBillingSuspended } from "@/lib/billing";
import { getPreActivationRedirect } from "@/lib/preActivation";
import { isPlatformAdminEmail } from "@/lib/admin";
import {
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
  getWorkspaceContacts,
  signOutSupabaseServerSession,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { UserPreferenceFallback } from "@/components/UserPreferenceFallback";
import { getCustomerOptionLabel, getWorkspacePlanLabel, getWorkspacePlanStatus } from "@/lib/dashboardFeatures";
import { getWorkspaceNavigation } from "@/lib/workspaceNavigation";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { wt } from "@/lib/workspaceCopy";
import {
  FANMIND_BRIGHTNESS_COOKIE,
  getUserMetadataBrightness,
  normalizeFanMindBrightness,
  type FanMindBrightness,
} from "@/lib/userPreferences";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { settingsError } from "@/lib/settingsNotices";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { getWorkspaceReferralSummary, type WorkspaceReferralSummary } from "@/lib/referrals";
import {
  getWorkspaceFollowupKpis,
  getWorkspaceKpiStatsFromContacts,
  type FollowupCompletionRate,
} from "@/lib/workspaceKpiStats";
import dashboardStyles from "../dashboard/dashboard.module.css";
import { st } from "@/lib/settingsCopy";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { ReferralCopyButton } from "./ReferralCopyButton";
import { SettingsPreferenceForm } from "./SettingsPreferenceForm";
import { saveAppearancePreferences } from "./actions";

export { generateAccountMetadata as generateMetadata } from "./accountMetadata";

type SettingsWorkspaceProps = {
  workspace: WorkspaceDashboardRow;
  userDisplayName: string;
  contactCount: number;
  openFollowupCount: number;
  followupCompletionRate: FollowupCompletionRate | null;
  showAdminArea: boolean;
  referralSummary: WorkspaceReferralSummary | null;
  locale: FanMindLanguage;
  brightness: FanMindBrightness;
  preferencesError?: string | null;
};


async function logout() {
  "use server";

  await signOutSupabaseServerSession();
  redirect("/");
}

function getUserDisplayName(
  metadata: Record<string, unknown> | undefined,
  fallback: string,
): string {
  const displayName = metadata?.display_name ?? metadata?.full_name;

  return typeof displayName === "string" && displayName.trim()
    ? displayName.trim()
    : fallback;
}

function SettingsWorkspace({
  workspace,
  userDisplayName,
  contactCount,
  openFollowupCount,
  followupCompletionRate,
  showAdminArea,
  referralSummary,
  locale,
  brightness,
  preferencesError,
}: SettingsWorkspaceProps) {
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigation("settings", locale, 0, showAdminArea);
  const t = (text: string) => st(locale, text);
  const userLabel = userDisplayName || workspace.name || t("Nutzer");
  const planLabel = t(getWorkspacePlanLabel(workspace));

  return (
    <>
    <UserPreferenceFallback locale={locale} brightness={brightness} />
    <WorkspaceShell
      workspaceName={workspace.name}
      userLabel={userLabel}
      planLabel={planLabel}
      planMeta={t(getCustomerOptionLabel(workspace.commercial_option))}
      planStatus={wt(locale, getWorkspacePlanStatus(workspace))}
      mainNavigation={mainNavigation}
      settingsNavigation={settingsNavigation}
      savedViews={savedViews}
      header={{
        title: wt(locale, "Einstellungen"),
        subtitle: wt(locale, "Willkommen zurück 👋"),
        searchPlaceholder: wt(locale, "Suche nach Workspace, Profil, Paket ..."),
        ...(showUnfinished.workspaceSettingsPreview
          ? {
              primaryActionLabel: wt(locale, "Einstellungen speichern"),
              primaryActionHref: "#workspace-settings",
            }
          : {}),
      }}
      contactCount={contactCount}
      openFollowupCount={openFollowupCount}
      followupCompletionRate={followupCompletionRate}
      logoutAction={logout}
      locale={locale}
    >

      <section
        className={dashboardStyles.moduleCard}
        id="appearance-language"
        aria-labelledby="appearance-language-title"
      >
        <div className={dashboardStyles.compactModuleHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>{wt(locale, "Nutzerpräferenzen")}</p>
            <h2 id="appearance-language-title">{wt(locale, "Darstellung & Sprache")}</h2>
          </div>
          <span>{wt(locale, "Gespeichert pro Nutzer")}</span>
        </div>
        {preferencesError ? <p className={dashboardStyles.error}>{t(preferencesError)}</p> : null}
        <SettingsPreferenceForm action={saveAppearancePreferences} locale={locale} brightness={brightness} returnTo="/settings" />
      </section>

      {showUnfinished.referralProgram ? (
      <section
        className={`${dashboardStyles.moduleCard} ${dashboardStyles.referralPanel}`}
        id="referral-growth-window"
        aria-labelledby="referral-growth-window-title"
      >
        <div className={dashboardStyles.referralHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>Referral Growth Window</p>
            <h2 id="referral-growth-window-title">{t("Referral-Link & Status")}</h2>
            <p>{t("Link teilen, Attribution erfassen, Billing-Verrechnung bleibt geprüft und manuell.")}</p>
          </div>
          <span className={dashboardStyles.referralBadge}>{referralSummary?.state?.status ?? t("Vorbereitet")}</span>
        </div>
        {referralSummary?.error ? <p className={dashboardStyles.error}>{t(referralSummary.error)}</p> : null}
        <div className={dashboardStyles.referralGrid}>
          <article className={`${dashboardStyles.referralCard} ${dashboardStyles.referralPrimaryCard}`}>
            <span>{t("Referral-Code")}</span>
            <strong>{referralSummary?.member?.referral_code ?? t("Noch nicht verfügbar")}</strong>
            <div className={dashboardStyles.referralMetaRow}>
              <span className={dashboardStyles.referralBadge}>{referralSummary?.member?.status ?? t("wird vorbereitet")}</span>
              <ReferralCopyButton value={referralSummary?.member?.referral_code} label={t("Code kopieren")} locale={locale} />
            </div>
          </article>
          <article className={`${dashboardStyles.referralCard} ${dashboardStyles.referralLinkCard}`}>
            <span>{t("Persönlicher Link")}</span>
            <strong>{referralSummary?.referralUrl ?? t("Derzeit nicht verfügbar")}</strong>
            <div className={dashboardStyles.referralMetaRow}>
              <small>{t("Füllt den Code bei der Registrierung vor.")}</small>
              <ReferralCopyButton value={referralSummary?.referralUrl} label={t("Link kopieren")} locale={locale} />
            </div>
          </article>
          <article className={dashboardStyles.referralCard}>
            <span>{t("Aktive Referrals")}</span>
            <strong>{referralSummary?.activeReferralCount ?? 0} / 20</strong>
            <small>{referralSummary?.discountPercent ?? 0} {t("% Rabatt vorbereitet · nicht automatisch verrechnet.")}</small>
          </article>
          <article className={dashboardStyles.referralCard}>
            <span>{t("Growth-Window-Cap")}</span>
            <strong>{referralSummary?.state?.active_paid_workspace_count ?? 0} / {referralSummary?.state?.active_paid_workspace_cap ?? 2000}</strong>
            <small>{t("Neue rabattwirksame Referrals nur solange das Window offen ist.")}</small>
          </article>
        </div>
      </section>
      ) : null}

      {showUnfinished.workspaceSettingsPreview ? (
      <section
        className={dashboardStyles.moduleCard}
        id="workspace-settings"
        aria-labelledby="workspace-settings-title"
      >
        <div className={dashboardStyles.moduleHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>{t("MVP-Vorschau")}</p>
            <h2 id="workspace-settings-title"><FanMindFunctionIcon className={dashboardStyles.titleIcon} name="settings" />{t("Workspace-Einstellungen")}</h2>
          </div>
          <span>{t("MVP-Vorschau")}</span>
        </div>
        <p className={dashboardStyles.compactInfoLine}>
          {t("MVP-Hinweis: Workspace-, Rollen- und Zahlungslogik bleibt vorbereitet, aber hier noch nicht bearbeitbar.")}
        </p>
      </section>
      ) : null}
    </WorkspaceShell>
    </>
  );
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string | string[]; preferences_error?: string }>;
}) {
  const { data, error: userError } = await getSupabaseServerUser();

  if (!data.user) {
    redirect("/login");
  }

  const cookieStore = await cookies();
  const brightness = getUserMetadataBrightness(data.user) ?? normalizeFanMindBrightness(cookieStore.get(FANMIND_BRIGHTNESS_COOKIE)?.value);
  const resolvedSearchParams = await searchParams;
  const locale = await resolveWorkspaceLocale({ user: data.user, lang: resolvedSearchParams?.lang });
  const t = (text: string) => st(locale, text);
  const preferencesError = settingsError(resolvedSearchParams?.preferences_error);

  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") {
    redirect("/login?demo_deleted=1");
  }

  const workspace = workspaceResult.workspace;
  const preActivationRedirect = getPreActivationRedirect(workspace, data.user.email);
  if (preActivationRedirect) redirect(preActivationRedirect);
  if (isWorkspaceBillingSuspended(workspace)) redirect("/billing/suspended");
  const contactsResult = workspace
    ? await getWorkspaceContacts(workspace.id)
    : null;
  const followupKpis = workspace
    ? await getWorkspaceFollowupKpis(workspace.id)
    : null;
  const referralSummary = workspace && showUnfinished.referralProgram
    ? await getWorkspaceReferralSummary(workspace.id, data.user.id)
    : null;

  return (
    <main className={dashboardStyles.page}>
      {workspace ? null : <DocumentLanguage language={locale} />}
      {workspace ? (
        <SettingsWorkspace
          workspace={workspace}
          userDisplayName={getUserDisplayName(
            data.user.user_metadata,
            workspace.name,
          )}
          contactCount={getWorkspaceKpiStatsFromContacts(contactsResult?.contacts ?? []).totalFans}
          openFollowupCount={followupKpis?.openFollowupCount ?? 0}
          followupCompletionRate={followupKpis?.followupCompletionRate ?? null}
          showAdminArea={isPlatformAdminEmail(data.user.email)}
          referralSummary={referralSummary}
          locale={locale}
          brightness={brightness}
          preferencesError={preferencesError}
        />
      ) : (
        <section
          className={dashboardStyles.fallbackCard}
          aria-label={t("FanMind Einstellungen")}
        >
          <div>
            <p className={dashboardStyles.eyebrow}>{t("FanMind Einstellungen")}</p>
            <h1>{t("Workspace-Status")}</h1>
            <p>
              {t("Du bist angemeldet, aber zu deinem Konto gibt es noch keinen Workspace.")}
            </p>
          </div>
          {userError ? (
            <p className={dashboardStyles.error}>
              <strong>
                {t("Deine Anmeldung konnte nicht geprüft werden. Bitte melde dich erneut an.")}
              </strong>
              <span>{userError.message}</span>
            </p>
          ) : null}
          {workspaceResult.error ? (
            <p className={dashboardStyles.error}>
              <strong>{t("Workspace-Daten konnten nicht geladen werden.")}</strong>
              <span>{workspaceResult.error.message}</span>
            </p>
          ) : null}
          <form action={logout}>
            <button type="submit" className={dashboardStyles.secondaryButton}>
              {t("Abmelden")}
            </button>
          </form>
        </section>
      )}
    </main>
  );
}

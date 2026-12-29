import { BillingPortalButton } from "@/components/BillingPortalButton";
import { stripeCustomerPortalConfigured } from "@/lib/stripeCustomerPortal.mjs";
import { isDemoWorkspace, isTemporaryDemoUser } from "@/lib/demoMode";
import { isAdminCrmAccessWorkspace } from "@/lib/adminCrmAccessPolicy.mjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isWorkspaceBillingSuspended } from "@/lib/billing";
import { getPreActivationRedirect } from "@/lib/preActivation";
import {
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
  getWorkspaceContacts,
  signOutSupabaseServerSession,
  type SupabaseServerUser,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { UserPreferenceFallback } from "@/components/UserPreferenceFallback";
import { getCustomerOptionLabel, getWorkspacePlanStatus } from "@/lib/dashboardFeatures";
import { getCustomerBillingTaxNote, listCustomerInvoicesForWorkspace, type CustomerInvoiceSummary } from "@/lib/customerBilling";
import { isPlatformAdminEmail } from "@/lib/admin";
import { getWorkspaceNavigation } from "@/lib/workspaceNavigation";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { FANMIND_BRIGHTNESS_COOKIE, getUserMetadataBrightness, normalizeFanMindBrightness, type FanMindBrightness } from "@/lib/userPreferences";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { st } from "@/lib/settingsCopy";
import { getWorkspaceFollowupKpis, getWorkspaceKpiStatsFromContacts, type FollowupCompletionRate } from "@/lib/workspaceKpiStats";
import { settingsError, settingsSuccess } from "@/lib/settingsNotices";
import { readCapacityPackageManagement, type CapacityPackageManagement } from "@/lib/capacityPackageManagement";
import dashboardStyles from "../dashboard/dashboard.module.css";
import profileStyles from "./profile/profile.module.css";
import {
  type SettingsAccountPage,
  getPlanLabel,
  getProfileFields,
  getSettingsAccountPageHref,
  getSettingsAccountPageTitle,
  InvoicesSettingsSection,
  PackageSettingsSection,
  ProfileSettingsSection,
  SettingsHeaderBar,
} from "./AccountSections";
import { requestSubscriptionCancellation, revokeSubscriptionCancellation, saveAppearancePreferences, savePersonalProfileData, saveTaxMasterData, saveWorkspaceMasterData } from "./actions";

type AccountWorkspaceProps = {
  workspace: WorkspaceDashboardRow;
  user: SupabaseServerUser;
  activePage: SettingsAccountPage;
  userDisplayName: string;
  contactCount: number;
  openFollowupCount: number;
  followupCompletionRate: FollowupCompletionRate | null;
  showAdminArea: boolean;
  invoices: CustomerInvoiceSummary[];
  invoiceError: string | null;
  taxNote: string | null;
  locale: FanMindLanguage;
  brightness: FanMindBrightness;
  preferencesError?: string | null;
  profileSaved?: boolean;
  workspaceSaved?: boolean;
  taxSaved?: boolean;
  personalError?: string | null;
  workspaceError?: string | null;
  taxError?: string | null;
  cancelError?: string | null;
  cancelSaved?: string | null;
  capacityManagement?: CapacityPackageManagement | null;
  capacityChangeResult?: string | null;
  capacityCancellationResult?: string | null;
};

const EMPTY_VALUE = "Noch nicht hinterlegt";

async function logout() {
  "use server";

  await signOutSupabaseServerSession();
  redirect("/");
}

function getUserDisplayName(metadata: Record<string, unknown> | undefined): string {
  const displayName = metadata?.display_name ?? metadata?.full_name;
  return typeof displayName === "string" && displayName.trim() ? displayName.trim() : EMPTY_VALUE;
}

function getSidebarUserLabel(userDisplayName: string, userEmail: string | undefined, workspaceName: string, locale: FanMindLanguage): string {
  return userDisplayName !== EMPTY_VALUE ? userDisplayName : userEmail || workspaceName || st(locale, "Nutzer");
}

function AccountWorkspace({ workspace, user, activePage, userDisplayName, contactCount, openFollowupCount, followupCompletionRate, showAdminArea, invoices, invoiceError, taxNote, locale, brightness, preferencesError, profileSaved, workspaceSaved, taxSaved, personalError, workspaceError, taxError, cancelError, cancelSaved, capacityManagement, capacityChangeResult, capacityCancellationResult }: AccountWorkspaceProps) {
  const { mainNavigation, settingsNavigation, savedViews } = getWorkspaceNavigation("settings", locale, 0, showAdminArea);
  const fields = getProfileFields(user, workspace, userDisplayName, locale);
  const hasOnlyRealValues = fields.every((field) => field.source === "real");
  const userLabel = getSidebarUserLabel(userDisplayName, user.email, workspace.name, locale);
  const pageTitle = getSettingsAccountPageTitle(activePage, locale);
  const t = (text: string) => st(locale, text);

  return (
    <>
    <UserPreferenceFallback locale={locale} brightness={brightness} />
    <WorkspaceShell
      workspaceName={workspace.name}
      userLabel={userLabel}
      planLabel={t(getPlanLabel(workspace))}
      planMeta={t(getCustomerOptionLabel(workspace.commercial_option))}
      planStatus={t(getWorkspacePlanStatus(workspace))}
      mainNavigation={mainNavigation}
      settingsNavigation={settingsNavigation}
      savedViews={savedViews}
      header={{
        title: pageTitle,
        subtitle: t("Kompakter CRM-Kontobereich mit getrennten Seiten für Profil, Paket und Rechnungen."),
        searchPlaceholder: t("Suche nach Profil, Workspace, Paket ..."),
        primaryActionLabel: activePage === "invoices" ? t("Rechnungen") : pageTitle,
        primaryActionHref: getSettingsAccountPageHref(activePage),
      }}
      contactCount={contactCount}
      openFollowupCount={openFollowupCount}
      followupCompletionRate={followupCompletionRate}
      logoutAction={logout}
      locale={locale}
    >
      <div className={profileStyles.profileStack}>
        {activePage === "profile" ? (process.env.FANMIND_SUPPORT_CENTRE_ENABLED === "true"
          ? <a className={profileStyles.supportLink} href="/settings/support">{t("Support-KI und Datenschutz verwalten")}</a>
          : <p className={profileStyles.supportHint}>{t("Die Einstellungen zur Support-KI sind derzeit nicht verfügbar. Fragen zum Datenschutz: fanmind@fanmind.ch")}</p>) : null}
        <SettingsHeaderBar activePage={activePage} locale={locale} />
        {activePage === "profile" ? <ProfileSettingsSection fields={fields} hasOnlyRealValues={hasOnlyRealValues} preferencesAction={saveAppearancePreferences} locale={locale} brightness={brightness} preferencesError={preferencesError} personalAction={savePersonalProfileData} workspaceAction={saveWorkspaceMasterData} taxAction={saveTaxMasterData} profileSaved={profileSaved} workspaceSaved={workspaceSaved} taxSaved={taxSaved} personalError={personalError} workspaceError={workspaceError} taxError={taxError} /> : null}
        {activePage === "package" ? <PackageSettingsSection workspace={workspace} cancelAction={requestSubscriptionCancellation} revokeCancelAction={revokeSubscriptionCancellation} cancelError={cancelError} cancelSaved={cancelSaved} capacityManagement={capacityManagement} capacityChangeResult={capacityChangeResult} capacityCancellationResult={capacityCancellationResult} locale={locale} /> : null}
        {activePage === "invoices" && stripeCustomerPortalConfigured() && workspace.owner_user_id === user.id && workspace.stripe_customer_id && !isTemporaryDemoUser(user) && !isDemoWorkspace(workspace) && !isAdminCrmAccessWorkspace(workspace) ? <BillingPortalButton locale={locale} /> : null}
        {activePage === "invoices" ? <InvoicesSettingsSection invoices={invoices} invoiceError={invoiceError} taxNote={taxNote} locale={locale} /> : null}
      </div>
    </WorkspaceShell>
    </>
  );
}

export async function renderSettingsAccountPage(activePage: SettingsAccountPage, searchParams?: { lang?: string | string[]; preferences_error?: string; profile_saved?: string; workspace_saved?: string; tax_saved?: string; personal_error?: string; workspace_error?: string; tax_error?: string; profile_error?: string; cancel_error?: string; cancel_saved?: string; capacity_change?: string; capacity_cancel?: string }) {
  const { data, error: userError } = await getSupabaseServerUser();
  if (!data.user) redirect("/login");

  const locale = await resolveWorkspaceLocale({ user: data.user, lang: searchParams?.lang });
  const t = (text: string) => st(locale, text);
  const cookieStore = await cookies();
  const brightness = getUserMetadataBrightness(data.user) ?? normalizeFanMindBrightness(cookieStore.get(FANMIND_BRIGHTNESS_COOKIE)?.value);

  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") redirect("/login?demo_deleted=1");

  const workspace = workspaceResult.workspace;
  const preActivationRedirect = getPreActivationRedirect(workspace, data.user.email);
  const pendingSepaPackageAccess = activePage === "package"
    && workspace?.billing_status === "pending_sepa_mandate";
  if (preActivationRedirect && !pendingSepaPackageAccess) redirect(preActivationRedirect);
  if (isWorkspaceBillingSuspended(workspace)) redirect("/billing/suspended");

  const contactsResult = workspace ? await getWorkspaceContacts(workspace.id) : null;
  const followupKpis = workspace ? await getWorkspaceFollowupKpis(workspace.id) : null;
  const invoiceResult = workspace && activePage === "invoices" ? await listCustomerInvoicesForWorkspace(workspace) : { invoices: [], error: null };
  const capacityManagement = workspace && activePage === "package" ? await readCapacityPackageManagement({ user:data.user, workspace }) : null;

  return (
    <main className={dashboardStyles.page}>
      {workspace ? null : <DocumentLanguage language={locale} />}
      {workspace ? (
        <AccountWorkspace
          workspace={workspace}
          user={data.user}
          activePage={activePage}
          userDisplayName={getUserDisplayName(data.user.user_metadata)}
          contactCount={getWorkspaceKpiStatsFromContacts(contactsResult?.contacts ?? []).totalFans}
          openFollowupCount={followupKpis?.openFollowupCount ?? 0}
          followupCompletionRate={followupKpis?.followupCompletionRate ?? null}
          showAdminArea={isPlatformAdminEmail(data.user.email)}
          invoices={invoiceResult.invoices}
          invoiceError={invoiceResult.error}
          taxNote={activePage === "invoices" ? getCustomerBillingTaxNote() : null}
          locale={locale}
          brightness={brightness}
          preferencesError={settingsError(searchParams?.preferences_error)}
          profileSaved={searchParams?.profile_saved === "1"}
          workspaceSaved={searchParams?.workspace_saved === "1"}
          taxSaved={searchParams?.tax_saved === "1"}
          personalError={settingsError(searchParams?.personal_error ?? searchParams?.profile_error)}
          workspaceError={settingsError(searchParams?.workspace_error)}
          taxError={settingsError(searchParams?.tax_error)}
          cancelError={settingsError(searchParams?.cancel_error)}
          cancelSaved={settingsSuccess(searchParams?.cancel_saved)}
          capacityManagement={capacityManagement}
          capacityChangeResult={searchParams?.capacity_change ?? null}
          capacityCancellationResult={searchParams?.capacity_cancel ?? null}
        />
      ) : (
        <section className={dashboardStyles.fallbackCard} aria-label={t("FanMind Profil-Einstellungen")}>
          <div>
            <p className={dashboardStyles.eyebrow}>{t("Profil-Einstellungen")}</p>
            <h1>{t("Workspace-Status")}</h1>
            <p>{t("Du bist angemeldet, aber zu deinem Konto gibt es noch keinen Workspace.")}</p>
          </div>
          {userError ? <p className={dashboardStyles.error}><strong>{t("Deine Anmeldung konnte nicht geprüft werden. Bitte melde dich erneut an.")}</strong><span>{userError.message}</span></p> : null}
          {workspaceResult.error ? <p className={dashboardStyles.error}><strong>{t("Workspace-Daten konnten nicht geladen werden.")}</strong><span>{workspaceResult.error.message}</span></p> : null}
          <form action={logout}><button type="submit" className={dashboardStyles.secondaryButton}>{t("Abmelden")}</button></form>
        </section>
      )}
    </main>
  );
}

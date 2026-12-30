import { redirect } from "next/navigation";
import { getPreActivationRedirect } from "@/lib/preActivation";
import {
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
  getWorkspaceContacts,
  signOutSupabaseServerSession,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { getWorkspaceNavigationForUser } from "@/lib/workspaceNavigation";
import {
  getWorkspaceFollowupKpis,
  getWorkspaceKpiStatsFromContacts,
  type FollowupCompletionRate,
} from "@/lib/workspaceKpiStats";
import dashboardStyles from "../dashboard/dashboard.module.css";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt, wtError } from "@/lib/workspaceCopy";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";

export { generateAccountMetadata as generateMetadata } from "../settings/accountMetadata";

type ReactivationWorkspaceProps = {
  workspace: WorkspaceDashboardRow;
  userDisplayName: string;
  contactCount: number;
  openFollowupCount: number;
  followupCompletionRate: FollowupCompletionRate | null;
  userEmail: string | null | undefined;
  locale: FanMindLanguage;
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

function ReactivationWorkspace({
  workspace,
  userDisplayName,
  contactCount,
  openFollowupCount,
  followupCompletionRate,
  userEmail,
  locale,
}: ReactivationWorkspaceProps) {
  const t = (text: string) => wt(locale, text);
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigationForUser(
      "reactivation",
      userEmail,
      locale,
      0,
      workspace.role,
    );
  const userLabel = userDisplayName || workspace.name || "Nutzer";

  return (
    <WorkspaceShell
      workspaceName={workspace.name}
      userLabel={userLabel}
      planLabel={workspace.plan_id}
      planMeta={workspace.role}
      planStatus={t("Roadmap")}
      mainNavigation={mainNavigation}
      settingsNavigation={settingsNavigation}
      savedViews={savedViews}
      header={{
        title: t("Reaktivierung"),
        subtitle: t("Vorbereitete Roadmap-Ansicht für manuelle Rückgewinnung"),
        searchPlaceholder: t("Suche nach Name, Tag, Status ..."),
        primaryActionLabel: t("Roadmap"),
        primaryActionHref: "#reactivation-preview",
      }}
      contactCount={contactCount}
      openFollowupCount={openFollowupCount}
      followupCompletionRate={followupCompletionRate}
      logoutAction={logout}
      locale={locale}
    >
      <section
        className={dashboardStyles.moduleCard}
        id="reactivation-preview"
        aria-labelledby="reactivation-title"
      >
        <div className={dashboardStyles.moduleHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>{t("Roadmap")}</p>
            <h2 id="reactivation-title">{t("Reaktivierung vorbereiten")}</h2>
          </div>
          <span>{t("Coming Soon")}</span>
        </div>
        <p className={dashboardStyles.moduleText}>
          {t("Die Reaktivierungslogik ist noch nicht produktiv aktiv. Geplant sind nachvollziehbare Hinweise auf länger inaktive Kontakte sowie manuell geprüfte nächste Schritte. FanMind sendet dabei niemals automatisch.")}
        </p>
        <div className={dashboardStyles.emptyState}>
          <strong>{t("Noch keine Reaktivierungsfälle aktiv.")}</strong>
          <p>
            {t("Diese Ansicht zeigt bewusst keine erfundenen Fälle und startet keine automatische Kontaktaufnahme. Bis zur Freigabe bleibt sie eine klar gekennzeichnete Roadmap-Vorschau.")}
          </p>
        </div>
      </section>
    </WorkspaceShell>
  );
}

export default async function ReactivationPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string | string[] }>;
} = {}) {
  const { data, error: userError } = await getSupabaseServerUser();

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
  const preActivationRedirect = getPreActivationRedirect(workspace, data.user.email);
  if (preActivationRedirect) redirect(preActivationRedirect);
  const contactsResult = workspace
    ? await getWorkspaceContacts(workspace.id)
    : null;
  const followupKpis = workspace
    ? await getWorkspaceFollowupKpis(workspace.id)
    : null;

  return (
    <main className={dashboardStyles.page}>
      {workspace ? (
        <ReactivationWorkspace
          workspace={workspace}
          userDisplayName={getUserDisplayName(
            data.user.user_metadata,
            workspace.name,
          )}
          contactCount={getWorkspaceKpiStatsFromContacts(contactsResult?.contacts ?? []).totalFans}
          openFollowupCount={followupKpis?.openFollowupCount ?? 0}
          followupCompletionRate={followupKpis?.followupCompletionRate ?? null}
          userEmail={data.user.email}
          locale={locale}
        />
      ) : (
        <section
          className={dashboardStyles.fallbackCard}
          aria-label={t("FanMind Reaktivierung")}
        >
          <div>
            <p className={dashboardStyles.eyebrow}>{t("FanMind Reaktivierung")}</p>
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
              <span>{wtError(locale, userError.message, "Deine Anmeldung konnte nicht geprüft werden. Bitte melde dich erneut an.")}</span>
            </p>
          ) : null}
          {workspaceResult.error ? (
            <p className={dashboardStyles.error}>
              <strong>{t("Workspace-Daten konnten nicht geladen werden.")}</strong>
              <span>{wtError(locale, workspaceResult.error.message, "Workspace-Daten konnten nicht geladen werden.")}</span>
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

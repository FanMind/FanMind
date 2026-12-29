import { FanMindFunctionIcon } from "@/components/FanMindFunctionIcon";
import { redirect } from "next/navigation";
import { getPreActivationRedirect } from "@/lib/preActivation";
import {
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
  getWorkspaceContacts,
  signOutSupabaseServerSession,
  type ContactRow,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import { getPlatformLogoLabel, PlatformLogo } from "@/components/PlatformLogo";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  getWorkspaceNavigationForUser,
  localizedWorkspaceHref,
} from "@/lib/workspaceNavigation";
import {
  getWorkspaceFollowupKpis,
  getWorkspaceKpiStatsFromContacts,
  type FollowupCompletionRate,
} from "@/lib/workspaceKpiStats";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { isErrorNoticeCode } from "@/lib/manualEntry.mjs";
import { wt } from "@/lib/workspaceCopy";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import dashboardStyles from "../dashboard/dashboard.module.css";
import styles from "../fans/fans.module.css";
import { TopFanToggleForm } from "../fans/TopFanToggleForm";

export { generateAccountMetadata as generateMetadata } from "../settings/accountMetadata";

type TopFansWorkspaceProps = {
  workspace: WorkspaceDashboardRow;
  userDisplayName: string;
  contacts: ContactRow[];
  contactsError?: string;
  openFollowupCount: number;
  followupCompletionRate: FollowupCompletionRate | null;
  userEmail: string | null | undefined;
  locale: FanMindLanguage;
  notice?: string;
};

type TopFansPageProps = {
  searchParams?: Promise<{
    lang?: string | string[];
    notice?: string | string[];
  }>;
};

const topFanNotices = new Map([
  ["top_fan_marked", "Kontakt wurde als Top-Fan markiert."],
  ["top_fan_removed", "Top-Fan-Markierung wurde entfernt."],
  ["top_fan_save_failed", "Top-Fan-Markierung konnte nicht gespeichert werden."],
  ["top_fan_forbidden", "Kontakt wurde im aktuellen Workspace nicht gefunden."],
  ["top_fan_unknown_contact", "Kontakt-ID fehlt oder ist unbekannt."],
]);

const sourceLabels: Record<string, string> = {
  manual: "Manuell",
  instagram: "Instagram (manuell)",
  tiktok: "TikTok (manuell)",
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

function formatSource(value: string | null, locale: FanMindLanguage): string {
  return wt(locale, sourceLabels[value ?? ""] ?? value ?? "Manuell");
}

function formatDate(value: string | null, locale: FanMindLanguage): string {
  if (!value) {
    return "—";
  }

  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function TopFansList({
  contacts,
  locale,
}: {
  contacts: ContactRow[];
  locale: FanMindLanguage;
}) {
  if (!contacts.length) {
    return (
      <div className={dashboardStyles.emptyState}>
        <strong>{wt(locale, "Noch keine Top-Fans markiert.")}</strong>
        <p>{wt(locale, "Markiere Kontakte manuell als Top-Fan. FanMind zeigt hier kein automatisches Scoring und kein Ranking.")}</p>
      </div>
    );
  }

  return (
    <div className={dashboardStyles.tableWrap}>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>{wt(locale, "Quelle/Kanal")}</th>
            <th>Status</th>
            <th>{wt(locale, "Markierung")}</th>
            <th>Tags</th>
            <th>{wt(locale, "Erstellt am")}</th>
          </tr>
        </thead>
        <tbody>
          {contacts.map((contact) => (
            <tr key={contact.id}>
              <td>
                <strong className={dashboardStyles.contactName}>
                  {contact.display_name}
                </strong>
                {contact.handle ? <span> · {contact.handle}</span> : null}
              </td>
              <td>
                <span className={dashboardStyles.sourceChip}>
                  <PlatformLogo
                    label={wt(locale, getPlatformLogoLabel(contact.source_platform))}
                    platform={contact.source_platform}
                    size="sm"
                  />
                  {formatSource(contact.source_platform, locale)}
                </span>
              </td>
              <td>{contact.status ?? wt(locale, "Neu")}</td>
              <td>
                <div className={styles.topFanCell}>
                  <TopFanToggleForm
                    compact
                    locale={locale}
                    contactId={contact.id}
                    contactName={contact.display_name}
                    isTopFan={contact.is_top_fan}
                    returnTo={localizedWorkspaceHref("/top-fans#top-fans-list", locale)}
                  />
                  <span className={dashboardStyles.sourceChip}>
                    {wt(locale, "Top-Fan")}
                  </span>
                </div>
              </td>
              <td>
                {contact.tags?.length ? (
                  <span className={dashboardStyles.tagList}>
                    {contact.tags.map((tag) => (
                      <span key={`${contact.id}-${tag}`}>{tag}</span>
                    ))}
                  </span>
                ) : (
                  wt(locale, "Keine Tags")
                )}
              </td>
              <td>{formatDate(contact.created_at, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TopFansWorkspace({
  workspace,
  userDisplayName,
  contacts,
  contactsError,
  openFollowupCount,
  followupCompletionRate,
  userEmail,
  locale,
  notice,
}: TopFansWorkspaceProps) {
  const noticeText = notice ? topFanNotices.get(notice) : undefined;
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigationForUser(
      "top-fans",
      userEmail,
      locale,
      0,
      workspace.role,
    );
  const userLabel = userDisplayName || workspace.name || wt(locale, "Nutzer");

  return (
    <WorkspaceShell
      workspaceName={workspace.name}
      userLabel={userLabel}
      planLabel={workspace.plan_id}
      planMeta={workspace.role}
      planStatus={wt(locale, "Aktiv")}
      mainNavigation={mainNavigation}
      settingsNavigation={settingsNavigation}
      savedViews={savedViews}
      header={{
        title: wt(locale, "Top-Fans"),
        subtitle: wt(locale, "Willkommen zurück 👋"),
        searchPlaceholder: wt(locale, "Suche nach Name, Tag, Kanal, Sprache ..."),
      }}
      contactCount={getWorkspaceKpiStatsFromContacts(contacts).totalFans}
      openFollowupCount={openFollowupCount}
      followupCompletionRate={followupCompletionRate}
      logoutAction={logout}
      locale={locale}
    >
      <section
        className={dashboardStyles.moduleCard}
        id="top-fans-list"
        aria-labelledby="top-fans-title"
      >
        <div className={dashboardStyles.moduleHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>{wt(locale, "Gespeicherte Ansicht")}</p>
            <h2 id="top-fans-title"><FanMindFunctionIcon className={dashboardStyles.titleIcon} name="topFans" />{wt(locale, "Top-Fans")}</h2>
          </div>
          {contacts.length ? <span>{wt(locale, "Manuell markiert")}</span> : null}
        </div>
        <p className={dashboardStyles.moduleText}>{wt(locale, "Diese Ansicht zeigt ausschließlich manuell markierte Kontakte aus dem aktuellen Workspace. Eine automatische Bewertung oder Rangliste gibt es nicht.")}</p>
        {notice && noticeText ? (
          <p
            className={
              isErrorNoticeCode(notice) ? dashboardStyles.error : styles.successNotice
            }
            role="status"
          >
            {wt(locale, noticeText)}
          </p>
        ) : null}
        {contactsError ? (
          <p className={dashboardStyles.error}>
            <strong>{wt(locale, "Kontakte konnten nicht geladen werden.")}</strong>
            {locale === "en" ? null : <span>{contactsError}</span>}
          </p>
        ) : null}
        <TopFansList contacts={contacts} locale={locale} />
      </section>
    </WorkspaceShell>
  );
}

export default async function TopFansPage({ searchParams }: TopFansPageProps) {
  const params = await searchParams;
  const { data, error: userError } = await getSupabaseServerUser();

  if (!data.user) {
    redirect("/login");
  }

  const locale = await resolveWorkspaceLocale({ lang: params?.lang, user: data.user });
  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") {
    redirect("/login?demo_deleted=1");
  }

  const workspace = workspaceResult.workspace;
  const preActivationRedirect = getPreActivationRedirect(workspace, data.user.email);
  if (preActivationRedirect) redirect(preActivationRedirect);
  const contactsResult = workspace
    ? await getWorkspaceContacts(workspace.id)
    : null;
  const topFanContacts = (contactsResult?.contacts ?? []).filter((contact) =>
    Boolean(contact.is_top_fan),
  );
  const followupKpis = workspace
    ? await getWorkspaceFollowupKpis(workspace.id)
    : null;

  return (
    <main className={dashboardStyles.page}>
      {workspace ? (
        <TopFansWorkspace
          workspace={workspace}
          userDisplayName={getUserDisplayName(
            data.user.user_metadata,
            workspace.name,
          )}
          contacts={topFanContacts}
          openFollowupCount={followupKpis?.openFollowupCount ?? 0}
          followupCompletionRate={followupKpis?.followupCompletionRate ?? null}
          userEmail={data.user.email}
          locale={locale}
          notice={Array.isArray(params?.notice) ? params.notice[0] : params?.notice}
          contactsError={contactsResult?.error?.message}
        />
      ) : (
        <section
          className={dashboardStyles.fallbackCard}
          aria-label="FanMind Top-Fans"
        >
          <div>
            <p className={dashboardStyles.eyebrow}>FanMind Top-Fans</p>
            <h1>{wt(locale, "Workspace-Status")}</h1>
            <p>{wt(locale, "Du bist angemeldet, aber zu deinem Konto gibt es noch keinen Workspace.")}</p>
          </div>
          {userError ? (
            <p className={dashboardStyles.error}>
              <strong>{wt(locale, "Deine Anmeldung konnte nicht geprüft werden. Bitte melde dich erneut an.")}</strong>
              {locale === "en" ? null : <span>{userError.message}</span>}
            </p>
          ) : null}
          {workspaceResult.error ? (
            <p className={dashboardStyles.error}>
              <strong>{wt(locale, "Workspace-Daten konnten nicht geladen werden.")}</strong>
              {locale === "en" ? null : <span>{workspaceResult.error.message}</span>}
            </p>
          ) : null}
          <form action={logout}>
            <button type="submit" className={dashboardStyles.secondaryButton}>{wt(locale, "Abmelden")}</button>
          </form>
        </section>
      )}
    </main>
  );
}

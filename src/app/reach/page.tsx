import Link from "next/link";
import { redirect } from "next/navigation";
import { isPlatformAdminEmail } from "@/lib/admin";
import { formatPlatformLabel } from "@/lib/contactPlatform";
import { ANALYTICS_PERIODS, analyticsPeriod } from "@/lib/ownAnalytics.mjs";
import { getOwnAnalytics } from "@/lib/ownAnalyticsData";
import { getPreActivationRedirect } from "@/lib/preActivation";
import {
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
  getWorkspaceContacts,
  signOutSupabaseServerSession,
  type ContactRow,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { getWorkspaceNavigationForUser, localizedWorkspaceHref } from "@/lib/workspaceNavigation";
import {
  getWorkspaceFollowupKpis,
  getWorkspaceKpiStatsFromContacts,
  type FollowupCompletionRate,
} from "@/lib/workspaceKpiStats";
import dashboardStyles from "../dashboard/dashboard.module.css";
import styles from "./reach.module.css";

export { generateAccountMetadata as generateMetadata } from "../settings/accountMetadata";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt, wtError } from "@/lib/workspaceCopy";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";

type ReachWorkspaceProps = {
  workspace: WorkspaceDashboardRow;
  userDisplayName: string;
  contacts: ContactRow[];
  result: Awaited<ReturnType<typeof getOwnAnalytics>>;
  days: number;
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
  const displayName = metadata?.display_name ?? metadata?.full_name ?? metadata?.name;

  return typeof displayName === "string" && displayName.trim()
    ? displayName.trim()
    : fallback;
}

function ReachWorkspace({
  workspace,
  userDisplayName,
  contacts,
  result,
  days,
  openFollowupCount,
  followupCompletionRate,
  userEmail,
  locale,
}: ReachWorkspaceProps) {
  const t = (text: string) => wt(locale, text);
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigationForUser("reach", userEmail, locale, openFollowupCount, workspace.role);
  const language = locale === "en" ? "en-GB" : "de-DE";
  const number = (value: number) => value.toLocaleString(language);
  // The day boundaries are UTC midnights of calendar days.
  const day = (value: Date) =>
    value.toLocaleDateString(language, { day: "2-digit", month: "2-digit", timeZone: "UTC" });
  const range = ({ from, to }: { from: Date; to: Date }) =>
    from.getTime() === to.getTime() ? day(from) : `${day(from)} ${t("bis")} ${day(to)}`;

  const analytics = result?.analytics;
  const buckets = analytics?.buckets ?? [];
  const peak = Math.max(0, ...buckets.map((bucket) => bucket.received));
  const tiles = analytics
    ? ([
        ["received", "Empfangene Nachrichten", "davon Kommentare:"],
        ["writers", "Fans, die geschrieben haben", null],
        ["newFans", "Neue Fans", null],
        ["replies", "Eigene Antworten", null],
      ] as const)
    : [];
  const empty =
    analytics && !analytics.channels.length && !analytics.previous.received && !analytics.previous.newFans;

  return (
    <WorkspaceShell
      workspaceName={workspace.name}
      userLabel={userDisplayName || workspace.name || "Nutzer"}
      planLabel={workspace.plan_id}
      planMeta={workspace.role}
      planStatus="MVP"
      mainNavigation={mainNavigation}
      settingsNavigation={settingsNavigation}
      savedViews={savedViews}
      header={{
        title: t("Auswertungen"),
        subtitle: t("Was sich bei deinen Fans getan hat, gezählt aus deinen eigenen Daten in FanMind."),
        searchPlaceholder: "",
      }}
      contactCount={getWorkspaceKpiStatsFromContacts(contacts).totalFans}
      openFollowupCount={openFollowupCount}
      followupCompletionRate={followupCompletionRate}
      logoutAction={logout}
      locale={locale}
    >
      <nav className={styles.periods} aria-label={t("Zeitraum")}>
        {ANALYTICS_PERIODS.map((period) => (
          <Link
            key={period}
            href={localizedWorkspaceHref(`/reach?days=${period}`, locale)}
            aria-current={period === days ? "page" : undefined}
          >
            {period} {t("Tage")}
          </Link>
        ))}
      </nav>

      {!analytics ? (
        <p className={dashboardStyles.error} role="alert">
          <strong>{t("Die Auswertung konnte nicht geladen werden. Bitte lade die Seite neu.")}</strong>
        </p>
      ) : empty ? (
        <section className={dashboardStyles.emptyState}>
          <strong>{t("In diesem Zeitraum gibt es noch nichts zu zählen.")}</strong>
          <p>{t("Sobald Nachrichten ankommen oder du Fans anlegst, erscheinen hier die Zahlen dazu.")}</p>
          <div className={dashboardStyles.emptyActions}>
            <Link className={dashboardStyles.secondaryButton} href={localizedWorkspaceHref("/fans", locale)}>
              {t("Zu deinen Fans")}
            </Link>
          </div>
        </section>
      ) : (
        <>
          {result?.truncated ? (
            <p className={styles.note} role="status">
              {t("Du hast sehr viele Einträge. Gezählt sind nur die neuesten, die Zahlen sind deshalb nicht vollständig.")}
            </p>
          ) : null}
          <dl className={styles.tiles}>
            {tiles.map(([key, label, extra]) => (
              <div key={key}>
                <dt>{t(label)}</dt>
                <dd>{number(analytics.current[key])}</dd>
                {extra ? <dd className={styles.small}>{t(extra)} {number(analytics.current.comments)}</dd> : null}
                <dd className={styles.small}>
                  {t("Zeitraum davor:")} {number(analytics.previous[key])}
                </dd>
              </div>
            ))}
          </dl>

          <section className={dashboardStyles.moduleCard} aria-labelledby="analytics-trend">
            <h2 id="analytics-trend" className={styles.heading}>
              {t(days > 31 ? "Empfangene Nachrichten pro Woche" : "Empfangene Nachrichten pro Tag")}
            </h2>
            <p className={styles.peak}>
              {t("Höchster Wert:")} {number(peak)}
            </p>
            <ol className={styles.bars} aria-label={t("Verlauf der empfangenen Nachrichten")}>
              {buckets.map((bucket) => (
                <li key={bucket.to.getTime()} tabIndex={0} aria-label={`${range(bucket)}: ${number(bucket.received)}`}>
                  <span style={{ height: peak ? `${(bucket.received / peak) * 100}%` : 0 }} />
                  <em aria-hidden="true">
                    {range(bucket)}
                    <strong>{number(bucket.received)}</strong>
                  </em>
                </li>
              ))}
            </ol>
            <div className={styles.axis} aria-hidden="true">
              <span>{day(buckets[0].from)}</span>
              <span>{day(buckets[buckets.length - 1].to)}</span>
            </div>
            <details className={styles.details}>
              <summary>{t("Als Tabelle zeigen")}</summary>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{t("Zeitraum")}</th>
                    <th scope="col">{t("Nachrichten")}</th>
                  </tr>
                </thead>
                <tbody>
                  {buckets.map((bucket) => (
                    <tr key={bucket.to.getTime()}>
                      <th scope="row">{range(bucket)}</th>
                      <td>{number(bucket.received)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>

          <section className={dashboardStyles.moduleCard} aria-labelledby="analytics-channels">
            <h2 id="analytics-channels" className={styles.heading}>{t("Nach Kanal")}</h2>
            {analytics.channels.length ? (
              <table className={`${styles.table} ${styles.channels}`}>
                <thead>
                  <tr>
                    <th scope="col">{t("Kanal")}</th>
                    <th scope="col">{t("Nachrichten")}</th>
                    <th scope="col">{t("Fans")}</th>
                    <th scope="col">{t("Neue Fans")}</th>
                    <th scope="col">{t("Antworten")}</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.channels.map((row) => (
                    <tr key={row.channel}>
                      <th scope="row">{row.channel === "website" ? "Website" : t(formatPlatformLabel(row.channel))}</th>
                      <td>{number(row.received)}</td>
                      <td>{number(row.writers)}</td>
                      <td>{number(row.newFans)}</td>
                      <td>{number(row.replies)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className={styles.note}>{t("In diesem Zeitraum kam auf keinem Kanal etwas an.")}</p>
            )}
          </section>

          <p className={styles.note}>
            {t("Gezählt wird, was in FanMind gespeichert ist. Antworten, die du nur in der anderen App schreibst, können fehlen. Aufrufe und Reichweite deiner Beiträge kennt FanMind nicht.")}
          </p>
        </>
      )}
    </WorkspaceShell>
  );
}

export default async function ReachPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string | string[]; days?: string | string[] }>;
} = {}) {
  const { data, error: userError } = await getSupabaseServerUser();

  if (!data.user) {
    redirect("/login");
  }

  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") {
    redirect("/login?demo_deleted=1");
  }

  const query = await searchParams;
  const locale = await resolveWorkspaceLocale({ user: data.user, lang: query?.lang });
  const t = (text: string) => wt(locale, text);
  const workspace = workspaceResult.workspace;
  const preActivationRedirect = getPreActivationRedirect(workspace, data.user.email);
  if (preActivationRedirect) redirect(preActivationRedirect);

  if (!showUnfinished.ownAnalytics && !isPlatformAdminEmail(data.user.email)) {
    return (
      <main className={dashboardStyles.page}>
        <section className={dashboardStyles.fallbackCard} aria-label={t("Auswertungen")}>
          <div>
            <p className={dashboardStyles.eyebrow}>{t("Späteres Modul")}</p>
            <h1>{t("Auswertungen kommen später")}</h1>
            <p>{t("Die Auswertungen sind noch nicht freigegeben.")}</p>
          </div>
          <div className={dashboardStyles.emptyActions}>
            <Link className={dashboardStyles.primaryButton} href="/dashboard">{t("Zum Dashboard")}</Link>
            <Link className={dashboardStyles.secondaryButton} href="/roadmap">{t("Roadmap ansehen")}</Link>
          </div>
        </section>
      </main>
    );
  }

  const days = analyticsPeriod(query?.days);
  const [contactsResult, followupKpis, result] = workspace
    ? await Promise.all([
        getWorkspaceContacts(workspace.id),
        getWorkspaceFollowupKpis(workspace.id),
        getOwnAnalytics(workspace.id, days),
      ])
    : [null, null, null];

  return (
    <main className={dashboardStyles.page}>
      {workspace ? (
        <ReachWorkspace
          workspace={workspace}
          userDisplayName={getUserDisplayName(
            data.user.user_metadata,
            workspace.name,
          )}
          contacts={contactsResult?.contacts ?? []}
          result={result}
          days={days}
          openFollowupCount={followupKpis?.openFollowupCount ?? 0}
          followupCompletionRate={followupKpis?.followupCompletionRate ?? null}
          userEmail={data.user.email}
          locale={locale}
        />
      ) : (
        <section
          className={dashboardStyles.fallbackCard}
          aria-label={t("Auswertungen")}
        >
          <div>
            <p className={dashboardStyles.eyebrow}>{t("Auswertungen")}</p>
            <h1>{t("Workspace-Status")}</h1>
            <p>
              {t("Du bist angemeldet, aber zu deinem Konto gibt es noch keinen Workspace.")}
            </p>
          </div>
          {userError ? (
            <p className={dashboardStyles.error}>
              <strong>{t("Deine Anmeldung konnte nicht geprüft werden. Bitte melde dich erneut an.")}</strong>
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

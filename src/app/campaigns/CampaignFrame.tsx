import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { getCampaignFans } from "@/lib/campaignData";
import { CAMPAIGN_LISTS, audienceTag } from "@/lib/campaigns.mjs";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { getPreActivationRedirect } from "@/lib/preActivation";
import { getSupabaseServerUser, signOutSupabaseServerSession } from "@/lib/supabase/server";
import { getUserAuthorizedWorkspaceDashboard } from "@/lib/workspaceAuthorization";
import { getWorkspaceFollowupKpis } from "@/lib/workspaceKpiStats";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { getWorkspaceNavigationForUser } from "@/lib/workspaceNavigation";
import dashboardStyles from "../dashboard/dashboard.module.css";
import styles from "./campaigns.module.css";

export type CampaignSearch = Promise<{ notice?: string | string[]; lang?: string | string[] }>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function logout() {
  "use server";
  await signOutSupabaseServerSession();
  redirect("/");
}

/** Session, owner and language; everybody else is sent to a page they may use. */
export async function loadCampaignContext(searchParams?: CampaignSearch) {
  const query = await searchParams;
  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login");
  const { workspace, error } = await getUserAuthorizedWorkspaceDashboard(data.user);
  if (error?.message === "TEMPORARY_DEMO_DELETED") redirect("/login?demo_deleted=1");
  const preActivation = getPreActivationRedirect(workspace, data.user.email);
  if (preActivation) redirect(preActivation);
  if (!workspace) redirect("/login");
  if (workspace.role.trim().toLowerCase() !== "owner") redirect("/dashboard");
  const [locale, fans, followupKpis] = await Promise.all([
    resolveWorkspaceLocale({ lang: query?.lang, user: data.user }),
    getCampaignFans(workspace.id),
    getWorkspaceFollowupKpis(workspace.id),
  ]);
  return { user: data.user, workspace, locale, fans, followupKpis, notice: first(query?.notice) };
}

type Context = Awaited<ReturnType<typeof loadCampaignContext>>;

export function CampaignFrame({
  context: { user, workspace, locale, fans, followupKpis, notice },
  title,
  children,
}: {
  context: Context;
  title: string;
  children: ReactNode;
}) {
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  const name = user.user_metadata?.display_name ?? user.user_metadata?.full_name;
  const noticeText = notice ? formatCampaignNotice(notice, locale) : "";
  return (
    <main className={dashboardStyles.page}>
      <WorkspaceShell
        workspaceName={workspace.name}
        userLabel={(typeof name === "string" && name.trim()) || workspace.name}
        planLabel={workspace.plan_id}
        planMeta={workspace.role}
        planStatus={t("Aktiv", "Active")}
        {...getWorkspaceNavigationForUser(
          "campaigns",
          user.email,
          locale,
          followupKpis.openFollowupCount,
          workspace.role,
        )}
        header={{
          title,
          subtitle: t(
            "Ein Text für mehrere Fans. FanMind sendet nichts, du schickst jede Nachricht selbst.",
            "One text for several fans. FanMind sends nothing, you send every message yourself.",
          ),
          searchPlaceholder: t("Fans suchen ...", "Search fans ..."),
          primaryActionLabel: t("Zur Fanliste", "To the fan list"),
          primaryActionHref: "/fans#fans-list",
        }}
        contactCount={fans?.length ?? 0}
        openFollowupCount={followupKpis.openFollowupCount}
        followupCompletionRate={followupKpis.followupCompletionRate}
        logoutAction={logout}
        locale={locale}
      >
        {noticeText ? (
          <p className={notice?.endsWith("_failed") ? dashboardStyles.error : styles.success} role="status">
            <strong>{noticeText}</strong>
          </p>
        ) : null}
        {children}
      </WorkspaceShell>
    </main>
  );
}

export function LoadError({ locale }: { locale: FanMindLanguage }) {
  return (
    <p className={dashboardStyles.error} role="alert">
      <strong>
        {locale === "en"
          ? "The campaigns could not be loaded completely. Please reload the page."
          : "Die Kampagnen konnten nicht vollständig geladen werden. Bitte lade die Seite neu."}
      </strong>
    </p>
  );
}

const LIST_NAMES: Record<string, [string, string]> = {
  all: ["Alle Fans", "All fans"],
  new: ["Neue Fans (letzte 7 Tage)", "New fans (last 7 days)"],
  quiet: ["Lange nichts gehört (30 Tage)", "Not heard from (30 days)"],
  top: ["Top-Fans", "Top fans"],
};

export function audienceLabel(audience: string, locale: FanMindLanguage): string {
  return LIST_NAMES[audience]?.[locale === "en" ? 1 : 0] ?? `Tag: ${audienceTag(audience)}`;
}

export function statusLabel(status: string, locale: FanMindLanguage): string {
  const en = locale === "en";
  if (status === "released") return en ? "Released" : "Freigegeben";
  if (status === "closed") return en ? "Finished" : "Abgeschlossen";
  return en ? "Draft" : "Entwurf";
}

export function audienceOptions(tags: string[], current: string): string[] {
  return [...new Set([...CAMPAIGN_LISTS, ...tags.map((tag) => `tag:${tag}`), ...(current ? [current] : [])])];
}

/** Anything else comes from the address only and is not shown. */
function formatCampaignNotice(notice: string, locale: FanMindLanguage): string {
  const texts: Record<string, [string, string]> = {
    campaign_created: ["Entwurf angelegt. Prüfe unten Text und Fans.", "Draft created. Check the text and the fans below."],
    campaign_copied: ["Neuer Entwurf mit demselben Text angelegt.", "New draft with the same text created."],
    campaign_saved: ["Entwurf gespeichert.", "Draft saved."],
    campaign_released: [
      "Kampagne freigegeben. Jetzt kannst du die Nachrichten einzeln kopieren und selbst senden.",
      "Campaign released. You can now copy the messages one by one and send them yourself.",
    ],
    campaign_recipient_saved: ["Gespeichert.", "Saved."],
    campaign_closed: ["Kampagne abgeschlossen.", "Campaign finished."],
    campaign_reopened: ["Kampagne ist wieder offen.", "Campaign is open again."],
    campaign_deleted: ["Kampagne gelöscht.", "Campaign deleted."],
    campaign_input_failed: [
      "Bitte prüfe Name, Text und Fans. Es wurde nichts gespeichert.",
      "Please check the name, the text and the fans. Nothing was saved.",
    ],
    campaign_changed_failed: [
      "Text oder Fans haben sich inzwischen geändert. Bitte prüfe beides noch einmal und gib dann frei.",
      "The text or the fans have changed meanwhile. Please check both again and then release.",
    ],
    campaign_failed: [
      "Das hat nicht geklappt. Bitte lade die Seite neu und versuche es noch einmal.",
      "That did not work. Please reload the page and try again.",
    ],
  };
  return (Object.hasOwn(texts, notice) ? texts[notice] : undefined)?.[locale === "en" ? 1 : 0] ?? "";
}

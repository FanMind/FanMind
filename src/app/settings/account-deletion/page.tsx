import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
} from "@/lib/supabase/server";
import { getConnectedSocialChannels } from "@/app/channels/connectedSocialChannels";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import { st } from "@/lib/settingsCopy";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { AccountDeletionClient } from "./AccountDeletionClient";
import styles from "./account-deletion.module.css";

type AccountDeletionPageProps = {
  searchParams?: Promise<{ lang?: string | string[] }>;
};

export async function generateMetadata({ searchParams }: AccountDeletionPageProps): Promise<Metadata> {
  const { data } = await getSupabaseServerUser();
  const locale = await resolveWorkspaceLocale({ user: data.user, lang: (await searchParams)?.lang });
  return {
    title: st(locale, "FanMind-Konto löschen"),
    description: st(locale, "Authentifizierter Prozess zum vollständigen Löschen eines FanMind-Accounts und der zugehörigen Daten."),
  };
}

export const dynamic = "force-dynamic";

export default async function SettingsAccountDeletionPage({ searchParams }: AccountDeletionPageProps) {
  const { data } = await getSupabaseServerUser();
  if (!data.user) {
    redirect("/login?returnTo=%2Fsettings%2Faccount-deletion");
  }
  if (!data.user.email) {
    redirect("/settings/profile?profile_error=account_email_missing");
  }

  const locale = await resolveWorkspaceLocale({ user: data.user, lang: (await searchParams)?.lang });
  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  const workspace = workspaceResult.workspace;
  // Only a hint: the deletion itself never depends on this lookup.
  const connectedChannels = workspace
    ? await getConnectedSocialChannels(data.user, workspace, areDemoConnectionsDisabled(data.user, workspace)).catch(() => [])
    : [];

  return (
    <main className={styles.page}>
      <DocumentLanguage language={locale} />
      <AccountDeletionClient
        locale={locale}
        accountEmail={data.user.email}
        workspaceName={workspace?.name ?? null}
        threadsConnected={connectedChannels.includes("threads")}
      />
    </main>
  );
}

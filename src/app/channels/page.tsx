import { stagingFacebookIngressEnabled } from "@/lib/facebookStagingIngressPolicy.mjs";
import { stagingInstagramIngressEnabled } from "@/lib/instagramUnifiedPolicy.mjs";
import { redirect } from "next/navigation";
import { instagramReconnectNotice, type InstagramReconnectNotice } from "@/lib/instagramTokenRefreshPolicy.mjs";
import { getPreActivationRedirect } from "@/lib/preActivation";
import {
  checkMetaWebhookStorageHealth,
  getInstagramTokenExpiry,
  getSupabaseServerUser,
  getUserWorkspaceDashboard,
  getWorkspaceContacts,
  getWorkspaceMetaWebhookEvents,
  getWorkspaceSocialConnections,
  getWorkspaceTelegramMessages,
  signOutSupabaseServerSession,
  type ConversationMessageRow,
  type MetaWebhookEventRow,
  type SocialConnectionRow,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { getWorkspaceNavigationForUser } from "@/lib/workspaceNavigation";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { wt } from "@/lib/workspaceCopy";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import {
  getWorkspaceFollowupKpis,
  getWorkspaceKpiStatsFromContacts,
  type FollowupCompletionRate,
} from "@/lib/workspaceKpiStats";
import dashboardStyles from "../dashboard/dashboard.module.css";
import { knownChannelError } from "./channelNotices";
import { ChannelsGrid } from "./ChannelsGrid";
import { isSocialPilotEnabled } from "@/lib/socialProviderPolicy.mjs";
import { getConnectedSocialChannels } from "./connectedSocialChannels";
import { getTelegramWebhookStatus, type TelegramWebhookStatus } from "@/lib/telegramStatus";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import { isInstagramOAuthConfigured } from "@/lib/instagramIntegration";
import {
  getFacebookRuntimeConfigurationStatus,
  isTokenEncryptionConfigured,
} from "@/lib/facebookIntegration";
import { isWhatsAppEnabledForWorkspace } from "@/lib/whatsappCloudSendPolicy.mjs";
import {
  isInstagramCommentsOffered,
  isFacebookCommentsOffered,
  isFacebookDataAccessAllowed,
  isMetaChannelEnabledForWorkspace,
} from "@/lib/channelAvailability.mjs";
import type { WhatsAppConnection } from "./WhatsAppConnectionBox";

export { generateAccountMetadata as generateMetadata } from "../settings/accountMetadata";

type SafeFacebookConnection = Pick<
  SocialConnectionRow,
  "page_name" | "page_id" | "webhook_subscribed" | "last_event_at" | "scopes" | "last_comment_fetch_at" | "last_comment_fetch_count" | "last_comment_fetch_error" | "last_messenger_sync_at" | "last_messenger_sync_checked_count" | "last_messenger_sync_imported_inbound_count" | "last_messenger_sync_imported_outbound_count" | "last_messenger_sync_imported_media_count" | "last_messenger_sync_skipped_count" | "last_messenger_sync_error" | "last_messenger_sync_outbound_at"
> & { has_page_access_token: boolean };

type SafeInstagramConnection = {
  unified?: boolean;
  account_name: string | null;
  account_id: string | null;
  has_access_token: boolean;
  scopes: string[] | null;
  token_expires_at: string | null;
  reconnect_notice: InstagramReconnectNotice;
  webhook_subscribed: boolean;
  last_messenger_sync_at: string | null;
  last_messenger_sync_checked_count: number | null;
  last_messenger_sync_imported_inbound_count: number | null;
  last_messenger_sync_imported_outbound_count: number | null;
  last_messenger_sync_skipped_count: number | null;
  last_messenger_sync_error: string | null;
};

type FacebookLiveSetupStatus = {
  facebookAppIdConfigured: boolean;
  facebookAppSecretConfigured: boolean;
  redirectUriConfigured: boolean;
  webhookVerifyTokenConfigured: boolean;
  publicBaseUrlConfigured: boolean;
  metaBusinessIdConfigured: boolean;
  tokenEncryptionConfigured: boolean;
  oauthCallbackUrl: string | null;
  stagingIngressEnabled: boolean;
};

type ChannelsWorkspaceProps = {
  workspace: WorkspaceDashboardRow;
  userDisplayName: string;
  contactCount: number;
  openFollowupCount: number;
  followupCompletionRate: FollowupCompletionRate | null;
  facebookConnection: SafeFacebookConnection | null;
  facebookError?: string | null;
  instagramConnection: SafeInstagramConnection | null;
  instagramError?: string | null;
  instagramOAuthConfigured: boolean;
  metaChannelsEnabled: { facebook: boolean; instagram: boolean; facebookAccess?: boolean };
  instagramCommentsOffered: boolean;
  facebookCommentsOffered: boolean;
  metaWebhookEvents: MetaWebhookEventRow[];
  metaWebhookError?: string | null;
  metaWebhookStorageHealth: {
    serviceRoleConfigured: boolean;
    tableReadable: boolean;
    error: string | null;
  };
  facebookLiveSetupStatus: FacebookLiveSetupStatus;
  telegramMessages: ConversationMessageRow[];
  telegramMessagesError?: string | null;
  telegramSetupStatus: TelegramWebhookStatus;
  connectedSocialChannels: string[];
  threadsEnabled: boolean;
  telegramCheckRequested: boolean;
  demoConnectionsDisabled: boolean;
  locale: FanMindLanguage;
  userEmail: string | null | undefined;
  whatsappEnabled: boolean;
  whatsappConnection: WhatsAppConnection | null;
  whatsappError: string | null;
  whatsappDisconnected: boolean;
};

async function logout() {
  "use server";

  await signOutSupabaseServerSession();
  redirect("/");
}

function ChannelsWorkspace({
  workspace,
  userDisplayName,
  contactCount,
  openFollowupCount,
  followupCompletionRate,
  facebookConnection,
  facebookError,
  instagramConnection,
  instagramError,
  instagramOAuthConfigured,
  metaChannelsEnabled,
  instagramCommentsOffered,
  facebookCommentsOffered,
  metaWebhookEvents,
  metaWebhookError,
  metaWebhookStorageHealth,
  facebookLiveSetupStatus,
  telegramMessages,
  telegramMessagesError,
  telegramSetupStatus,
  connectedSocialChannels,
  threadsEnabled,
  telegramCheckRequested,
  demoConnectionsDisabled,
  locale,
  userEmail,
  whatsappEnabled,
  whatsappConnection,
  whatsappError,
  whatsappDisconnected,
}: ChannelsWorkspaceProps) {
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigationForUser(
      "channels",
      userEmail,
      locale,
      0,
      workspace.role,
    );
  const userLabel = userDisplayName || workspace.name || (locale === "en" ? "User" : "Nutzer");

  return (
    <WorkspaceShell
      workspaceName={workspace.name}
      userLabel={userLabel}
      planLabel={workspace.plan_id}
      planMeta={workspace.role}
      planStatus="Sync"
      mainNavigation={mainNavigation}
      settingsNavigation={settingsNavigation}
      savedViews={savedViews}
      header={{
        title: wt(locale, "Kanäle"),
        subtitle:
          wt(locale, "Verbinde Quellen für Nachrichten, Kommentare, Leads und Support-Anfragen."),
        searchPlaceholder: wt(locale, "Suche nach Plattform, Status oder Anschlussart ..."),
        // This target does not exist on the page, so the button would do nothing.
        ...(showUnfinished.plannedChannels
          ? {
              primaryActionLabel: wt(locale, "Sync vorbereiten"),
              primaryActionHref: "#channel-grid-title",
            }
          : {}),
      }}
      contactCount={contactCount}
      openFollowupCount={openFollowupCount}
      followupCompletionRate={followupCompletionRate}
      logoutAction={logout}
      locale={locale}
    >
      <ChannelsGrid
        facebookConnection={facebookConnection}
        facebookError={facebookError}
        instagramConnection={instagramConnection}
        instagramError={instagramError}
        instagramOAuthConfigured={instagramOAuthConfigured}
        metaChannelsEnabled={metaChannelsEnabled}
        instagramCommentsOffered={instagramCommentsOffered}
        facebookCommentsOffered={facebookCommentsOffered}
        metaWebhookEvents={metaWebhookEvents}
        metaWebhookError={metaWebhookError}
        metaWebhookStorageHealth={metaWebhookStorageHealth}
        facebookLiveSetupStatus={facebookLiveSetupStatus}
        telegramMessages={telegramMessages}
        telegramMessagesError={telegramMessagesError}
        telegramSetupStatus={telegramSetupStatus}
        connectedSocialChannels={connectedSocialChannels}
        threadsEnabled={threadsEnabled}
        telegramCheckRequested={telegramCheckRequested}
        demoConnectionsDisabled={demoConnectionsDisabled}
        locale={locale}
        whatsappEnabled={whatsappEnabled}
        whatsappConnection={whatsappConnection}
        whatsappError={whatsappError}
        whatsappDisconnected={whatsappDisconnected}
      />
    </WorkspaceShell>
  );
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

function singleSearchParam(
  value: string | string[] | undefined,
): string | null {
  if (typeof value === "string") return value;
  return Array.isArray(value) && typeof value[0] === "string"
    ? value[0]
    : null;
}

export default async function ChannelsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  const { data, error: userError } = await getSupabaseServerUser();

  if (!data.user) {
    redirect("/login");
  }

  const locale = await resolveWorkspaceLocale({ lang: params.lang, user: data.user });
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
  const socialConnectionsResult = workspace
    ? await getWorkspaceSocialConnections(workspace.id)
    : null;
  const metaWebhookEventsResult = workspace
    ? await getWorkspaceMetaWebhookEvents(workspace.id, 20)
    : null;
  const metaWebhookStorageHealthResult = workspace
    ? await checkMetaWebhookStorageHealth()
    : null;
  const telegramMessagesResult = workspace
    ? await getWorkspaceTelegramMessages(workspace.id, 5)
    : null;
  const followupKpis = workspace
    ? await getWorkspaceFollowupKpis(workspace.id)
    : null;
  const connectedSocialChannels = workspace
    ? await getConnectedSocialChannels(data.user, workspace, areDemoConnectionsDisabled(data.user, workspace))
    : [];
  const telegramSetupStatus = await getTelegramWebhookStatus();
  const telegramCheckRequested = params.check === "telegram";
  const facebookConnection =
    socialConnectionsResult?.connections.find(
      (connection) =>
        connection.platform === "facebook" && connection.status === "connected",
    ) ?? null;
  const instagramConnection =
    socialConnectionsResult?.connections.find(
      (connection) =>
        connection.platform === "instagram" && connection.status === "connected",
    ) ?? null;
  const instagramTokenExpiresAt = workspace && instagramConnection
    ? await getInstagramTokenExpiry(workspace.id, instagramConnection.id)
    : null;
  const requestTime = new Date().getTime();

  const whatsappConnection =
    socialConnectionsResult?.connections.find(
      (connection) =>
        connection.platform === "whatsapp" && connection.status === "connected",
    ) ?? null;

  return (
    <main className={dashboardStyles.page}>
      {(facebookConnection || instagramConnection) && ["failed", "deferred", "partial"].includes(singleSearchParam(params.meta_import) ?? "") ? (
        <p role="status">
          {locale === "en"
            ? "The first message import is not complete. Check the import status in your channel and continue with the manual sync if needed."
            : "Der erste Nachrichtenimport ist noch nicht vollständig. Prüfe den Importstatus im Kanal und setze den Abgleich bei Bedarf manuell fort."}
        </p>
      ) : null}
      {instagramConnection && singleSearchParam(params.instagram_webhook) === "failed" ? (
        <p role="status">
          {locale === "en"
            ? "Instagram is connected, but automatic receiving could not be switched on. Please connect Instagram again."
            : "Instagram ist verbunden, aber der automatische Empfang konnte nicht eingeschaltet werden. Bitte verbinde Instagram noch einmal."}
        </p>
      ) : null}
      {workspace ? (
        <ChannelsWorkspace
          workspace={workspace}
          userDisplayName={getUserDisplayName(
            data.user.user_metadata,
            workspace.name,
          )}
          contactCount={getWorkspaceKpiStatsFromContacts(contactsResult?.contacts ?? []).totalFans}
          openFollowupCount={followupKpis?.openFollowupCount ?? 0}
          followupCompletionRate={followupKpis?.followupCompletionRate ?? null}
          facebookConnection={facebookConnection ? {
            page_name: facebookConnection.page_name,
            page_id: facebookConnection.page_id,
            webhook_subscribed: facebookConnection.webhook_subscribed,
            last_event_at: facebookConnection.last_event_at,
            has_page_access_token: Boolean(facebookConnection.token_last_four),
            scopes: facebookConnection.scopes ?? [],
            last_comment_fetch_at: facebookConnection.last_comment_fetch_at,
            last_comment_fetch_count: facebookConnection.last_comment_fetch_count,
            last_comment_fetch_error: facebookConnection.last_comment_fetch_error,
            last_messenger_sync_at: facebookConnection.last_messenger_sync_at,
            last_messenger_sync_checked_count: facebookConnection.last_messenger_sync_checked_count,
            last_messenger_sync_imported_inbound_count: facebookConnection.last_messenger_sync_imported_inbound_count,
            last_messenger_sync_imported_outbound_count: facebookConnection.last_messenger_sync_imported_outbound_count,
            last_messenger_sync_imported_media_count: facebookConnection.last_messenger_sync_imported_media_count,
            last_messenger_sync_skipped_count: facebookConnection.last_messenger_sync_skipped_count,
            last_messenger_sync_error: facebookConnection.last_messenger_sync_error,
            last_messenger_sync_outbound_at: facebookConnection.last_messenger_sync_outbound_at,
          } : null}
          facebookError={knownChannelError("facebook", singleSearchParam(params.facebook_error))}
          instagramConnection={instagramConnection ? {
            unified: stagingInstagramIngressEnabled(process.env, data.user.id, workspace.id, instagramConnection.external_account_name),
            account_name: instagramConnection.external_account_name ?? instagramConnection.page_name,
            account_id: instagramConnection.external_account_id ?? instagramConnection.page_id,
            has_access_token: Boolean(instagramConnection.token_last_four),
            scopes: instagramConnection.scopes ?? [],
            token_expires_at: instagramTokenExpiresAt,
            reconnect_notice: instagramReconnectNotice(instagramTokenExpiresAt, requestTime),
            webhook_subscribed: instagramConnection.webhook_subscribed,
            last_messenger_sync_at: instagramConnection.last_messenger_sync_at,
            last_messenger_sync_checked_count: instagramConnection.last_messenger_sync_checked_count,
            last_messenger_sync_imported_inbound_count: instagramConnection.last_messenger_sync_imported_inbound_count,
            last_messenger_sync_imported_outbound_count: instagramConnection.last_messenger_sync_imported_outbound_count,
            last_messenger_sync_skipped_count: instagramConnection.last_messenger_sync_skipped_count,
            last_messenger_sync_error: instagramConnection.last_messenger_sync_error,
          } : null}
          instagramError={knownChannelError("instagram", singleSearchParam(params.instagram_error))}
          instagramOAuthConfigured={isInstagramOAuthConfigured() && isTokenEncryptionConfigured()}
          instagramCommentsOffered={isInstagramCommentsOffered(process.env)}
          facebookCommentsOffered={isFacebookCommentsOffered(process.env)}
          metaChannelsEnabled={{
            facebook: isMetaChannelEnabledForWorkspace(process.env, "facebook", workspace.id),
            // Fetching an existing connection; on test systems also while switched off.
            facebookAccess: isFacebookDataAccessAllowed(process.env, workspace.id),
            instagram: isMetaChannelEnabledForWorkspace(process.env, "instagram", workspace.id),
          }}
          metaWebhookEvents={metaWebhookEventsResult?.events ?? []}
          metaWebhookError={metaWebhookEventsResult?.error?.message ?? null}
          metaWebhookStorageHealth={{
            serviceRoleConfigured:
              metaWebhookStorageHealthResult?.serviceRoleConfigured ?? false,
            tableReadable: metaWebhookStorageHealthResult?.tableReadable ?? false,
            error: metaWebhookStorageHealthResult?.error?.message ?? null,
          }}
          facebookLiveSetupStatus={getFacebookLiveSetupStatus()}
          telegramMessages={telegramMessagesResult?.messages ?? []}
          telegramMessagesError={telegramMessagesResult?.error?.message ?? null}
          telegramSetupStatus={telegramSetupStatus}
          connectedSocialChannels={connectedSocialChannels}
          threadsEnabled={isSocialPilotEnabled("threads", workspace.id) || connectedSocialChannels.includes("threads")}
          telegramCheckRequested={telegramCheckRequested}
          demoConnectionsDisabled={areDemoConnectionsDisabled(data.user, workspace)}
          locale={locale}
          userEmail={data.user.email}
          whatsappEnabled={isWhatsAppEnabledForWorkspace(process.env, workspace.id)}
          whatsappConnection={whatsappConnection ? {
            display_name: whatsappConnection.page_name,
            has_access_token: Boolean(whatsappConnection.token_last_four),
          } : null}
          whatsappError={singleSearchParam(params.whatsapp_error)}
          whatsappDisconnected={singleSearchParam(params.disconnected) === "whatsapp"}
        />
      ) : (
        <section
          className={dashboardStyles.fallbackCard}
          aria-label={wt(locale, "FanMind Kanäle")}
        >
          <div>
            <p className={dashboardStyles.eyebrow}>{wt(locale, "FanMind Kanäle")}</p>
            <h1>{wt(locale, "Workspace-Status")}</h1>
            <p>{wt(locale, "Du bist angemeldet, aber zu deinem Konto gibt es noch keinen Workspace.")}</p>
          </div>
          {userError ? (
            <p className={dashboardStyles.error}>
              <strong>{wt(locale, "Deine Anmeldung konnte nicht geprüft werden. Bitte melde dich erneut an.")}</strong>
              <span>{userError.message}</span>
            </p>
          ) : null}
          {workspaceResult.error ? (
            <p className={dashboardStyles.error}>
              <strong>{wt(locale, "Workspace-Daten konnten nicht geladen werden.")}</strong>
              <span>{workspaceResult.error.message}</span>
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

function getFacebookLiveSetupStatus(): FacebookLiveSetupStatus {
  const status = getFacebookRuntimeConfigurationStatus();

  return {
    facebookAppIdConfigured: status.appIdConfigured,
    facebookAppSecretConfigured: status.appSecretConfigured,
    redirectUriConfigured: status.redirectUriConfigured,
    webhookVerifyTokenConfigured: status.webhookVerifyTokenConfigured,
    publicBaseUrlConfigured: status.publicBaseUrlConfigured,
    metaBusinessIdConfigured: status.metaBusinessIdConfigured,
    tokenEncryptionConfigured: status.tokenEncryptionConfigured,
    oauthCallbackUrl: status.oauthCallbackUrl,
    stagingIngressEnabled: stagingFacebookIngressEnabled(process.env),
  };
}



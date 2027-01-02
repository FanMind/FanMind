import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getPreActivationRedirect } from "@/lib/preActivation";
import {
  getContactConversationChannels,
  getContactDeletionPlan,
  CONTACT_MESSAGE_LIMIT,
  getContactConversationMessages,
  getContactFollowups,
  getContactMemories,
  getContactReplyTarget,
  getRecentContactConversationMessages,
  getContactWhatsAppPhone,
  getFacebookPageTokenEncrypted,
  getFanAnalysisReport,
  getOpenFollowupCount,
  getWorkspaceContact,
  getWorkspaceContacts,
  getWorkspaceSocialConnections,
  getWorkspaceConversations,
  getWorkspaceOpenFollowups,
  getWorkspaceAnalysisCapabilityStatus,
  markContactInboundMessagesSeen,
  signOutSupabaseServerSession,
  type ContactReplyTargetRow,
  type ContactRow,
  type ConversationMessageRow,
  type ConversationRow,
  type FanAnalysisReportRow,
  type FollowupRow,
  type MemoryRow,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import {
  requireAuthorizedWorkspaceMember,
  requireContactInActiveAuthorizedWorkspace,
  WorkspaceAuthorizationError,
} from "@/lib/workspaceAuthorization";
import { evaluateWorkspaceProcessingEntitlement } from "@/lib/workspaceProcessingPolicy.mjs";
import { isOpenFollowupStatus } from "@/lib/followupStatus";
import {
  allowsManualMessages,
  isErrorNoticeCode,
  MANUAL_MESSAGE_MAX_LENGTH,
  manualSaveNotice,
} from "@/lib/manualEntry.mjs";
import { getPlatformLogoLabel, PlatformLogo } from "@/components/PlatformLogo";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  getWorkspaceNavigationForUser,
  localizedWorkspaceHref,
} from "@/lib/workspaceNavigation";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { wt, wtSourceLabel } from "@/lib/workspaceCopy";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { getWorkspaceKpiStatsFromContacts } from "@/lib/workspaceKpiStats";
import { getFanGroupKey, indexContacts } from "@/lib/fanIdentity";
import type { ContactDeletionPlan } from "@/lib/contactDeletionScope.mjs";
import dashboardStyles from "../../dashboard/dashboard.module.css";
import { formatPlatformLabel } from "@/lib/contactPlatform";
import { getChannelSourceLabel } from "@/lib/channelSources";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import { instagramRateLimiter } from "@/lib/instagramRateLimitPolicy.mjs";
import { formatMetaThrottleNotice } from "@/lib/metaProviderErrorPolicy.mjs";
import { isPlatformAdminEmail } from "@/lib/admin";
import styles from "./fan-detail.module.css";
import {
  buildReplyTargetAction,
  getMessageSourceContext,
  type MessageSourceContext,
  type ReplyTargetAction,
} from "@/lib/sourceContext";
import { AiReplySuggestions, type ReplyMode } from "./AiReplySuggestions";
import { NewestMessageStart } from "./NewestMessageStart";
import { FanContextPanel } from "./FanContextPanel";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { ManualSaveForm } from "./ManualSaveForm";
import { WhatsAppReplyBox } from "./WhatsAppReplyBox";
import { MetaReplyBox } from "./MetaReplyBox";
import {
  evaluateMetaReplyWindow,
  selectMetaReplyBoxes,
} from "@/lib/metaReplyPolicy.mjs";
import {
  isFacebookDataAccessAllowed,
  isMetaChannelEnabledForWorkspace,
} from "@/lib/channelAvailability.mjs";
import { commentPostIds, loadFacebookPostTexts } from "@/lib/facebookPostTextPolicy.mjs";
import { decryptToken } from "@/lib/facebookIntegration";
import { WhatsAppPhoneBox } from "./WhatsAppPhoneBox";
import { phoneFromWhatsAppContact } from "@/lib/whatsappContactPhonePolicy.mjs";
import {
  evaluateWhatsAppReplyWindow,
  isWhatsAppEnabledForWorkspace,
} from "@/lib/whatsappCloudSendPolicy.mjs";
import { TopFanToggleForm } from "../TopFanToggleForm";
import {
  saveFacebookReplyTarget,
  saveManualFanMessage,
  syncFacebookChatForContact,
  syncInstagramChatForContact,
} from "../actions";
import {
  diagnoseFacebookDirectLinkSource,
  type FacebookDirectLinkSourceDiagnosis,
} from "@/app/channels/facebookWebhookActions";

export { generateAccountMetadata as generateMetadata } from "../../settings/accountMetadata";

type FanDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{
    notice?: string | string[];
    inbound?: string | string[];
    outbound?: string | string[];
    unverified?: string | string[];
    seen_message?: string | string[];
    channel?: string | string[];
    source?: string | string[];
    lang?: string | string[];
    whatsapp_phone?: string | string[];
  }>;
};

type FanDetailWorkspaceProps = {
  whatsappReply?: import("react").ReactNode;
  facebookPostTexts?: Record<string, string>;
  workspace: WorkspaceDashboardRow;
  userDisplayName: string;
  contact: ContactRow | null;
  contactCount: number;
  contactError?: string;
  memories: MemoryRow[];
  memoriesError?: string;
  followups: FollowupRow[];
  messages: ConversationMessageRow[];
  messagesError?: string;
  lastContact: { at: string | null; failed: boolean };
  conversation: ConversationRow | null;
  conversationsError?: string;
  openFollowupCount: number;
  dueFollowupCount: number;
  notice?: string;
  instagramPausedUntil?: number | null;
  syncCounts?: SyncCounts;
  fanAnalysisReport: FanAnalysisReportRow | null;
  fanAnalysisReportError?: string;
  fanAnalysisGenerationEnabled: boolean;
  fanAnalysisGenerationError?: string;
  deletionPlan: ContactDeletionPlan | null;
  unverifiedIds: string;
  activeChannel: ConversationChannelKey;
  activeSource: string;
  facebookMessengerLastSyncedAt?: string | null;
  instagramMessengerLastSyncedAt?: string | null;
  instagramAvailable: boolean;
  facebookAvailable: boolean;
  facebookReplyTarget: ContactReplyTargetRow | null;
  facebookReplyTargetError?: string;
  facebookDirectLinkDiagnosis: FacebookDirectLinkSourceDiagnosis | null;
  allContacts: ContactRow[];
  demoConnectionsDisabled: boolean;
  manualMessagesAllowed: boolean;
  locale: FanMindLanguage;
  userEmail: string | null | undefined;
};

type SyncCounts = { inbound: string; outbound: string };

type ConversationChannelKey =
  | "all"
  | "instagram"
  | "whatsapp"
  | "facebook"
  | "tiktok"
  | "telegram"
  | "email"
  | "webform"
  | "notes";

type ConversationChannelTab = {
  key: ConversationChannelKey;
  label: string;
};

const conversationChannelTabs: ConversationChannelTab[] = [
  { key: "all", label: "Alle" },
  { key: "instagram", label: "Instagram" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "facebook", label: "Facebook" },
  { key: "tiktok", label: "TikTok" },
  { key: "telegram", label: "Telegram" },
  { key: "email", label: "E-Mail" },
  { key: "webform", label: "Webformular" },
  { key: "notes", label: "Notizen" },
];

const channelSourceTypes: Record<
  Exclude<ConversationChannelKey, "all">,
  string[]
> = {
  instagram: ["instagram_messages", "instagram_comments"],
  whatsapp: ["whatsapp_messages"],
  facebook: ["facebook_messages", "facebook_comments"],
  tiktok: ["tiktok_messages", "tiktok_comments"],
  telegram: ["telegram_messages", "telegram", "telegram_dm"],
  email: ["email", "e_mail", "manual_email"],
  webform: ["webform", "webformular"],
  notes: ["note", "notes", "manual_note", "internal_note"],
};

async function logout() {
  "use server";

  await signOutSupabaseServerSession();
  redirect("/");
}

function FanDetailWorkspace({
  workspace,
  userDisplayName,
  contact,
  contactCount,
  contactError,
  memories,
  memoriesError,
  followups,
  messages,
  messagesError,
  lastContact,
  conversation,
  conversationsError,
  openFollowupCount,
  dueFollowupCount,
  notice,
  instagramPausedUntil,
  instagramAvailable,
  facebookAvailable,
  syncCounts,
  fanAnalysisReport,
  fanAnalysisReportError,
  fanAnalysisGenerationEnabled,
  fanAnalysisGenerationError,
  deletionPlan,
  unverifiedIds,
  activeChannel,
  activeSource,
  facebookMessengerLastSyncedAt,
  instagramMessengerLastSyncedAt,
  facebookReplyTarget,
  facebookReplyTargetError,
  facebookDirectLinkDiagnosis,
  allContacts,
  demoConnectionsDisabled,
  manualMessagesAllowed,
  locale,
  userEmail,
  whatsappReply,
  facebookPostTexts,
}: FanDetailWorkspaceProps) {
  const memberReadOnly = workspace.role.trim().toLowerCase() !== "owner";
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigationForUser(
      "fans",
      userEmail,
      locale,
      dueFollowupCount,
      workspace.role,
    );
  const userLabel =
    userDisplayName || workspace.name || (locale === "en" ? "User" : "Nutzer");
  const title = contact?.display_name ?? wt(locale, "Fan-Detail");
  const noticeText =
    notice === "instagram_sync_failed" && !instagramAvailable
      ? instagramUnavailableText(locale)
      : notice === "instagram_sync_failed" && instagramPausedUntil
      ? formatMetaThrottleNotice(instagramPausedUntil, locale, "Europe/Vienna")
      : notice
        ? formatNotice(notice, locale, syncCounts)
        : "";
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
        title,
        subtitle: wt(locale, "Kontaktdetails aus dem Workspace"),
        searchPlaceholder: wt(locale, "Fans und Nachrichten suchen ..."),
      }}
      contactCount={contactCount}
      openFollowupCount={openFollowupCount}
      showStats={false}
      logoutAction={logout}
      locale={locale}
    >
      <div className={styles.detailStack}>
        <Link className={styles.backLink} href="/fans#fans-list">
          {wt(locale, "← Zurück zur Fanliste")}
        </Link>

        {notice && noticeText ? (
          <p
            className={
              isErrorNotice(notice) ? dashboardStyles.error : styles.safeNotice
            }
          >
            <strong>{noticeText}</strong>
          </p>
        ) : null}
        {memberReadOnly ? (
          <p className={styles.safeNotice} role="status">
            <strong>{wt(locale, "Teamzugang im Nur-Lese-Modus.")}</strong>{" "}
            {wt(
              locale,
              "Kontakt- und Nachrichtenkontext bleiben sichtbar; CRM-, KI- und Kanalaktionen sind dem Workspace-Inhaber vorbehalten.",
            )}
          </p>
        ) : null}

        {contactError ? (
          <p className={dashboardStyles.error}>
            <strong>{wt(locale, "Kontakt konnte nicht geladen werden.")}</strong>
            {locale === "en" ? null : <span>{contactError}</span>}
          </p>
        ) : null}

        {contact ? (
          <FanDetailContent
            workspaceName={workspace.name}
            contact={contact}
            followups={followups}
            memories={memories}
            memoriesError={memoriesError}
            messages={messages}
            messagesError={messagesError}
            lastContact={lastContact}
            conversation={conversation}
            conversationsError={conversationsError}
            fanAnalysisReport={fanAnalysisReport}
            fanAnalysisReportError={fanAnalysisReportError}
            fanAnalysisGenerationEnabled={fanAnalysisGenerationEnabled}
            fanAnalysisGenerationError={fanAnalysisGenerationError}
            deletionPlan={deletionPlan}
            unverifiedIds={unverifiedIds}
            activeChannel={activeChannel}
            activeSource={activeSource}
            facebookMessengerLastSyncedAt={facebookMessengerLastSyncedAt}
            instagramMessengerLastSyncedAt={instagramMessengerLastSyncedAt}
            instagramAvailable={instagramAvailable}
            facebookAvailable={facebookAvailable}
            facebookReplyTarget={facebookReplyTarget}
            facebookReplyTargetError={facebookReplyTargetError}
            facebookDirectLinkDiagnosis={facebookDirectLinkDiagnosis}
            allContacts={allContacts}
            demoConnectionsDisabled={demoConnectionsDisabled}
            manualMessagesAllowed={manualMessagesAllowed}
            locale={locale}
            readOnly={memberReadOnly}
            whatsappReply={whatsappReply}
            facebookPostTexts={facebookPostTexts}
          />
        ) : (
          <FanNotFound locale={locale} />
        )}
      </div>
    </WorkspaceShell>
  );
}

function FanDetailContent({
  workspaceName,
  contact,
  memories,
  memoriesError,
  followups,
  messages,
  messagesError,
  lastContact,
  conversation,
  conversationsError,
  fanAnalysisReport,
  fanAnalysisReportError,
  fanAnalysisGenerationEnabled,
  fanAnalysisGenerationError,
  deletionPlan,
  unverifiedIds,
  activeChannel,
  activeSource,
  facebookMessengerLastSyncedAt,
  instagramMessengerLastSyncedAt,
  instagramAvailable,
  facebookAvailable,
  facebookReplyTarget,
  facebookReplyTargetError,
  facebookDirectLinkDiagnosis,
  allContacts,
  demoConnectionsDisabled,
  manualMessagesAllowed,
  locale,
  readOnly,
  whatsappReply,
  facebookPostTexts,
}: {
  whatsappReply?: import("react").ReactNode;
  facebookPostTexts?: Record<string, string>;
  workspaceName: string;
  contact: ContactRow;
  memories: MemoryRow[];
  memoriesError?: string;
  followups: FollowupRow[];
  messages: ConversationMessageRow[];
  messagesError?: string;
  lastContact: { at: string | null; failed: boolean };
  conversation: ConversationRow | null;
  conversationsError?: string;
  fanAnalysisReport: FanAnalysisReportRow | null;
  fanAnalysisReportError?: string;
  fanAnalysisGenerationEnabled: boolean;
  fanAnalysisGenerationError?: string;
  deletionPlan: ContactDeletionPlan | null;
  unverifiedIds: string;
  activeChannel: ConversationChannelKey;
  activeSource: string;
  facebookMessengerLastSyncedAt?: string | null;
  instagramMessengerLastSyncedAt?: string | null;
  instagramAvailable: boolean;
  facebookAvailable: boolean;
  facebookReplyTarget: ContactReplyTargetRow | null;
  facebookReplyTargetError?: string;
  facebookDirectLinkDiagnosis: FacebookDirectLinkSourceDiagnosis | null;
  allContacts: ContactRow[];
  demoConnectionsDisabled: boolean;
  manualMessagesAllowed: boolean;
  locale: FanMindLanguage;
  readOnly: boolean;
}) {
  const primaryChannel = formatSource(contact.source_platform, locale);
  const activeFanContacts = getActiveRelatedFanContacts(contact, allContacts);
  const availableChannels = getAvailableConversationChannels(
    messages,
    activeFanContacts,
  );
  const effectiveChannel = availableChannels.includes(activeChannel)
    ? activeChannel
    : "all";
  const channelMessages = filterMessagesByChannel(messages, effectiveChannel);
  const availableSources = getAvailableSourceFilterKeys(channelMessages);
  const effectiveSource = activeSource && activeSource !== "all"
    ? activeSource
    : availableSources.includes("general_chat")
      ? "general_chat"
      : channelMessages.length
        ? getMessageSourceContext(channelMessages[channelMessages.length - 1]).contextKey
        : "all";
  const channelTabs = buildConversationChannelTabs(
    messages,
    contact.id,
    effectiveChannel,
    effectiveSource,
    availableChannels,
    locale,
  );
  const sourceFilters = buildSourceFilters(
    messages,
    contact.id,
    effectiveChannel,
    effectiveSource,
    locale,
  );
  const filteredMessages = filterMessagesBySource(
    channelMessages,
    effectiveSource,
  );
  const otherSourcesHint = buildOtherSourcesHint(
    channelMessages,
    effectiveSource,
    sourceFilters,
    locale,
  );
  const originalChannelAction = getOriginalChannelAction(
    conversation,
    filteredMessages,
    contact,
    facebookReplyTarget,
  );
  // A stale or unavailable explicit posting must never open another source.
  if (effectiveSource !== "all" && filteredMessages.length === 0) {
    originalChannelAction.href = null;
    originalChannelAction.quality = "unavailable";
    originalChannelAction.label = wt(
      locale,
      "Originalkanal-Link noch nicht verfügbar",
    );
  }
  const timeline = filteredMessages.length
    ? buildMessageTimeline(
        filteredMessages,
        contact,
        facebookReplyTarget,
        workspaceName,
        locale,
      )
    : [];
  const openFollowups = followups.filter((followup) =>
    isOpenFollowupStatus(followup.status),
  );
  const showFacebookHelpers = shouldShowFacebookHelpers(
    effectiveChannel,
    filteredMessages,
  );
  const showInstagramHelpers = shouldShowInstagramHelpers(
    effectiveChannel,
    filteredMessages,
  );

  return (
    <>
      <section className={styles.contactHeader} aria-label={wt(locale, "Fan-Arbeitsbereich")}>
        <div className={styles.contactHeaderTop}>
          <div className={styles.contactName}>
            <p className={dashboardStyles.eyebrow}>
              {wt(locale, "Fan-Aktionen")}
            </p>
            <h2>
              {contact.display_name || contact.handle || wt(locale, "Unbenannter Fan")}
            </h2>
            {contact.is_top_fan ? (
              <span className={styles.topFanBadge}>
                {wt(locale, "Top-Fan")}
              </span>
            ) : null}
          </div>
          {demoConnectionsDisabled ? (
            <span className={styles.demoModeBadge}>
              <strong>{wt(locale, "Demo-Modus")}</strong>
              <small>{wt(locale, "Externe Verbindungen deaktiviert")}</small>
            </span>
          ) : null}
          {readOnly ? null : (
            <div className={styles.headerActions}>
              <TopFanToggleForm
                contactId={contact.id}
                isTopFan={contact.is_top_fan}
                locale={locale}
                returnTo={localizedWorkspaceHref(`/fans/${contact.id}`, locale)}
              />
              {isArchivedContact(contact) ? null : (
                <Link
                  className={dashboardStyles.secondaryButton}
                  href={localizedWorkspaceHref(
                    `/fans?edit=${contact.id}#fans-list`,
                    locale,
                  )}
                >
                  {wt(locale, "Fan bearbeiten")}
                </Link>
              )}
            </div>
          )}
        </div>
        <dl className={styles.headerMetrics}>
          <div className={styles.metric}>
            <dt>{wt(locale, "Inhaber")}</dt>
            <dd>
              <strong>
                {workspaceName ||
                  (locale === "en" ? "Workspace team" : "Workspace-Team")}
              </strong>
            </dd>
          </div>
          <div className={styles.metric}>
            <dt>{wt(locale, "Letzter Kontakt")}</dt>
            <dd>
              <strong>
                {lastContact.at
                  ? formatDate(lastContact.at, locale)
                  : lastContact.failed
                    ? "—"
                    : wt(locale, "Noch keine Nachricht")}
              </strong>
            </dd>
          </div>
          <div className={styles.metric}>
            <dt>{wt(locale, "Kontakt seit")}</dt>
            <dd>
              <strong>{formatDate(contact.created_at, locale)}</strong>
            </dd>
          </div>
          <div className={styles.metric}>
            <dt>{wt(locale, "Primärkanal")}</dt>
            <dd>
              <strong>{primaryChannel}</strong>
            </dd>
          </div>
          <div className={styles.metric}>
            <dt>{wt(locale, "Offene Follow-ups")}</dt>
            <dd>
              <strong>{openFollowups.length}</strong>
            </dd>
          </div>
        </dl>
      </section>

      <section
        className={styles.workbenchGrid}
        aria-label={wt(locale, "Gesprächsansicht")}
      >
        <main
          className={styles.conversation}
          aria-label={wt(locale, "Kanalübergreifender Nachrichtenverlauf")}
        >
          <article className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <p className={dashboardStyles.eyebrow}>
                  {wt(locale, "Nachrichtenverlauf")}
                </p>
                <h3>{effectiveSource === "general_chat"
                  ? (locale === "en" ? "Private chat" : "Privater Chat")
                  : effectiveSource !== "all"
                    ? (locale === "en" ? "Conversation for this source" : "Verlauf zu diesem Beitrag")
                    : wt(locale, "Kanalübergreifender Nachrichtenverlauf")}</h3>
              </div>
            </div>
            <nav
              className={styles.channelTabs}
              aria-label={wt(locale, "Verlauf nach Kanal filtern")}
            >
              {channelTabs.map((tab) => (
                <Link
                  aria-current={tab.active ? "page" : undefined}
                  className={
                    tab.active ? styles.channelTabActive : styles.channelTab
                  }
                  href={tab.href}
                  key={tab.key}
                >
                  <PlatformLogo
                    className={styles.channelIcon}
                    label={wt(locale, getPlatformLogoLabel(tab.key))}
                    platform={tab.key}
                    size="sm"
                  />
                  <span>{tab.label}</span>
                  {tab.hasUnread ? (
                    <span
                      aria-label={wt(locale, "Ungesehene eingehende Nachrichten")}
                      className={styles.unreadDot}
                    />
                  ) : null}
                </Link>
              ))}
            </nav>
            <nav
              className={styles.sourceTabs}
              aria-label={wt(locale, "Verlauf nach Ursprung filtern")}
            >
              {sourceFilters.map((filter) => (
                <Link
                  aria-current={filter.active ? "page" : undefined}
                  className={
                    filter.active ? styles.sourceTabActive : styles.sourceTab
                  }
                  href={filter.href}
                  key={filter.key}
                  aria-label={filter.accessibleLabel}
                >
                  {filter.label}
                  <span aria-hidden="true" className={styles.sourceCount}>
                    {filter.count}
                  </span>
                </Link>
              ))}
            </nav>
            {otherSourcesHint ? (
              <p className={styles.sourceHint}>
                {otherSourcesHint.before}
                <Link href={otherSourcesHint.href}>{otherSourcesHint.label}</Link>
                {otherSourcesHint.after}
              </p>
            ) : null}
            {conversationsError ? (
              <p className={dashboardStyles.error}>
                <strong>{wt(locale, "Conversation-Daten konnten gerade nicht geladen werden.")}</strong>
                {locale === "en" ? null : <span>{conversationsError}</span>}
              </p>
            ) : null}
            {messagesError ? (
              <p className={dashboardStyles.error}>
                <strong>{wt(locale, "Nachrichten konnten nicht geladen werden.")}</strong>
                {locale === "en" ? null : <span>{messagesError}</span>}
              </p>
            ) : null}
            {messages.length >= CONTACT_MESSAGE_LIMIT ? (
              <p className={styles.sourceHint}>{wt(locale, "Das ist ein sehr langes Gespräch. Hier stehen die neuesten 1000 Nachrichten, ältere werden nicht angezeigt.")}</p>
            ) : null}
            {demoConnectionsDisabled ? (
              <p className={styles.demoCompactNotice}>{wt(locale, "Demo-Modus: Externe Kanalzugriffe sind deaktiviert. KI-Vorschläge und interne Bearbeitung können getestet werden.")}</p>
            ) : null}
            {readOnly || !manualMessagesAllowed ? null : (
              <ManualMessageForm contactId={contact.id} locale={locale} />
            )}
            {/* Opens at the newest message without a script, see .timelineScroll. */}
            <div
              aria-label={wt(locale, "Nachrichtenverlauf")}
              className={styles.timelineScroll}
              role="region"
              tabIndex={0}
            >
              <div className={styles.timeline}>
                {timeline.length ? (
                  timeline.map((item) => (
                    <article
                      className={`${styles.message} ${item.directionKind === "inbound" ? styles.messageFan : styles.messageTeam}`}
                      key={item.id}
                    >
                      <time
                        className={styles.messageTime}
                        dateTime={item.createdAt ?? undefined}
                      >
                        {item.time}
                      </time>
                      <div className={styles.messageAvatar} aria-hidden="true">
                        {item.avatar}
                      </div>
                      <div className={styles.messageBubble}>
                        <div className={styles.messageMeta}>
                          <span>
                            {item.direction} · {item.type}
                          </span>
                          <span className={styles.channelBadge}>
                            <PlatformLogo
                              label={wt(locale, getPlatformLogoLabel(item.sourcePlatform))}
                              platform={item.sourcePlatform}
                              size="sm"
                            />
                            {item.channel}
                          </span>
                          <span className={styles.sourceBadge}>
                            {wtSourceLabel(locale, item.sourceContext.contextLabel)}
                          </span>
                        </div>
                        {item.postId && facebookPostTexts?.[item.postId] ? (
                          <blockquote className={styles.postText}>
                            <strong>{locale === "en" ? "Post" : "Beitrag"}</strong>
                            <span>{facebookPostTexts[item.postId]}</span>
                          </blockquote>
                        ) : null}
                        <p>{item.text}</p>
                        <AttachmentPreview
                          attachments={item.attachments}
                          locale={locale}
                        />
                        {readOnly || demoConnectionsDisabled ? null : (
                          <OriginalChatAction
                            action={item.replyAction}
                            compact
                            locale={locale}
                            demoConnectionsDisabled={demoConnectionsDisabled}
                          />
                        )}
                      </div>
                    </article>
                  ))
                ) : (
                  <EmptyState
                    title={getTimelineEmptyTitle(effectiveChannel, locale)}
                    body={getTimelineEmptyBody(effectiveChannel, locale)}
                  />
                )}
              </div>
            </div>
            <NewestMessageStart key={`${effectiveChannel}:${effectiveSource}`} />
          </article>
          {readOnly ? null : (
            <AiReplySuggestions
            key={`${contact.id}:${effectiveChannel}:${effectiveSource}`}
            contact={{
              contactId: contact.id,
              displayName: contact.display_name,
              handle: contact.handle,
              sourcePlatform: contact.source_platform,
              latestInboundMessage: getLatestInboundMessage(filteredMessages),
              conversationId: [...filteredMessages].reverse().find(message => message.direction === "inbound")?.conversation_id ?? undefined,
              language: contact.language,
              status: contact.status,
              tags: contact.tags,
              summary: contact.summary,
            }}
            modes={defaultReplyModes}
            originalChannelAction={{
              href: originalChannelAction.href,
              label: getOriginalChannelButtonLabel(
                originalChannelAction,
                filteredMessages,
                contact,
                locale,
              ),
            }}
            demoConnectionsDisabled={demoConnectionsDisabled}
            telegramSendEnabled={
              showUnfinished.telegramSend &&
              process.env.FANMIND_ENABLE_TELEGRAM_SEND === "true"
            }
            locale={locale}
            />
          )}
          {readOnly ? null : whatsappReply}
          {!readOnly &&
          !demoConnectionsDisabled &&
          (showFacebookHelpers || showInstagramHelpers) ? (
            <div className={styles.card}>
              {showFacebookHelpers ? (
                <div className={styles.syncBox}>
                  <p className={styles.syncHint}>
                    {wt(locale, "Facebook-Chat zuletzt synchronisiert:")}{" "}
                    <strong>
                      {facebookMessengerLastSyncedAt
                        ? formatDate(facebookMessengerLastSyncedAt, locale)
                        : wt(locale, "noch nicht")}
                    </strong>{" "}
                    {wt(
                      locale,
                      "· Erstabgleich bis zu 150, danach nur neue Nachrichten.",
                    )}
                  </p>
                  {demoConnectionsDisabled ? (
                    <button
                      className={dashboardStyles.secondaryButton}
                      type="button"
                      disabled
                    >{wt(locale, "Demo-Modus: Facebook-Chat aktualisieren blockiert")}</button>
                  ) : !facebookAvailable ? (
                    <p className={styles.syncHint}>{wt(locale, "Facebook ist derzeit nicht verfügbar")}</p>
                  ) : (
                    <form
                      action={syncFacebookChatForContact.bind(null, contact.id)}
                    >
                      <button
                        className={dashboardStyles.secondaryButton}
                        type="submit"
                      >{wt(locale, "Facebook-Chat aktualisieren")}</button>
                    </form>
                  )}
                </div>
              ) : null}
              {showInstagramHelpers ? (
                <div className={styles.syncBox}>
                  <p className={styles.syncHint}>
                    {wt(locale, "Instagram-Chat zuletzt synchronisiert:")}{" "}
                    <strong>
                      {instagramMessengerLastSyncedAt
                        ? formatDate(instagramMessengerLastSyncedAt, locale)
                        : wt(locale, "noch nicht")}
                    </strong>{" "}
                    {wt(
                      locale,
                      "· Erstabgleich bis zu 150, danach nur neue Nachrichten.",
                    )}
                  </p>
                  {instagramAvailable ? (
                    <form
                      action={syncInstagramChatForContact.bind(null, contact.id)}
                    >
                      <button
                        className={dashboardStyles.secondaryButton}
                        type="submit"
                      >{wt(locale, "Instagram-Chat aktualisieren")}</button>
                    </form>
                  ) : (
                    <p className={styles.syncHint}>{instagramUnavailableText(locale)}</p>
                  )}
                </div>
              ) : null}
              {showFacebookHelpers ? (
                <FacebookReplyTargetCard
                  contact={contact}
                  target={facebookReplyTarget}
                  error={facebookReplyTargetError}
                  directAction={originalChannelAction}
                  diagnosis={facebookDirectLinkDiagnosis}
                  demoConnectionsDisabled={demoConnectionsDisabled}
                  locale={locale}
                />
              ) : null}
            </div>
          ) : null}
        </main>

        <aside
          className={styles.copilot}
          aria-label={locale === "en" ? "Fan context" : "Fan-Kontext"}
        >
          <FanContextPanel
            key={contact.id}
            contact={contact}
            memories={memories}
            memoriesError={memoriesError}
            followups={followups}
            report={fanAnalysisReport}
            reportError={fanAnalysisReportError}
            hasNewMessages={hasMessagesAfterReport(messages, fanAnalysisReport)}
            storedMessageCount={messages.length}
            locale={locale}
            readOnly={readOnly}
            analysisGenerationEnabled={fanAnalysisGenerationEnabled}
            analysisGenerationError={fanAnalysisGenerationError}
            deletionPlan={deletionPlan}
            unverifiedIds={unverifiedIds}
          />
        </aside>
      </section>
    </>
  );
}

function ManualMessageForm({
  contactId,
  locale,
}: {
  contactId: string;
  locale: FanMindLanguage;
}) {
  return (
    <div style={{ marginTop: 10 }}>
      <ManualSaveForm
        contactId={contactId}
        footnote={
          locale === "en"
            ? "No automatic sending."
            : "Keine automatische Sendefunktion."
        }
        label={
          <>
            <span aria-hidden="true">+ </span>
            {locale === "en" ? "Add message" : "Nachricht eintragen"}
          </>
        }
        locale={locale}
        save={saveManualFanMessage}
        submitLabel={locale === "en" ? "Save message" : "Nachricht speichern"}
      >
        <p className={styles.demoCompactNotice} id="manual-message-hint">
          {locale === "en"
            ? "Enter made-up data only. No real names or messages."
            : "Nur erfundene Daten eintragen. Keine echten Namen oder Nachrichten."}
        </p>
        <label>
          <span>{locale === "en" ? "Message" : "Nachricht"}</span>
          <textarea
            aria-describedby="manual-message-hint"
            maxLength={MANUAL_MESSAGE_MAX_LENGTH}
            name="content"
            required
          />
        </label>
      </ManualSaveForm>
    </div>
  );
}

function countDueOrOverdueOpenFollowups(followups: FollowupRow[]): number {
  const today = new Date().toISOString().slice(0, 10);

  return followups.filter(
    (followup) =>
      followup.status === "open" &&
      followup.due_date !== null &&
      followup.due_date <= today,
  ).length;
}

function shouldShowFacebookHelpers(
  activeChannel: ConversationChannelKey,
  visibleMessages: ConversationMessageRow[],
): boolean {
  return (
    activeChannel !== "telegram" &&
    (activeChannel === "all" || activeChannel === "facebook") &&
    hasFacebookMessages(visibleMessages)
  );
}

function shouldShowInstagramHelpers(
  activeChannel: ConversationChannelKey,
  visibleMessages: ConversationMessageRow[],
): boolean {
  return (
    activeChannel !== "telegram" &&
    (activeChannel === "all" || activeChannel === "instagram") &&
    visibleMessages.some((message) =>
      isMessageInChannel(message, "instagram"),
    )
  );
}

function getTimelineEmptyTitle(
  activeChannel: ConversationChannelKey,
  locale: FanMindLanguage,
): string {
  if (activeChannel === "all")
    return wt(locale, "Noch kein gespeicherter Nachrichtenverlauf.");
  if (locale === "en")
    return `No ${getChannelEmptyLabel(activeChannel, locale)} for this fan.`;
  return `Keine ${getChannelEmptyLabel(activeChannel, locale)} für diesen Fan vorhanden.`;
}

function getTimelineEmptyBody(
  activeChannel: ConversationChannelKey,
  locale: FanMindLanguage,
): string {
  if (activeChannel === "all") {
    return wt(
      locale,
      "Sobald Nachrichten gespeichert sind, erscheinen sie hier chronologisch.",
    );
  }
  return wt(
    locale,
    "Wähle „Alle“, um kanalübergreifende Einträge zu sehen, oder prüfe einen anderen Kanalfilter.",
  );
}

function getChannelEmptyLabel(
  activeChannel: ConversationChannelKey,
  locale: FanMindLanguage,
): string {
  const tab = conversationChannelTabs.find(
    (item) => item.key === activeChannel,
  );
  if (locale === "en") {
    if (!tab) return "messages";
    if (activeChannel === "notes") return "manual notes";
    return `${wt(locale, tab.label)} messages`;
  }
  if (!tab) return "Nachrichten";
  if (activeChannel === "notes") return "manuellen Notizen";
  return `${tab.label}-Nachrichten`;
}

const defaultReplyModes: ReplyMode[] = [
  {
    id: "friendly",
    label: "Freundlich",
    prompt: "warm, persönlich und hilfreich",
  },
  {
    id: "short",
    label: "Kurz & direkt",
    prompt: "knapp, klar und ohne Umwege",
  },
  {
    id: "sales",
    label: "Verkaufsorientiert",
    prompt: "vorsichtig verkaufsorientiert ohne Druck",
  },
  {
    id: "calming",
    label: "Beruhigend",
    prompt: "ruhig, deeskalierend und sicherheitsgebend",
  },
  { id: "casual", label: "Locker", prompt: "natürlich, locker und nahbar" },
  {
    id: "vip",
    label: "VIP/Premium",
    prompt: "wertschätzend, exklusiv und serviceorientiert",
  },
];

function normalizeConversationChannel(value: string): ConversationChannelKey {
  return conversationChannelTabs.some((tab) => tab.key === value)
    ? (value as ConversationChannelKey)
    : "all";
}

function buildConversationChannelTabs(
  messages: ConversationMessageRow[],
  contactId: string,
  activeChannel: ConversationChannelKey,
  activeSource: string,
  availableChannels: ConversationChannelKey[],
  locale: FanMindLanguage,
) {
  return conversationChannelTabs
    .filter((tab) => availableChannels.includes(tab.key))
    .map((tab) => {
      const channelMessages =
        tab.key === "all"
          ? messages
          : filterMessagesByChannel(messages, tab.key);
      const hasUnread = channelMessages.some(
        (message) => message.direction === "inbound" && !message.seen_at,
      );
      const targetSourceKeys = getAvailableSourceFilterKeys(channelMessages);
      const params = new URLSearchParams();
      if (tab.key !== "all") params.set("channel", tab.key);
      if (targetSourceKeys.includes(activeSource)) {
        params.set("source", activeSource);
      }
      const query = params.toString();
      const href = `/fans/${contactId}${query ? `?${query}` : ""}`;

      return {
        ...tab,
        label: wt(locale, tab.label),
        active: tab.key === activeChannel,
        hasUnread,
        href,
      };
    });
}

function buildSourceFilters(
  messages: ConversationMessageRow[],
  contactId: string,
  activeChannel: ConversationChannelKey,
  activeSource: string,
  locale: FanMindLanguage,
) {
  const channelMessages = filterMessagesByChannel(messages, activeChannel);
  const contexts = getAvailableSourceContexts(channelMessages);

  const paramsFor = (source: string) => {
    const params = new URLSearchParams();
    if (activeChannel !== "all") params.set("channel", activeChannel);
    params.set("source", source);
    const query = params.toString();
    return `/fans/${contactId}${query ? `?${query}` : ""}`;
  };

  return [
    ...contexts.map((context) => {
      const label = wtSourceLabel(locale, context.contextLabel);
      const count = filterMessagesBySource(channelMessages, context.contextKey).length;
      const unit = locale === "en"
        ? count === 1 ? "message" : "messages"
        : count === 1 ? "Nachricht" : "Nachrichten";
      return {
        key: context.contextKey,
        label,
        count,
        accessibleLabel: `${label}, ${count} ${unit}`,
        active: activeSource === context.contextKey,
        href: paramsFor(context.contextKey),
      };
    }),
  ];
}

/** Names what the chosen filter leaves out, without mixing it into the view. */
function buildOtherSourcesHint(
  channelMessages: ConversationMessageRow[],
  activeSource: string,
  sourceFilters: { key: string; label: string; href: string }[],
  locale: FanMindLanguage,
) {
  if (activeSource === "all") return null;
  const others = channelMessages.filter(
    (message) => getMessageSourceContext(message).contextKey !== activeSource,
  );
  if (!others.length) return null;
  // The history is ordered by time, so the last one is the newest.
  const newestKey = getMessageSourceContext(others[others.length - 1]).contextKey;
  const target = sourceFilters.find((filter) => filter.key === newestKey);
  if (!target) return null;

  const count = others.length;
  const severalSources = others.some(
    (message) => getMessageSourceContext(message).contextKey !== newestKey,
  );
  if (locale === "en") {
    return {
      before: `${count} more ${count === 1 ? "message" : "messages"}${severalSources ? " in other filters, latest" : ""} under “`,
      label: target.label,
      href: target.href,
      after: "”",
    };
  }
  return {
    before: `${count} weitere ${count === 1 ? "Nachricht" : "Nachrichten"}${severalSources ? " in anderen Filtern, zuletzt" : ""} unter „`,
    label: target.label,
    href: target.href,
    after: "“",
  };
}

function getActiveRelatedFanContacts(
  contact: ContactRow,
  allContacts: ContactRow[],
): ContactRow[] {
  const known = indexContacts([...allContacts, contact]);
  const baseKey = getFanGroupKey(contact, known);
  const relatedContacts = allContacts.filter(
    (entry) => getFanGroupKey(entry, known) === baseKey && !isArchivedContact(entry),
  );

  if (relatedContacts.some((entry) => entry.id === contact.id)) {
    return relatedContacts;
  }

  return isArchivedContact(contact)
    ? relatedContacts
    : [contact, ...relatedContacts];
}

function getAvailableConversationChannels(
  messages: ConversationMessageRow[],
  activeContacts: ContactRow[],
): ConversationChannelKey[] {
  const channels = new Set<ConversationChannelKey>(["all"]);

  for (const contact of activeContacts) {
    const channel = normalizeContactPlatformChannel(contact.source_platform);
    if (channel) channels.add(channel);
  }

  for (const message of messages) {
    const channel = getMessageExplicitChannel(message);
    if (channel) channels.add(channel);
  }

  return conversationChannelTabs
    .map((tab) => tab.key)
    .filter((channel) => channels.has(channel));
}

function getAvailableSourceFilterKeys(
  messages: ConversationMessageRow[],
): string[] {
  return [
    "all",
    ...getAvailableSourceContexts(messages).map(
      (context) => context.contextKey,
    ),
  ];
}

function getAvailableSourceContexts(
  messages: ConversationMessageRow[],
): MessageSourceContext[] {
  const contexts = new Map<string, MessageSourceContext>();

  for (const message of messages) {
    const context = getMessageSourceContext(message);
    if (!contexts.has(context.contextKey)) {
      contexts.set(context.contextKey, context);
    }
  }

  return Array.from(contexts.values());
}

function normalizeContactPlatformChannel(
  value: string | null | undefined,
): Exclude<ConversationChannelKey, "all"> | null {
  const platform = normalizeSourceValue(value);
  return isConversationPlatformChannel(platform) ? platform : null;
}

function getMessageExplicitChannel(
  message: ConversationMessageRow,
): Exclude<ConversationChannelKey, "all"> | null {
  const platform = normalizeSourceValue(message.source_platform);
  if (isConversationPlatformChannel(platform)) return platform;

  const sourceType = normalizeSourceValue(message.source_type);
  for (const tab of conversationChannelTabs) {
    if (tab.key !== "all" && isExplicitChannelSourceType(sourceType, tab.key)) {
      return tab.key;
    }
  }

  return null;
}

function isConversationPlatformChannel(
  value: string,
): value is Exclude<ConversationChannelKey, "all"> {
  return conversationChannelTabs.some(
    (tab) => tab.key !== "all" && tab.key === value,
  );
}

function isArchivedContact(contact: ContactRow): boolean {
  return normalizeSourceValue(contact.status) === "archived";
}

function filterMessagesBySource(
  messages: ConversationMessageRow[],
  activeSource: string,
): ConversationMessageRow[] {
  if (activeSource === "all") return messages;
  return messages.filter(
    (message) => getMessageSourceContext(message).contextKey === activeSource,
  );
}

function filterMessagesByChannel(
  messages: ConversationMessageRow[],
  channel: ConversationChannelKey,
): ConversationMessageRow[] {
  if (channel === "all") return messages;
  return messages.filter((message) => isMessageInChannel(message, channel));
}

function isMessageInChannel(
  message: ConversationMessageRow,
  channel: Exclude<ConversationChannelKey, "all">,
): boolean {
  const sourceType = normalizeSourceValue(message.source_type);
  const platform = normalizeSourceValue(message.source_platform);
  const messageType = normalizeSourceValue(message.message_type);

  if (platform === channel) {
    return true;
  }

  if (isExplicitChannelSourceType(sourceType, channel)) {
    return true;
  }

  if (channel === "notes") {
    return message.direction === "note" || messageType === "note";
  }
  if (channel === "email") {
    return platform.includes("mail") || sourceType.includes("mail");
  }
  if (channel === "webform") {
    return platform === "webform" || sourceType === "webform";
  }

  return false;
}

function normalizeSourceValue(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function isExplicitChannelSourceType(
  sourceType: string,
  channel: Exclude<ConversationChannelKey, "all">,
): boolean {
  if (!sourceType) return false;
  return (
    channelSourceTypes[channel].includes(sourceType) ||
    sourceType.startsWith(`${channel}_`)
  );
}

function OriginalChatAction({
  action,
  className,
  demoConnectionsDisabled = false,
  locale,
}: {
  action: ReplyTargetAction;
  className?: string;
  locale: FanMindLanguage;
  compact?: boolean;
  demoConnectionsDisabled?: boolean;
}) {
  if (demoConnectionsDisabled && action.platform === "facebook") {
    return (
      <div className={className}>
        <button
          className={dashboardStyles.secondaryButton}
          type="button"
          disabled
        >{wt(locale, "Demo-Fallback: Facebook-Postfach blockiert")}</button>
        <small className={styles.muted}>{wt(locale, "Dieser Demo-Workspace ist öffentlich. Echte externe Direktlinks werden hier nicht geöffnet; KI-Vorschläge können weiterhin kopiert werden.")}</small>
      </div>
    );
  }

  if (!action.href) return null;

  return (
    <div className={className}>
      <a
        className={dashboardStyles.secondaryButton}
        href={action.href}
        rel="noreferrer"
        target="_blank"
        title={wt(locale, action.reason)}
      >
        {wt(locale, action.label)}
      </a>
      {action.quality === "auto_selected_item" &&
      action.platform === "facebook" ? (
        <small className={styles.muted}>{wt(locale, "FanMind öffnet den Facebook-Chat über die erkannte Facebook-Kontakt-ID.")}</small>
      ) : null}
      {action.quality === "manual_exact_thread" &&
      action.platform === "facebook" ? (
        <small className={styles.muted}>{wt(locale, "Öffnet den gespeicherten Chat-Link.")}</small>
      ) : null}
      {(action.quality === "attempted_thread_link" ||
        action.quality === "inbox_fallback") &&
      action.platform === "facebook" ? (
        <small className={styles.muted}>
          {wt(
            locale,
            "Meta öffnet eventuell die zuletzt aktive Unterhaltung. FanMind prüft beim Sync automatisch verfügbare Direktlink-Daten. Falls nötig, kann im Postfach manuell dieser Kontakt gewählt werden:",
          )}{" "}
          {action.fallbackContactLabel ?? wt(locale, "Kontakt")}
          {action.fallbackContactId
            ? ` · ${wt(locale, "Facebook-ID")}: ${action.fallbackContactId}`
            : ""}
        </small>
      ) : null}
    </div>
  );
}

function FacebookReplyTargetCard({
  contact,
  target,
  error,
  directAction,
  diagnosis,
  demoConnectionsDisabled,
  locale,
}: {
  contact: ContactRow;
  target: ContactReplyTargetRow | null;
  error?: string;
  directAction: ReplyTargetAction;
  diagnosis: FacebookDirectLinkSourceDiagnosis | null;
  demoConnectionsDisabled: boolean;
  locale: FanMindLanguage;
}) {
  const yesNo = (value: boolean) => wt(locale, value ? "ja" : "nein");
  const hasAutoDirectLink =
    directAction.platform === "facebook" &&
    directAction.quality === "auto_selected_item";
  const hasManualDirectLink =
    directAction.platform === "facebook" &&
    directAction.quality === "manual_exact_thread";
  const hasDirectLink = hasAutoDirectLink || hasManualDirectLink;
  const directLinkStatus = hasDirectLink
    ? wt(locale, "Direktlink vorhanden")
    : wt(locale, "Direktlink fehlt");
  const selectedItemStatus = hasDirectLink
    ? `${wt(locale, "Direktlink-ID erkannt aus:")} ${wt(locale, formatSelectedItemSource(directAction.selectedItemSource))}`
    : wt(locale, "Direktlink-ID nicht erkannt");
  const storageUnavailable =
    error?.includes(
      "Der exakte Chat-Link kann derzeit nicht gespeichert werden.",
    ) ?? false;
  const fallbackHint = hasAutoDirectLink
    ? wt(locale, "Direkter Chat-Link wurde automatisch erkannt und wird verwendet.")
    : hasManualDirectLink
      ? wt(locale, "Direkter Chat-Link ist gespeichert und wird verwendet.")
      : storageUnavailable
        ? wt(locale, "Direktlink-Speicherung ist derzeit nicht verfügbar. Das Facebook-Postfach kann weiterhin geöffnet werden.")
        : error
          ? wt(locale, "Ein gespeicherter Direktlink konnte gerade nicht geladen werden. FanMind sammelt die nötigen Linkdaten weiter automatisch beim Sync.")
          : wt(locale, "FanMind ermittelt den Direktlink automatisch über verfügbare Facebook-Metadaten beim Sync.");

  return (
    <details
      className={styles.replyTargetBox}
      open={!hasDirectLink || Boolean(error)}
    >
      <summary>
        {hasDirectLink
          ? wt(locale, "Direkter Facebook-Chat-Link hinterlegt")
          : wt(locale, "Facebook-Direktchat wird automatisch ermittelt")}
      </summary>
      <p className={styles.syncHint}>{fallbackHint}</p>
      <p className={styles.muted}>
        {directLinkStatus} · {selectedItemStatus}
      </p>
      {diagnosis ? (
        <div className={styles.replyTargetStatus}>
          <span>{wt(locale, "Graph-API-Version:")}{" "}{diagnosis.graphApiVersion}</span>
          <span>
            {wt(locale, "Meta-Direktlink-Quelle prüfen:")}{" "}
            {diagnosis.directLinkIdDetected
              ? wt(locale, "Direktlink-ID erkannt")
              : wt(locale, "Direktlink-ID nicht erkannt")}
          </span>
          <span>
            {wt(locale, "Conversation-Feldset stabil:")}{" "}
            {yesNo(diagnosis.conversationFieldsetStable)}
          </span>
          <span>
            {wt(locale, "Message-Feldset stabil:")}{" "}
            {yesNo(diagnosis.messageFieldsetStable)}
          </span>
          <span>
            {wt(locale, "Link-Felder gefunden:")}{" "}{yesNo(diagnosis.linkFieldsFound)}
          </span>
          <span>
            {wt(locale, "Business-Inbox-URL gefunden:")}{" "}
            {yesNo(diagnosis.businessInboxUrlFound)}
          </span>
          <span>
            {wt(locale, "selected_item_id erkannt:")}{" "}
            {yesNo(diagnosis.selectedItemIdRecognized)}
          </span>
          <span>
            {wt(locale, "Quelle:")}{" "}{wt(locale, formatSelectedItemSource(diagnosis.directLinkIdSource))}
          </span>
          <span>
            {wt(locale, "Conversation-Link vorhanden:")}{" "}
            {yesNo(diagnosis.conversationLinkAvailable > 0)}
          </span>
          <span>
            {wt(locale, "Conversation-Link mit Direktlink-ID:")}{" "}
            {diagnosis.conversationLinkWithDirectId}/
            {diagnosis.sampledConversations}
          </span>
          <span>
            {wt(locale, "Teilnehmer-IDs vorhanden:")}{" "}
            {yesNo(diagnosis.participantIdsAvailable > 0)}
          </span>
          <span>
            {wt(locale, "Kontakt in geprüfter Auswahl gefunden:")}{" "}
            {yesNo(diagnosis.matchedConversationFound)}
          </span>
          {diagnosis.participantIdMatchesDirectId !== null ? (
            <span>
              {wt(locale, "Teilnehmer-ID entspricht Direktlink-ID:")}{" "}
              {yesNo(diagnosis.participantIdMatchesDirectId)}
            </span>
          ) : null}
          {diagnosis.conversationFieldProbes.map((probe) => (
            <span key={probe.label}>
              {probe.label}:{" "}
              {[
                `${wt(locale, "Endpoint erfolgreich")} ${yesNo(probe.ok)}`,
                `${wt(locale, "Link-Feld")} ${yesNo(probe.linkFieldPresent)}`,
                `${wt(locale, "Direktlink-ID in Link")} ${yesNo(probe.selectedItemIdInLink)}`,
                `participants ${yesNo(probe.participantsPresent)}`,
                `senders ${yesNo(probe.sendersPresent)}`,
                `can_reply ${yesNo(probe.canReplyFieldPresent)}`,
                `scoped_thread_key ${yesNo(probe.scopedThreadKeyFieldPresent)}`,
                `message_count ${yesNo(probe.messageCountFieldPresent)}`,
                ...(probe.observedKeys.length > 0
                  ? [`Keys: ${probe.observedKeys.join(", ")}`]
                  : []),
              ].join(" · ")}
            </span>
          ))}
          {diagnosis.messageFieldProbe ? (
            <span>
              {diagnosis.messageFieldProbe.label}:{" "}
              {[
                `${wt(locale, "Endpoint erfolgreich")} ${yesNo(diagnosis.messageFieldProbe.ok)}`,
                `from ${yesNo(diagnosis.messageFieldProbe.fromFieldPresent)}`,
                `to ${yesNo(diagnosis.messageFieldProbe.toFieldPresent)}`,
                `attachments ${yesNo(diagnosis.messageFieldProbe.attachmentsFieldPresent)}`,
                `shares ${yesNo(diagnosis.messageFieldProbe.sharesFieldPresent)}`,
                `tags ${yesNo(diagnosis.messageFieldProbe.tagsFieldPresent)}`,
                `${wt(locale, "Link-Felder")} ${yesNo(diagnosis.messageFieldProbe.linkFieldPresent)}`,
                `${wt(locale, "Business-Inbox-URL")} ${yesNo(diagnosis.messageFieldProbe.businessInboxUrlFound)}`,
                `selected_item_id ${yesNo(diagnosis.messageFieldProbe.selectedItemIdFound)}`,
                `${wt(locale, "Fallback aktiv")} ${yesNo(diagnosis.messageFieldProbe.usedFallback)}`,
                ...(diagnosis.messageFieldProbe.observedKeys.length > 0
                  ? [`Keys: ${diagnosis.messageFieldProbe.observedKeys.join(", ")}`]
                  : []),
              ].join(" · ")}
            </span>
          ) : null}
          <p className={styles.muted}>{wt(locale, diagnosis.note)}</p>
        </div>
      ) : null}
      {demoConnectionsDisabled ? (
        <div className={styles.replyTargetStatus}>
          <span>{wt(locale, "Demo-Modus öffentlich: Facebook-Postfach öffnen, Chat-Link speichern und externe Direktlinks sind deaktiviert. Nutze einen eigenen Workspace, um echte Verbindungen sicher zu testen.")}</span>
          <button
            className={dashboardStyles.secondaryButton}
            type="button"
            disabled
          >{wt(locale, "Facebook-Postfach öffnen blockiert")}</button>
        </div>
      ) : !hasDirectLink && directAction.href ? (
        <div className={styles.replyTargetStatus}>
          <span>{wt(locale, "Solange keine Direktlink-ID erkannt wurde, öffnet FanMind das Facebook-Postfach.")}</span>
          <a
            className={dashboardStyles.secondaryButton}
            href={directAction.href}
            rel="noreferrer"
            target="_blank"
          >{wt(locale, "Facebook-Postfach öffnen")}</a>
        </div>
      ) : null}
      {hasDirectLink ? (
        <div className={styles.replyTargetStatus}>
          <span>
            {hasAutoDirectLink
              ? wt(locale, "Automatisch erkannter Direktlink")
              : wt(locale, "Gespeicherter Direktlink")}
          </span>
          {directAction.href ? (
            <a
              className={dashboardStyles.secondaryButton}
              href={directAction.href}
              rel="noreferrer"
              target="_blank"
            >{wt(locale, "Link testen")}</a>
          ) : null}
        </div>
      ) : null}
      {!storageUnavailable && !demoConnectionsDisabled ? (
        <form action={saveFacebookReplyTarget} className={styles.inlineForm}>
          <p className={styles.muted}>{wt(locale, "Trage den Direktlink nur dann selbst ein, wenn die automatische Erkennung vorübergehend keinen Direktchat findet.")}</p>
          <input name="contact_id" type="hidden" value={contact.id} />
          <label>
            <span>{target ? wt(locale, "Link ändern") : wt(locale, "Facebook-Chat-URL")}</span>
            <input
              defaultValue={target?.url ?? ""}
              name="reply_target_url"
              placeholder="https://business.facebook.com/.../inbox/t/..."
              type="url"
              required
            />
          </label>
          <button className={dashboardStyles.secondaryButton} type="submit">
            {target ? wt(locale, "Ändern") : wt(locale, "Chat-Link speichern")}
          </button>
        </form>
      ) : null}
    </details>
  );
}

function hasMessagesAfterReport(
  messages: ConversationMessageRow[],
  report: FanAnalysisReportRow | null,
): boolean {
  if (!report?.generated_at) return false;
  const generatedAt = new Date(report.generated_at).getTime();
  return messages.some((message) => {
    if (!message.created_at) return false;
    return new Date(message.created_at).getTime() > generatedAt;
  });
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className={dashboardStyles.emptyState}>
      <strong>{title}</strong>
      {body ? <p>{body}</p> : null}
    </div>
  );
}

function FanNotFound({ locale }: { locale: FanMindLanguage }) {
  return (
    <section className={dashboardStyles.moduleCard}>
      <div className={dashboardStyles.moduleHeader}>
        <div>
          <p className={dashboardStyles.eyebrow}>{wt(locale, "Kontakt")}</p>
          <h2>{wt(locale, "Fan nicht gefunden")}</h2>
        </div>
      </div>
      <EmptyState
        title={wt(locale, "Fan nicht gefunden")}
        body={wt(locale, "Für diese ID wurde im aktuellen Workspace kein Kontakt gefunden.")}
      />
    </section>
  );
}

function hasFacebookMessages(messages: ConversationMessageRow[]): boolean {
  return messages.some((message) => isMessageInChannel(message, "facebook") &&
    getMessageSourceContext(message).contextType === "general_chat" &&
    !normalizeSourceValue(message.source_type ?? message.message_type).includes("comment"));
}

function getManualFacebookReplyTargetUrl(
  _message: ConversationMessageRow,
  target: ContactReplyTargetRow | null,
): string | null {
  if (!target) return null;
  if (target.source_platform !== "facebook") return null;
  if (target.source_type !== "facebook_messages") return null;
  if (
    target.quality !== "manual_exact_thread" &&
    target.quality !== "auto_selected_item"
  ) {
    return null;
  }
  return target.url;
}

function getStoredFacebookReplyTargetQuality(
  target: ContactReplyTargetRow | null,
): string | null {
  if (!target) return null;
  if (target.source_platform !== "facebook") return null;
  if (target.source_type !== "facebook_messages") return null;
  return target.quality;
}

function formatSelectedItemSource(
  value:
    | ReplyTargetAction["selectedItemSource"]
    | FacebookDirectLinkSourceDiagnosis["directLinkIdSource"]
    | undefined,
): string {
  if (value === "manual") return "manual";
  if (value === "reply_target_url") return "reply_target_url";
  if (value === "source_url") return "source_url";
  if (value === "message_field") return "message_field";
  if (value === "share") return "share";
  if (value === "attachment") return "attachment";
  if (value === "conversation.link") return "conversation.link";
  if (value === "stored_auto") return "stored_auto";
  return "unbekannt";
}

function buildMessageTimeline(
  messages: ConversationMessageRow[],
  contact: ContactRow,
  facebookReplyTarget: ContactReplyTargetRow | null,
  workspaceName: string,
  locale: FanMindLanguage,
) {
  return messages.map((message) => ({
    id: message.id,
    createdAt: message.created_at,
    avatar:
      message.direction === "inbound"
        ? (contact.display_name || contact.handle || "K")
            .trim()
            .charAt(0)
            .toUpperCase()
        : message.direction === "note"
          ? "N"
          : (workspaceName || "T").trim().charAt(0).toUpperCase(),
    directionKind: message.direction,
    direction: formatTimelineDirection(message, contact, workspaceName, locale),
    type:
      message.direction === "note" && message.author_label === "Antwortentwurf"
        ? wt(locale, "Antwortentwurf · nicht gesendet")
        : formatMessageType(message.message_type, locale),
    channel: formatDetailedSource(
      message.source_platform,
      message.source_type ?? message.message_type,
      locale,
    ),
    sourcePlatform: message.source_platform,
    time: formatDate(message.created_at, locale),
    text: message.original_text_excerpt || message.content,
    attachments: message.attachments ?? [],
    sourceContext: getMessageSourceContext(message),
    postId:
      message.source_platform === "facebook" && message.message_type === "comment"
        ? message.external_post_id
        : null,
    replyAction: buildReplyTargetAction(message, null, {
      fallbackContactLabel: contact.display_name,
      fallbackContactId: contact.handle,
      storedReplyTargetUrl: getManualFacebookReplyTargetUrl(
        message,
        facebookReplyTarget,
      ),
      storedReplyTargetQuality:
        getStoredFacebookReplyTargetQuality(facebookReplyTarget),
    }),
  }));
}

function AttachmentPreview({
  attachments,
  locale,
}: {
  attachments: ConversationMessageRow["attachments"];
  locale: FanMindLanguage;
}) {
  if (!attachments?.length) return null;

  return (
    <div className={styles.attachmentList}>
      {attachments.map((attachment, index) => {
        const label = wt(locale, getAttachmentLabel(attachment.type));
        const title = attachment.title || attachment.name || label;

        return (
          <div
            className={styles.attachmentCard}
            key={`${attachment.type}-${index}`}
          >
            {attachment.type === "image" && attachment.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt={title} src={attachment.url} />
            ) : (
              <span className={styles.attachmentIcon}>
                {getAttachmentIcon(attachment.type)}
              </span>
            )}
            <div>
              <strong>{title}</strong>
              <small>
                {label}
                {attachment.mime_type ? ` · ${attachment.mime_type}` : ""}
                {typeof attachment.size === "number"
                  ? ` · ${attachment.size} Bytes`
                  : ""}
              </small>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function getLatestInboundMessage(messages: ConversationMessageRow[]): string {
  return (
    [...messages].reverse().find((message) => message.direction === "inbound")
      ?.content ?? ""
  );
}

function getOriginalChannelButtonLabel(
  action: ReplyTargetAction,
  messages: ConversationMessageRow[],
  contact: ContactRow,
  locale: FanMindLanguage,
): string {
  const latestInbound = [...messages]
    .reverse()
    .find((message) => message.direction === "inbound");
  const platform = normalizeSourceValue(
    latestInbound?.source_platform ??
      contact.source_platform ??
      action.platform,
  );
  const sourceType = normalizeSourceValue(
    latestInbound?.source_type ?? latestInbound?.message_type,
  );
  const isComment = sourceType.includes("comment");

  if (platform === "facebook") {
    return isComment
      ? wt(locale, "Zum Facebook-Kommentar wechseln")
      : wt(locale, "Zu Facebook wechseln");
  }
  if (platform === "instagram") {
    return isComment
      ? wt(locale, "Zum Instagram-Kommentar wechseln")
      : wt(locale, "Zu Instagram wechseln");
  }
  if (platform === "linkedin") {
    return isComment
      ? wt(locale, "Zum LinkedIn-Kommentar wechseln")
      : wt(locale, "Zu LinkedIn wechseln");
  }
  if (platform === "whatsapp") return wt(locale, "Zu WhatsApp wechseln");
  if (platform === "email" || platform.includes("mail"))
    return wt(locale, "Zur E-Mail wechseln");
  return action.href
    ? wt(locale, action.label)
    : wt(locale, "Zum Originalkanal wechseln");
}

function getOriginalChannelAction(
  conversation: ConversationRow | null,
  messages: ConversationMessageRow[],
  contact: ContactRow,
  facebookReplyTarget: ContactReplyTargetRow | null,
): ReplyTargetAction {
  const latestInbound = [...messages]
    .reverse()
    .find((message) => message.direction === "inbound");
  return buildReplyTargetAction(latestInbound ?? conversation, conversation, {
    fallbackContactLabel: contact.display_name,
    fallbackContactId: contact.handle,
    storedReplyTargetUrl: facebookReplyTarget?.url ?? null,
    storedReplyTargetQuality:
      getStoredFacebookReplyTargetQuality(facebookReplyTarget),
  });
}

function getAttachmentLabel(type: string): string {
  return (
    {
      image: "Bild empfangen",
      video: "Video empfangen",
      audio: "Audio empfangen",
      file: "Datei empfangen",
      unknown: "Anhang empfangen",
    }[type] ?? "Anhang empfangen"
  );
}

function getAttachmentIcon(type: string): string {
  return (
    { image: "🖼️", video: "🎬", audio: "🎧", file: "📎", unknown: "📎" }[
      type
    ] ?? "📎"
  );
}

function formatDetailedSource(
  platform: string | null,
  sourceType: string | null,
  locale: FanMindLanguage,
): string {
  const preparedLabel = getChannelSourceLabel(sourceType, "");
  if (preparedLabel) return wt(locale, preparedLabel);
  const source = (sourceType ?? "").toLowerCase();
  const base = formatSource(platform, locale);
  if (source.includes("comment")) return `${base} ${locale === "en" ? "comments" : "Kommentare"}`;
  if (source.includes("dm") || source.includes("message"))
    return `${base} ${locale === "en" ? "messages" : "Nachrichten"}`;
  return base;
}

function formatTimelineDirection(
  message: ConversationMessageRow,
  contact: ContactRow,
  workspaceName: string,
  locale: FanMindLanguage,
): string {
  const author = message.author_label?.trim();
  const genericAuthors = new Set([
    "Fan",
    "FanMind Team",
    "Team",
    "Demo",
    "Demo User",
    "Demo Nutzer",
    "Demo-Nutzer",
  ]);

  if (message.direction === "note") {
    if (author && author !== "Antwortentwurf" && !genericAuthors.has(author)) {
      return author;
    }
    return locale === "en" ? "Note" : "Notiz";
  }

  if (message.direction === "inbound") {
    if (author && !genericAuthors.has(author)) return author;
    return (
      contact.display_name ||
      contact.handle ||
      (locale === "en" ? "Contact" : "Kontakt")
    );
  }

  if (author && !genericAuthors.has(author)) return author;
  return workspaceName || (locale === "en" ? "Workspace team" : "Workspace-Team");
}

function formatMessageType(
  value: string | null,
  locale: FanMindLanguage,
): string {
  const labels: Record<string, string> = {
    dm: "DM",
    comment: "Kommentar",
    post: "Post",
    email: "E-Mail",
    form: "Formular",
    note: "Notiz",
    manual: "Manuell",
  };
  return wt(locale, getChannelSourceLabel(value, labels[value ?? ""] ?? "DM"));
}

function formatSource(value: string | null, locale: FanMindLanguage): string {
  return wt(locale, getChannelSourceLabel(value, formatPlatformLabel(value)));
}

/**
 * Time of the newest message, asked for on its own: a long history is cut off by
 * the row limit of the database interface. Related contacts count only while the
 * history shows them, that is while the contact itself has no message.
 */
async function loadLastContact(workspaceId: string, contactId: string, relatedContactIds: string[]) {
  const newestOf = (ids: string[]) =>
    Promise.all(ids.map((id) => getRecentContactConversationMessages(workspaceId, id, 1)));
  let results = await newestOf([contactId]);
  if (!results[0].error && !results[0].messages.length && relatedContactIds.length) {
    results = await newestOf(relatedContactIds);
  }
  const failed = results.some((result) => result.error);
  return { at: failed ? null : getLastContactAt(results.flatMap((result) => result.messages)), failed };
}

/** Time of the newest message, of all channels. */
function getLastContactAt(messages: Array<{ created_at: string | null }>): string | null {
  let newest: string | null = null;
  for (const { created_at: at } of messages) {
    if (at && (!newest || Date.parse(at) > Date.parse(newest))) newest = at;
  }
  return newest;
}

function formatDate(value: string | null, locale: FanMindLanguage): string {
  if (!value) {
    return wt(locale, "Kein Datum hinterlegt");
  }

  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function normalizeParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function instagramUnavailableText(locale: FanMindLanguage): string {
  return locale === "en"
    ? "Instagram is not available yet."
    : "Instagram ist noch nicht verfügbar.";
}

function formatNotice(
  value: string,
  locale: FanMindLanguage = "de",
  syncCounts?: SyncCounts,
): string {
  const saveNotice = manualSaveNotice(value, locale);
  if (saveNotice) return saveNotice;
  if (value === "facebook_sync_completed" || value === "instagram_sync_completed") {
    const platform = value.startsWith("facebook") ? "Facebook" : "Instagram";
    const done =
      locale === "en"
        ? `${platform} chat synced`
        : `${platform}-Chat synchronisiert`;
    // The counts come from the address, so only plain whole numbers are shown.
    const counts = [syncCounts?.inbound ?? "", syncCounts?.outbound ?? ""];
    if (!counts.every((count) => /^(?:0|[1-9]\d{0,8})$/u.test(count))) {
      return `${done}.`;
    }
    return locale === "en"
      ? `${done}: ${counts[0]} new inbound, ${counts[1]} new outbound.`
      : `${done}: ${counts[0]} inbound, ${counts[1]} outbound neu.`;
  }
  if (value === "facebook_sync_failed")
    return locale === "en"
      ? "Facebook history could not be retrieved. Check the page access token and Messenger permissions."
      : "Facebook-Verlauf konnte nicht abgerufen werden. Prüfe Page Access Token und Messenger-Berechtigungen.";
  if (value === "instagram_sync_failed")
    return locale === "en"
      ? "Instagram history could not be retrieved. Check the DM permission and professional account."
      : "Instagram-Verlauf konnte nicht abgerufen werden. Prüfe DM-Berechtigung und Professional-Konto.";
  if (value === "draft_saved")
    return locale === "en"
      ? "Draft saved – not sent yet."
      : "Entwurf gespeichert – noch nicht gesendet.";
  if (value === "done")
    return locale === "en"
      ? "Conversation marked as done. Nothing was sent externally."
      : "Konversation als erledigt markiert. Es wurde nichts extern gesendet.";
  if (value === "waiting")
    return locale === "en"
      ? "Conversation is waiting for a reply in the original channel."
      : "Konversation wartet auf Antwort im Originalkanal.";
  if (value === "open")
    return locale === "en"
      ? "Conversation reopened."
      : "Konversation wieder geöffnet.";
  if (value === "priority_saved")
    return locale === "en"
      ? "Priority saved."
      : "Priorität gespeichert.";
  if (value === "top_fan_marked")
    return locale === "en"
      ? "Contact was marked as a top fan."
      : "Kontakt wurde als Top-Fan markiert.";
  if (value === "top_fan_removed")
    return locale === "en"
      ? "Top fan mark was removed."
      : "Top-Fan-Markierung wurde entfernt.";
  if (value === "top_fan_save_failed")
    return locale === "en"
      ? "Top fan mark could not be saved."
      : "Top-Fan-Markierung konnte nicht gespeichert werden.";
  if (value === "top_fan_forbidden")
    return locale === "en"
      ? "Contact was not found in the current workspace."
      : "Kontakt wurde im aktuellen Workspace nicht gefunden.";
  if (value === "top_fan_unknown_contact")
    return locale === "en"
      ? "Contact ID is missing or unknown."
      : "Kontakt-ID fehlt oder ist unbekannt.";
  if (value === "manual_sent_saved")
    return locale === "en"
      ? "Reply was recorded as sent. FanMind did not send anything."
      : "Antwort wurde als gesendet eingetragen. FanMind hat nichts gesendet.";
  if (value === "analysis_saved")
    return locale === "en"
      ? "Communication overview was updated."
      : "Kommunikationsübersicht wurde aktualisiert.";
  if (value === "followup_completed")
    return locale === "en"
      ? "Follow-up was marked as completed."
      : "Follow-up wurde als erledigt markiert.";
  if (value === "followup_reopened")
    return locale === "en"
      ? "Follow-up was reopened."
      : "Follow-up wurde wieder geöffnet.";
  if (value === "followup_status_failed")
    return locale === "en"
      ? "Follow-up could not be changed. It may have already been deleted or belongs to another workspace."
      : "Follow-up konnte nicht geändert werden. Es wurde möglicherweise bereits gelöscht oder gehört zu einem anderen Workspace.";
  if (value === "followup_fan_archived_failed")
    return locale === "en"
      ? "The fan is archived. Bring the fan back first, then reopen the follow-up."
      : "Der Fan ist archiviert. Hol ihn zuerst zurück, dann kannst du das Follow-up wieder öffnen.";
  if (value === "followup_status_invalid")
    return locale === "en"
      ? "Follow-up could not be identified."
      : "Follow-up konnte nicht eindeutig erkannt werden.";
  if (value === "followup_deleted")
    return locale === "en"
      ? "Follow-up was deleted."
      : "Follow-up wurde gelöscht.";
  if (value === "followup_delete_failed")
    return locale === "en"
      ? "Follow-up could not be deleted. Please try again."
      : "Follow-up konnte nicht gelöscht werden. Bitte erneut versuchen.";
  if (value === "followup_delete_invalid")
    return locale === "en"
      ? "Follow-up could not be identified."
      : "Follow-up konnte nicht eindeutig erkannt werden.";
  if (value === "reply_target_saved")
    return locale === "en"
      ? "Direct Facebook chat link was saved."
      : "Direkter Facebook-Chat-Link wurde gespeichert.";
  if (value === "reply_target_save_failed")
    return locale === "en"
      ? "The chat link could not be saved right now. Please try again later."
      : "Der Chat-Link konnte gerade nicht gespeichert werden. Bitte später erneut versuchen.";
  if (value === "reply_target_storage_unavailable")
    return locale === "en"
      ? "Saving direct links is currently unavailable. The Facebook inbox can still be opened."
      : "Direktlink-Speicherung ist derzeit nicht verfügbar. Das Facebook-Postfach kann weiterhin geöffnet werden.";
  if (value === "demo_external_actions_disabled")
    return locale === "en"
      ? "This demo workspace is public. Real external channel actions are disabled. AI suggestions can still be copied."
      : "Dieser Demo-Workspace ist öffentlich. Echte externe Kanalaktionen sind deaktiviert. KI-Vorschläge können weiterhin kopiert werden.";
  if (value === "reply_target_invalid")
    return locale === "en"
      ? "Please save only an HTTPS link to the direct chat with this fan, not a generic inbox link."
      : "Bitte speichere nur einen HTTPS-Link zum direkten Chat dieses Fans, keinen generischen Postfach-Link.";
  if (value === "contacts_merged")
    return locale === "en"
      ? "Fans were merged."
      : "Fans wurden zusammengeführt.";
  if (value === "contacts_merge_not_allowed")
    return locale === "en"
      ? "Nothing was changed: one of the contacts is archived or has already been merged. Please reload the page."
      : "Nichts wurde geändert: Einer der Kontakte ist archiviert oder wurde bereits zusammengeführt. Bitte die Seite neu laden.";
  if (value === "contacts_merge_status_choice_failed")
    return locale === "en"
      ? "Nothing was changed: please choose which status stays."
      : "Nichts wurde geändert: Bitte auswählen, welcher Status bleiben soll.";
  if (value === "contacts_merged_status_failed")
    return locale === "en"
      ? "Fans were merged, but the chosen status could not be saved. Please set it under “Edit”."
      : "Fans wurden zusammengeführt, aber der gewählte Status konnte nicht gespeichert werden. Bitte unter „Bearbeiten“ einstellen.";
  if (value === "contacts_merge_retry_failed")
    return locale === "en"
      ? "Nothing was changed: the contacts are being updated right now. Please repeat the merge."
      : "Nichts wurde geändert: Die Kontakte werden gerade bearbeitet. Bitte das Zusammenführen wiederholen.";
  if (value === "contact_delete_partial_failed")
    return locale === "en"
      ? "Not everything was deleted: some entries of this fan still exist. Please run the deletion again."
      : "Es wurde nicht alles gelöscht: Einige Einträge dieses Fans bestehen noch. Bitte das Löschen erneut ausführen.";
  if (value === "contact_delete_partial_unverified_failed")
    return locale === "en"
      ? "Not everything was deleted, and we could not confirm that all learning data of the deleted entries was removed. Please run the deletion again and then contact support."
      : "Es wurde nicht alles gelöscht, und wir konnten nicht bestätigen, dass alle Lerndaten der gelöschten Einträge entfernt wurden. Bitte das Löschen erneut ausführen und danach den Support kontaktieren.";
  if (value === "contact_delete_changed_failed")
    return locale === "en"
      ? "Nothing was deleted: the entries of this fan have changed. Please check the number at the delete button and confirm again."
      : "Es wurde nichts gelöscht: Die Einträge dieses Fans haben sich geändert. Bitte die Seite prüfen und das Löschen erneut bestätigen.";
  if (value === "contacts_merge_failed")
    return locale === "en"
      ? "Fans could not be merged. Please check the target fan and try again."
      : "Fans konnten nicht zusammengeführt werden. Bitte Ziel-Fan prüfen und erneut versuchen.";
  // Anything else comes from the address only and is not shown.
  return "";
}

function isErrorNotice(value: string): boolean {
  return isErrorNoticeCode(value);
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

export default async function FanDetailPage({
  params,
  searchParams,
}: FanDetailPageProps) {
  const { id } = await params;
  if (id === "import") notFound();
  const pageSearchParams = await searchParams;
  const activeChannel = normalizeConversationChannel(
    normalizeParam(pageSearchParams?.channel),
  );
  const activeSource = normalizeParam(pageSearchParams?.source) || "";
  let authorized;
  try {
    authorized = await requireAuthorizedWorkspaceMember();
  } catch (error) {
    if (
      error instanceof WorkspaceAuthorizationError &&
      error.code === "workspace_inactive"
    ) {
      redirect("/workspace/access-paused");
    }
    if (error instanceof Error && error.message === "TEMPORARY_DEMO_DELETED") {
      redirect("/login?demo_deleted=1");
    }
    redirect("/login");
  }

  const { user, workspace } = authorized;
  const preActivationRedirect = getPreActivationRedirect(workspace, user.email);
  if (preActivationRedirect) redirect(preActivationRedirect);
  const locale = await resolveWorkspaceLocale({
    lang: pageSearchParams?.lang,
    user,
  });
  const workspaceOwner = workspace.role.trim().toLowerCase() === "owner";
  const workspaceProcessingAllowed =
    workspaceOwner && evaluateWorkspaceProcessingEntitlement(workspace).allowed;

  const [contactsResult, contactResult, socialConnectionsResult] =
    await Promise.all([
      getWorkspaceContacts(workspace.id),
      getWorkspaceContact(workspace.id, id),
      workspaceOwner
        ? getWorkspaceSocialConnections(workspace.id)
        : Promise.resolve({ connections: [], error: null }),
    ]);

  const contact = contactResult?.contact ?? null;
  if (!contact || contact.status?.trim().toLowerCase() === "archived") {
    notFound();
  }
  const relatedContactIds =
    contact && contactsResult
      ? getRelatedFanContactIds(contact, contactsResult.contacts).filter(
          (contactId) => contactId !== contact.id,
        )
      : [];

  if (workspaceOwner && contact) {
    await Promise.all(
      [contact.id, ...relatedContactIds].map((contactId) =>
        markContactInboundMessagesSeen({
          workspaceId: workspace.id,
          contactId,
        }),
      ),
    );
  }

  const facebookConnection =
    socialConnectionsResult?.connections.find(
      (connection) =>
        connection.platform === "facebook" && connection.status === "connected",
    ) ?? null;
  const instagramConnection =
    socialConnectionsResult?.connections.find(
      (connection) =>
        connection.platform === "instagram" &&
        connection.status === "connected",
    ) ?? null;

  const [
    memoriesResult,
    followupsResult,
    initialMessagesResult,
    conversationsResult,
    openFollowupCountResult,
    workspaceOpenFollowupsResult,
    fanAnalysisReportResult,
    fanAnalysisCapabilityResult,
    facebookReplyTargetResult,
    conversationChannelsResult,
    deletionPlan,
  ] = workspace
    ? await Promise.all([
        contact
          ? getContactMemories(workspace.id, contact.id)
          : Promise.resolve(null),
        contact
          ? getContactFollowups(workspace.id, contact.id)
          : Promise.resolve(null),
        contact
          ? getContactConversationMessages(workspace.id, contact.id)
          : Promise.resolve(null),
        getWorkspaceConversations(workspace.id),
        getOpenFollowupCount(workspace.id),
        getWorkspaceOpenFollowups(workspace.id),
        contact
          ? getFanAnalysisReport(workspace.id, contact.id)
          : Promise.resolve(null),
        contact && workspaceProcessingAllowed
          ? getWorkspaceAnalysisCapabilityStatus(workspace.id, "fan_analysis")
          : Promise.resolve(null),
        contact && workspaceOwner
          ? getContactReplyTarget(workspace.id, contact.id, "facebook_messages")
          : Promise.resolve(null),
        contact && workspaceOwner
          ? getContactConversationChannels(workspace.id, contact.id)
          : Promise.resolve(null),
        // What the delete button names; the action checks it again.
        contact && workspaceOwner
          ? getContactDeletionPlan(workspace.id, contact.id)
          : Promise.resolve(null),
      ])
    : [null, null, null, null, null, null, null, null, null, null, null];

  let messagesResult = initialMessagesResult;

  let additionalMessagesError: string | undefined;

  if (
    workspace &&
    contact &&
    messagesResult &&
    messagesResult.messages.length === 0 &&
    relatedContactIds.length
  ) {
    const relatedMessageResults = await Promise.all(
      relatedContactIds.map((contactId) =>
        getContactConversationMessages(workspace.id, contactId),
      ),
    );

    const mergedMessages = relatedMessageResults.flatMap(
      (result) => result.messages,
    );
    if (mergedMessages.length) {
      messagesResult = {
        messages: mergeUniqueMessagesById([
          ...messagesResult.messages,
          ...mergedMessages,
        ]),
        error: messagesResult.error,
      };
    }

    const firstError = relatedMessageResults.find(
      (result) => result.error,
    )?.error;
    if (firstError) additionalMessagesError = firstError.message;
  }

  const lastContact =
    workspace && contact
      ? await loadLastContact(workspace.id, contact.id, relatedContactIds)
      : { at: null, failed: false };

  const conversation =
    conversationsResult?.conversations.find((item) => item.contact_id === id) ??
    (relatedContactIds.length
      ? conversationsResult?.conversations.find((item) =>
          relatedContactIds.includes(item.contact_id),
        )
      : null) ??
    null;
  let facebookDirectLinkDiagnosis: FacebookDirectLinkSourceDiagnosis | null =
    null;
  if (
    // Technical report for FanMind itself, not for customers.
    isPlatformAdminEmail(user.email) &&
    !areDemoConnectionsDisabled(user, workspace) &&
    workspaceOwner &&
    contact &&
    facebookConnection
  ) {
    try {
      await requireContactInActiveAuthorizedWorkspace(contact.id);
      facebookDirectLinkDiagnosis = await diagnoseFacebookDirectLinkSource({
        connection: facebookConnection,
        contactHandle: contact.handle,
        limit: 5,
      });
    } catch {
      facebookDirectLinkDiagnosis = null;
    }
  }

  // Server-side only for display; the send route checks everything again.
  const whatsappShown =
    workspaceOwner &&
    !areDemoConnectionsDisabled(user, workspace) &&
    isWhatsAppEnabledForWorkspace(process.env, workspace.id);
  const whatsappPhone = whatsappShown
    ? (await getContactWhatsAppPhone(workspace.id, contact.id)).phone ??
      phoneFromWhatsAppContact(contact)
    : null;
  const lastWhatsAppInbound = whatsappShown
      ? [...(messagesResult?.messages ?? [])]
          .reverse()
          .find(
            (message) =>
              message.direction === "inbound" &&
              message.source_platform === "whatsapp" &&
              message.conversation_id,
          )
      : undefined;

  // Server-side only for display; the send route checks everything again.
  const metaReplies =
    workspaceOwner && !areDemoConnectionsDisabled(user, workspace)
      ? selectMetaReplyBoxes(process.env, workspace.id, messagesResult?.messages ?? [])
      : [];

  // Post texts for comments (pages_read_engagement): read now, never stored.
  const facebookPostIds =
    workspaceOwner &&
    !areDemoConnectionsDisabled(user, workspace) &&
    isFacebookDataAccessAllowed(process.env, workspace.id) &&
    workspaceProcessingAllowed &&
    facebookConnection?.scopes?.includes("pages_read_engagement")
      ? commentPostIds(messagesResult?.messages ?? [], facebookConnection.page_id)
      : [];
  let facebookPostTexts: Record<string, string> = {};
  if (facebookConnection && facebookPostIds.length) {
    try {
      const encrypted = await getFacebookPageTokenEncrypted({
        workspaceId: workspace.id,
        connectionId: facebookConnection.id,
      });
      facebookPostTexts = await loadFacebookPostTexts({
        pageId: facebookConnection.page_id,
        postIds: facebookPostIds,
        token: encrypted ? decryptToken(encrypted) : null,
        fetch,
      });
    } catch {
      facebookPostTexts = {};
    }
  }

  return (
    <main className={dashboardStyles.page}>
      <FanDetailWorkspace
        facebookPostTexts={facebookPostTexts}
        whatsappReply={
          <>
          {metaReplies.map(({ platform, lastInbound }) => (
            <MetaReplyBox
              key={lastInbound.conversation_id}
              platform={platform}
              conversationId={lastInbound.conversation_id}
              windowOpen={evaluateMetaReplyWindow(lastInbound.created_at).open}
              closesAt={evaluateMetaReplyWindow(lastInbound.created_at).closesAt}
              locale={locale}
            />
          ))}
          {whatsappShown ? (
            <>
              <WhatsAppPhoneBox
                contactId={contact.id}
                phone={whatsappPhone}
                result={normalizeParam(pageSearchParams?.whatsapp_phone) ?? ""}
                locale={locale}
              />
              {lastWhatsAppInbound?.conversation_id ? (
                <WhatsAppReplyBox
                  key={lastWhatsAppInbound.conversation_id}
                  conversationId={lastWhatsAppInbound.conversation_id}
                  windowOpen={evaluateWhatsAppReplyWindow(lastWhatsAppInbound.created_at).open}
                  closesAt={evaluateWhatsAppReplyWindow(lastWhatsAppInbound.created_at).closesAt}
                  locale={locale}
                />
              ) : null}
            </>
          ) : null}
          </>
        }
        workspace={workspace}
        userDisplayName={getUserDisplayName(user.user_metadata, workspace.name)}
        contact={contact}
        contactCount={
          getWorkspaceKpiStatsFromContacts(contactsResult?.contacts ?? [])
            .totalFans
        }
        contactError={contactResult?.error?.message}
        followups={followupsResult?.followups ?? []}
        messages={messagesResult?.messages ?? []}
        lastContact={lastContact}
        messagesError={
          messagesResult?.error?.message ?? additionalMessagesError
        }
        conversation={conversation}
        conversationsError={conversationsResult?.error?.message}
        memories={memoriesResult?.memories ?? []}
        memoriesError={memoriesResult?.error?.message}
        openFollowupCount={openFollowupCountResult?.count ?? 0}
        dueFollowupCount={countDueOrOverdueOpenFollowups(
          workspaceOpenFollowupsResult?.followups ?? [],
        )}
        notice={normalizeParam(pageSearchParams?.notice)}
        instagramPausedUntil={instagramRateLimiter.workspacePausedUntil(
          workspace.id,
        )}
        facebookAvailable={isFacebookDataAccessAllowed(process.env, workspace.id)}
        instagramAvailable={isMetaChannelEnabledForWorkspace(
          process.env,
          "instagram",
          workspace.id,
        )}
        syncCounts={{
          inbound: normalizeParam(pageSearchParams?.inbound),
          outbound: normalizeParam(pageSearchParams?.outbound),
        }}
        fanAnalysisReport={fanAnalysisReportResult?.report ?? null}
        fanAnalysisReportError={fanAnalysisReportResult?.error?.message}
        fanAnalysisGenerationEnabled={
          workspaceProcessingAllowed &&
          (fanAnalysisCapabilityResult?.enabled ?? false)
        }
        fanAnalysisGenerationError={fanAnalysisCapabilityResult?.error?.message}
        deletionPlan={deletionPlan}
        unverifiedIds={normalizeParam(pageSearchParams?.unverified)}
        activeChannel={activeChannel}
        activeSource={activeSource}
        facebookMessengerLastSyncedAt={
          facebookConnection?.last_messenger_sync_at ?? null
        }
        instagramMessengerLastSyncedAt={
          instagramConnection?.last_messenger_sync_at ?? null
        }
        facebookReplyTarget={facebookReplyTargetResult?.target ?? null}
        facebookReplyTargetError={facebookReplyTargetResult?.error?.message}
        facebookDirectLinkDiagnosis={facebookDirectLinkDiagnosis}
        allContacts={contactsResult?.contacts ?? []}
        demoConnectionsDisabled={areDemoConnectionsDisabled(user, workspace)}
        manualMessagesAllowed={
          conversationChannelsResult?.error === null &&
          allowsManualMessages(contact, conversationChannelsResult.conversations)
        }
        locale={locale}
        userEmail={user.email}
      />
    </main>
  );
}

function getRelatedFanContactIds(
  contact: ContactRow,
  contacts: ContactRow[],
): string[] {
  const known = indexContacts([...contacts, contact]);
  const baseKey = getFanGroupKey(contact, known);
  return contacts
    .filter((entry) => getFanGroupKey(entry, known) === baseKey)
    .map((entry) => entry.id);
}

function mergeUniqueMessagesById(
  messages: ConversationMessageRow[],
): ConversationMessageRow[] {
  const byId = new Map<string, ConversationMessageRow>();
  for (const message of messages) {
    byId.set(message.id, message);
  }

  return Array.from(byId.values()).sort(
    (left, right) =>
      new Date(left.created_at ?? 0).getTime() -
      new Date(right.created_at ?? 0).getTime(),
  );
}

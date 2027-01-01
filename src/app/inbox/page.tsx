import Link from "next/link";
import { redirect } from "next/navigation";
import {
  getWorkspaceConversations,
  getWorkspaceContacts,
  getWorkspaceOpenFollowups,
  signOutSupabaseServerSession,
  type ContactRow,
  type ConversationRow,
  type FollowupRow,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import { getFanGroupKey, indexContacts } from "@/lib/fanIdentity";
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
import dashboardStyles from "../dashboard/dashboard.module.css";
import {
  ORIGINAL_LINK_FALLBACK,
  getChannelSourceActionLabel,
  getChannelSourceConfig,
  getChannelSourceInteractionType,
  getChannelSourceLabel,
  normalizeHttpUrl,
} from "@/lib/channelSources";
import styles from "./inbox.module.css";
import { InboxSearchForm } from "./InboxSearchForm";
import { buildUnifiedInboxQueue } from "@/lib/inboxQueuePolicy.mjs";
import { getInboxMessageTexts, matchesInboxChannel, matchesInboxView, normalizeInboxChannel, normalizeInboxView, sortInboxItemsForView } from "@/lib/inboxViewPolicy.mjs";
import { buildReplyTargetAction, getMessageSourceContext } from "@/lib/sourceContext";
import { claimConversation, releaseConversation } from "./actions";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { wt } from "@/lib/workspaceCopy";
import {
  formatInboxAverageResponseTime,
  formatInboxWaitingTime,
} from "@/lib/inboxMetricFormatting.mjs";
import {
  requireAuthorizedWorkspaceMember,
  WorkspaceAuthorizationError,
} from "@/lib/workspaceAuthorization";
import { getPreActivationRedirect } from "@/lib/preActivation";

export { generateAccountMetadata as generateMetadata } from "../settings/accountMetadata";

type InboxPageProps = {
  searchParams?: Promise<{
    filter?: string | string[];
    view?: string | string[];
    channel?: string | string[];
    q?: string | string[];
    notice?: string | string[];
    lang?: string | string[];
  }>;
};

type InboxWorkspaceProps = {
  workspace: WorkspaceDashboardRow;
  userDisplayName: string;
  contacts: ContactRow[];
  contactsError?: string;
  followups: FollowupRow[];
  followupsError?: string;
  followupCompletionRate: FollowupCompletionRate | null;
  conversations: ConversationRow[];
  conversationsError?: string;
  activeFilter: InboxFilter;
  activeView: "all" | "chats" | "comments";
  activeChannel: ReturnType<typeof normalizeInboxChannel>;
  searchQuery: string;
  userEmail: string | null | undefined;
  userId: string;
  notice: string;
  locale: FanMindLanguage;
};

type InboxFilter = "all" | "open" | "waiting" | "due" | "high" | "ai" | "done";

const inboxTranslations: Record<string, string> = {
  Direktnachrichten: "Direct messages",
  Kommentare: "Comments",
  "Eingangsart": "Incoming item type",
  "Alle Kanäle anzeigen": "Show all channels",
  "Antworten": "Reply",
  "Auf der Plattform öffnen und dort selbst antworten": "Open on the platform and reply there manually",
  "je Gespräch / Beitrag": "per conversation / post",
  "Direktnachrichten und Kommentare unter Beiträgen bleiben getrennt. Antworten öffnet den Originalkanal; du sendest dort selbst.":
    "Direct messages and post comments stay separate. Reply opens the original channel; you send there manually.",
  Nutzer: "User",
  Aktiv: "Active",
  "Zuständig": "Assigned to",
  "Priorisierte Arbeitsliste für eingehende Nachrichten, Follow-ups und KI-vorbereitete Antworten.":
    "Prioritized work queue for incoming messages, follow-ups, and AI-prepared replies.",
  "Suche nach Fan, Kanal, Nachricht, Segment …": "Search fan, channel, message, segment …",
  "Manuelle Arbeitsliste": "Manual work queue",
  "Gespräche": "Conversations",
  "Workspace-Daten und verbundene Messenger-Eingänge": "Workspace data and connected messenger inboxes",
  "Die Arbeitsliste zeigt gespeicherte Gespräche und ergänzt offene Follow-ups von Fans, für die noch kein Gespräch aufgeführt ist.":
    "The queue uses stored conversations and adds open follow-ups that are not yet covered by a conversation for the same fan.",
  "Posteingang durchsuchen": "Inbox search",
  "Kennzahlen zum Posteingang": "Inbox metrics",
  "Offene Konversationen": "Open conversations",
  "Kontakte konnten nicht geladen werden.": "Contacts could not be loaded.",
  "Follow-ups konnten nicht geladen werden.": "Follow-ups could not be loaded.",
  "Gespräche konnten nicht geladen werden.": "Conversations could not be loaded.",
  "Filter für den Posteingang": "Inbox filters",
  "Regeln für den Posteingang": "Inbox rules",
  "Regeln der Arbeitsliste": "Queue rules",
  "VIP zuerst": "VIP first",
  "Käufer priorisieren": "Prioritize buyers",
  "Negative Stimmung markieren": "Flag negative sentiment",
  "Antworten nie automatisch senden": "Never send replies automatically",
  Hinweis: "Note",
  "FanMind zentralisiert Eingänge. Du prüfst jede Antwort und sendest sie selbst im Originalkanal.":
    "FanMind brings incoming messages together. You review every reply and send it yourself in the original channel.",
  "Lokale Arbeitsliste der Gespräche": "Local conversation queue",
  Kanal: "Channel",
  "Letzte Nachricht": "Latest message",
  Typ: "Type",
  Priorität: "Priority",
  "Wartet seit": "Waiting since",
  "KI-Status": "AI status",
  "Nächster Schritt": "Next step",
  "Workspace-Daten": "Workspace data",
  "Für diesen Kontakt ist noch kein Original-Chat-Link gespeichert.":
    "No original chat link is stored for this contact yet.",
  "Original-Link noch nicht verfügbar": "Original link not available yet",
  "Spätere Ereignisse können hier den Kommentar- oder Chat-Link liefern.":
    "Future events can provide the comment or chat link here.",
  Übernehmen: "Claim",
  Freigeben: "Release",
  "Antwort vorbereiten": "Prepare reply",
  "KI-Antwort vorschlagen": "Suggest AI reply",
  Eintrag: "entry",
  "Einträge": "entries",
  "Follow-up planen": "Plan follow-up",
  "Keine passenden Nachrichten gefunden.": "No matching messages found.",
  "Keine Einträge für diesen Filter.": "No queue entries for this filter.",
  "Passe den Suchbegriff an oder lösche die Suche, um alle passenden Einträge im Posteingang zu sehen.":
    "Change the search term or clear the search to see all matching inbox entries.",
  "Lege Fans oder offene Follow-ups an, um die manuelle Arbeitsliste zu füllen. Verbundene Messenger-Eingänge erscheinen hier, ohne dass Antworten automatisch gesendet werden.":
    "Add fans or open follow-ups to fill the manual work queue. Connected messenger messages appear here without sending replies automatically.",
  Alle: "All",
  Offen: "Open",
  Wartet: "Waiting",
  "Antwort fällig": "Reply due",
  "Hohe Priorität": "High priority",
  "Mit KI vorbereitet": "AI prepared",
  Erledigt: "Done",
  Archiviert: "Archived",
  Hoch: "High",
  Mittel: "Medium",
  Niedrig: "Low",
  Teilweise: "Partial",
  "Nicht bereit": "Not ready",
  "KI-ready": "AI ready",
  Käufer: "Buyer",
  Kommentar: "Comment",
  "Post-Kommentar": "Post comment",
  Formular: "Form",
  Notiz: "Note",
  Manuell: "Manual",
  Webformular: "Web form",
  "Kommentar öffnen": "Open comment",
  "Beitrag öffnen": "Open post",
  "Chat öffnen": "Open chat",
  "Original öffnen": "Open original",
  "Unbenannter Fan": "Unnamed fan",
  "Kein Handle hinterlegt": "No handle stored",
  "Gespräch ohne gespeicherte Vorschau.": "Conversation without a stored preview.",
  "Noch keine gespeicherte Eingangsnachricht. Kontext manuell einfügen.":
    "No stored incoming message yet. Add context manually.",
  "Vorschlag laden": "Load suggestion",
  "Info bereitstellen": "Provide information",
  "pro Fan dedupliziert": "deduplicated per fan",
  "auf Fan-Antwort": "waiting for fan reply",
  "Antwort fällig heute": "Reply due today",
  "aus Fälligkeitsdatum": "from due date",
  "Status, Tags, Follow-ups": "Status, tags, follow-ups",
  "Kontext + Tags vorhanden": "Context and tags available",
  "Ø Antwortzeit": "Average response time",
  "aus deinen Daten berechnet": "calculated from your data",
  Posteingang: "Inbox",
  "Team-Posteingang": "Team inbox",
  "Das Gespräch wurde dir zugewiesen.": "Conversation assigned to you.",
  "Das Gespräch wurde für das Team freigegeben.": "Conversation released to the team.",
  "Teamzugang im Nur-Lese-Modus: Zuweisen, Freigeben, Antworten vorbereiten und Follow-ups planen ist nur für den Workspace-Inhaber möglich.":
    "Read-only team access: assigning, releasing, preparing replies, and planning follow-ups is available only to the workspace owner.",
  "Das Gespräch konnte nicht eindeutig bestimmt werden.": "Conversation could not be identified unambiguously.",
  "Das Gespräch ist in diesem Workspace nicht verfügbar.": "Conversation is not available in this workspace.",
  "Zuweisung wurde nicht geändert. Bitte aktualisiere den Posteingang und versuche es erneut.":
    "Assignment was not changed. Refresh the inbox and try again.",
};

function inboxText(locale: FanMindLanguage, text: string): string {
  if (locale !== "en") return text;
  return inboxTranslations[text] ?? wt(locale, text);
}

type InboxQueueItem = {
  key: string;
  dedupeKey: string;
  contactId: string;
  fanName: string;
  handle: string;
  initials: string;
  tags: string[];
  channel: string;
  channelClass: string;
  channelPlatform: string | null;
  messagePreview: string;
  conversationType: string;
  segment: string;
  status: "Offen" | "Wartet" | "Erledigt" | "Archiviert";
  statusValue: string;
  conversationId?: string;
  assignedUserId?: string;
  assignmentSupported?: boolean;
  priority: "Hoch" | "Mittel" | "Warm" | "Normal" | "Niedrig";
  priorityScore: number;
  waitingMinutes: number;
  lastMessageAt?: string;
  owner: string;
  aiStatus: "KI-ready" | "Teilweise" | "Nicht bereit";
  nextStep: string;
  replyTargetUrl?: string;
  originalPreview?: string;
  sourceType?: "dm" | "comment" | "post" | "email" | "form" | "manual";
  conversationPlatform?: string | null;
  sourcePlatformLabel?: string;
  sourceContextKey?: string;
  unread: boolean;
  dueToday: boolean;
};

const filterChips: { label: string; value: InboxFilter }[] = [
  { label: "Alle", value: "all" },
  { label: "Offen", value: "open" },
  { label: "Wartet", value: "waiting" },
  { label: "Antwort fällig", value: "due" },
  { label: "Hohe Priorität", value: "high" },
  { label: "Mit KI vorbereitet", value: "ai" },
];

async function logout() {
  "use server";

  await signOutSupabaseServerSession();
  redirect("/");
}

function InboxWorkspace({
  workspace,
  userDisplayName,
  contacts,
  contactsError,
  followups,
  followupsError,
  followupCompletionRate,
  conversations,
  conversationsError,
  activeFilter,
  activeView,
  activeChannel,
  searchQuery,
  userEmail,
  userId,
  notice,
  locale,
}: InboxWorkspaceProps) {
  const memberReadOnly = workspace.role.trim().toLowerCase() !== "owner";
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigationForUser(
      "inbox",
      userEmail,
      locale,
      0,
      workspace.role,
    );
  const activeContactIds = new Set(contacts.map((contact) => contact.id));
  const activeFollowups = followups.filter((followup) =>
    activeContactIds.has(followup.contact_id),
  );
  const activeConversations = conversations.filter((conversation) =>
    activeContactIds.has(conversation.contact_id),
  );
  const queueItems = buildUnifiedInboxQueue(
    {
      conversations: buildConversationInboxQueue(activeConversations, contacts, locale),
      followups: buildInboxQueue(contacts, activeFollowups, locale),
    },
    (item) => ({
      dedupeKey: item.dedupeKey,
      priorityScore: item.priorityScore,
      waitingMinutes: item.waitingMinutes,
      stableKey: item.key,
    }),
  );
  const getViewItems = (view: InboxWorkspaceProps["activeView"]) =>
    queueItems.filter((item) =>
      matchesInboxView(item, view) && matchesInboxChannel(item, activeChannel),
    );
  const viewItems = sortInboxItemsForView(getViewItems(activeView), activeView);
  const visibleItems = filterQueueItems(viewItems, activeFilter, searchQuery);
  const kpis = getInboxKpis(viewItems, locale);
  const fanListHref = localizedWorkspaceHref("/fans#fans-list", locale);
  const inboxHref = (view: InboxWorkspaceProps["activeView"], filter: InboxFilter, channel = activeChannel) => {
    const params = new URLSearchParams({ view, filter });
    if (locale === "en") params.set("lang", "en");
    if (searchQuery) params.set("q", searchQuery);
    if (channel !== "all") params.set("channel", channel);
    return `/inbox?${params.toString()}`;
  };

  return (
    <WorkspaceShell
      workspaceName={workspace.name}
      userLabel={userDisplayName || workspace.name || inboxText(locale, "Nutzer")}
      planLabel={workspace.plan_id}
      planMeta={workspace.role}
      planStatus={inboxText(locale, "Aktiv")}
      mainNavigation={mainNavigation}
      settingsNavigation={settingsNavigation}
      savedViews={savedViews}
      header={{
        title: inboxText(locale, "Posteingang"),
        subtitle: inboxText(locale, "Priorisierte Arbeitsliste für eingehende Nachrichten, Follow-ups und KI-vorbereitete Antworten."),
        searchPlaceholder: inboxText(locale, "Suche nach Fan, Kanal, Nachricht, Segment …"),
        primaryActionLabel: inboxText(locale, "Zur Fanliste"),
        primaryActionHref: fanListHref,
      }}
      contactCount={getWorkspaceKpiStatsFromContacts(contacts).totalFans}
      openFollowupCount={activeFollowups.length}
      followupCompletionRate={followupCompletionRate}
      logoutAction={logout}
      locale={locale}
    >
      <div className={styles.inboxStack}>
        <section className={styles.introBar} aria-label={inboxText(locale, "Posteingang durchsuchen")}>
          <div>
            <p className={dashboardStyles.eyebrow}>{inboxText(locale, "Manuelle Arbeitsliste")}</p>
            <h2>{inboxText(locale, "Workspace-Daten und verbundene Messenger-Eingänge")}</h2>
            <p>
              {inboxText(locale, "Die Arbeitsliste zeigt gespeicherte Gespräche und ergänzt offene Follow-ups von Fans, für die noch kein Gespräch aufgeführt ist.")}
            </p>
          </div>
          <InboxSearchForm
            activeFilter={activeFilter}
            activeView={activeView}
            activeChannel={activeChannel}
            initialQuery={searchQuery}
            locale={locale}
          />
        </section>

        {getNoticeMessage(notice, locale) ? (
          <p className={styles.noticeCard} role="status">
            {getNoticeMessage(notice, locale)}
          </p>
        ) : null}
        {memberReadOnly ? (
          <p className={styles.noticeCard} role="status">
            {inboxText(locale, "Teamzugang im Nur-Lese-Modus: Zuweisen, Freigeben, Antworten vorbereiten und Follow-ups planen ist nur für den Workspace-Inhaber möglich.")}
          </p>
        ) : null}

        <section className={styles.kpiGrid} aria-label={inboxText(locale, "Kennzahlen zum Posteingang")}>
          {kpis.map((kpi) => (
            <article className={styles.kpiCard} key={kpi.label}>
              <span>{inboxText(locale, kpi.label)}</span>
              <strong>{kpi.value}</strong>
              <small>{inboxText(locale, kpi.meta)}</small>
            </article>
          ))}
        </section>

        <div className={styles.contentGrid}>
          <section className={styles.queueCard} aria-labelledby="queue-title">
            <div className={styles.queueHeader}>
              <div>
                <p className={dashboardStyles.eyebrow}>{inboxText(locale, "Gespräche")}</p>
                <h2 id="queue-title">
                  {inboxText(locale, "Offene Konversationen")}
                  {activeChannel !== "all" ? ` · ${inboxText(locale, getChannelLabel(activeChannel))}` : null}
                </h2>
              </div>
              <Link className={styles.secondaryLink} href={fanListHref}>
                {inboxText(locale, "Zur Fanliste")}
              </Link>
            </div>
            {activeChannel !== "all" ? (
              <Link className={styles.secondaryLink} href={inboxHref(activeView, activeFilter, "all")}>
                {inboxText(locale, "Alle Kanäle anzeigen")}
              </Link>
            ) : null}

            {contactsError ? (
              <ErrorBox
                title={inboxText(locale, "Kontakte konnten nicht geladen werden.")}
                message={locale === "en" ? "" : contactsError}
              />
            ) : null}
            {followupsError ? (
              <ErrorBox
                title={inboxText(locale, "Follow-ups konnten nicht geladen werden.")}
                message={locale === "en" ? "" : followupsError}
              />
            ) : null}
            {conversationsError ? (
              <ErrorBox
                title={inboxText(locale, "Gespräche konnten nicht geladen werden.")}
                message={locale === "en" ? "" : conversationsError}
              />
            ) : null}

            <nav className={`${styles.filterBar} ${styles.viewTabs}`} aria-label={inboxText(locale, "Eingangsart")}>
              {([
                ["all", "Alle"],
                ["chats", "Direktnachrichten"],
                ["comments", "Kommentare"],
              ] as const).map(([view, label]) => {
                const count = filterQueueItems(getViewItems(view), activeFilter, searchQuery).length;
                return (
                  <Link
                    key={view}
                    className={view === activeView ? styles.filterChipActive : styles.filterChip}
                    aria-current={view === activeView ? "page" : undefined}
                    aria-label={`${inboxText(locale, label)}, ${count} ${inboxText(locale, count === 1 ? "Eintrag" : "Einträge")}`}
                    href={inboxHref(view, activeFilter)}
                  >
                    {inboxText(locale, label)} <span className={styles.filterCount}>{count}</span>
                  </Link>
                );
              })}
            </nav>
            <p>{inboxText(locale, "Direktnachrichten und Kommentare unter Beiträgen bleiben getrennt. Antworten öffnet den Originalkanal; du sendest dort selbst.")}</p>
            <nav className={styles.filterBar} aria-label={inboxText(locale, "Filter für den Posteingang")}>
              {filterChips.map((chip) => (
                <Link
                  className={
                    chip.value === activeFilter
                      ? styles.filterChipActive
                      : styles.filterChip
                  }
                  href={inboxHref(activeView, chip.value)}
                  key={chip.value}
                >
                  {inboxText(locale, chip.label)}
                </Link>
              ))}
            </nav>

            {visibleItems.length ? (
              <QueueList
                items={visibleItems}
                userId={userId}
                locale={locale}
                readOnly={memberReadOnly}
                activeView={activeView}
                activeChannel={activeChannel}
              />
            ) : (
              <EmptyState hasSearch={Boolean(searchQuery)} locale={locale} />
            )}
          </section>

          <aside className={styles.sideRail} aria-label={inboxText(locale, "Regeln für den Posteingang")}>
            <InfoCard
              title={inboxText(locale, "Regeln der Arbeitsliste")}
              items={[
                inboxText(locale, "VIP zuerst"),
                inboxText(locale, "Käufer priorisieren"),
                inboxText(locale, "Negative Stimmung markieren"),
                inboxText(locale, "Antworten nie automatisch senden"),
              ]}
            />
            <div className={styles.noticeCard}>
              <h3>{inboxText(locale, "Hinweis")}</h3>
              <p>
                {inboxText(locale, "FanMind zentralisiert Eingänge. Du prüfst jede Antwort und sendest sie selbst im Originalkanal.")}
              </p>
            </div>
          </aside>
        </div>
      </div>
    </WorkspaceShell>
  );
}

function ErrorBox({ title, message }: { title: string; message: string }) {
  return (
    <p className={dashboardStyles.error}>
      <strong>{title}</strong>
      {message ? <span>{message}</span> : null}
    </p>
  );
}

function QueueList({
  items,
  userId,
  locale,
  readOnly,
  activeView,
  activeChannel,
}: {
  items: InboxQueueItem[];
  userId: string;
  locale: FanMindLanguage;
  readOnly: boolean;
  activeView: InboxWorkspaceProps["activeView"];
  activeChannel: InboxWorkspaceProps["activeChannel"];
}) {
  const waitingLabel = inboxText(locale, "Wartet seit");
  const ownerLabel = inboxText(locale, "Zuständig");
  const nextStepLabel = inboxText(locale, "Nächster Schritt");

  return (
    <div
      className={styles.queueTable}
      role="table"
      aria-label={inboxText(locale, "Lokale Arbeitsliste der Gespräche")}
    >
      <div className={`${styles.queueRow} ${styles.queueHead}`} role="row">
        <span>Fan</span>
        <span>{inboxText(locale, "Kanal")}</span>
        <span>{inboxText(locale, "Letzte Nachricht")}</span>
        <span>{inboxText(locale, "Typ")}</span>
        <span>Status</span>
        <span>{inboxText(locale, "Priorität")}</span>
        <span>{waitingLabel}</span>
        <span>{ownerLabel}</span>
        <span>{inboxText(locale, "KI-Status")}</span>
        <span>{nextStepLabel}</span>
        <span>Original</span>
      </div>
      {items.map((item) => (
        <div className={styles.queueRowWrap} key={item.key}>
          <Link
            className={styles.queueRowLink}
            href={getFanQueueHref(item, locale)}
          >
            <span className={styles.fanCell}>
              <span className={styles.avatar}>{item.initials}</span>
              <span>
                <strong>{item.fanName}</strong>
                <small>{item.handle}</small>
                <em>
                  {item.tags.slice(0, 2).join(" · ") || inboxText(locale, "Workspace-Daten")}
                </em>
              </span>
            </span>
            <span>
              <b
                className={`${styles.channelBadge} ${styles[item.channelClass]}`}
              >
                <PlatformLogo
                  label={wt(locale, getPlatformLogoLabel(item.channelPlatform))}
                  platform={item.channelPlatform}
                  size="sm"
                />
                {inboxText(locale, item.channel)}
              </b>
            </span>
            <span className={styles.messageCell}>
              {getInboxMessageTexts(item.messagePreview, item.originalPreview).map((text, index) =>
                index === 0 ? text : <small key={index}>{text}</small>,
              )}
            </span>
            <span>{inboxText(locale, item.conversationType)}</span>
            <span>{inboxText(locale, item.status)}</span>
            <span>
              <b
                className={`${styles.priorityBadge} ${
                  styles[`priority${item.priority}`]
                }`}
              >
                {inboxText(locale, item.priority)}
              </b>
            </span>
            <span data-label={waitingLabel}>{formatInboxWaitingTime(item.waitingMinutes, locale)}</span>
            <span data-label={ownerLabel}>{item.owner}</span>
            <span>
              <b className={styles.aiBadge}>{inboxText(locale, item.aiStatus)}</b>
            </span>
            <span className={styles.nextStep} data-label={nextStepLabel}>{inboxText(locale, item.nextStep)}</span>
          </Link>
          <div className={styles.originalCell}>
            {item.replyTargetUrl ? (
              <a
                className={styles.originalLink}
                href={item.replyTargetUrl}
                rel="noreferrer"
                target="_blank"
                title={inboxText(locale, "Auf der Plattform öffnen und dort selbst antworten")}
              >
                {inboxText(locale, "Antworten")} · {inboxText(locale, getOriginalActionLabel(
                  item.sourceType,
                  item.replyTargetUrl,
                  item.sourcePlatformLabel,
                ))}
              </a>
            ) : (
              <button
                className={styles.originalLinkDisabled}
                title={inboxText(locale, "Für diesen Kontakt ist noch kein Original-Chat-Link gespeichert.")}
                type="button"
                disabled
              >
                {inboxText(locale, ORIGINAL_LINK_FALLBACK)}
              </button>
            )}
            {!item.replyTargetUrl ? (
              <small>
                {inboxText(locale, ORIGINAL_LINK_FALLBACK)}. {inboxText(locale, "Spätere Ereignisse können hier den Kommentar- oder Chat-Link liefern.")}
              </small>
            ) : null}
            <div className={styles.rowActions}>
              {!readOnly && item.conversationId && item.assignmentSupported && !item.assignedUserId ? (
                <form
                  action={claimConversation}
                >
                  <input
                    name="conversation_id"
                    type="hidden"
                    value={item.conversationId}
                  />
                  <input name="lang" type="hidden" value={locale} />
                  <input name="channel" type="hidden" value={activeChannel} />
                  <button type="submit">
                    {inboxText(locale, "Übernehmen")}
                  </button>
                </form>
              ) : null}
              {!readOnly && item.conversationId && item.assignmentSupported && item.assignedUserId === userId ? (
                <form action={releaseConversation}>
                  <input
                    name="conversation_id"
                    type="hidden"
                    value={item.conversationId}
                  />
                  <input name="lang" type="hidden" value={locale} />
                  <input name="channel" type="hidden" value={activeChannel} />
                  <button type="submit">{inboxText(locale, "Freigeben")}</button>
                </form>
              ) : null}
              {readOnly ? null : (
                <>
                  <Link href={getFanQueueHref(item, locale, "reply")}>
                    {inboxText(locale, activeView === "comments" ? "KI-Antwort vorschlagen" : "Antwort vorbereiten")}
                  </Link>
                  <Link href={getFanQueueHref(item, locale, "followup")}>
                    {inboxText(locale, "Follow-up planen")}
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyState({ hasSearch, locale }: { hasSearch: boolean; locale: FanMindLanguage }) {
  return (
    <div className={dashboardStyles.emptyState}>
      <strong>
        {hasSearch
          ? inboxText(locale, "Keine passenden Nachrichten gefunden.")
          : inboxText(locale, "Keine Einträge für diesen Filter.")}
      </strong>
      <p>
        {hasSearch
          ? inboxText(locale, "Passe den Suchbegriff an oder lösche die Suche, um alle passenden Einträge im Posteingang zu sehen.")
          : inboxText(locale, "Lege Fans oder offene Follow-ups an, um die manuelle Arbeitsliste zu füllen. Verbundene Messenger-Eingänge erscheinen hier, ohne dass Antworten automatisch gesendet werden.")}
      </p>
    </div>
  );
}

function InfoCard({ title, items }: { title: string; items: string[] }) {
  return (
    <div className={styles.rulesCard}>
      <h3>{title}</h3>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function buildConversationInboxQueue(
  conversations: ConversationRow[],
  contacts: ContactRow[],
  locale: FanMindLanguage,
): InboxQueueItem[] {
  const contactsById = new Map(
    contacts.map((contact) => [contact.id, contact]),
  );

  const known = indexContacts(contacts);

  return conversations
    .map<InboxQueueItem | null>((conversation) => {
      const contact = contactsById.get(conversation.contact_id);
      if (!contact) return null;

      const tags = contact.tags ?? [];
      const priority = getConversationPriority(conversation.priority);
      const waitingMinutes = getWaitingMinutes(
        null,
        conversation.last_inbound_at ??
          conversation.updated_at ??
          conversation.created_at,
      );
      const channel = getChannelLabel(
        conversation.source_type ??
          conversation.source_platform ??
          contact.source_platform,
      );
      const sourceType = getSourceType(conversation.source_type);
      const replyTargetUrl = sourceType === "comment"
        ? buildReplyTargetAction(conversation).href ?? undefined
        : normalizeHttpUrl(conversation.reply_target_url) ?? normalizeHttpUrl(conversation.source_url);
      const originalSourceType = sourceType;

      return {
        key: conversation.id,
        dedupeKey: getFanGroupKey(contact, known),
        conversationId: conversation.id,
        assignedUserId: conversation.assigned_user_id ?? undefined,
        assignmentSupported: conversation.assignment_supported === true,
        contactId: contact.id,
        fanName: contact.display_name || contact.handle || inboxText(locale, "Unbenannter Fan"),
        handle: contact.handle || inboxText(locale, "Kein Handle hinterlegt"),
        initials: getInitials(contact.display_name || contact.handle),
        tags,
        channel,
        channelClass: getChannelClass(
          conversation.source_platform ?? contact.source_platform,
        ),
        channelPlatform:
          conversation.source_platform ?? contact.source_platform,
        conversationPlatform: conversation.source_platform,
        messagePreview:
          conversation.last_message_preview ||
          inboxText(locale, "Gespräch ohne gespeicherte Vorschau."),
        conversationType: formatConversationType(conversation.source_type),
        segment: getSegment(contact),
        status: formatConversationStatus(conversation.status),
        statusValue: conversation.status,
        priority,
        priorityScore: getPriorityScore(priority),
        waitingMinutes,
        lastMessageAt:
          conversation.last_inbound_at ??
          conversation.updated_at ??
          conversation.created_at ??
          undefined,
        owner: conversation.assigned_owner || inboxText(locale, "Team-Posteingang"),
        aiStatus: formatAiStatus(conversation.ai_status),
        nextStep: conversation.next_step || "Antwort vorbereiten",
        replyTargetUrl,
        originalPreview: conversation.original_text_excerpt ?? undefined,
        sourceType: originalSourceType,
        sourcePlatformLabel: channel,
        sourceContextKey: sourceType === "comment" || sourceType === "dm"
          ? getMessageSourceContext(conversation).contextKey : undefined,
        unread: Boolean(conversation.last_inbound_at),
        dueToday: false,
      } satisfies InboxQueueItem;
    })
    .filter((item): item is InboxQueueItem => Boolean(item))
    .sort(
      (a, b) =>
        b.priorityScore - a.priorityScore ||
        b.waitingMinutes - a.waitingMinutes,
    );
}

function getFanQueueHref(item: InboxQueueItem, locale: FanMindLanguage, focus?: string): string {
  const params = new URLSearchParams();
  if (focus) params.set("focus", focus);
  if (item.sourceContextKey) {
    params.set("source", item.sourceContextKey);
    if (item.channelPlatform) params.set("channel", item.channelPlatform);
  }
  const query = params.toString();
  return localizedWorkspaceHref(`/fans/${item.contactId}${query ? `?${query}` : ""}`, locale);
}

function buildInboxQueue(
  contacts: ContactRow[],
  followups: FollowupRow[],
  locale: FanMindLanguage,
): InboxQueueItem[] {
  const followupsByContact = new Map<string, FollowupRow[]>();

  for (const followup of followups) {
    if (followup.status && followup.status !== "open") {
      continue;
    }

    followupsByContact.set(followup.contact_id, [
      ...(followupsByContact.get(followup.contact_id) ?? []),
      followup,
    ]);
  }

  const itemsByFan = new Map<string, InboxQueueItem>();
  const known = indexContacts(contacts);

  for (const contact of contacts) {
    const contactFollowups = followupsByContact.get(contact.id) ?? [];
    if (!contactFollowups.length) continue;
    const item = createQueueItem(contact, contactFollowups, locale, getFanGroupKey(contact, known));
    const existing = itemsByFan.get(item.key);

    if (
      !existing ||
      item.priorityScore > existing.priorityScore ||
      item.waitingMinutes > existing.waitingMinutes
    ) {
      itemsByFan.set(item.key, item);
    }
  }

  return Array.from(itemsByFan.values()).sort(
    (a, b) =>
      b.priorityScore - a.priorityScore || b.waitingMinutes - a.waitingMinutes,
  );
}

function createQueueItem(
  contact: ContactRow,
  followups: FollowupRow[],
  locale: FanMindLanguage,
  fanKey: string,
): InboxQueueItem {
  const tags = contact.tags ?? [];
  const latestFollowup = followups[0];
  const priority = getPriority(contact, latestFollowup);
  const waitingMinutes = getWaitingMinutes(
    latestFollowup?.due_date,
    contact.updated_at ?? contact.created_at,
  );
  const hasContext = Boolean(
    contact.summary?.trim() || latestFollowup?.reason?.trim(),
  );
  const hasTags = tags.length > 0;
  const replyTargetUrl = getReplyTargetUrl(contact);
  const sourcePlatformLabel = getChannelLabel(contact.source_platform);

  return {
    key: fanKey,
    dedupeKey: fanKey,
    contactId: contact.id,
    fanName: contact.display_name || contact.handle || inboxText(locale, "Unbenannter Fan"),
    handle: contact.handle || inboxText(locale, "Kein Handle hinterlegt"),
    initials: getInitials(contact.display_name || contact.handle),
    tags,
    channel: getChannelLabel(contact.source_platform),
    channelClass: getChannelClass(contact.source_platform),
    channelPlatform: contact.source_platform,
    messagePreview:
      latestFollowup?.reason ||
      inboxText(locale, "Noch keine gespeicherte Eingangsnachricht. Kontext manuell einfügen."),
    conversationType: getConversationType(
      contact.source_platform,
      latestFollowup,
    ),
    segment: getSegment(contact),
    status: "Offen",
    statusValue: "open",
    priority,
    priorityScore: getPriorityScore(priority) + (latestFollowup ? 20 : 0),
    waitingMinutes,
    owner: inboxText(locale, "Team-Posteingang"),
    aiStatus:
      hasContext && hasTags
        ? "KI-ready"
        : hasContext
          ? "Teilweise"
          : "Nicht bereit",
    nextStep: latestFollowup
      ? "Antwort vorbereiten"
      : hasContext
        ? "Vorschlag laden"
        : "Info bereitstellen",
    replyTargetUrl,
    sourceType: getSourceType(contact.source_platform),
    sourcePlatformLabel,
    unread: Boolean(latestFollowup),
    dueToday: isDueToday(latestFollowup?.due_date),
  };
}

function getConversationPriority(
  value: string | null,
): InboxQueueItem["priority"] {
  if (value === "high") return "Hoch";
  if (value === "medium") return "Mittel";
  if (value === "low") return "Niedrig";
  return "Normal";
}

function formatConversationStatus(value: string): InboxQueueItem["status"] {
  if (value === "waiting") return "Wartet";
  if (value === "done") return "Erledigt";
  if (value === "archived") return "Archiviert";
  return "Offen";
}

function formatAiStatus(value: string | null): InboxQueueItem["aiStatus"] {
  if (value === "ready") return "KI-ready";
  if (value === "partial") return "Teilweise";
  return "Nicht bereit";
}

function formatConversationType(value: string | null): string {
  const labels: Record<string, string> = {
    dm: "DM",
    comment: "Kommentar",
    post_comment: "Post-Kommentar",
    post: "Post",
    email: "E-Mail",
    form: "Formular",
    note: "Notiz",
    manual: "Manuell",
  };
  return getChannelSourceLabel(value, labels[value ?? ""] ?? "DM");
}

function getPriority(
  contact: ContactRow,
  followup?: FollowupRow,
): InboxQueueItem["priority"] {
  const raw = `${followup?.priority ?? ""} ${contact.status ?? ""} ${(
    contact.tags ?? []
  ).join(" ")}`.toLowerCase();

  if (/high|hoch|urgent|vip|kritisch/.test(raw)) return "Hoch";
  if (/buyer|käufer|kaeufer|kunde/.test(raw)) return "Mittel";
  if (/warm|follow/.test(raw)) return "Warm";
  if (/low|niedrig|paused|inactive/.test(raw)) return "Niedrig";

  return "Normal";
}

function getPriorityScore(priority: InboxQueueItem["priority"]): number {
  return { Hoch: 100, Mittel: 75, Warm: 60, Normal: 40, Niedrig: 10 }[priority];
}

function getSegment(contact: ContactRow): string {
  const raw =
    `${contact.status ?? ""} ${(contact.tags ?? []).join(" ")}`.toLowerCase();

  if (raw.includes("vip")) return "VIP";
  if (/buyer|käufer|kaeufer|kunde/.test(raw)) return "Käufer";
  if (/event|show|meet/.test(raw)) return "Event";
  if (raw.includes("warm")) return "Warm";

  return "Fan";
}

function getChannelLabel(value: string | null): string {
  const preparedLabel = getChannelSourceLabel(value, "");
  if (preparedLabel) return preparedLabel;

  const labels: Record<string, string> = {
    facebook: "Facebook",
    messenger: "Messenger",
    facebook_messenger: "Messenger",
    instagram: "Instagram",
    whatsapp: "WhatsApp",
    email: "E-Mail",
    form: "Webformular",
    webform: "Webformular",
    manual: "Manuell",
    tiktok: "TikTok",
    telegram: "Telegram",
    telegram_messages: "Telegram",
  };

  return labels[(value ?? "manual").toLowerCase()] ?? "Manuell";
}

function getReplyTargetUrl(contact: ContactRow): string | undefined {
  const metadata = contact as ContactRow & Record<string, unknown>;

  for (const key of [
    "source_url",
    "reply_target_url",
    "external_thread_url",
    "external_message_url",
    "replyTargetUrl",
  ]) {
    const value = metadata[key];

    const url = normalizeHttpUrl(typeof value === "string" ? value : undefined);
    if (url) return url;
  }

  return undefined;
}

function getSourceType(source: string | null): InboxQueueItem["sourceType"] {
  const value = (source ?? "").toLowerCase();

  const preparedType = getChannelSourceInteractionType(value);
  if (preparedType === "comment") return "comment";
  if (preparedType === "message") return "dm";
  if (value.includes("mail")) return "email";
  if (value.includes("form") || value.includes("web")) return "form";
  if (
    value.includes("post") &&
    (value.includes("comment") || value.includes("kommentar"))
  )
    return "post";
  if (value.includes("comment") || value.includes("kommentar"))
    return "comment";
  if (value.includes("post")) return "post";
  if (value.includes("manual") || !value) return "manual";

  return "dm";
}

function getOriginalActionLabel(
  sourceType?: InboxQueueItem["sourceType"],
  url?: string,
  platform?: string,
): string {
  const prepared = getChannelSourceConfig(platform);
  if (prepared)
    return getChannelSourceActionLabel(prepared.sourceType, Boolean(url));

  const normalized = `${sourceType ?? ""} ${platform ?? ""}`.toLowerCase();

  if (!url) return ORIGINAL_LINK_FALLBACK;
  if (normalized.includes("comment") || normalized.includes("kommentar"))
    return "Kommentar öffnen";
  if (normalized.includes("post")) return "Beitrag öffnen";
  if (
    normalized.includes("dm") ||
    normalized.includes("message") ||
    normalized.includes("messenger")
  )
    return "Chat öffnen";

  return "Original öffnen";
}

function getChannelClass(value: string | null): string {
  const channel = (value ?? "manual").toLowerCase();

  if (channel.includes("instagram")) return "channelInstagram";
  if (channel.includes("facebook") || channel.includes("messenger"))
    return "channelInstagram";
  if (channel.includes("whatsapp")) return "channelWhatsapp";
  if (channel.includes("telegram")) return "channelManual";
  if (channel.includes("tiktok")) return "channelManual";
  if (channel.includes("email")) return "channelEmail";
  if (channel.includes("form")) return "channelForm";

  return "channelManual";
}

function getConversationType(
  source: string | null,
  followup?: FollowupRow,
): string {
  if (!followup) return "Manuell";

  const value = (source ?? "").toLowerCase();

  const preparedLabel = getChannelSourceLabel(value, "");
  if (preparedLabel) return preparedLabel;
  if (value.includes("email")) return "E-Mail";
  if (value.includes("form")) return "Formular";
  if (
    value.includes("post") &&
    (value.includes("comment") || value.includes("kommentar"))
  )
    return "Post-Kommentar";
  if (value.includes("comment") || value.includes("kommentar"))
    return "Kommentar";
  if (
    value.includes("instagram") ||
    value.includes("whatsapp") ||
    value.includes("tiktok") ||
    value.includes("telegram")
  ) {
    return "DM";
  }

  return "Notiz";
}

function getWaitingMinutes(
  dueDate?: string | null,
  fallbackDate?: string | null,
): number {
  const value = dueDate ? `${dueDate}T00:00:00Z` : fallbackDate;

  if (!value) return 0;

  return Math.max(
    0,
    Math.floor((Date.now() - new Date(value).getTime()) / 60000),
  );
}

function isDueToday(value?: string | null): boolean {
  if (!value) return false;

  return value <= new Date().toISOString().slice(0, 10);
}

function getInitials(value?: string | null): string {
  const parts = (value ?? "FM")
    .replace(/^@/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);

  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "FM"
  );
}

function filterQueueItems(
  items: InboxQueueItem[],
  filter: InboxFilter,
  query: string,
): InboxQueueItem[] {
  const normalizedQuery = query.trim().toLowerCase();

  return items.filter((item) => {
    const matchesFilter =
      (filter === "all" && item.statusValue !== "done") ||
      (filter === "open" && item.statusValue === "open") ||
      (filter === "waiting" && item.statusValue === "waiting") ||
      (filter === "due" && item.dueToday) ||
      (filter === "high" && item.priority === "Hoch") ||
      (filter === "ai" && item.aiStatus === "KI-ready") ||
      (filter === "done" && item.statusValue === "done");

    if (!matchesFilter) return false;
    if (!normalizedQuery) return true;

    return [
      item.fanName,
      item.handle,
      item.channel,
      item.messagePreview,
      item.segment,
      ...item.tags,
    ]
      .join(" ")
      .toLowerCase()
      .includes(normalizedQuery);
  });
}

function getInboxKpis(items: InboxQueueItem[], locale: FanMindLanguage) {
  const responseReady = items.filter(
    (item) => item.aiStatus === "KI-ready",
  ).length;
  const averageMinutes = items.length
    ? Math.round(
        items.reduce((sum, item) => sum + item.waitingMinutes, 0) /
          items.length,
      )
    : 0;

  return [
    {
      label: "Offene Konversationen",
      value: String(items.length),
      meta: "je Gespräch / Beitrag",
    },
    {
      label: "Wartet",
      value: String(
        items.filter((item) => item.statusValue === "waiting").length,
      ),
      meta: "auf Fan-Antwort",
    },
    {
      label: "Antwort fällig heute",
      value: String(items.filter((item) => item.dueToday).length),
      meta: "aus Fälligkeitsdatum",
    },
    {
      label: "Hohe Priorität",
      value: String(items.filter((item) => item.priority === "Hoch").length),
      meta: "Status, Tags, Follow-ups",
    },
    {
      label: "Mit KI vorbereitet",
      value: String(responseReady),
      meta: "Kontext + Tags vorhanden",
    },
    {
      label: "Ø Antwortzeit",
      value: formatInboxAverageResponseTime(averageMinutes, locale),
      meta: "aus deinen Daten berechnet",
    },
  ];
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

function normalizeParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function normalizeFilter(value: string): InboxFilter {
  return filterChips.some((chip) => chip.value === value)
    ? (value as InboxFilter)
    : "all";
}

export default async function InboxPage({ searchParams }: InboxPageProps) {
  const params = await searchParams;
  let authorized;
  try {
    authorized = await requireAuthorizedWorkspaceMember();
  } catch (error) {
    if (error instanceof WorkspaceAuthorizationError) {
      if (error.code === "unauthenticated") redirect("/login");
      if (error.code === "workspace_inactive") {
        redirect("/workspace/access-paused");
      }
      if (error.message === "TEMPORARY_DEMO_DELETED") {
        redirect("/login?demo_deleted=1");
      }
      redirect("/onboarding");
    }
    throw error;
  }
  const { user, workspace } = authorized;
  const preActivationRedirect = getPreActivationRedirect(workspace, user.email);
  if (preActivationRedirect) redirect(preActivationRedirect);
  const locale = await resolveWorkspaceLocale({
    lang: params?.lang,
    user,
  });
  const contactsResult = workspace
    ? await getWorkspaceContacts(workspace.id)
    : null;
  const followupsResult = workspace
    ? await getWorkspaceOpenFollowups(workspace.id)
    : null;
  const followupKpis = workspace
    ? await getWorkspaceFollowupKpis(workspace.id)
    : null;
  const conversationsResult = workspace
    ? await getWorkspaceConversations(workspace.id)
    : null;

  return (
    <main className={dashboardStyles.page}>
      {workspace ? (
        <InboxWorkspace
          workspace={workspace}
          userDisplayName={getUserDisplayName(
            user.user_metadata,
            workspace.name,
          )}
          contacts={contactsResult?.contacts ?? []}
          contactsError={contactsResult?.error?.message}
          followups={followupsResult?.followups ?? []}
          followupsError={followupsResult?.error?.message}
          followupCompletionRate={followupKpis?.followupCompletionRate ?? null}
          conversations={conversationsResult?.conversations ?? []}
          conversationsError={conversationsResult?.error?.message}
          activeFilter={normalizeFilter(normalizeParam(params?.filter))}
          activeView={normalizeInboxView(normalizeParam(params?.view))}
          activeChannel={normalizeInboxChannel(normalizeParam(params?.channel))}
          searchQuery={normalizeParam(params?.q)}
          userEmail={user.email}
          userId={user.id}
          notice={normalizeParam(params?.notice)}
          locale={locale}
        />
      ) : null}
    </main>
  );
}

function getNoticeMessage(notice: string, locale: FanMindLanguage): string | null {
  const messages: Record<string, string> = {
    conversation_claimed: "Das Gespräch wurde dir zugewiesen.",
    conversation_released: "Das Gespräch wurde für das Team freigegeben.",
    conversation_missing: "Das Gespräch konnte nicht eindeutig bestimmt werden.",
    conversation_forbidden: "Das Gespräch ist in diesem Workspace nicht verfügbar.",
    assignment_failed:
      "Zuweisung wurde nicht geändert. Bitte aktualisiere den Posteingang und versuche es erneut.",
  };

  return Object.hasOwn(messages, notice)
    ? inboxText(locale, messages[notice])
    : null;
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { FirstStepsCard } from "@/components/FirstSteps";
import { mayShowFirstSteps, type FirstStepSignals } from "@/lib/firstSteps";
import { getPreActivationRedirect } from "@/lib/preActivation";
import {
  getSupabaseServerUser,
  getArchivedWorkspaceContacts,
  getWorkspaceContacts,
  getWorkspaceConversationMessages,
  getWorkspaceFirstStepSignals,
  getWorkspaceOpenFollowups,
  getWorkspaceUnseenInboundMessages,
  isContactMergeAvailable,
  signOutSupabaseServerSession,
  type ContactRow,
  type FollowupRow,
  type ConversationMessageRow,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import { getUserAuthorizedWorkspaceDashboard } from "@/lib/workspaceAuthorization";
import { getPlatformLogoLabel, PlatformLogo } from "@/components/PlatformLogo";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { getWorkspaceNavigationForUser } from "@/lib/workspaceNavigation";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { isFeatureOn } from "@/lib/featureSwitches";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { wt } from "@/lib/workspaceCopy";
import { isErrorNoticeCode } from "@/lib/manualEntry.mjs";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import {
  getWorkspaceFollowupKpis,
  getWorkspaceKpiStatsFromContacts,
  type FollowupCompletionRate,
} from "@/lib/workspaceKpiStats";
import { getFanGroupKey, indexContacts } from "@/lib/fanIdentity";
import { pickPrimaryContact } from "@/lib/contactDeletionScope.mjs";
import dashboardStyles from "../dashboard/dashboard.module.css";
import {
  archiveFan,
  createFan,
  mergeFanContacts,
  restoreFan,
  updateFan,
} from "./actions";
import { ConfirmSubmitButton } from "./ConfirmSubmitButton";
import { MergeTargetFields } from "./MergeTargetFields";
import { DialogKeyboard } from "./DialogKeyboard";
import { TopFanToggleForm } from "./TopFanToggleForm";
import {
  PLATFORM_OPTIONS,
  formatPlatformLabel,
  normalizePlatform,
  type PlatformValue,
} from "@/lib/contactPlatform";
import styles from "./fans.module.css";
import {
  filterFanGroupsByTag,
  findPossibleDuplicates,
  getAvailableFanTags,
  getFansListHref,
  FAN_STATUS_LABELS,
  isProviderHandle,
  normalizeFanTag,
} from "./filtering.mjs";
import { FanListForm } from "./FanListForm";
import { buildFanLists, FAN_LISTS, getActiveFanList, type FanListKey } from "./fanLists.mjs";

export { generateAccountMetadata as generateMetadata } from "../settings/accountMetadata";

type FansWorkspaceProps = {
  workspace: WorkspaceDashboardRow;
  userDisplayName: string;
  contacts: ContactRow[];
  contactsError?: string;
  followups: FollowupRow[];
  followupsError?: string;
  openFollowupCount: number;
  followupCompletionRate: FollowupCompletionRate | null;
  unseenMessages: ConversationMessageRow[];
  conversationMessages: ConversationMessageRow[];
  conversationMessagesError?: string;
  unseenMessagesError?: string;
  activeChannel: PlatformValue | "all";
  activeTag: string;
  activeList: FanListKey | "";
  searchQuery: string;
  editContactId: string;
  mergeAvailable: boolean;
  mergeContactId: string;
  archivedContacts: ContactRow[] | null;
  notice?: string;
  activePlatformsNotice?: string;
  archivedChannelsNotice?: string;
  locale: FanMindLanguage;
  userEmail: string | null | undefined;
  firstStepSignals: FirstStepSignals | null;
};

type FansPageProps = {
  searchParams?: Promise<{
    channel?: string | string[];
    notice?: string | string[];
    active?: string | string[];
    archived?: string | string[];
    lang?: string | string[];
    q?: string | string[];
    tag?: string | string[];
    list?: string | string[];
    edit?: string | string[];
    merge?: string | string[];
    view?: string | string[];
  }>;
};

type ListView = {
  channel: PlatformValue | "all";
  searchQuery: string;
  tag: string;
  list: FanListKey | "";
  locale: FanMindLanguage;
};

type FanGroup = {
  key: string;
  displayName: string;
  primaryContact: ContactRow;
  contacts: ContactRow[];
  handles: string[];
  platforms: PlatformValue[];
  tags: string[];
  latestCreatedAt: string | null;
  nextFollowup: FollowupRow | null;
  hasUnseenMessages: boolean;
  isTopFan: boolean;
};

const channelFilters = [
  { value: "all", label: "Alle" },
  ...PLATFORM_OPTIONS.filter((option) => option.value !== "manual"),
] as const;

/** Connected channels keep their filter; the others appear as soon as a fan uses them. */
const connectedChannelFilters = new Set<string>(["all", "facebook", "instagram"]);

async function logout() {
  "use server";

  await signOutSupabaseServerSession();
  redirect("/");
}

function FansWorkspace({
  workspace,
  userDisplayName,
  contacts,
  contactsError,
  followups,
  followupsError,
  openFollowupCount,
  followupCompletionRate,
  unseenMessages,
  conversationMessages,
  conversationMessagesError,
  unseenMessagesError,
  activeChannel,
  activeTag,
  activeList,
  searchQuery,
  editContactId,
  mergeAvailable,
  mergeContactId,
  archivedContacts,
  notice,
  activePlatformsNotice,
  archivedChannelsNotice,
  locale,
  userEmail,
  firstStepSignals,
}: FansWorkspaceProps) {
  const memberReadOnly = workspace.role.trim().toLowerCase() !== "owner";
  const dueFollowupCount = countDueOrOverdueOpenFollowups(followups);
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigationForUser(
      "fans",
      userEmail,
      locale,
      dueFollowupCount,
      workspace.role,
    );
  const userLabel = userDisplayName || workspace.name || (locale === "en" ? "User" : "Nutzer");
  const fanGroups = groupContactsByFan(
    contacts,
    followups,
    unseenMessages,
    conversationMessages,
    locale,
  );
  const tagOptions = getAvailableFanTags(contacts);
  const channelFilteredFanGroups = filterFanGroupsByChannel(fanGroups, activeChannel);
  const tagFilteredFanGroups = filterFanGroupsByTag(channelFilteredFanGroups, activeTag);
  const fanLists = isFeatureOn("fanLists")
    ? buildFanLists({ groups: fanGroups, messages: conversationMessages, now: new Date() })
    : null;
  const listedKeys = activeList ? fanLists?.[activeList] : undefined;
  const visibleFanGroups = filterFanGroupsBySearch(tagFilteredFanGroups, searchQuery).filter(
    ({ key }) => !listedKeys || listedKeys.has(key),
  );

  // A list that is unknown right now filters nothing and is not kept in the links.
  const shownList: FanListKey | "" = listedKeys ? activeList : "";
  const listView = { channel: activeChannel, searchQuery, tag: activeTag, list: shownList, locale };
  const findGroup = (contactId: string) =>
    contactId
      ? fanGroups.find((group) => group.contacts.some(({ id }) => id === contactId))
      : undefined;
  const editGroup = memberReadOnly ? undefined : findGroup(editContactId);
  const possibleDuplicates = memberReadOnly
    ? []
    : findPossibleDuplicates(
        fanGroups.map((group) => ({
          key: group.key,
          name: group.primaryContact.display_name,
          handles: readableHandles(group.handles),
          group,
        })),
      ).map((entries) => entries.map(({ group }) => group));

  const noticeText = notice
    ? formatNotice(notice, locale, activePlatformsNotice, archivedChannelsNotice)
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
        title: wt(locale, "Fans"),
        subtitle: wt(locale, "Willkommen zurück 👋"),
        searchPlaceholder: wt(locale, "Suche nach Name, Tag, Kanal, Sprache ..."),
        ...(memberReadOnly
          ? {}
          : {
              primaryActionLabel: wt(locale, "+ Neuer Fan"),
              primaryActionHref: "#new-fan-modal",
            }),
        searchAction: "/fans",
        searchValue: searchQuery,
        hiddenSearchParams: {
          ...(activeChannel !== "all" ? { channel: activeChannel } : {}),
          ...(activeTag ? { tag: activeTag } : {}),
          ...(shownList ? { list: shownList } : {}),
          ...(locale === "en" ? { lang: locale } : {}),
        },
      }}
      contactCount={getWorkspaceKpiStatsFromContacts(contacts).totalFans}
      openFollowupCount={openFollowupCount}
      followupCompletionRate={followupCompletionRate}
      logoutAction={logout}
      locale={locale}
    >
      <div className={styles.fansStack}>
        <section
          className={`${dashboardStyles.moduleCard} ${styles.fansListCard}`}
          id="fans-list"
          aria-label={wt(locale, "Fans-Liste")}
        >
          {memberReadOnly ? (
            <p className={styles.successNotice} role="status">{wt(locale, "Teamzugang im Nur-Lese-Modus: Fans, Nachrichten, Kontaktwissen und Follow-ups können angesehen, aber nicht verändert werden.")}</p>
          ) : null}
          {notice && noticeText ? (
            <p
              className={
                isErrorNotice(notice)
                  ? dashboardStyles.error
                  : styles.successNotice
              }
            >
              {noticeText}
            </p>
          ) : null}
          {contactsError ? (
            <p className={dashboardStyles.error}>
              <strong>{wt(locale, "Kontakte konnten nicht geladen werden.")}</strong>
              {locale === "en" ? null : <span>{contactsError}</span>}
            </p>
          ) : null}
          {followupsError ? (
            <p className={dashboardStyles.error}>
              <strong>{wt(locale, "Follow-ups konnten nicht geladen werden.")}</strong>
              {locale === "en" ? null : <span>{followupsError}</span>}
            </p>
          ) : null}
          {conversationMessagesError ? (
            <p className={dashboardStyles.error}>
              <strong>{wt(locale, "Nachrichten konnten nicht geladen werden.")}</strong>
              {locale === "en" ? null : <span>{conversationMessagesError}</span>}
            </p>
          ) : null}
          {unseenMessagesError ? (
            <p className={dashboardStyles.error}>
              <strong>{wt(locale, "Neue Nachrichten konnten nicht geladen werden.")}</strong>
              {locale === "en" ? null : <span>{unseenMessagesError}</span>}
            </p>
          ) : null}
          {firstStepSignals && !archivedContacts ? (
            <FirstStepsCard contacts={contacts} locale={locale} signals={firstStepSignals} />
          ) : null}
          {archivedContacts ? (
            <ArchivedFans contacts={archivedContacts} locale={locale} />
          ) : fanGroups.length ? (
            <>
              <PossibleDuplicates
            mergeAvailable={mergeAvailable}
                groups={possibleDuplicates}
                listView={listView}
                locale={locale}
              />
              {fanLists && !conversationMessagesError && !followupsError ? (
                <FanLists lists={fanLists} listView={listView} />
              ) : null}
              <div className={styles.listToolbar}>
                <div className={styles.filterControls}>
                  <ChannelFilters
                    usedChannels={new Set(fanGroups.flatMap((group) => group.platforms))}
                    activeChannel={activeChannel}
                    activeTag={activeTag}
                    activeList={shownList}
                    searchQuery={searchQuery}
                    locale={locale}
                  />
                  <TagFilter
                    activeChannel={activeChannel}
                    activeTag={activeTag}
                    activeList={shownList}
                    searchQuery={searchQuery}
                    tagOptions={tagOptions}
                    locale={locale}
                  />
                </div>
              </div>
              {fanLists && !memberReadOnly && visibleFanGroups.length ? (
                <FanListForm locale={locale} returnTo={getFansListHref(listView)} tagOptions={tagOptions} />
              ) : null}
              {visibleFanGroups.length ? (
                <FansTable
                  fanGroups={visibleFanGroups}
                  locale={locale}
                  readOnly={memberReadOnly}
                  listView={listView}
                />
              ) : (
                <div className={dashboardStyles.emptyState}>
                  <strong>{wt(locale, "Keine Fans gefunden.")}</strong>
                  <p>{wt(locale, shownList ? "Auf dieser Liste steht gerade niemand, der zu deinen Filtern passt." : "Passe Suche, Kanal- oder Tagfilter an, um wieder Fans zu sehen.")}</p>
                  <Link
                    className={dashboardStyles.secondaryButton}
                    href={getFansListHref({ locale })}
                  >{wt(locale, "Alle Filter zurücksetzen")}</Link>
                </div>
              )}
            </>
          ) : (
            <FansEmptyState locale={locale} readOnly={memberReadOnly} />
          )}
          {memberReadOnly || archivedContacts ? null : (
            <p className={styles.archiveLinkRow}>
              <Link className={styles.filterResetLink} href={getFansListHref({ locale, archive: true })}>
                {wt(locale, "Archivierte Fans ansehen")}
              </Link>
            </p>
          )}
        </section>

        {memberReadOnly ? null : (
          <section
            className={styles.modalOverlay}
            id="new-fan-modal"
            aria-labelledby="new-fan-title"
            role="dialog"
            aria-modal="true"
          >
          <div className={styles.modalCard}>
            <div className={styles.modalHeader}>
              <div>
                <p className={dashboardStyles.eyebrow}>{wt(locale, "Manuell anlegen")}</p>
                <h2 id="new-fan-title">{wt(locale, "+ Neuer Fan")}</h2>
              </div>
              <a
                className={styles.modalClose}
                href="#fans-list"
                aria-label={wt(locale, "Modal schließen")}
              >
                ×
              </a>
            </div>
            <form className={styles.formGrid} action={createFan}>
              <div className={styles.fieldWide}>
                <label htmlFor="display_name">Name</label>
                <input
                  id="display_name"
                  name="display_name"
                  required
                  placeholder={wt(locale, "z. B. Gerhard Müller")}
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="handle">{wt(locale, "Handle optional")}</label>
                <input id="handle" name="handle" placeholder="@gerhard" />
              </div>
              <div className={styles.fieldFull}>
                <span className={styles.groupLabel}>{wt(locale, "Plattformen/Quellen")}</span>
                <PlatformCheckboxes locale={locale} selectedPlatforms={["manual"]} />
                <p className={styles.fieldHint}>{wt(locale, "Mindestens ein Kanal ist Pflicht. Für jeden gewählten Kanal wird ein eigener Kontakteintrag angelegt.")}</p>
              </div>
              <div className={styles.field}>
                <label htmlFor="language">{wt(locale, "Sprache")}</label>
                <select id="language" name="language" defaultValue="de">
                  <option value="de">{wt(locale, "Deutsch")}</option>
                  <option value="en">{wt(locale, "Englisch")}</option>
                  <option value="fr">{wt(locale, "Französisch")}</option>
                </select>
              </div>
              <div className={styles.field}>
                <label htmlFor="status">Status</label>
                <select id="status" name="status" defaultValue="new">
                  <option value="new">{wt(locale, "Neu")}</option>
                  <option value="active">{wt(locale, "Aktiv")}</option>
                  <option value="warm">Warm</option>
                  <option value="follow_up">Follow-up</option>
                  <option value="paused">{wt(locale, "Pausiert")}</option>
                </select>
              </div>
              <div className={styles.fieldFull}>
                <label htmlFor="tags">Tags</label>
                <input
                  id="tags"
                  name="tags"
                  placeholder={wt(locale, "Kommagetrennt, z. B. VIP, Newsletter, Berlin")}
                />
              </div>
              <div className={styles.fieldFull}>
                <label htmlFor="summary">{wt(locale, "Summary/Notiz")}</label>
                <textarea
                  id="summary"
                  name="summary"
                  placeholder={wt(locale, "Kurze manuelle Notiz zum Fan.")}
                />
                <p className={styles.fieldHint}>{wt(locale, "Wird nur im aktuellen Workspace gespeichert und löst keinen Versand aus.")}</p>
              </div>
              <div className={styles.formActions}>
                <a
                  className={dashboardStyles.secondaryButton}
                  href="#fans-list"
                >{wt(locale, "Abbrechen")}</a>
                <button type="submit" className={dashboardStyles.primaryButton}>{wt(locale, "Kontakt speichern")}</button>
              </div>
            </form>
          </div>
          </section>
        )}

        {editGroup ? (
          <EditFanModal
            allGroups={fanGroups}
            closeHref={getFansListHref(listView)}
            group={editGroup}
            locale={locale}
            key={`${getEditModalKey(editGroup)}:${mergeContactId}`}
            mergeAvailable={mergeAvailable}
            mergeTarget={findGroup(mergeContactId)}
          />
        ) : null}
      </div>
    </WorkspaceShell>
  );
}

const fanListLabels: Record<FanListKey, { label: string; hint: string }> = {
  waiting: { label: "Warten auf Antwort", hint: "Die letzte gespeicherte Nachricht kam vom Fan." },
  due: { label: "Follow-up fällig", hint: "Ein Follow-up ist heute oder schon länger fällig." },
  new: { label: "Neu dazugekommen", hint: "In den letzten 7 Tagen angelegt." },
  quiet: {
    label: "Lange nichts gehört",
    hint: "Seit mehr als 30 Tagen keine Nachricht. Fans mit „Nicht drängen“ oder „Pausiert“ sind nicht dabei.",
  },
  top: { label: "Top-Fans", hint: "Von dir als Top-Fan markiert." },
};

function FanLists({
  lists,
  listView,
}: {
  lists: ReturnType<typeof buildFanLists>;
  listView: ListView;
}) {
  const { locale, list: active } = listView;
  return (
    <nav className={styles.fanLists} aria-label={wt(locale, "Fertige Listen")}>
      {FAN_LISTS.map((list) => {
        const fans = lists[list];
        if (!fans) return null;
        const isActive = list === active;
        return (
          <Link
            aria-current={isActive ? "page" : undefined}
            className={`${styles.channelChip} ${isActive ? styles.channelChipActive : ""}`}
            href={getFansListHref({ ...listView, list: isActive ? "" : list })}
            key={list}
            title={wt(locale, fanListLabels[list].hint)}
          >
            {wt(locale, fanListLabels[list].label)} ({fans.size})
          </Link>
        );
      })}
      {active ? <p className={styles.filterStatus}>{wt(locale, fanListLabels[active].hint)}</p> : null}
    </nav>
  );
}

function ChannelFilters({
  activeChannel,
  activeTag,
  activeList,
  usedChannels,
  searchQuery,
  locale,
}: {
  usedChannels: ReadonlySet<string>;
  activeChannel: PlatformValue | "all";
  activeTag: string;
  activeList: FanListKey | "";
  searchQuery: string;
  locale: FanMindLanguage;
}) {
  return (
    <nav className={styles.channelFilters} aria-label={wt(locale, "Kanalfilter")}>
      {channelFilters.map((filter) => {
        const isActive = filter.value === activeChannel;
        if (
          !isActive &&
          !showUnfinished.plannedChannels &&
          !connectedChannelFilters.has(filter.value) &&
          !usedChannels.has(filter.value)
        ) {
          return null;
        }
        const href = getFansListHref({
          channel: filter.value,
          searchQuery,
          tag: activeTag,
          list: activeList,
          locale,
        });

        return (
          <Link
            aria-current={isActive ? "page" : undefined}
            className={`${styles.channelChip} ${isActive ? styles.channelChipActive : ""}`}
            href={href}
            key={filter.value}
          >
            {filter.value === "all" ? null : (
              <PlatformLogo
                label={wt(locale, getPlatformLogoLabel(filter.value))}
                platform={filter.value}
                size="sm"
              />
            )}
            {wt(locale, filter.label)}
          </Link>
        );
      })}
    </nav>
  );
}

function TagFilter({
  activeChannel,
  activeTag,
  activeList,
  searchQuery,
  tagOptions,
  locale,
}: {
  activeChannel: PlatformValue | "all";
  activeTag: string;
  activeList: FanListKey | "";
  searchQuery: string;
  tagOptions: string[];
  locale: FanMindLanguage;
}) {
  const selectedTag = tagOptions.find(
    (tag) => normalizeFanTag(tag) === normalizeFanTag(activeTag),
  );
  const unknownTag = Boolean(activeTag && !selectedTag);
  const hasActiveFilters =
    activeChannel !== "all" || Boolean(searchQuery.trim()) || Boolean(activeTag) || Boolean(activeList);

  return (
    <div className={styles.tagFilterWrap}>
      <form className={styles.tagFilter} action="/fans#fans-list" method="get">
        <label htmlFor="fans-tag-filter">{wt(locale, "Tag")}</label>
        <select
          aria-describedby={unknownTag ? "fans-tag-filter-status" : undefined}
          aria-invalid={unknownTag || undefined}
          defaultValue={selectedTag ?? ""}
          disabled={!tagOptions.length}
          id="fans-tag-filter"
          name="tag"
        >
          <option value="">{wt(locale, "Alle Tags")}</option>
          {tagOptions.map((tag) => (
            <option key={normalizeFanTag(tag)} value={tag}>
              {tag}
            </option>
          ))}
        </select>
        {activeChannel !== "all" ? (
          <input name="channel" type="hidden" value={activeChannel} />
        ) : null}
        {searchQuery.trim() ? (
          <input name="q" type="hidden" value={searchQuery.trim()} />
        ) : null}
        {activeList ? <input name="list" type="hidden" value={activeList} /> : null}
        {locale === "en" ? <input name="lang" type="hidden" value={locale} /> : null}
        <button
          className={dashboardStyles.secondaryButton}
          disabled={!tagOptions.length}
          type="submit"
        >
          {wt(locale, "Tag anwenden")}
        </button>
      </form>
      {activeTag ? (
        <Link
          className={styles.filterResetLink}
          href={getFansListHref({
            channel: activeChannel,
            searchQuery,
            list: activeList,
            locale,
          })}
        >
          {wt(locale, "Tag zurücksetzen")}
        </Link>
      ) : null}
      {hasActiveFilters ? (
        <Link className={styles.filterResetLink} href={getFansListHref({ locale })}>
          {wt(locale, "Alle Filter zurücksetzen")}
        </Link>
      ) : null}
      {unknownTag ? (
        <p className={styles.filterStatus} id="fans-tag-filter-status" role="status">
          {wt(locale, "Der ausgewählte Tag ist für aktive Fans nicht verfügbar.")}
        </p>
      ) : null}
      {!tagOptions.length && !unknownTag ? (
        <p className={styles.filterStatus}>{wt(locale, "Keine Tags vorhanden.")}</p>
      ) : null}
    </div>
  );
}

function FansTable({
  fanGroups,
  locale,
  readOnly,
  listView,
}: {
  fanGroups: FanGroup[];
  locale: FanMindLanguage;
  readOnly: boolean;
  listView: ListView;
}) {
  const returnTo = getFansListHref(listView);
  return (
    // Narrow screens show each row as a card. The roles keep the table
    // readable for assistive technology when CSS changes the display.
    <div className={styles.crmTableWrap}>
      <table className={styles.crmTable} role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader">{wt(locale, "Name")}</th>
            <th role="columnheader">{wt(locale, "Status")}</th>
            <th role="columnheader">{wt(locale, "Top-Fan")}</th>
            <th role="columnheader">{wt(locale, "Kanäle")}</th>
            <th role="columnheader">{wt(locale, "Tags")}</th>
            <th role="columnheader">{wt(locale, "Angelegt")}</th>
            <th role="columnheader">{wt(locale, "Nächstes Follow-up")}</th>
            <th role="columnheader">{wt(locale, "Antwortkanal")}</th>
            <th role="columnheader" aria-label={wt(locale, "Neue Nachrichten")}>{wt(locale, "Neu")}</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {fanGroups.map((group) => (
            <tr key={group.key} role="row">
              <td role="cell">
                <span className={styles.nameCell}>
                  {isFeatureOn("fanLists") && !readOnly ? (
                    <input
                      aria-label={`${wt(locale, "Auswählen")}: ${group.displayName}`}
                      className={styles.fanSelect}
                      form="fan-list-form"
                      name="contact_id"
                      type="checkbox"
                      value={group.primaryContact.id}
                    />
                  ) : null}
                  <Link
                    className={styles.fanDetailLink}
                    href={`/fans/${group.primaryContact.id}`}
                  >
                    {group.displayName}
                  </Link>
                  {!group.handles.length ? (
                    <span>{wt(locale, "Kein Handle hinterlegt")}</span>
                  ) : readableHandles(group.handles).length ? (
                    <span>{formatLimitedList(readableHandles(group.handles), 2, locale)}</span>
                  ) : null}
                  {readOnly ? null : (
                    <Link
                      aria-label={`${wt(locale, "Fan bearbeiten")}: ${group.displayName}`}
                      className={styles.editFanLink}
                      href={getFansListHref({ ...listView, edit: group.primaryContact.id })}
                    >
                      {wt(locale, "Bearbeiten")}
                    </Link>
                  )}
                </span>
              </td>
              <td role="cell" data-label={wt(locale, "Status")}>
                <span className={styles.statusBadge}>
                  {formatStatus(group.primaryContact.status, locale)}
                </span>
              </td>
              <td role="cell">
                <div className={styles.topFanCell}>
                  {readOnly ? null : (
                    <TopFanToggleForm
                      compact
                      locale={locale}
                      contactId={group.primaryContact.id}
                      contactName={group.displayName}
                      isTopFan={group.primaryContact.is_top_fan}
                      returnTo={returnTo}
                    />
                  )}
                  {group.isTopFan ? (
                    <span className={styles.topFanBadge}>{wt(locale, "Top-Fan")}</span>
                  ) : null}
                </div>
              </td>
              <td role="cell" data-label={wt(locale, "Kanäle")}>{renderPlatformBadges(group.platforms, locale)}</td>
              <td role="cell" data-label={wt(locale, "Tags")}>
                {group.tags.length ? (
                  <span className={styles.compactTagList}>
                    {group.tags.slice(0, 3).map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                    {group.tags.length > 3 ? <span>{wt(locale, "+ weitere")}</span> : null}
                  </span>
                ) : (
                  <span className={styles.mutedText}>{wt(locale, "Keine Tags")}</span>
                )}
              </td>
              <td role="cell" data-label={wt(locale, "Angelegt")}>
                {group.latestCreatedAt ? (
                  <span className={styles.dateCell}>
                    {formatDateOnlyFromTimestamp(group.latestCreatedAt, locale)}
                  </span>
                ) : (
                  "—"
                )}
              </td>
              <td role="cell" data-label={wt(locale, "Nächstes Follow-up")}>{renderNextFollowup(group.nextFollowup, locale)}</td>
              <td role="cell" data-label={wt(locale, "Antwortkanal")}>
                <span className={styles.replyChannel}>
                  {formatReplyChannel(
                    group.platforms,
                    group.primaryContact.source_platform,
                    locale,
                  )}
                </span>
              </td>
              <td role="cell" className={styles.unseenCell} data-label={wt(locale, "Neu")}>
                {group.hasUnseenMessages ? (
                  <span
                    className={styles.unseenDot}
                    title={wt(locale, "Neue ungesehene Nachricht")}
                    aria-label={wt(locale, "Neue ungesehene Nachricht")}
                  />
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Without long sender ids, with or without the leading connection id. */
function readableHandles(handles: string[]): string[] {
  return handles.filter((handle) => !isProviderHandle(handle));
}

/** Two fans of the same name stay apart: a long sender id is shown by its last digits. */
function mergeTargetHandles(handles: string[]): string {
  const readable = readableHandles(handles);
  return (readable.length ? readable : handles.map((handle) => `…${handle.slice(-6)}`)).join(", ");
}

const maxVisiblePlatformBadges = 5;

function renderPlatformBadges(platforms: PlatformValue[], locale: FanMindLanguage) {
  const formatLabel = (platform: PlatformValue) =>
    wt(locale, formatPlatformLabel(platform));
  const visiblePlatforms = platforms.slice(0, maxVisiblePlatformBadges);
  const hiddenCount = platforms.length - visiblePlatforms.length;

  return (
    <span
      className={styles.platformBadgeList}
      aria-label={platforms.map(formatLabel).join(", ")}
    >
      {visiblePlatforms.map((platform) => (
        <span
          className={styles.platformBadge}
          key={platform}
          title={formatLabel(platform)}
        >
          <PlatformLogo
            label={wt(locale, getPlatformLogoLabel(platform))}
            platform={platform}
            size="sm"
          />
        </span>
      ))}
      {hiddenCount > 0 ? (
        <span
          className={`${styles.platformBadge} ${styles.platformBadgeMore}`}
          title={platforms
            .slice(maxVisiblePlatformBadges)
            .map(formatLabel)
            .join(", ")}
        >
          {wt(locale, "+ weitere")}
        </span>
      ) : null}
    </span>
  );
}

function isArchivedContact(contact: ContactRow): boolean {
  return contact.status?.trim().toLowerCase() === "archived";
}

function getEditModalKey(group: FanGroup): string {
  const platformKey = group.platforms.join("-") || "no-platforms";
  const contactKey = group.contacts
    .map(
      (contact) =>
        `${contact.id}:${contact.status ?? ""}:${contact.source_platform ?? ""}`,
    )
    .join("|");

  return `${group.key}:${platformKey}:${contactKey}`;
}

function EditFanModal({
  allGroups,
  closeHref,
  group,
  locale,
  mergeAvailable,
  mergeTarget,
}: {
  allGroups: FanGroup[];
  closeHref: string;
  group: FanGroup;
  locale: FanMindLanguage;
  mergeAvailable: boolean;
  mergeTarget?: FanGroup;
}) {
  const primaryContact = group.primaryContact;
  const shownHandle = primaryContact.handle || group.handles[0] || "";
  const providerHandle = group.contacts.some((contact) =>
    isProviderHandle(contact.handle, contact.source_platform),
  );
  const contactPlatforms = uniquePlatforms(group.contacts);
  const selectedTarget = mergeTarget?.key === group.key ? undefined : mergeTarget;
  const mergeTargets = allGroups.filter(
    (candidate) => candidate.key !== group.key,
  );
  const activeContactCount = group.contacts.filter(
    (contact) => !isArchivedContact(contact),
  ).length;

  return (
    <section
      className={`${styles.modalOverlay} ${styles.modalOverlayOpen}`}
      id={getEditModalId(group)}
      aria-labelledby={`${getEditModalId(group)}-title`}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
    >
      <DialogKeyboard closeHref={closeHref} dialogId={getEditModalId(group)} />
      <div className={styles.modalCard}>
        <div className={styles.modalHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>{wt(locale, "Fan bearbeiten")}</p>
            <h2 id={`${getEditModalId(group)}-title`}>{group.displayName}</h2>
          </div>
          <Link
            className={styles.modalClose}
            href={closeHref}
            aria-label={wt(locale, "Modal schließen")}
          >
            ×
          </Link>
        </div>
        <form className={styles.formGrid} action={updateFan}>
          <input
            name="primary_contact_id"
            type="hidden"
            value={primaryContact.id}
          />
          <div className={styles.fieldWide}>
            <label htmlFor={`${getEditModalId(group)}-display-name`}>
              Name
            </label>
            <input
              id={`${getEditModalId(group)}-display-name`}
              name="display_name"
              required
              defaultValue={group.displayName}
            />
          </div>
          {providerHandle ? null : (
            <div className={styles.field}>
              <label htmlFor={`${getEditModalId(group)}-handle`}>Handle</label>
              <input name="shown_handle" type="hidden" value={shownHandle} />
              <input
                id={`${getEditModalId(group)}-handle`}
                name="handle"
                defaultValue={shownHandle}
                placeholder="@handle"
              />
            </div>
          )}
          <div className={styles.field}>
            <label htmlFor={`${getEditModalId(group)}-language`}>{wt(locale, "Sprache")}</label>
            <select
              id={`${getEditModalId(group)}-language`}
              name="language"
              defaultValue={primaryContact.language ?? "de"}
            >
              <option value="de">{wt(locale, "Deutsch")}</option>
              <option value="en">{wt(locale, "Englisch")}</option>
              <option value="fr">{wt(locale, "Französisch")}</option>
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor={`${getEditModalId(group)}-status`}>Status</label>
            <select
              id={`${getEditModalId(group)}-status`}
              name="status"
              defaultValue={primaryContact.status ?? "new"}
            >
              <option value="new">{wt(locale, "Neu")}</option>
              <option value="active">{wt(locale, "Aktiv")}</option>
              <option value="warm">Warm</option>
              <option value="follow_up">Follow-up</option>
              <option value="paused">{wt(locale, "Pausiert")}</option>
              <option value="vip">VIP</option>
              <option value="buyer">{wt(locale, "Käufer")}</option>
              <option value="inactive">{wt(locale, "Inaktiv")}</option>
              <option value="do_not_push">{wt(locale, "Nicht drängen")}</option>
            </select>
          </div>
          <div className={styles.fieldFull}>
            <label htmlFor={`${getEditModalId(group)}-tags`}>Tags</label>
            <input
              id={`${getEditModalId(group)}-tags`}
              name="tags"
              defaultValue={group.tags.join(", ")}
              placeholder={wt(locale, "Kommagetrennt")}
            />
          </div>
          <div className={styles.fieldFull}>
            <label htmlFor={`${getEditModalId(group)}-summary`}>{wt(locale, "Summary/Notiz")}</label>
            <textarea
              id={`${getEditModalId(group)}-summary`}
              name="summary"
              defaultValue={primaryContact.summary ?? ""}
              placeholder={wt(locale, "Kurze manuelle Notiz zum Fan.")}
            />
          </div>
          <div className={styles.fieldFull}>
            <span className={styles.groupLabel}>{wt(locale, "Plattformen/Kanäle")}</span>
            <PlatformCheckboxes locale={locale} selectedPlatforms={contactPlatforms} />
            <p className={styles.fieldHint}>{wt(locale, "Jeder Kanal wird derzeit als eigener Kontakteintrag des Fans gespeichert. Abgewählte Kanäle werden archiviert, Nachrichten und Antwortziele bleiben erhalten. Ihre offenen Follow-ups sind ausgeblendet, bis du den Kanal wieder auswählst.")}</p>
          </div>
          <div className={styles.formActions}>
            <Link className={dashboardStyles.secondaryButton} href={closeHref}>{wt(locale, "Abbrechen")}</Link>
            <button type="submit" className={dashboardStyles.primaryButton}>{wt(locale, "Änderungen speichern")}</button>
          </div>
        </form>
        {mergeAvailable ? <div
          className={styles.mergePanel}
          id={`${getEditModalId(group)}-merge`}
        >
          <div>
            <p className={dashboardStyles.eyebrow}>{wt(locale, "Duplikate")}</p>
            <h3>{wt(locale, "Doppelten Fan zusammenführen")}</h3>
            <p className={styles.fieldHint}>
              {wt(locale, "Quelle")}: {group.displayName} · {wt(locale, "Kanäle")}:{" "}
              {group.platforms
                .map((platform) => wt(locale, formatPlatformLabel(platform)))
                .join(", ")}{" "}
              · Tags:{" "}
              {group.tags.length ? group.tags.join(", ") : wt(locale, "keine")} ·{" "}
              {wt(locale, "Aktive Kanaleinträge")}: {activeContactCount}
            </p>
          </div>
          <form className={styles.mergeForm} action={mergeFanContacts}>
            <input name="return_to" type="hidden" value="/fans" />
            <input
              name="source_contact_id"
              type="hidden"
              value={primaryContact.id}
            />
            <MergeTargetFields
              id={`${getEditModalId(group)}-merge-target`}
              locale={locale}
              selectedId={selectedTarget?.primaryContact.id ?? ""}
              source={{ name: group.displayName, status: statusChoice(group.primaryContact, locale) }}
              targets={mergeTargets.map((target) => ({
                id: target.primaryContact.id,
                name: target.displayName,
                status: statusChoice(target.primaryContact, locale),
                label: [
                  target.displayName,
                  `Handles: ${mergeTargetHandles(target.handles) || wt(locale, "kein Handle")}`,
                  `${wt(locale, "Kanäle")}: ${target.platforms
                    .map((platform) => wt(locale, formatPlatformLabel(platform)))
                    .join("/") || wt(locale, "keine")}`,
                  `${wt(locale, "Kontakte")}: ${target.contacts.length}`,
                ].join(" · "),
              }))}
            />
            <p className={styles.fieldHint}>{wt(locale, "Gespräche, Nachrichten, Kontaktwissen, Follow-ups, Antwortziele, Zusammenfassungen und Profile werden zum Ziel-Fan übertragen. Tags, Notizen und Kanäle werden zusammengeführt; die Quelle wird danach archiviert.")}</p>
            <ConfirmSubmitButton
              className={dashboardStyles.secondaryButton}
              disabled={!mergeTargets.length}
              question={wt(locale, "Diese beiden Fans jetzt zusammenführen? Das lässt sich nicht rückgängig machen.")}
            >{wt(locale, "Zusammenführen bestätigen")}</ConfirmSubmitButton>
          </form>
        </div> : null}
        <form className={styles.dangerForm} action={archiveFan}>
          <input name="contact_id" type="hidden" value={primaryContact.id} />
          <p className={styles.fieldHint}>{wt(locale, "Nachrichten bleiben erhalten. Der Fan verschwindet aus der Liste, seine offenen Follow-ups werden ausgeblendet. Unter „Archivierte Fans“ kannst du ihn zurückholen.")}</p>
          <ConfirmSubmitButton
            className={styles.dangerButton}
            question={wt(locale, "Diesen Fan mit allen Kanälen archivieren?")}
          >{wt(locale, "Fan archivieren")}</ConfirmSubmitButton>
        </form>
      </div>
    </section>
  );
}

/** Fans with the same name or handle; the user decides whether they belong together. */
function PossibleDuplicates({
  groups,
  listView,
  locale,
  mergeAvailable,
}: {
  mergeAvailable: boolean;
  groups: FanGroup[][];
  listView: ListView;
  locale: FanMindLanguage;
}) {
  if (!groups.length) return null;

  return (
    <details className={styles.duplicateHint}>
      <summary>
        {wt(locale, "Mögliche Doppelte")} ({groups.length})
      </summary>
      <p className={styles.fieldHint}>
        {wt(locale, "Gleicher Name oder gleiches Handle. Es können auch verschiedene Personen sein, prüfe deshalb zuerst.")}
      </p>
      <ul>
        {groups.slice(0, 20).map((fans) => {
          const [target, source] = fans;
          return (
            <li key={fans.map(({ key }) => key).join("|")}>
              <span>
                {fans.map((fan, index) => (
                  <span key={fan.key}>
                    {index ? " + " : ""}
                    <Link className={styles.fanDetailLink} href={`/fans/${fan.primaryContact.id}`}>
                      {fan.displayName}
                    </Link>{" "}
                    (
                    {[
                      mergeTargetHandles(fan.handles),
                      ...fan.platforms.map((platform) => wt(locale, formatPlatformLabel(platform))),
                    ]
                      .filter(Boolean)
                      .join(", ")}
                    )
                  </span>
                ))}
              </span>
              {mergeAvailable ? <Link
                className={styles.editFanLink}
                href={getFansListHref({
                  ...listView,
                  edit: source.primaryContact.id,
                  mergeWith: target.primaryContact.id,
                })}
              >
                {wt(locale, "Prüfen und zusammenführen")}
              </Link> : null}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function ArchivedFans({
  contacts,
  locale,
}: {
  contacts: ContactRow[];
  locale: FanMindLanguage;
}) {
  const fans = new Map<string, ContactRow[]>();
  const known = indexContacts(contacts);
  for (const contact of contacts) {
    const key = getFanGroupKey(contact, known);
    fans.set(key, [...(fans.get(key) ?? []), contact]);
  }

  return (
    <div className={styles.archivedFans}>
      <h2>{wt(locale, "Archivierte Fans")}</h2>
      <Link className={styles.backLink} href={getFansListHref({ locale })}>
        {wt(locale, "← Zurück zur Fanliste")}
      </Link>
      {fans.size ? (
        <ul>
          {[...fans.entries()].map(([key, entries]) => (
            <li key={key}>
              <span>
                <strong>
                  {entries[0].display_name || entries[0].handle || wt(locale, "Unbenannter Fan")}
                </strong>{" "}
                ({entries.map((entry) => wt(locale, formatPlatformLabel(normalizePlatform(entry.source_platform)))).join(", ")})
              </span>
              <form action={restoreFan}>
                <input name="contact_id" type="hidden" value={entries[0].id} />
                <button className={dashboardStyles.secondaryButton} type="submit">
                  {wt(locale, "Zurückholen")}
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.mutedText}>{wt(locale, "Keine archivierten Fans.")}</p>
      )}
    </div>
  );
}

function PlatformCheckboxes({
  locale,
  selectedPlatforms,
}: {
  locale: FanMindLanguage;
  selectedPlatforms: PlatformValue[];
}) {
  return (
    <div className={styles.platformPicker}>
      {PLATFORM_OPTIONS.map((option) => {
        const isSelected = selectedPlatforms.includes(option.value);

        return (
          <label
            className={styles.platformOption}
            key={`${option.value}-${isSelected ? "checked" : "empty"}`}
          >
            <input
              name="source_platforms"
              type="checkbox"
              value={option.value}
              defaultChecked={isSelected}
            />
            <span>
              <PlatformLogo
                label={wt(locale, getPlatformLogoLabel(option.value))}
                platform={option.value}
                size="sm"
              />
              {option.label === "Manuell"
                ? wt(locale, "Manuell / Sonstiges")
                : wt(locale, option.label)}
            </span>
          </label>
        );
      })}
    </div>
  );
}

function FansEmptyState({
  locale,
  readOnly,
}: {
  locale: FanMindLanguage;
  readOnly: boolean;
}) {
  return (
    <div className={dashboardStyles.emptyState}>
      <strong>{wt(locale, "Noch keine Fans gespeichert")}</strong>
      <p>
        {readOnly
          ? wt(
              locale,
              "Sobald der Workspace-Inhaber Fans hinzufügt, erscheinen sie hier für Teammitglieder im Nur-Lese-Modus.",
            )
          : wt(
              locale,
              "Lege deinen ersten Fan an. Ein Name reicht, zum Ausprobieren gern ein erfundener.",
            )}
      </p>
      {readOnly ? null : (
        <div className={dashboardStyles.emptyActions}>
          {/* A plain anchor: next/link changes the address without :target, which opens the form. */}
          <a className={dashboardStyles.primaryButton} href="#new-fan-modal">
            {wt(locale, "Ersten Fan anlegen")}
          </a>
        </div>
      )}
    </div>
  );
}

function groupContactsByFan(
  contacts: ContactRow[],
  followups: FollowupRow[],
  unseenMessages: ConversationMessageRow[],
  conversationMessages: ConversationMessageRow[],
  locale: FanMindLanguage,
): FanGroup[] {
  const activeContacts = contacts.filter(
    (contact) => !isArchivedContact(contact),
  );
  const followupsByContact = new Map<string, FollowupRow[]>();
  const unseenContactIds = new Set(
    unseenMessages.map((message) => message.contact_id),
  );

  for (const followup of followups) {
    if (followup.status && followup.status !== "open") {
      continue;
    }

    followupsByContact.set(followup.contact_id, [
      ...(followupsByContact.get(followup.contact_id) ?? []),
      followup,
    ]);
  }

  const messagesByContact = new Map<string, ConversationMessageRow[]>();

  for (const message of conversationMessages) {
    messagesByContact.set(message.contact_id, [
      ...(messagesByContact.get(message.contact_id) ?? []),
      message,
    ]);
  }

  const groups = new Map<string, ContactRow[]>();
  const known = indexContacts(contacts);

  for (const contact of activeContacts) {
    const groupKey = getFanGroupKey(contact, known);
    groups.set(groupKey, [...(groups.get(groupKey) ?? []), contact]);
  }

  return Array.from(groups.entries())
    .map(([key, groupedContacts]) => {
      const sortedContacts = [...groupedContacts].sort(
        compareContactsByCreatedAt,
      );
      const primaryContact = pickPrimaryContact(sortedContacts);
      const groupFollowups = sortedContacts.flatMap(
        (contact) => followupsByContact.get(contact.id) ?? [],
      );

      return {
        key,
        displayName:
          primaryContact.display_name ||
          primaryContact.handle ||
          wt(locale, "Unbenannter Fan"),
        primaryContact,
        contacts: sortedContacts,
        handles: uniqueValues(sortedContacts.map((contact) => contact.handle)),
        platforms: uniquePlatforms(
          sortedContacts,
          sortedContacts.flatMap(
            (contact) => messagesByContact.get(contact.id) ?? [],
          ),
        ),
        tags: uniqueValues(
          sortedContacts.flatMap((contact) => contact.tags ?? []),
        ),
        latestCreatedAt:
          sortedContacts.find((contact) => contact.created_at)?.created_at ??
          null,
        nextFollowup: getNextFollowup(groupFollowups),
        hasUnseenMessages: sortedContacts.some((contact) =>
          unseenContactIds.has(contact.id),
        ),
        isTopFan: Boolean(primaryContact.is_top_fan),
      };
    })
    .sort((left, right) => {
      if (left.hasUnseenMessages !== right.hasUnseenMessages) {
        return left.hasUnseenMessages ? -1 : 1;
      }
      return left.displayName.localeCompare(right.displayName, "de");
    });
}

function formatNotice(
  notice: string,
  locale: FanMindLanguage,
  activePlatformsNotice?: string,
  archivedChannelsNotice?: string,
): string {
  const activePlatforms = parseNoticePlatforms(activePlatformsNotice);
  const archivedCount = /^\d{1,3}$/u.test(archivedChannelsNotice ?? "")
    ? archivedChannelsNotice
    : "";
  // The shared channel names contain two German words.
  const englishPlatforms: Partial<Record<PlatformValue, string>> = {
    email: "Email",
    manual: "Manual",
  };
  const noticeLabels: Record<string, string> = {
    fan_created:
      locale === "en" ? "Fan was created." : "Fan wurde angelegt.",
    fan_updated: locale === "en"
      ? activePlatforms.length
        ? `Fan was updated: active channels ${activePlatforms.map((platform) => englishPlatforms[platform] ?? formatPlatformLabel(platform)).join(", ")}${archivedCount ? `; archived channels: ${archivedCount}` : ""}.`
        : "Fan was updated."
      : activePlatforms.length
      ? `Fan wurde aktualisiert: aktive Kanäle ${activePlatforms.map(formatPlatformLabel).join(", ")}${archivedCount ? `; archivierte Kanäle: ${archivedCount}` : ""}.`
      : "Fan wurde aktualisiert.",
    contact_archived:
      locale === "en" ? "Contact was archived." : "Kontakt wurde archiviert.",
    contact_archive_failed:
      locale === "en"
        ? "The fan could not be archived completely. Please reload the page and check."
        : "Der Fan konnte nicht vollständig archiviert werden. Bitte die Seite neu laden und prüfen.",
    fan_restored:
      locale === "en" ? "Fan is back in the list." : "Fan ist wieder in der Liste.",
    fan_restore_failed:
      locale === "en"
        ? "The fan could not be brought back. Please try again."
        : "Der Fan konnte nicht zurückgeholt werden. Bitte erneut versuchen.",
    contacts_merged:
      locale === "en" ? "Fans were merged." : "Fans wurden zusammengeführt.",
    contact_deleted:
      locale === "en" ? "Contact was deleted." : "Kontakt wurde gelöscht.",
    contact_deleted_others_remain:
      locale === "en"
        ? "Contact was deleted. Other entries with the same name or handle still exist. They are not reliably linked to it and were not deleted. Please check them one by one."
        : "Kontakt wurde gelöscht. Weitere Einträge mit gleichem Namen oder Handle bestehen noch. Sie sind nicht sicher damit verknüpft und wurden nicht gelöscht. Bitte einzeln prüfen.",
    contact_delete_unchecked_failed:
      locale === "en"
        ? "We could not check whether everything was deleted. Please check the Fans list and contact support."
        : "Wir konnten nicht prüfen, ob alles gelöscht wurde. Bitte die Fans-Liste prüfen und den Support kontaktieren.",
    contact_delete_remaining_failed:
      locale === "en"
        ? "Not everything was deleted: archived entries of this fan still exist. Please contact support."
        : "Es wurde nicht alles gelöscht: Archivierte Einträge dieses Fans bestehen noch. Bitte den Support kontaktieren.",
    contact_delete_invalid:
      locale === "en"
        ? "Contact could not be identified."
        : "Kontakt wurde nicht erkannt.",
    contact_delete_verification_failed:
      locale === "en"
        ? "Contact was deleted, but we could not confirm that all learning data was removed. Please do not delete it again; contact support instead."
        : "Kontakt gelöscht. Ob alle Lerndaten entfernt wurden, konnten wir nicht bestätigen. Bitte nicht erneut löschen, sondern den Support kontaktieren.",
    fan_form_outdated_failed:
      locale === "en"
        ? "Nothing was changed: the handle was changed in another window meanwhile. Please open the fan again."
        : "Nichts wurde geändert: Das Handle wurde inzwischen in einem anderen Fenster geändert. Bitte den Fan neu öffnen.",
    fan_update_failed:
      locale === "en"
        ? "Channels could not be updated. Please try again or ask an admin to check."
        : "Kanäle konnten nicht aktualisiert werden. Bitte erneut versuchen oder Admin prüfen.",
    fan_list_added:
      locale === "en" ? "The fans are on your list." : "Die Fans stehen auf deiner Liste.",
    fan_list_removed:
      locale === "en" ? "The fans were taken off the list." : "Die Fans wurden von der Liste genommen.",
    fan_list_input_failed:
      locale === "en"
        ? "Please select at least one fan and enter a name of up to 40 characters without a comma."
        : "Bitte mindestens einen Fan auswählen und einen Namen mit höchstens 40 Zeichen ohne Komma eingeben.",
    fan_list_failed:
      locale === "en"
        ? "The list could not be saved for every fan. Please check it and try again."
        : "Die Liste konnte nicht für alle Fans gespeichert werden. Bitte prüfen und erneut versuchen.",
    top_fan_marked:
      locale === "en"
        ? "Contact was marked as a top fan."
        : "Kontakt wurde als Top-Fan markiert.",
    top_fan_removed:
      locale === "en"
        ? "Top fan mark was removed."
        : "Top-Fan-Markierung wurde entfernt.",
    top_fan_save_failed:
      locale === "en"
        ? "Top fan mark could not be saved."
        : "Top-Fan-Markierung konnte nicht gespeichert werden.",
    top_fan_forbidden:
      locale === "en"
        ? "Contact was not found in the current workspace."
        : "Kontakt wurde im aktuellen Workspace nicht gefunden.",
    top_fan_unknown_contact:
      locale === "en"
        ? "Contact ID is missing or unknown."
        : "Kontakt-ID fehlt oder ist unbekannt.",
    // Nothing else from the address may be shown here, neither codes nor text.
    contacts_merge_not_allowed:
      locale === "en"
        ? "Nothing was changed: one of the contacts is archived or has already been merged. Please reload the page."
        : "Nichts wurde geändert: Einer der Kontakte ist archiviert oder wurde bereits zusammengeführt. Bitte die Seite neu laden.",
    contacts_merge_status_choice_failed:
      locale === "en"
        ? "Nothing was changed: please choose which status stays."
        : "Nichts wurde geändert: Bitte auswählen, welcher Status bleiben soll.",
    contacts_merged_status_failed:
      locale === "en"
        ? "Fans were merged, but the chosen status could not be saved. Please set it under “Edit”."
        : "Fans wurden zusammengeführt, aber der gewählte Status konnte nicht gespeichert werden. Bitte unter „Bearbeiten“ einstellen.",
    contacts_merge_retry_failed:
      locale === "en"
        ? "Nothing was changed: the contacts are being updated right now. Please repeat the merge."
        : "Nichts wurde geändert: Die Kontakte werden gerade bearbeitet. Bitte das Zusammenführen wiederholen.",
    contacts_merge_failed:
      locale === "en"
        ? "Fans could not be merged. Please check the target fan and try again."
        : "Fans konnten nicht zusammengeführt werden. Bitte Ziel-Fan prüfen und erneut versuchen.",
  };

  // Anything else comes from the address only and is not shown.
  return Object.hasOwn(noticeLabels, notice) ? noticeLabels[notice] : "";
}

function isErrorNotice(notice: string): boolean {
  return (
    notice.endsWith("_failed") ||
    notice === "contact_deleted_others_remain" ||
    isErrorNoticeCode(notice)
  );
}

function parseNoticePlatforms(value?: string): PlatformValue[] {
  if (!value) return [];

  return value
    .split(",")
    .map((platform) => normalizePlatform(platform))
    .filter(
      (platform, index, platforms) => platforms.indexOf(platform) === index,
    );
}

function filterFanGroupsByChannel(
  groups: FanGroup[],
  activeChannel: PlatformValue | "all",
): FanGroup[] {
  if (activeChannel === "all") {
    return groups;
  }

  return groups.filter((group) => group.platforms.includes(activeChannel));
}

function filterFanGroupsBySearch(groups: FanGroup[], searchQuery: string): FanGroup[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  if (!normalizedQuery) {
    return groups;
  }

  return groups.filter((group) => getFanGroupSearchHaystack(group).includes(normalizedQuery));
}

function getFanGroupSearchHaystack(group: FanGroup): string {
  const values = [
    group.displayName,
    ...group.handles,
    ...group.tags,
    ...group.platforms,
    ...group.platforms.map(formatPlatformLabel),
    formatReplyChannel(group.platforms, group.primaryContact.source_platform),
    ...group.contacts.flatMap((contact) => [
      contact.display_name,
      contact.handle,
      contact.source_platform,
      contact.source_platform ? formatPlatformLabel(normalizePlatform(contact.source_platform)) : null,
      contact.language,
      contact.status,
      contact.summary,
      contact.internal_notes,
      ...(contact.tags ?? []),
    ]),
  ];

  return values
    .filter((value): value is string => Boolean(value))
    .join(" ")
    .toLowerCase();
}

function compareContactsByCreatedAt(
  left: ContactRow,
  right: ContactRow,
): number {
  return getTime(right.created_at) - getTime(left.created_at);
}

function uniqueValues(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();

  return values.flatMap((value) => {
    const trimmed = value?.trim();

    if (!trimmed) {
      return [];
    }

    const key = trimmed.toLowerCase();

    if (seen.has(key)) {
      return [];
    }

    seen.add(key);
    return [trimmed];
  });
}

function uniquePlatforms(
  contacts: ContactRow[],
  messages: ConversationMessageRow[] = [],
): PlatformValue[] {
  const seen = new Set<PlatformValue>();

  return [
    ...contacts
      .filter((contact) => !isArchivedContact(contact))
      .map((contact) => contact.source_platform),
    ...messages.map((message) => message.source_platform ?? message.source_type),
  ].flatMap((source) => {
    const platform = normalizePlatform(source);

    if (seen.has(platform)) {
      return [];
    }

    seen.add(platform);
    return [platform];
  });
}

function getNextFollowup(followups: FollowupRow[]): FollowupRow | null {
  return (
    [...followups].sort((left, right) => {
      const dueDiff =
        getDateOnlyTime(left.due_date) - getDateOnlyTime(right.due_date);

      if (dueDiff !== 0) {
        return dueDiff;
      }

      return getTime(right.created_at) - getTime(left.created_at);
    })[0] ?? null
  );
}

function formatLimitedList(
  values: string[],
  limit: number,
  locale: FanMindLanguage,
): string {
  const visible = values.slice(0, limit).join(", ");
  const hiddenCount = values.length - limit;

  return hiddenCount > 0 ? `${visible} ${wt(locale, "+ weitere")}` : visible;
}

function formatReplyChannel(
  platforms: PlatformValue[],
  primaryPlatform?: string | null,
  locale: FanMindLanguage = "de",
): string {
  const replyIn = (platform: PlatformValue) =>
    platform === "manual"
      ? wt(locale, "Von Hand antworten")
      : `${wt(locale, "Antwort in")} ${wt(locale, formatPlatformLabel(platform))}`;
  const normalizedPrimary = primaryPlatform
    ? normalizePlatform(primaryPlatform)
    : null;

  if (normalizedPrimary && platforms.includes(normalizedPrimary)) {
    return replyIn(normalizedPrimary);
  }

  if (platforms.length === 1) {
    return replyIn(platforms[0]);
  }

  return wt(locale, "Kanal wählen");
}

function countDueOrOverdueOpenFollowups(followups: FollowupRow[]): number {
  const today = new Date().toISOString().slice(0, 10);

  return followups.filter(
    (followup) => followup.status === "open" && followup.due_date && followup.due_date <= today,
  ).length;
}

function renderNextFollowup(
  followup: FollowupRow | null,
  locale: FanMindLanguage,
) {
  if (!followup) {
    return <span className={styles.mutedText}>—</span>;
  }

  return (
    <Link className={styles.followupCellLink} href={`/fans/${followup.contact_id}#followups`}>
      {followup.due_date ? (
        <span className={styles.followupDate}>
          {formatDateOnly(followup.due_date, locale)}
        </span>
      ) : null}
      <span className={styles.followupReason}>{followup.reason}</span>
    </Link>
  );
}

function getTime(value: string | null): number {
  return value ? new Date(value).getTime() : 0;
}

function getDateOnlyTime(value: string | null): number {
  return value
    ? new Date(`${value}T00:00:00Z`).getTime()
    : Number.POSITIVE_INFINITY;
}

function statusChoice(contact: ContactRow, locale: FanMindLanguage) {
  return { value: contact.status ?? "new", label: formatStatus(contact.status, locale) };
}

function formatStatus(value: string | null, locale: FanMindLanguage): string {
  const label = FAN_STATUS_LABELS[value ?? "new"];
  return label ? wt(locale, label) : (value ?? "");
}

function formatDateOnly(value: string | null, locale: FanMindLanguage): string {
  if (!value) {
    return "—";
  }

  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", {
    dateStyle: "medium",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatDateOnlyFromTimestamp(
  value: string | null,
  locale: FanMindLanguage,
): string {
  if (!value) {
    return "—";
  }

  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", {
    dateStyle: "medium",
  }).format(new Date(value));
}

function getEditModalId(group: FanGroup): string {
  return `edit-fan-${group.primaryContact.id}`;
}

function getActiveChannel(value: string | undefined): PlatformValue | "all" {
  if (!value || value === "all") {
    return "all";
  }

  const normalized = normalizePlatform(value);

  return normalized === "manual" && value !== "manual" ? "all" : normalized;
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

export default async function FansPage({ searchParams }: FansPageProps) {
  const resolvedSearchParams = await searchParams;
  const channelParam = Array.isArray(resolvedSearchParams?.channel)
    ? resolvedSearchParams?.channel[0]
    : resolvedSearchParams?.channel;
  const noticeParam = Array.isArray(resolvedSearchParams?.notice)
    ? resolvedSearchParams?.notice[0]
    : resolvedSearchParams?.notice;
  const activeNoticeParam = Array.isArray(resolvedSearchParams?.active)
    ? resolvedSearchParams?.active[0]
    : resolvedSearchParams?.active;
  const archivedNoticeParam = Array.isArray(resolvedSearchParams?.archived)
    ? resolvedSearchParams?.archived[0]
    : resolvedSearchParams?.archived;
  const queryParam = Array.isArray(resolvedSearchParams?.q)
    ? resolvedSearchParams?.q[0]
    : resolvedSearchParams?.q;
  const tagParam = Array.isArray(resolvedSearchParams?.tag)
    ? resolvedSearchParams?.tag[0]
    : resolvedSearchParams?.tag;
  const editParam = Array.isArray(resolvedSearchParams?.edit)
    ? resolvedSearchParams?.edit[0]
    : resolvedSearchParams?.edit;
  const mergeParam = Array.isArray(resolvedSearchParams?.merge)
    ? resolvedSearchParams?.merge[0]
    : resolvedSearchParams?.merge;
  const activeChannel = getActiveChannel(channelParam);
  const activeTag = tagParam?.trim() ?? "";
  const activeList = isFeatureOn("fanLists") ? getActiveFanList(resolvedSearchParams?.list) : "";
  const searchQuery = queryParam?.trim() ?? "";
  const { data, error: userError } = await getSupabaseServerUser();

  if (!data.user) {
    redirect("/login");
  }

  const locale = await resolveWorkspaceLocale({ lang: resolvedSearchParams?.lang, user: data.user });
  const workspaceResult = await getUserAuthorizedWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") {
    redirect("/login?demo_deleted=1");
  }

  const workspace = workspaceResult.workspace;
  const preActivationRedirect = getPreActivationRedirect(workspace, data.user.email);
  if (preActivationRedirect) redirect(preActivationRedirect);
  const contactsResult = workspace
    ? await getWorkspaceContacts(workspace.id)
    : null;
  const archivedResult =
    workspace &&
    resolvedSearchParams?.view === "archive" &&
    workspace.role.trim().toLowerCase() === "owner"
      ? await getArchivedWorkspaceContacts(workspace.id)
      : null;
  const mergeAvailable =
    workspace?.role.trim().toLowerCase() === "owner" &&
    (contactsResult?.contacts.length ?? 0) > 1 &&
    (await isContactMergeAvailable());
  const followupsResult = workspace
    ? await getWorkspaceOpenFollowups(workspace.id)
    : null;
  const followupKpis = workspace
    ? await getWorkspaceFollowupKpis(workspace.id)
    : null;
  const conversationMessagesResult = workspace
    ? await getWorkspaceConversationMessages(workspace.id)
    : null;
  const unseenMessagesResult = workspace
    ? await getWorkspaceUnseenInboundMessages(workspace.id)
    : null;
  // Without any fan the empty list already offers the first step.
  const firstStepSignals =
    workspace &&
    contactsResult?.contacts.length &&
    mayShowFirstSteps(workspace.role, contactsResult.contacts.length)
      ? await getWorkspaceFirstStepSignals(workspace.id)
      : null;

  return (
    <main className={dashboardStyles.page}>
      {workspace ? (
        <FansWorkspace
          workspace={workspace}
          userDisplayName={getUserDisplayName(
            data.user.user_metadata,
            workspace.name,
          )}
          contacts={contactsResult?.contacts ?? []}
          contactsError={contactsResult?.error?.message ?? archivedResult?.error?.message}
          archivedContacts={archivedResult && !archivedResult.error ? archivedResult.contacts : null}
          editContactId={editParam ?? ""}
          mergeAvailable={mergeAvailable}
          mergeContactId={mergeParam ?? ""}
          followups={followupsResult?.followups ?? []}
          followupsError={followupsResult?.error?.message}
          openFollowupCount={followupKpis?.openFollowupCount ?? 0}
          followupCompletionRate={followupKpis?.followupCompletionRate ?? null}
          unseenMessages={unseenMessagesResult?.messages ?? []}
          conversationMessages={conversationMessagesResult?.messages ?? []}
          conversationMessagesError={conversationMessagesResult?.error?.message}
          unseenMessagesError={unseenMessagesResult?.error?.message}
          activeChannel={activeChannel}
          activeTag={activeTag}
          activeList={activeList}
          searchQuery={searchQuery}
          notice={noticeParam}
          activePlatformsNotice={activeNoticeParam}
          archivedChannelsNotice={archivedNoticeParam}
          locale={locale}
          userEmail={data.user.email}
          firstStepSignals={firstStepSignals}
        />
      ) : (
        <section
          className={dashboardStyles.fallbackCard}
          aria-label="FanMind Workspace"
        >
          <div>
            <p className={dashboardStyles.eyebrow}>FanMind Fans</p>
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

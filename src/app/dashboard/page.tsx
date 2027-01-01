import { FanMindFunctionIcon } from "@/components/FanMindFunctionIcon";
import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AnalysisDisabledNotice } from "@/components/AnalysisDisabledNotice";
import { FirstStepsCard } from "@/components/FirstSteps";
import { mayShowFirstSteps, type FirstStepSignals } from "@/lib/firstSteps";
import { getPreActivationRedirect } from "@/lib/preActivation";
import { isPlatformAdminEmail } from "@/lib/admin";
import {
  dismissWorkspaceAnalysisDisabledNotice,
  getSupabaseServerUser,
  getWorkspaceAnalysisDisabledNotice,
  getWorkspaceContacts,
  getWorkspaceFirstStepSignals,
  getWorkspaceOpenFollowups,
  getWorkspaceUnseenInboundMessages,
  signOutSupabaseServerSession,
  type ContactRow,
  type FollowupRow,
  type ConversationMessageRow,
  type WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import {
  getUserAuthorizedWorkspaceDashboard,
  requireAuthorizedWorkspace,
} from "@/lib/workspaceAuthorization";
import { getCommercialOptionLabel, getWorkspacePlanStatus } from "@/lib/dashboardFeatures";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { getWorkspaceNavigation } from "@/lib/workspaceNavigation";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { wt, wtSourceLabel } from "@/lib/workspaceCopy";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import {
  getWorkspaceFollowupKpis,
  getWorkspaceKpiStatsFromContacts,
  type FollowupCompletionRate,
} from "@/lib/workspaceKpiStats";
import { getFanGroupKey, indexContacts } from "@/lib/fanIdentity";
import { getPlatformLogoLabel, PlatformLogo } from "@/components/PlatformLogo";
import styles from "./dashboard.module.css";
import { resolvePublicWorkspacePlanId } from "@/lib/publicDailyPlanPolicy.mjs";
import { getMessageSourceContext } from "@/lib/sourceContext";
import { adminCrmAccessLabel, isAdminCrmAccessWorkspace } from "@/lib/adminCrmAccessPolicy.mjs";

export { generateAccountMetadata as generateMetadata } from "../settings/accountMetadata";

type WorkspaceDetailsProps = {
  workspace: WorkspaceDashboardRow;
  userDisplayName?: string;
  contacts: ContactRow[];
  contactsError: boolean;
  followups: FollowupRow[];
  followupsError: boolean;
  unseenMessages: ConversationMessageRow[];
  unseenMessagesError: boolean;
  openFollowupCount: number;
  followupCompletionRate: FollowupCompletionRate | null;
  showAdminArea: boolean;
  showAnalysisDisabledNotice: boolean;
  firstStepSignals: FirstStepSignals | null;
};

type WorkspaceDisplay = {
  packageName: string;
  commercialOptionName: string;
  setupFeeLabel: string;
  monthlyFeeLabel: string;
  commitmentLabel: string;
  planHint: string;
  packageSummary: string;
  contractNote: string;
};

type WorkInboxItem = {
  key: string;
  contactId: string;
  name: string;
  handle: string;
  source: string;
  reason: string;
  due: string;
  status: string;
  dueTime: number;
};

type NewMessageItem = {
  id: string;
  contactId: string;
  name: string;
  source: string;
  sourceContext: string;
  sourceKey: string;
  excerpt: string;
  createdAt: string | null;
};

const euroFormatter = new Intl.NumberFormat("de-DE", {
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

async function logout() {
  "use server";

  await signOutSupabaseServerSession();
  redirect("/");
}

// No input from the client: the workspace comes from the owner's own session.
async function dismissAnalysisNotice() {
  "use server";

  const { user, workspace } = await requireAuthorizedWorkspace();
  await dismissWorkspaceAnalysisDisabledNotice(user.id, workspace);
  revalidatePath("/dashboard");
}

function formatEuro(cents: number): string {
  return `${euroFormatter.format(cents / 100)} €`;
}

function getWorkspaceDisplay(
  workspace: WorkspaceDashboardRow,
): WorkspaceDisplay {
  if (workspace.member_safe_projection === true) {
    return {
      packageName: "Teamzugang",
      commercialOptionName: "Mitglied · CRM-Lesezugriff",
      setupFeeLabel: "Nicht freigegeben",
      monthlyFeeLabel: "Nicht freigegeben",
      commitmentLabel: "Nur für den Workspace-Inhaber sichtbar",
      planHint: "Sicherer Teamzugang",
      packageSummary:
        "Teammitglieder sehen nur die für den CRM-Arbeitsfluss freigegebene Workspace-Projektion.",
      contractNote:
        "Vertrags-, Rechnungs-, Stripe-, Steuer-, Adress- und Testzugangsdaten bleiben dem Workspace-Inhaber vorbehalten.",
    };
  }
  if (isAdminCrmAccessWorkspace(workspace)) {
    const accessLabel = adminCrmAccessLabel(workspace);
    return {
      packageName: "Starter CRM",
      commercialOptionName: accessLabel,
      setupFeeLabel: "0 €",
      monthlyFeeLabel: "0 €",
      commitmentLabel: accessLabel === "Dauerhaft kostenlos" ? "unbefristet" : "administrativ befristet",
      planHint: `Starter CRM · ${accessLabel}`,
      packageSummary: "Produktiver CRM-Kern mit administrativ verwaltetem kostenlosem Zugang.",
      contractNote: "Dieser Zugang ist nicht Stripe-gebunden. Eine spätere Zahlung oder Umstellung erfolgt ausschließlich über einen getrennten Billing-Ablauf.",
    };
  }
  if (resolvePublicWorkspacePlanId(workspace) === "daily") {
    return {
      packageName: "Daily",
      commercialOptionName: getCommercialOptionLabel(workspace.commercial_option),
      setupFeeLabel: "0 €",
      monthlyFeeLabel: "1 €/Tag",
      commitmentLabel: "täglich kündbar",
      planHint: "Daily · tägliche Abrechnung",
      packageSummary: "FanMind mit täglicher Abrechnung.",
      contractNote: "1 €/Tag · täglich zum Ende des bezahlten Abrechnungstags kündbar.",
    };
  }
  const setupFee = formatEuro(workspace.setup_fee_cents);
  const monthlyFee = formatEuro(workspace.monthly_fee_cents);

  if (
    workspace.plan_id === "pilot" &&
    workspace.commercial_option === "pilot_only"
  ) {
    return {
      // The monthly packages are stored like the demo, so no contract is named here.
      packageName: "FanMind-Paket",
      commercialOptionName: "FanMind-Paket",
      setupFeeLabel: setupFee,
      monthlyFeeLabel: monthlyFee,
      commitmentLabel: "keine",
      planHint: "FanMind-Paket · Details unter Einstellungen",
      packageSummary:
        "Workspace mit manuell gepflegten Kontakten.",
      contractNote:
        "Paket, Laufzeit und Kündigung stehen in den Einstellungen unter Paket.",
    };
  }

  if (workspace.plan_id === "starter") {
    const commercialOption = String(workspace.commercial_option);
    const isCommitmentOption =
      commercialOption === "starter_no_setup_commitment";

    return {
      packageName: isCommitmentOption ? "Starter 12 Monate" : "Starter Flex",
      commercialOptionName: isCommitmentOption
        ? "312 €/Monat · 12 Monate"
        : "312 €/Monat · monatlich kündbar",
      setupFeeLabel: setupFee,
      monthlyFeeLabel: monthlyFee,
      commitmentLabel: isCommitmentOption ? "12 Monate" : "monatlich kündbar",
      planHint: isCommitmentOption
        ? "Starter · 12 Monate"
        : "Starter · monatlich kündbar",
      packageSummary:
        "Produktiver MVP-Kern für Kontakte und manuelle Kontaktpflege.",
      contractNote: isCommitmentOption
        ? "312 €/Monat · 12 Monate Bindung. Hier wird keine Zahlungs- oder Subscription-Logik ausgelöst."
        : "312 €/Monat · jederzeit zum Ende des laufenden, vollständig zu bezahlenden Abrechnungsmonats kündbar.",
    };
  }

  if (workspace.plan_id === "growth") {
    return {
      packageName: "Growth",
      commercialOptionName: getCommercialOptionLabel(
        workspace.commercial_option,
      ),
      setupFeeLabel: setupFee,
      monthlyFeeLabel: monthlyFee,
      commitmentLabel: "noch nicht produktiv gebucht",
      planHint: "Growth · Vorschau",
      packageSummary:
        "Growth-Funktionen bleiben Vorschau und werden nicht als aktive Vollversion angezeigt.",
      contractNote:
        "Growth wird im Dashboard als Vorschau gezeigt. Erweiterte Profile, Segmente und höhere Nutzung werden vorbereitet, aber nicht als produktive Vollversion verkauft.",
    };
  }

  if (workspace.plan_id === "agency") {
    return {
      packageName: "Agency",
      commercialOptionName: getCommercialOptionLabel(
        workspace.commercial_option,
      ),
      setupFeeLabel: setupFee,
      monthlyFeeLabel: monthlyFee,
      commitmentLabel: "Demo / Erstgespräch",
      planHint: "Agency · Demo/Erstgespräch/Vorschau",
      packageSummary:
        "Agency-Funktionen bleiben Demo-/Erstgesprächsmodus und sind nicht produktiv freigeschaltet.",
      contractNote:
        "Agency ist als Demo- und Erstgesprächsmodus markiert. Multi-Client, Teamstruktur und Agentur-Workflow sind Vorschau und nicht produktiv freigeschaltet.",
    };
  }

  return {
    packageName: workspace.plan_id,
    commercialOptionName: getCommercialOptionLabel(workspace.commercial_option),
    setupFeeLabel: setupFee,
    monthlyFeeLabel: monthlyFee,
    commitmentLabel: "keine",
    planHint: "Workspace geladen · Paket geprüft",
    packageSummary:
      "Workspace geladen; sichtbare Module richten sich nach Paket und Vertrag.",
    contractNote:
      "Workspace-Daten wurden geladen. Die sichtbaren Dashboard-Module werden aus plan_id und commercial_option abgeleitet.",
  };
}

function countDueOrOverdueOpenFollowups(followups: FollowupRow[]): number {
  const today = new Date().toISOString().slice(0, 10);

  return followups.filter(
    (followup) =>
      followup.status === "open" &&
      followup.due_date &&
      followup.due_date <= today,
  ).length;
}

function getWorkInboxItems(
  contacts: ContactRow[],
  followups: FollowupRow[],
  contactsUnavailable: boolean,
  locale: FanMindLanguage,
): WorkInboxItem[] {
  const contactsById = new Map(
    contacts.map((contact) => [contact.id, contact]),
  );
  const known = indexContacts(contacts);
  const itemsByFan = new Map<string, WorkInboxItem>();

  for (const followup of followups) {
    if (followup.status && followup.status !== "open") {
      continue;
    }

    const contact = contactsById.get(followup.contact_id);

    if (!contact && !contactsUnavailable) {
      continue;
    }

    const key = contact ? getFanGroupKey(contact, known) : `contact:${followup.contact_id}`;
    const existingItem = itemsByFan.get(key);
    const candidate: WorkInboxItem = {
      key,
      contactId: followup.contact_id,
      name: contact?.display_name || contact?.handle || (locale === "en" ? "Contact" : "Kontakt"),
      handle: contact?.handle ?? "",
      source: contact ? formatSource(contact.source_platform) : "",
      reason: followup.reason,
      due: formatDueDate(followup.due_date, locale),
      status: followup.status ?? "open",
      dueTime: getFollowupDueTime(followup.due_date),
    };

    if (!existingItem || candidate.dueTime < existingItem.dueTime) {
      itemsByFan.set(key, candidate);
    }
  }

  return Array.from(itemsByFan.values()).slice(0, 8);
}

function getNewMessageItems(
  contacts: ContactRow[],
  messages: ConversationMessageRow[],
  locale: FanMindLanguage,
): NewMessageItem[] {
  const contactsById = new Map(
    contacts.map((contact) => [contact.id, contact]),
  );
  const latestByContact = new Map<string, ConversationMessageRow>();

  for (const message of messages) {
    const existing = latestByContact.get(message.contact_id);

    if (
      !existing ||
      getTimestamp(message.created_at) > getTimestamp(existing.created_at)
    ) {
      latestByContact.set(message.contact_id, message);
    }
  }

  return Array.from(latestByContact.values())
    .sort(
      (left, right) =>
        getTimestamp(right.created_at) - getTimestamp(left.created_at),
    )
    .slice(0, 8)
    .map((message) => {
      const contact = contactsById.get(message.contact_id);
      return {
        id: message.id,
        contactId: message.contact_id,
        name:
          contact?.display_name ||
          contact?.handle ||
          message.author_label ||
          wt(locale, "Unbenannter Kontakt"),
        source: formatSource(message.source_platform),
        sourceContext: getMessageSourceContext(message).contextLabel,
        sourceKey: getMessageSourceContext(message).contextKey,
        excerpt: message.original_text_excerpt || message.content,
        createdAt: message.created_at,
      };
    });
}

function getTimestamp(value: string | null): number {
  return value ? new Date(value).getTime() : 0;
}

function getFollowupDueTime(value: string | null): number {
  return value
    ? new Date(`${value}T00:00:00Z`).getTime()
    : Number.POSITIVE_INFINITY;
}

function formatDueDate(value: string | null, locale: FanMindLanguage): string {
  if (!value) {
    return locale === "en" ? "No due date" : "Ohne Fälligkeitsdatum";
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function formatDateTime(value: string | null, locale: FanMindLanguage): string {
  if (!value) return wt(locale, "Zeitpunkt unbekannt");
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatSource(value: string | null): string {
  const sourceLabels: Record<string, string> = {
    manual: "Manuell",
    facebook: "Facebook Nachrichten",
    instagram: "Instagram",
    tiktok: "TikTok (manuell)",
    telegram: "Telegram",
    telegram_messages: "Telegram",
  };

  return sourceLabels[value ?? ""] ?? value ?? "Manuell";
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

function WorkspaceDetails({
  workspace,
  userDisplayName,
  contacts,
  contactsError,
  followups,
  followupsError,
  unseenMessages,
  unseenMessagesError,
  openFollowupCount,
  followupCompletionRate,
  locale,
  showAdminArea,
  showAnalysisDisabledNotice,
  firstStepSignals,
}: WorkspaceDetailsProps & { locale: FanMindLanguage }) {
  const display = getWorkspaceDisplay(workspace);
  const pageTitle = "Dashboard";
  const displayName = userDisplayName ?? workspace.name ?? wt(locale, "Nutzer");
  const pageSubtitle = contacts.length || contactsError
    ? wt(locale, "Willkommen zurück 👋")
    : wt(locale, "Willkommen bei FanMind 👋");
  const primaryActionLabel = wt(locale, "+ Neuer Fan");
  const planStatus = getWorkspacePlanStatus(workspace);
  const userLabel = displayName;
  const dueFollowupCount = countDueOrOverdueOpenFollowups(followups);
  const { mainNavigation, settingsNavigation, savedViews } =
    getWorkspaceNavigation(
      "dashboard",
      locale,
      dueFollowupCount,
      showAdminArea,
      workspace.role,
    );
  const workInboxItems = getWorkInboxItems(contacts, followups, contactsError, locale);
  const newMessageItems = getNewMessageItems(contacts, unseenMessages, locale);
  const workspaceKpis = getWorkspaceKpiStatsFromContacts(
    contacts,
    openFollowupCount,
  );
  return (
    <WorkspaceShell
      workspaceName={workspace.name}
      userLabel={userLabel}
      planLabel={display.packageName}
      planMeta={display.commercialOptionName}
      planStatus={wt(locale, planStatus)}
      mainNavigation={mainNavigation}
      settingsNavigation={settingsNavigation}
      savedViews={savedViews}
      header={{
        title: wt(locale, pageTitle),
        subtitle: pageSubtitle,
        searchPlaceholder: wt(
          locale,
          "Suche nach Name, Tag, Kanal, Sprache ...",
        ),
        primaryActionLabel,
        primaryActionHref: "/fans",
      }}
      contactCount={workspaceKpis.totalFans}
      openFollowupCount={openFollowupCount}
      followupCompletionRate={followupCompletionRate}
      logoutAction={logout}
      locale={locale}
    >
      {showAnalysisDisabledNotice ? (
        <AnalysisDisabledNotice locale={locale} dismissAction={dismissAnalysisNotice} />
      ) : null}
      {firstStepSignals ? (
        <FirstStepsCard contacts={contacts} locale={locale} signals={firstStepSignals} />
      ) : null}
      <section
        className={styles.crmGrid}
        aria-label={wt(locale, "Arbeits-Eingang")}
      >
        <section
          className={`${styles.moduleCard} ${styles.contactCard}`}
          id="work-inbox"
          aria-labelledby="work-inbox-title"
        >
          <div className={styles.moduleHeader}>
            <div>
              <p className={styles.eyebrow}>{wt(locale, "Arbeits-Eingang")}</p>
              <h2 id="work-inbox-title"><FanMindFunctionIcon className={styles.titleIcon} name="inbox" />{wt(locale, "Neue Nachrichten")}</h2>
            </div>
            <Link className={styles.moduleHeaderLink} href="/fans#fans-list">
              {wt(locale, "Alle Fans öffnen")}
            </Link>
          </div>
          <p className={styles.moduleText}>
            {locale === "en"
              ? "New incoming messages and open follow-ups appear here. You can find all contacts in the fan list."
              : "Hier erscheinen neue Nachrichten und offene Follow-ups. Alle Kontakte findest du in der Fanliste."}
          </p>
          {contactsError ? (
            <p className={styles.error}>
              <strong>{locale === "en" ? "Contacts could not be loaded." : "Kontakte konnten nicht geladen werden."}</strong>
            </p>
          ) : null}
          {followupsError ? (
            <p className={styles.error}>
              <strong>{locale === "en" ? "Follow-ups could not be loaded." : "Follow-ups konnten nicht geladen werden."}</strong>
            </p>
          ) : null}
          {unseenMessagesError ? (
            <p className={styles.error}>
              <strong>{locale === "en" ? "New messages could not be loaded." : "Neue Nachrichten konnten nicht geladen werden."}</strong>
            </p>
          ) : null}
          {newMessageItems.length ? (
            <div className={styles.newMessageList}>
              {newMessageItems.map((item) => {
                const params = new URLSearchParams({
                  seen_message: item.id,
                  from: "dashboard",
                });
                const channel = normalizeDashboardChannel(item.source);
                if (channel) params.set("channel", channel);
                if (item.sourceKey !== "all")
                  params.set("source", item.sourceKey);
                const detailHref = `/fans/${item.contactId}?${params.toString()}`;

                return (
                  <article className={styles.newMessageRow} key={item.id}>
                    <div className={styles.newMessageMain}>
                      <div className={styles.newMessageHeader}>
                        <Link
                          className={styles.contactNameLink}
                          href={detailHref}
                        >
                          {item.name}
                        </Link>
                        <PlatformLogo
                          className={styles.newMessageChannelLogo}
                          label={wt(locale, getPlatformLogoLabel(item.source))}
                          platform={item.source}
                          size="sm"
                        />
                        <span className={styles.tableBadge}>
                          {wtSourceLabel(locale, item.sourceContext)}
                        </span>
                        <time dateTime={item.createdAt ?? undefined}>
                          {formatDateTime(item.createdAt, locale)}
                        </time>
                      </div>
                      <p className={styles.newMessageExcerpt}>{item.excerpt}</p>
                    </div>
                    <Link className={styles.newMessageAction} href={detailHref}>
                      {locale === "en" ? "Open" : "Öffnen"}
                    </Link>
                  </article>
                );
              })}
            </div>
          ) : null}
          {workInboxItems.length && (!newMessageItems.length || contactsError || unseenMessagesError || followupsError) ? (
            <div className={styles.workInboxList}>
              {workInboxItems.map((item) => (
                <article className={styles.workInboxItem} key={item.key}>
                  <div>
                    <span className={styles.tableBadge}>Follow-up</span>
                    <h3>
                      <Link
                        className={styles.contactNameLink}
                        href={`/fans/${item.contactId}`}
                      >
                        {item.name}
                      </Link>
                    </h3>
                    <p>{item.reason}</p>
                    {(item.handle || item.source) && <small>{[item.handle, item.source && wt(locale, item.source)].filter(Boolean).join(" · ")}</small>}
                  </div>
                  <div className={styles.workInboxMeta}>
                    <strong>{item.due}</strong>
                    <span>{item.status}</span>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
          {!contactsError && !followupsError && !unseenMessagesError && !newMessageItems.length && !workInboxItems.length ? (
            <div className={styles.emptyState}>
              <strong>{locale === "en" ? "No open messages or tasks." : "Keine offenen Nachrichten oder Aufgaben."}</strong>
              <p>
                {locale === "en" ? "New messages and open follow-ups will appear here." : "Neue Nachrichten und offene Follow-ups erscheinen hier."}
              </p>
              <div className={styles.emptyActions}>
                <Link className={styles.secondaryButton} href="/fans#fans-list">
                  {locale === "en" ? "Open full fan list" : "Vollständige Fanliste öffnen"}
                </Link>
              </div>
            </div>
          ) : null}
        </section>
      </section>

      <div className={styles.safetyNote} role="note">
        <strong>{wt(locale, "Keine automatische Sendefunktion.")}</strong>
        <span>{wt(locale, "Du prüfst und sendest jede Antwort selbst.")}</span>
      </div>
    </WorkspaceShell>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string | string[] }>;
}) {
  const resolvedSearchParams = await searchParams;
  const { data, error: userError } = await getSupabaseServerUser();

  const locale = await resolveWorkspaceLocale({
    lang: resolvedSearchParams?.lang,
    user: data.user,
  });
  if (!data.user) {
    redirect(locale === "en" ? "/login?lang=en" : "/login");
  }

  const workspaceResult = await getUserAuthorizedWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") {
    redirect("/login?demo_deleted=1");
  }

  const workspace = workspaceResult.workspace;
  const preActivationRedirect = getPreActivationRedirect(
    workspace,
    data.user.email,
  );
  if (preActivationRedirect) redirect(preActivationRedirect);
  const contactsResult = workspace
    ? await getWorkspaceContacts(workspace.id)
    : null;
  const followupsResult = workspace
    ? await getWorkspaceOpenFollowups(workspace.id)
    : null;
  const followupKpis = workspace
    ? await getWorkspaceFollowupKpis(workspace.id)
    : null;
  const unseenMessagesResult = workspace
    ? await getWorkspaceUnseenInboundMessages(workspace.id)
    : null;
  const firstStepSignals =
    workspace &&
    contactsResult &&
    !contactsResult.error &&
    mayShowFirstSteps(workspace.role, contactsResult.contacts.length)
      ? await getWorkspaceFirstStepSignals(workspace.id)
      : null;

  const showAnalysisDisabledNotice = workspace
    ? await getWorkspaceAnalysisDisabledNotice(data.user.id, workspace)
    : false;

  return (
    <main className={styles.page}>
      {workspace ? (
        <WorkspaceDetails
          workspace={workspace}
          userDisplayName={getUserDisplayName(
            data.user.user_metadata,
            workspace.name,
          )}
          contacts={contactsResult?.contacts ?? []}
          contactsError={Boolean(contactsResult?.error)}
          followups={followupsResult?.followups ?? []}
          followupsError={Boolean(followupsResult?.error)}
          unseenMessages={unseenMessagesResult?.messages ?? []}
          unseenMessagesError={Boolean(unseenMessagesResult?.error)}
          openFollowupCount={followupKpis?.openFollowupCount ?? 0}
          followupCompletionRate={followupKpis?.followupCompletionRate ?? null}
          locale={locale}
          showAdminArea={isPlatformAdminEmail(data.user.email)}
          showAnalysisDisabledNotice={showAnalysisDisabledNotice}
          firstStepSignals={firstStepSignals}
        />
      ) : (
        <section className={styles.fallbackCard} aria-label="FanMind Workspace">
          <div>
            <p className={styles.eyebrow}>FanMind Dashboard</p>
            <h1>{wt(locale, "Workspace-Status")}</h1>
            <p>{wt(locale, "Du bist angemeldet, aber zu deinem Konto gibt es noch keinen Workspace.")}</p>
          </div>
          {userError ? (
            <p className={styles.error}>
              <strong>{wt(locale, "Deine Anmeldung konnte nicht geprüft werden. Bitte melde dich erneut an.")}</strong>
              {locale === "en" ? null : <span>{userError.message}</span>}
            </p>
          ) : null}
          {workspaceResult.error ? (
            <p className={styles.error}>
              <strong>{wt(locale, "Workspace-Daten konnten nicht geladen werden.")}</strong>
              {locale === "en" ? null : <span>{workspaceResult.error.message}</span>}
            </p>
          ) : null}
          <form action={logout}>
            <button type="submit" className={styles.secondaryButton}>{wt(locale, "Abmelden")}</button>
          </form>
        </section>
      )}
    </main>
  );
}

function normalizeDashboardChannel(source: string): string | null {
  const value = source.toLowerCase();
  if (value.includes("instagram")) return "instagram";
  if (value.includes("whatsapp")) return "whatsapp";
  if (value.includes("facebook")) return "facebook";
  if (value.includes("tiktok")) return "tiktok";
  if (value.includes("mail")) return "email";
  if (value.includes("web") || value.includes("formular")) return "webform";
  return null;
}

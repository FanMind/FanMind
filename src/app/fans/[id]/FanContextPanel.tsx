"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import type { FormEvent, ReactNode } from "react";
import { FanMindFunctionIcon, type FanMindFunctionIconKey } from "@/components/FanMindFunctionIcon";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { isCompletedFollowupStatus } from "@/lib/followupStatus";
import { wt } from "@/lib/workspaceCopy";
import type {
  ContactRow,
  FanAnalysisReportRow,
  FollowupRow,
  MemoryRow,
} from "@/lib/supabase/server";
import dashboardStyles from "../../dashboard/dashboard.module.css";
import {
  saveContactInternalNotes,
  saveManualFollowup,
  saveManualMemory,
} from "../actions";
import {
  deleteManualFollowup,
  deleteManualMemory,
  deleteContactAndCreatorData,
  updateManualMemory,
} from "./contextActions";
import type { ContactDeletionPlan } from "@/lib/contactDeletionScope.mjs";
import { formatPlatformLabel, normalizePlatform } from "@/lib/contactPlatform";
import { FollowupStatusForm } from "@/app/followups/FollowupStatusForm";
import { FanAnalysisReport } from "./FanAnalysisReport";
import { FormTabActiveContext, ManualSaveForm } from "./ManualSaveForm";
import styles from "./fan-detail.module.css";
import polishStyles from "./fan-context-polish.module.css";

type ContextTab = "notes" | "knowledge" | "followups" | "analysis";

type Props = {
  contact: ContactRow;
  memories: MemoryRow[];
  memoriesError?: string;
  followups: FollowupRow[];
  report: FanAnalysisReportRow | null;
  reportError?: string;
  hasNewMessages: boolean;
  storedMessageCount: number;
  locale: FanMindLanguage;
  readOnly: boolean;
  analysisGenerationEnabled: boolean;
  analysisGenerationError?: string;
  deletionPlan: ContactDeletionPlan | null;
};

const tabs: Array<{ id: ContextTab; icon: FanMindFunctionIconKey; de: string; en: string }> = [
  { id: "notes", icon: "notes", de: "Notizen", en: "Notes" },
  { id: "knowledge", icon: "knowledge", de: "Kontaktwissen", en: "Contact knowledge" },
  { id: "followups", icon: "followups", de: "Follow-ups", en: "Follow-ups" },
  { id: "analysis", icon: "analytics", de: "Analyse", en: "Analysis" },
];

// Names how much the deletion removes, so nobody deletes more than expected.
function deleteConfirmation(plan: ContactDeletionPlan | null, locale: FanMindLanguage): string {
  const en = locale === "en";
  const question = en
    ? "Permanently delete this contact and all related conversations, messages, knowledge, follow-ups, analyses and confirmed commercial evidence?"
    : "Diesen Kontakt und alle zugehörigen Conversations, Nachrichten, Wissenseinträge, Follow-ups, Analysen und bestätigten Commercial-Belege endgültig löschen?";
  if (!plan) return question;

  const count = plan.ids.length;
  const channels = Array.from(
    new Set(plan.platforms.map((platform) => formatPlatformLabel(normalizePlatform(platform)))),
  )
    .map((label) => wt(locale, label))
    .join(", ");
  const archived = plan.archivedCount
    ? en ? `; archived among them: ${plan.archivedCount}` : `; davon archiviert: ${plan.archivedCount}`
    : "";
  const affected = en
    ? `Entries of this fan that will be deleted: ${count} (channels: ${channels}${archived}).`
    : `Gelöschte Einträge dieses Fans: ${count} (Kanäle: ${channels}${archived}).`;
  const kept = plan.lookalikeCount
    ? en
      ? `\nNot deleted: ${plan.lookalikeCount} more with the same name or handle that are not reliably linked.`
      : `\nNicht gelöscht: ${plan.lookalikeCount} weitere mit gleichem Namen oder Handle, die nicht sicher verknüpft sind.`
    : "";
  return `${question}\n\n${affected}${kept}`;
}

function tabFromHash(): ContextTab {
  if (window.location.hash === "#followups") return "followups";
  if (window.location.hash === "#contact-knowledge") return "knowledge";
  return "notes";
}

// Filters and the language stay. A shown notice is done after the change of the
// tab, so a later reload must not repeat it.
function searchWithoutNotice(search: string): string {
  const params = new URLSearchParams(search);
  for (const name of ["notice", "inbound", "outbound"]) params.delete(name);
  const query = params.toString();
  return query ? `?${query}` : "";
}

function subscribeToNothing(): () => void {
  return () => {};
}

export function FanContextPanel({
  contact,
  memories,
  memoriesError,
  followups,
  report,
  reportError,
  hasNewMessages,
  storedMessageCount,
  locale,
  readOnly,
  analysisGenerationEnabled,
  analysisGenerationError,
  deletionPlan,
}: Props) {
  // The server never sees the hash, so it is read once after hydration.
  const hydrated = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  const [selectedTab, setSelectedTab] = useState<ContextTab | null>(null);
  if (hydrated && selectedTab === null) setSelectedTab(tabFromHash());
  const activeTab = selectedTab ?? "notes";
  // Opened tabs stay mounted while hidden, so entered text survives a change.
  const [visitedTabs, setVisitedTabs] = useState<ContextTab[]>([]);
  if (selectedTab !== null && !visitedTabs.includes(selectedTab)) {
    setVisitedTabs([...visitedTabs, selectedTab]);
  }

  const panels: Record<ContextTab, ReactNode> = {
    notes: <FanNotesCard contact={contact} locale={locale} readOnly={readOnly} />,
    knowledge: (
      <ContactKnowledgeCard
        contactId={contact.id}
        memories={memories}
        memoriesError={memoriesError}
        locale={locale}
        readOnly={readOnly}
      />
    ),
    followups: (
      <ManualFollowupCard
        contactId={contact.id}
        followups={followups}
        locale={locale}
        readOnly={readOnly}
      />
    ),
    analysis: (
      <div className={styles.analysisScrollArea}>
        <FanAnalysisReport
          contactId={contact.id}
          active={activeTab === "analysis"}
          initialReport={report}
          serverSnapshot={contact}
          loadError={reportError ?? memoriesError}
          locale={locale}
          hasNewMessages={hasNewMessages}
          storedMessageCount={storedMessageCount}
          readOnly={readOnly}
          generationEnabled={analysisGenerationEnabled}
          generationError={analysisGenerationError}
        />
      </div>
    ),
  };

  return (
    <section
      className={styles.contextPanel}
      aria-label={locale === "en" ? "Contact context" : "Kontaktkontext"}
    >
      <nav
        className={styles.contextTabs}
        aria-label={locale === "en" ? "Context tabs" : "Kontext-Reiter"}
      >
        {tabs.map((tab) => {
          const label = locale === "en" ? tab.en : tab.de;
          return (
            <button
              aria-controls={`context-${tab.id}`}
              aria-selected={activeTab === tab.id}
              className={
                activeTab === tab.id
                  ? styles.contextTabActive
                  : styles.contextTab
              }
              id={`context-tab-${tab.id}`}
              key={tab.id}
              onClick={() => {
                setSelectedTab(tab.id);
                const anchor =
                  tab.id === "followups"
                    ? "#followups"
                    : tab.id === "knowledge"
                      ? "#contact-knowledge"
                      : "";
                const { pathname, search } = window.location;
                history.replaceState(
                  null,
                  "",
                  `${pathname}${searchWithoutNotice(search)}${anchor}`,
                );
              }}
              role="tab"
              type="button"
            >
              <FanMindFunctionIcon className={styles.contextTabIcon} name={tab.icon} />
              {label}
            </button>
          );
        })}
      </nav>
      <div
        className={styles.contextBody}
        id={
          activeTab === "followups"
            ? "followups"
            : activeTab === "knowledge"
              ? "contact-knowledge"
              : undefined
        }
      >
        {tabs.map((tab) => (
          <div
            aria-labelledby={`context-tab-${tab.id}`}
            hidden={activeTab !== tab.id}
            id={`context-${tab.id}`}
            key={tab.id}
            role="tabpanel"
          >
            {activeTab === tab.id || visitedTabs.includes(tab.id) ? (
              <FormTabActiveContext value={activeTab === tab.id}>
                {panels[tab.id]}
              </FormTabActiveContext>
            ) : null}
          </div>
        ))}
      </div>
      {readOnly ? null : (
        <form
          className={polishStyles.deleteContact}
          action={deleteContactAndCreatorData}
          onSubmit={(event) => {
            const confirmed = window.confirm(deleteConfirmation(deletionPlan, locale));
            if (!confirmed) event.preventDefault();
          }}
        >
          <input name="contact_id" type="hidden" value={contact.id} />
          <input name="lang" type="hidden" value={locale} />
          <input name="confirmed_ids" type="hidden" value={deletionPlan?.ids.join(",") ?? ""} />
          <button className={polishStyles.deleteButton} type="submit">
            {locale === "en" ? "Delete contact and data" : "Kontakt und Daten löschen"}
          </button>
        </form>
      )}
    </section>
  );
}

function PanelCard({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <article className={styles.contextCard}>
      <div className={styles.cardHeader}>
        <div>
          <h3>{title}</h3>
          <p className={styles.reportIntro}>{intro}</p>
        </div>
      </div>
      {children}
    </article>
  );
}

function FanNotesCard({
  contact,
  locale,
  readOnly,
}: {
  contact: ContactRow;
  locale: FanMindLanguage;
  readOnly: boolean;
}) {
  return (
    <PanelCard
      title={wt(locale, "Notizen")}
      intro={
        locale === "en"
          ? "Internal team notes for this contact."
          : "Interne Team-Notizen zu diesem Kontakt."
      }
    >
      {readOnly ? (
        <p className={styles.reportIntro} style={{ whiteSpace: "pre-wrap" }}>
          {contact.internal_notes?.trim() ||
            (locale === "en" ? "No internal notes saved." : "Keine internen Notizen gespeichert.")}
        </p>
      ) : (
        <ManualSaveForm
          buttonClassName={dashboardStyles.primaryButton}
          contactId={contact.id}
          formClassName={styles.notesForm}
          locale={locale}
          save={saveContactInternalNotes}
          submitLabel={wt(locale, "Notizen speichern")}
        >
          <textarea
            aria-label={
              locale === "en"
                ? "Internal notes for this contact"
                : "Interne Notizen zu diesem Kontakt"
            }
            defaultValue={contact.internal_notes ?? ""}
            maxLength={8000}
            name="internal_notes"
            placeholder={
              locale === "en"
                ? "Notes, context, team hints …"
                : "Notizen, Kontext und Team-Hinweise …"
            }
          />
        </ManualSaveForm>
      )}
    </PanelCard>
  );
}

function ContactKnowledgeCard({
  contactId,
  memories,
  memoriesError,
  locale,
  readOnly,
}: {
  contactId: string;
  memories: MemoryRow[];
  memoriesError?: string;
  locale: FanMindLanguage;
  readOnly: boolean;
}) {
  return (
    <PanelCard
      title={locale === "en" ? "Contact knowledge" : "Kontaktwissen"}
      intro={
        locale === "en"
          ? "Verified facts, preferences and commitments. They only inform AI suggestions through a fan analysis or with a creator profile."
          : "Geprüfte Fakten, Vorlieben und Zusagen. In KI-Vorschläge fließen sie nur über eine Fan-Analyse oder mit Creator-Profil ein."
      }
    >
      {readOnly ? null : (
        <ManualSaveForm
          contactId={contactId}
          label={
            locale === "en"
              ? "+ Add contact knowledge"
              : "+ Kontaktwissen hinzufügen"
          }
          locale={locale}
          save={saveManualMemory}
          submitLabel={
            locale === "en"
              ? "Save contact knowledge"
              : "Kontaktwissen speichern"
          }
        >
          <textarea
            maxLength={4000}
            name="content"
            required
            placeholder={
              locale === "en"
                ? "What should FanMind remember?"
                : "Was soll FanMind zu diesem Kontakt wissen?"
            }
          />
          <div className={styles.formRow}>
            <select
              name="importance"
              defaultValue="normal"
              aria-label={locale === "en" ? "Importance" : "Wichtigkeit"}
            >
              <option value="low">
                {locale === "en" ? "Low" : "Niedrig"}
              </option>
              <option value="normal">
                {locale === "en" ? "Medium" : "Mittel"}
              </option>
              <option value="high">
                {locale === "en" ? "High" : "Hoch"}
              </option>
            </select>
            <select
              name="type"
              defaultValue="note"
              aria-label={locale === "en" ? "Type" : "Art"}
            >
              <option value="note">
                {locale === "en" ? "Note" : "Hinweis"}
              </option>
              <option value="preference">
                {locale === "en" ? "Preference" : "Vorliebe"}
              </option>
              <option value="promise">
                {locale === "en" ? "Commitment" : "Zusage"}
              </option>
            </select>
          </div>
        </ManualSaveForm>
      )}
      {memoriesError ? (
        <p className={dashboardStyles.error}>
          <strong>
            {locale === "en"
              ? "Contact knowledge could not be loaded."
              : "Kontaktwissen konnte nicht geladen werden."}
          </strong>
          <span>{memoriesError}</span>
        </p>
      ) : null}
      <ContactKnowledgeList
        contactId={contactId}
        memories={memories}
        locale={locale}
        readOnly={readOnly}
      />
    </PanelCard>
  );
}

function ContactKnowledgeList({
  contactId,
  memories,
  locale,
  readOnly,
}: {
  contactId: string;
  memories: MemoryRow[];
  locale: FanMindLanguage;
  readOnly: boolean;
}) {
  if (!memories.length) {
    return (
      <p className={styles.muted}>
        {locale === "en"
          ? "No contact knowledge saved yet."
          : "Noch kein Kontaktwissen gespeichert."}
      </p>
    );
  }

  return (
    <div className={polishStyles.knowledgeList}>
      {memories.map((memory) => (
        <article className={polishStyles.knowledgeItem} key={memory.id}>
          <div className={polishStyles.knowledgeHeader}>
            <div className={polishStyles.badgeRow}>
              <span className={polishStyles.badge}>
                {memoryTypeLabel(memory.type, locale)}
              </span>
              <span className={polishStyles.badge}>
                {importanceLabel(memory.importance, locale)}
              </span>
            </div>
            <small className={polishStyles.compactHint}>
              {formatDate(memory.created_at, locale)}
            </small>
          </div>
          <p className={polishStyles.knowledgeContent}>{memory.content}</p>
          {readOnly ? null : (
            <div className={polishStyles.itemActions}>
            <ManualSaveForm
              contactId={contactId}
              detailsClassName={polishStyles.itemEditor}
              formClassName={polishStyles.editorForm}
              keepValues
              label={locale === "en" ? "Edit" : "Bearbeiten"}
              locale={locale}
              save={updateManualMemory}
              submitLabel={
                locale === "en" ? "Save changes" : "Änderungen speichern"
              }
            >
              <input name="memory_id" type="hidden" value={memory.id} />
              <textarea
                defaultValue={memory.content}
                maxLength={4000}
                name="content"
                required
              />
              <div className={polishStyles.editorGrid}>
                <select
                  defaultValue={normalizeImportance(memory.importance)}
                  name="importance"
                  aria-label={
                    locale === "en" ? "Importance" : "Wichtigkeit"
                  }
                >
                  <option value="low">
                    {locale === "en" ? "Low" : "Niedrig"}
                  </option>
                  <option value="normal">
                    {locale === "en" ? "Medium" : "Mittel"}
                  </option>
                  <option value="high">
                    {locale === "en" ? "High" : "Hoch"}
                  </option>
                </select>
                <select
                  defaultValue={normalizeMemoryType(memory.type)}
                  name="type"
                  aria-label={locale === "en" ? "Type" : "Art"}
                >
                  <option value="note">
                    {locale === "en" ? "Note" : "Hinweis"}
                  </option>
                  <option value="preference">
                    {locale === "en" ? "Preference" : "Vorliebe"}
                  </option>
                  <option value="promise">
                    {locale === "en" ? "Commitment" : "Zusage"}
                  </option>
                </select>
              </div>
            </ManualSaveForm>
            <form
              action={deleteManualMemory}
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                const confirmed = window.confirm(
                  locale === "en"
                    ? "Delete this contact knowledge entry?"
                    : "Diesen Eintrag aus dem Kontaktwissen löschen?",
                );
                if (!confirmed) event.preventDefault();
              }}
            >
              <input name="contact_id" type="hidden" value={contactId} />
              <input name="memory_id" type="hidden" value={memory.id} />
              <input name="lang" type="hidden" value={locale} />
              <button className={polishStyles.deleteButton} type="submit">
                {locale === "en" ? "Delete" : "Löschen"}
              </button>
            </form>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

function ManualFollowupCard({
  contactId,
  followups,
  locale,
  readOnly,
}: {
  contactId: string;
  followups: FollowupRow[];
  locale: FanMindLanguage;
  readOnly: boolean;
}) {
  const sortedFollowups = useMemo(
    () =>
      [...followups].sort((a, b) =>
        (a.due_date ?? "9999-12-31").localeCompare(
          b.due_date ?? "9999-12-31",
        ),
      ),
    [followups],
  );

  return (
    <PanelCard
      title="Follow-ups"
      intro={
        locale === "en"
          ? "Open reminders and next steps for this contact."
          : "Offene Erinnerungen und nächste Schritte zu diesem Kontakt."
      }
    >
      {readOnly ? null : (
        <ManualSaveForm
          contactId={contactId}
          label={locale === "en" ? "+ Add follow-up" : "+ Follow-up"}
          locale={locale}
          save={saveManualFollowup}
          submitLabel={locale === "en" ? "Save" : "Speichern"}
        >
          <input
            name="reason"
            required
            placeholder={locale === "en" ? "Task or reason" : "Aufgabe oder Grund"}
          />
          <div className={styles.formRow}>
            <input name="due_date" type="date" />
            <select
              name="priority"
              defaultValue="normal"
              aria-label={locale === "en" ? "Priority" : "Priorität"}
            >
              <option value="low">
                {locale === "en" ? "Low" : "Niedrig"}
              </option>
              <option value="normal">
                {locale === "en" ? "Medium" : "Mittel"}
              </option>
              <option value="high">
                {locale === "en" ? "High" : "Hoch"}
              </option>
            </select>
          </div>
        </ManualSaveForm>
      )}
      <CompactFollowupList
        contactId={contactId}
        followups={sortedFollowups}
        locale={locale}
        readOnly={readOnly}
      />
    </PanelCard>
  );
}

function CompactFollowupList({
  contactId,
  followups,
  locale,
  readOnly,
}: {
  contactId: string;
  followups: FollowupRow[];
  locale: FanMindLanguage;
  readOnly: boolean;
}) {
  return (
    <div className={polishStyles.knowledgeList}>
      {followups.length ? (
        followups.map((followup) => (
          <article className={polishStyles.knowledgeItem} key={followup.id}>
            <div className={polishStyles.badgeRow}>
              <span className={polishStyles.badge}>
                {followupStatusLabel(followup.status, locale)}
              </span>
              <span className={polishStyles.badge}>
                {importanceLabel(followup.priority, locale)}
              </span>
            </div>
            <p className={polishStyles.knowledgeContent}>{followup.reason}</p>
            <div className={polishStyles.knowledgeHeader}>
              <small className={polishStyles.compactHint}>
                {locale === "en" ? "Due" : "Fällig"}:{" "}
                {formatDate(followup.due_date, locale)}
              </small>
              {readOnly ? null : (
                <>
                  <FollowupStatusForm
                    contactId={contactId}
                    followup={followup}
                    locale={locale}
                    returnTo="contact"
                  />
                  <form
                    action={deleteManualFollowup}
                    onSubmit={(event: FormEvent<HTMLFormElement>) => {
                      const confirmed =
                        locale === "en"
                          ? window.confirm("Really delete this follow-up?")
                          : window.confirm("Dieses Follow-up wirklich löschen?");
                      if (!confirmed) event.preventDefault();
                    }}
                  >
                    <input name="contact_id" type="hidden" value={contactId} />
                    <input name="followup_id" type="hidden" value={followup.id} />
                    <input name="lang" type="hidden" value={locale} />
                    <button className={polishStyles.deleteButton} type="submit">
                      {locale === "en" ? "Delete" : "Löschen"}
                    </button>
                  </form>
                </>
              )}
            </div>
          </article>
        ))
      ) : (
        <p className={styles.muted}>
          {locale === "en" ? "No follow-ups yet." : "Noch keine Follow-ups."}
        </p>
      )}
    </div>
  );
}

function normalizeImportance(value: string | null): "low" | "normal" | "high" {
  if (value === "low" || value === "high") return value;
  return "normal";
}

function normalizeMemoryType(value: string | null): "note" | "preference" | "promise" {
  if (value === "preference" || value === "promise") return value;
  return "note";
}

function importanceLabel(value: string | null, locale: FanMindLanguage): string {
  if (value === "high") return locale === "en" ? "High" : "Hoch";
  if (value === "low") return locale === "en" ? "Low" : "Niedrig";
  return locale === "en" ? "Medium" : "Mittel";
}

function memoryTypeLabel(value: string | null, locale: FanMindLanguage): string {
  if (value === "preference") {
    return locale === "en" ? "Preference" : "Vorliebe";
  }
  if (value === "promise") {
    return locale === "en" ? "Commitment" : "Zusage";
  }
  return locale === "en" ? "Note" : "Hinweis";
}

function followupStatusLabel(value: string | null, locale: FanMindLanguage): string {
  if (isCompletedFollowupStatus(value)) return locale === "en" ? "Done" : "Erledigt";
  if (value === "archived") return locale === "en" ? "Archived" : "Archiviert";
  return locale === "en" ? "Open" : "Offen";
}

function formatDate(value: string | null, locale: FanMindLanguage): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

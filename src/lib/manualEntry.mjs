// Shared by the contact page, its server actions and the manual save forms.
export const MANUAL_MESSAGE_MAX_LENGTH = 4000;

const NOTICES = new Map([
  [
    "message_saved",
    {
      de: "Gespeichert: Nachricht wurde eingetragen. Es wurde nichts gesendet.",
      en: "Saved: Message was added. Nothing was sent.",
    },
  ],
  [
    "message_empty",
    {
      de: "Bitte gib einen Nachrichtentext ein.",
      en: "Please enter a message.",
    },
  ],
  [
    "message_too_long",
    {
      de: "Die Nachricht ist zu lang. Erlaubt sind höchstens 4000 Zeichen.",
      en: "The message is too long. The limit is 4000 characters.",
    },
  ],
  [
    "message_not_allowed",
    {
      de: "Für diesen Kontakt können keine Nachrichten von Hand eingetragen werden, weil er mit einem anderen Kanal verbunden ist.",
      en: "Messages cannot be added by hand for this contact because it is connected to another channel.",
    },
  ],
  [
    "message_save_failed",
    {
      de: "Nachricht konnte nicht gespeichert werden. Bitte erneut versuchen.",
      en: "Message could not be saved. Please try again.",
    },
  ],
  [
    "memory_saved",
    {
      de: "Gespeichert: Kontaktwissen wurde hinzugefügt.",
      en: "Saved: Contact knowledge was added.",
    },
  ],
  [
    "memory_empty",
    {
      de: "Leeres Kontaktwissen wurde nicht gespeichert.",
      en: "Empty contact knowledge was not saved.",
    },
  ],
  [
    "memory_save_failed",
    {
      de: "Kontaktwissen konnte nicht gespeichert werden. Bitte erneut versuchen.",
      en: "Contact knowledge could not be saved. Please try again.",
    },
  ],
  [
    "followup_saved",
    {
      de: "Gespeichert: Follow-up wurde angelegt.",
      en: "Saved: Follow-up was added.",
    },
  ],
  [
    "followup_save_failed",
    {
      de: "Follow-up konnte nicht gespeichert werden. Bitte erneut versuchen.",
      en: "Follow-up could not be saved. Please try again.",
    },
  ],
  [
    "followup_empty",
    {
      de: "Grund fehlt. Bitte gib eine Aufgabe oder einen Grund ein.",
      en: "Reason is missing. Please enter a task or reason.",
    },
  ],
  [
    "notes_saved",
    {
      de: "Gespeichert: Notizen wurden aktualisiert.",
      en: "Saved: Notes were updated.",
    },
  ],
  [
    "notes_empty",
    {
      de: "Leere Notiz wurde nicht gespeichert.",
      en: "Empty note was not saved.",
    },
  ],
  [
    "notes_save_failed",
    {
      de: "Notizen konnten nicht gespeichert werden. Bitte erneut versuchen.",
      en: "Notes could not be saved. Please try again.",
    },
  ],
  [
    "knowledge_updated",
    {
      de: "Kontaktwissen wurde aktualisiert.",
      en: "Contact knowledge was updated.",
    },
  ],
  [
    "knowledge_deleted",
    {
      de: "Kontaktwissen wurde gelöscht.",
      en: "Contact knowledge was deleted.",
    },
  ],
  [
    "knowledge_update_failed",
    {
      de: "Kontaktwissen konnte nicht geändert werden. Bitte erneut versuchen.",
      en: "Contact knowledge could not be changed. Please try again.",
    },
  ],
  [
    "knowledge_delete_failed",
    {
      de: "Kontaktwissen konnte nicht gelöscht werden. Bitte erneut versuchen.",
      en: "Contact knowledge could not be deleted. Please try again.",
    },
  ],
  [
    "knowledge_update_invalid",
    {
      de: "Bitte gib einen Text ein.",
      en: "Please enter text.",
    },
  ],
  [
    "knowledge_delete_invalid",
    {
      de: "Eintrag wurde nicht erkannt.",
      en: "Entry could not be identified.",
    },
  ],
  [
    "contact_delete_failed",
    {
      de: "Kontakt konnte nicht gelöscht werden.",
      en: "Contact could not be deleted.",
    },
  ],
  [
    "auth_unconfirmed",
    {
      de: "Deine Anmeldung konnte nicht bestätigt werden. Es wurde nichts gespeichert. Melde dich in einem neuen Tab an und speichere dann erneut.",
      en: "Your sign-in could not be confirmed. Nothing was saved. Sign in using a new tab, then save again.",
    },
  ],
  [
    "workspace_read_only",
    {
      de: "Dein Workspace ist gerade nur lesbar. Es wurde nichts gespeichert.",
      en: "Your workspace is currently read-only. Nothing was saved.",
    },
  ],
  [
    "save_unconfirmed",
    {
      de: "Keine Antwort vom Server. Dein Text ist noch da. Prüfe vor einem neuen Versuch, ob der Eintrag schon gespeichert wurde.",
      en: "No response from the server. Your text is still here. Before trying again, check whether the entry was already saved.",
    },
  ],
]);

/**
 * @param {string} code
 * @param {string} locale
 * @returns {string | null}
 */
export function manualSaveNotice(code, locale) {
  const notice = NOTICES.get(code);
  if (!notice) return null;
  return locale === "en" ? notice.en : notice.de;
}

/**
 * Maps a failed authorization to its own code. Everything else keeps the code
 * of the action that failed.
 * @param {unknown} error
 * @param {string} failureCode
 * @returns {string}
 */
export function manualSaveFailureCode(error, failureCode) {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : null;
  if (code === "unauthenticated") return "auth_unconfirmed";
  if (code === "workspace_inactive") return "workspace_read_only";
  return failureCode;
}

/**
 * Tells whether a notice code reports that something did not happen.
 * @param {string} code
 */
export function isErrorNoticeCode(code) {
  return /^[a-z_]+_(?:failed|invalid|empty|forbidden|unavailable|disabled|unconfirmed|unknown_contact|too_long|not_allowed|read_only)$/u.test(
    code,
  );
}

/**
 * Browsers submit line breaks as CRLF but count them as one character.
 * @param {string} value
 */
export function normalizeManualMessage(value) {
  return value.replace(/\r\n?/gu, "\n").trim();
}

/**
 * @param {string} content
 * @returns {"message_empty" | "message_too_long" | null}
 */
export function manualMessageContentError(content) {
  if (!content.trim()) return "message_empty";
  return content.length > MANUAL_MESSAGE_MAX_LENGTH ? "message_too_long" : null;
}

/** @param {string | null | undefined} platform */
function isManualPlatform(platform) {
  // Unknown values must not count as manual, so normalizePlatform() is no option.
  return ["", "manual"].includes((platform ?? "").trim().toLowerCase());
}

/**
 * Saving a manual message rewrites the channel fields of the conversation, so
 * it is limited to contacts without any connection to another channel.
 * @param {{ source_platform: string | null } | null | undefined} contact
 * @param {Array<{ source_platform: string | null, external_thread_id: string | null }>} conversations
 */
export function allowsManualMessages(contact, conversations) {
  return (
    Boolean(contact) &&
    isManualPlatform(contact?.source_platform) &&
    conversations.every(
      (conversation) =>
        isManualPlatform(conversation.source_platform) &&
        !conversation.external_thread_id?.trim(),
    )
  );
}

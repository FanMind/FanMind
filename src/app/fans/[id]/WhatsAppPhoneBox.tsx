import type { FanMindLanguage } from "@/lib/fanmindCopy";
import styles from "./fan-detail.module.css";
import { saveContactWhatsAppPhone } from "./whatsappPhoneActions";

const notices: Record<string, [string, string]> = {
  saved: ["Nummer gespeichert.", "Number saved."],
  removed: ["Nummer entfernt.", "Number removed."],
  invalid: ["Bitte im internationalen Format eingeben, zum Beispiel +41 und die Nummer ohne führende Null.", "Please use the international format, for example +41 followed by the number without the leading zero."],
  taken: ["Diese Nummer gehört schon zu einem anderen Kontakt. Nutze diesen Kontakt oder führe beide zusammen.", "This number already belongs to another contact. Use that contact or merge both."],
  unavailable: ["Die Nummer konnte nicht gespeichert werden.", "The number could not be saved."],
  saved_history_pending: ["Nummer gespeichert. Der alte Verlauf beim archivierten Kontakt wandert erst mit der nächsten Nachricht hierher.", "Number saved. The old history of the archived contact moves here with the next message."],
};

export function WhatsAppPhoneBox({
  contactId,
  phone,
  result,
  locale,
}: {
  contactId: string;
  phone: string | null;
  result: string;
  locale: FanMindLanguage;
}) {
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  const notice = Object.hasOwn(notices, result) ? notices[result] : null;

  return (
    <div className={`${styles.card} ${styles.whatsappCard}`}>
      <h2>{t("WhatsApp-Nummer des Kontakts", "Contact's WhatsApp number")}</h2>
      <form action={saveContactWhatsAppPhone}>
        <input type="hidden" name="contactId" value={contactId} />
        <input type="hidden" name="lang" value={locale} />
        <label>
          {t("Telefonnummer (international, mit +)", "Phone number (international, with +)")}{" "}
          <input key={phone ?? ""} name="phone" type="tel" autoComplete="off" maxLength={40} defaultValue={phone ?? ""} placeholder="+41 ..." />
        </label>{" "}
        <button type="submit">{t("Speichern", "Save")}</button>
      </form>
      {notice ? <p role="status">{t(notice[0], notice[1])}</p> : null}
      <p className={styles.syncHint}>
        {t(
          "Nachrichten von dieser Nummer landen bei diesem Kontakt. Du kannst frei antworten, wenn die Person in den letzten 24 Stunden geschrieben hat. Sonst, auch für die erste Nachricht, erlaubt WhatsApp nur eine von Meta genehmigte Vorlage. FanMind kann noch keine Vorlagen senden und schickt nichts automatisch.",
          "Messages from this number are filed under this contact. You can reply freely if the person wrote within the last 24 hours. Otherwise, including for a first message, WhatsApp only allows a template approved by Meta. FanMind cannot send templates yet and never sends anything automatically.",
        )}
      </p>
    </div>
  );
}

import type { FanMindLanguage } from "@/lib/fanmindCopy";
import styles from "./channels.module.css";

export type WhatsAppConnection = { display_name: string | null; has_access_token: boolean };

const errors: Record<string, [string, string]> = {
  role: ["Nur der Inhaber eines aktiven Workspaces kann WhatsApp verbinden.", "Only the owner of an active workspace can connect WhatsApp."],
  demo: ["Im Demo-Workspace sind echte Verbindungen deaktiviert.", "Real connections are disabled in the demo workspace."],
  input: ["Bitte prüfe die Eingaben: beide IDs bestehen nur aus Ziffern, die PIN aus 6 Ziffern.", "Please check your entries: both IDs are digits only, the PIN has 6 digits."],
  encryption: ["Die Token-Verschlüsselung ist auf dem Server nicht eingerichtet.", "Token encryption is not set up on the server."],
  schema: ["Die Datenbank ist noch nicht für WhatsApp vorbereitet.", "The database is not prepared for WhatsApp yet."],
  other_connection: ["Es ist schon eine andere Nummer verbunden. Trenne sie zuerst.", "Another number is already connected. Disconnect it first."],
  number_taken: ["Diese Nummer ist mit einem anderen Workspace verbunden.", "This number is connected to another workspace."],
  token_invalid: ["Meta hat den Zugriffstoken abgelehnt.", "Meta rejected the access token."],
  meta_check: ["Meta konnte das WhatsApp-Konto nicht bestätigen. Prüfe Konto-ID und Berechtigungen.", "Meta could not confirm the WhatsApp account. Check the account ID and permissions."],
  number_not_in_account: ["Diese Nummer-ID gehört nicht zu diesem WhatsApp-Konto.", "This number ID does not belong to this WhatsApp account."],
  register: ["Meta hat die Registrierung der Nummer abgelehnt. Nicht mehrfach versuchen, prüfe zuerst die PIN.", "Meta rejected the number registration. Do not retry repeatedly, check the PIN first."],
  subscribe: ["Der Nachrichtenempfang konnte bei Meta nicht aktiviert werden.", "Message delivery could not be enabled at Meta."],
  lookup: ["Die Verbindung konnte nicht geprüft werden.", "The connection could not be checked."],
  save: ["Die Verbindung konnte nicht gespeichert werden.", "The connection could not be saved."],
  disconnect: ["Die Trennung konnte nicht bestätigt werden.", "The disconnection could not be confirmed."],
};

export function WhatsAppConnectionBox({
  available = true,
  connection,
  error,
  disconnected = false,
  disabled,
  locale,
}: {
  /** False: the switch is off and only the stored number can be removed. */
  available?: boolean;
  connection: WhatsAppConnection | null;
  error: string | null;
  disconnected?: boolean;
  disabled: boolean;
  locale: FanMindLanguage;
}) {
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  const message = error && Object.hasOwn(errors, error) ? errors[error] : null;

  return (
    <div className={`${styles.releaseBox} ${styles.fullWidthBlock}`}>
      <strong>{t("WhatsApp Business Nummer (Cloud API)", "WhatsApp Business number (Cloud API)")}</strong>
      {message ? (
        <p className={styles.modalNotice} role="alert">{t(message[0], message[1])}</p>
      ) : null}
      {disconnected && !connection ? (
        <p className={styles.modalNotice} role="status">{t("Verbindung getrennt.", "Connection disconnected.")}</p>
      ) : null}
      {connection ? (
        <>
          <ul className={styles.compactStatusList}>
            <li>{t("Verbundene Nummer:", "Connected number:")} {connection.display_name ?? "-"}</li>
            <li>{t("Token verschlüsselt auf dem Server:", "Token encrypted on the server:")} {connection.has_access_token ? t("ja", "yes") : t("nein", "no")}</li>
            <li>{available
              ? t("Antworten sendest du auf der Fan-Seite, immer mit eigenem Klick, innerhalb von 24 Stunden.", "You send replies on the fan page, always with your own click, within 24 hours.")
              : t("WhatsApp ist derzeit nicht verfügbar. Du kannst die gespeicherte Nummer trennen.", "WhatsApp is currently unavailable. You can disconnect the stored number.")}</li>
          </ul>
          <div className={styles.connectionCardActions}>
            <form action="/api/integrations/whatsapp/disconnect" method="post">
              <button type="submit">{t("Verbindung trennen", "Disconnect")}</button>
            </form>
          </div>
        </>
      ) : !available ? null : (
        <form className={styles.whatsappForm} action="/api/integrations/whatsapp/connect" method="post" autoComplete="off">
          <p>{t("Trage die Angaben aus deinem Meta-Konto ein. Der Token wird nur auf dem Server verschlüsselt gespeichert und nie wieder angezeigt.", "Enter the details from your Meta account. The token is stored encrypted on the server only and is never shown again.")}</p>
          <p><label>{t("Telefonnummer-ID", "Phone number ID")}<br /><input name="phoneNumberId" inputMode="numeric" pattern="[0-9]{6,32}" required /></label></p>
          <p><label>{t("WhatsApp-Konto-ID", "WhatsApp account ID")}<br /><input name="businessAccountId" inputMode="numeric" pattern="[0-9]{6,32}" required /></label></p>
          <p><label>{t("Zugriffstoken", "Access token")}<br /><input name="accessToken" type="password" autoComplete="new-password" required maxLength={1024} /></label></p>
          <p><label>{t("Neue PIN, 6 Ziffern (nur beim ersten Registrieren der Nummer, sonst leer)", "New PIN, 6 digits (only when registering the number for the first time, otherwise empty)")}<br /><input name="pin" type="password" autoComplete="new-password" inputMode="numeric" pattern="[0-9]{6}" /></label></p>
          <div className={styles.connectionCardActions}>
            <button type="submit" disabled={disabled}>{t("WhatsApp-Nummer verbinden", "Connect WhatsApp number")}</button>
          </div>
        </form>
      )}
    </div>
  );
}

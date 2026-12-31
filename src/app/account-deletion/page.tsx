import type { Metadata } from "next";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { FanMindLogo } from "@/components/FanMindLogo";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import styles from "./account-deletion.module.css";

export async function generateMetadata({ searchParams }: AccountDeletionPageProps = {}): Promise<Metadata> {
  return (await resolveWorkspaceLocale({ lang: (await searchParams)?.lang })) === "en"
    ? { title: "Delete your FanMind account", description: "Public entry point for the authenticated deletion of a FanMind account and the related data." }
    : { title: "FanMind-Konto löschen", description: "Öffentlicher Einstieg zum authentifizierten Löschen eines FanMind-Kontos und der zugehörigen Daten." };
}

type AccountDeletionPageProps = {
  searchParams?: Promise<{ lang?: string | string[] }>;
};

const LOGIN_AND_DELETE_HREF =
  "/login?returnTo=%2Fsettings%2Faccount-deletion";

export default async function AccountDeletionPage({ searchParams }: AccountDeletionPageProps = {}) {
  const language = await resolveWorkspaceLocale({ lang: (await searchParams)?.lang });
  const text = (de: string, en: string) => (language === "en" ? en : de);
  const loginHref = language === "en" ? `${LOGIN_AND_DELETE_HREF}&lang=en` : LOGIN_AND_DELETE_HREF;
  return (
    <main className={styles.page}>
      <DocumentLanguage language={language} />
      <div className={styles.shell}>
        <header className={styles.header}>
          <FanMindLogo href={language === "en" ? "/?lang=en" : "/"} ariaLabel={language === "en" ? "Open FanMind homepage" : "FanMind Startseite öffnen"} />
          <p className={styles.eyebrow}>{text("Datenschutz & Konto", "Privacy & account")}</p>
          <h1>{text("FanMind-Konto vollständig löschen", "Delete your FanMind account completely")}</h1>
          <p>
            {text(
              "Du kannst die vollständige Löschung deines FanMind-Kontos über den authentifizierten Webbereich einleiten, in der mobilen App sobald verfügbar. Eine bloße Deaktivierung ist nicht der angebotene Löschprozess.",
              "You can start the complete deletion of your FanMind account in the authenticated web area, and in the mobile app once available. Simply deactivating the account is not the deletion process offered.",
            )}
          </p>
        </header>

        <section className={styles.card} aria-labelledby="deletion-process-title">
          <h2 id="deletion-process-title">{text("So funktioniert die Löschanfrage", "How the deletion request works")}</h2>
          <ol>
            <li>{text("Melde dich mit dem betroffenen FanMind-Konto an.", "Log in with the FanMind account concerned.")}</li>
            <li>{text("Bestätige die E-Mail-Adresse deines Kontos und die angezeigte Löschphrase.", "Confirm your account email and the deletion phrase shown.")}</li>
            <li>{text("FanMind nimmt die vollständige Löschanfrage auf und nennt den Bearbeitungsstatus sowie die maximale Bearbeitungsfrist von 30 Tagen.", "FanMind records the complete deletion request and states the processing status and the maximum processing period of 30 days.")}</li>
            <li>{text("Solange die Bearbeitung noch nicht begonnen hat, kannst du die Anfrage nach erneuter Anmeldung widerrufen.", "As long as processing has not started yet, you can withdraw the request after logging in again.")}</li>
          </ol>
          <div className={styles.actions}>
            <a className={styles.primary} href={loginHref}>
              {text("Anmelden und Löschung einleiten", "Log in and start the deletion")}
            </a>
            <a className={styles.secondary} href="/datenschutz">
              {text("Datenschutzerklärung", "Privacy policy (German only)")}
            </a>
          </div>
        </section>

        <section className={styles.card} aria-labelledby="deletion-scope-title">
          <h2 id="deletion-scope-title">{text("Was gelöscht wird", "What gets deleted")}</h2>
          <ul>
            <li>{text("der FanMind-Login und das Nutzerprofil;", "the FanMind login and the user profile;")}</li>
            <li>{text("der eigene Workspace einschließlich Kontakte, Nachrichtenkontext, Kontaktwissen, Follow-ups und gespeicherter KI-Arbeitsdaten, sofern das Konto alleiniger Owner ist;", "your own workspace including contacts, message context, contact knowledge, follow-ups and stored AI working data, provided the account is the sole owner;")}</li>
            <li>{text("bei reiner Workspace-Mitgliedschaft die eigene Mitgliedschaft und das persönliche Nutzerkonto, ohne fremde Workspace-Daten zu löschen.", "in the case of a mere workspace membership, your own membership and your personal user account, without deleting other people's workspace data.")}</li>
          </ul>
          <p>
            {text(
              "Hat ein eigener Workspace weitere Mitglieder, muss die Verantwortung zuerst geklärt oder übertragen werden. Ein aktives oder noch laufendes Abo wird vor der destruktiven Bearbeitung ebenfalls geklärt, damit keine unbeabsichtigte Weiterbelastung entsteht.",
              "If your own workspace has further members, responsibility must first be clarified or transferred. An active or still running subscription is also clarified before the destructive processing, so that no unintended further charges arise.",
            )}
          </p>
        </section>

        {language === "en" ? (
          <section className={styles.card} aria-labelledby="channel-deletion-title" lang="en">
            <h2 id="channel-deletion-title">Delete data from Facebook, Instagram and WhatsApp</h2>
            <p>
              With a FanMind account: open the contact and choose &quot;Delete contact and
              data&quot;, or delete the whole account as described above. Disconnecting alone does
              not delete messages. While the connection exists, messages from the same person may be
              imported again. Disconnecting in FanMind does not revoke the permission at Meta; please
              remove it there as well. Technical WhatsApp delivery receipts without message text remain
              stored after a contact is deleted, until the workspace is deleted.
            </p>
            <p>
              Without a FanMind account (you messaged a Page, account or number that uses FanMind):
              email <a href="mailto:fanmind@fanmind.ch" style={{ color: "inherit", textDecoration: "underline" }}>fanmind@fanmind.ch</a>{" "}
              with the channel, the name of the Page or number you wrote to and your profile name or
              phone number. The operator of that Page, account or number is responsible for this
              data. We verify the match, forward your request to the operator and help them with the
              deletion. You will receive an update on the status without undue delay and at the
              latest within one month of receipt. If more time is needed because of the complexity or
              number of requests, processing may be extended by up to two further months; we will
              tell you about this and the reasons within the first month.
            </p>
          </section>
        ) : (
          <section className={styles.card} aria-labelledby="channel-deletion-title">
            <h2 id="channel-deletion-title">Daten aus Facebook, Instagram und WhatsApp löschen</h2>
            <p>
              Mit FanMind-Konto: Kontakt öffnen und &quot;Kontakt und Daten löschen&quot; wählen oder
              das ganze Konto wie oben löschen. Verbindung trennen allein löscht keine Nachrichten.
              Solange die Verbindung besteht, können Nachrichten derselben Person erneut übernommen
              werden. Beim Trennen hebt FanMind die Freigabe bei Meta nicht auf; entferne sie zusätzlich
              bei Meta. Technische WhatsApp-Empfangsquittungen ohne Nachrichtentext bleiben auch nach dem
              Löschen eines Kontakts bis zur Löschung des Workspace gespeichert.
            </p>
            <p>
              Ohne FanMind-Konto (du hast einer Seite, einem Konto oder einer Nummer geschrieben, die
              FanMind nutzt): Schreib an{" "}
              <a href="mailto:fanmind@fanmind.ch" style={{ color: "inherit", textDecoration: "underline" }}>fanmind@fanmind.ch</a>{" "}
              mit dem Kanal, dem Namen der angeschriebenen Seite oder Nummer und deinem Profilnamen
              bzw. deiner Telefonnummer. Verantwortlich für diese Daten ist, wer die Seite, das
              Konto oder die Nummer betreibt. Wir prüfen die Zuordnung, leiten deine Anfrage an den
              Betreiber weiter und unterstützen ihn bei der Löschung. Du erhältst unverzüglich,
              spätestens innerhalb eines Monats nach Eingang, eine Rückmeldung zum Stand. Ist wegen
              Komplexität oder Anzahl der Anfragen mehr Zeit nötig, kann sich die Bearbeitung um bis
              zu zwei weitere Monate verlängern; darüber und über die Gründe informieren wir dich
              innerhalb des ersten Monats.
            </p>
          </section>
        )}

        <section className={styles.card} aria-labelledby="retention-title">
          <h2 id="retention-title">{text("Aufbewahrungsgrenzen", "Retention limits")}</h2>
          <p>
            {text(
              "Nicht gesetzlich aufzubewahrende Kontodaten werden aus dem aktiven FanMind-System entfernt. Rechnungs- und steuerrechtliche Nachweise sowie technisch nicht selektiv bearbeitbare Sicherungskopien können den veröffentlichten gesetzlichen beziehungsweise technischen Aufbewahrungsfristen unterliegen.",
              "Account data that does not have to be retained by law is removed from the active FanMind system. Invoicing and tax records as well as backup copies that cannot technically be edited selectively may be subject to the published statutory or technical retention periods.",
            )}
          </p>
          {language === "en" ? (
            <p className={styles.note} lang="en">
              No phone call or support email is needed to start the deletion of your FanMind account.
            </p>
          ) : (
            <p className={styles.note}>
              Um die Löschung deines FanMind-Kontos einzuleiten, ist kein Telefonanruf und keine
              Support-E-Mail nötig.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

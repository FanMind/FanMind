import type { Metadata } from "next";
import { FanMindLogo } from "@/components/FanMindLogo";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import styles from "./account-deletion.module.css";

export const metadata: Metadata = {
  title: "FanMind-Konto löschen",
  description:
    "Öffentlicher Einstieg zum authentifizierten Löschen eines FanMind-Accounts und der zugehörigen Daten.",
};

const LOGIN_AND_DELETE_HREF =
  "/login?returnTo=%2Fsettings%2Faccount-deletion";

export default async function AccountDeletionPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string | string[] }>;
} = {}) {
  const language = await resolveWorkspaceLocale({ lang: (await searchParams)?.lang });
  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <FanMindLogo href="/" ariaLabel={language === "en" ? "Open FanMind homepage" : "FanMind Startseite öffnen"} />
          <p className={styles.eyebrow}>Datenschutz & Account</p>
          <h1>FanMind-Account vollständig löschen</h1>
          <p>
            Du kannst die vollständige Löschung deines FanMind-Accounts direkt in
            der mobilen App oder über den authentifizierten Webbereich einleiten.
            Eine bloße Deaktivierung ist nicht der angebotene Löschprozess.
          </p>
          {language === "en" ? (
            <p className={styles.note} lang="en">
              This page is mostly available in German only. To delete your
              account, <a href={`${LOGIN_AND_DELETE_HREF}&lang=en`} style={{ color: "inherit", textDecoration: "underline" }}>log in and start the deletion</a>.
            </p>
          ) : null}
        </header>

        <section className={styles.card} aria-labelledby="deletion-process-title">
          <h2 id="deletion-process-title">So funktioniert die Löschanfrage</h2>
          <ol>
            <li>Melde dich mit dem betroffenen FanMind-Account an.</li>
            <li>Bestätige deine Account-E-Mail und die angezeigte Löschphrase.</li>
            <li>
              FanMind nimmt die vollständige Löschanfrage auf und nennt den
              Bearbeitungsstatus sowie die maximale Bearbeitungsfrist von 30 Tagen.
            </li>
            <li>
              Solange die Bearbeitung noch nicht begonnen hat, kannst du die
              Anfrage nach erneuter Anmeldung widerrufen.
            </li>
          </ol>
          <div className={styles.actions}>
            <a className={styles.primary} href={LOGIN_AND_DELETE_HREF}>
              Anmelden und Löschung einleiten
            </a>
            <a className={styles.secondary} href="/datenschutz">
              Datenschutzerklärung
            </a>
          </div>
        </section>

        <section className={styles.card} aria-labelledby="deletion-scope-title">
          <h2 id="deletion-scope-title">Was gelöscht wird</h2>
          <ul>
            <li>der FanMind-Login und das Nutzerprofil;</li>
            <li>
              der eigene Workspace einschließlich Kontakte, Nachrichtenkontext,
              Kontaktwissen, Follow-ups und gespeicherter KI-Arbeitsdaten, sofern
              der Account alleiniger Owner ist;
            </li>
            <li>
              bei reiner Workspace-Mitgliedschaft die eigene Mitgliedschaft und
              das persönliche Nutzerkonto, ohne fremde Workspace-Daten zu löschen.
            </li>
          </ul>
          <p>
            Hat ein eigener Workspace weitere Mitglieder, muss die Verantwortung
            zuerst geklärt oder übertragen werden. Ein aktives oder noch laufendes
            Abo wird vor der destruktiven Bearbeitung ebenfalls geklärt, damit keine
            unbeabsichtigte Weiterbelastung entsteht.
          </p>
        </section>

        {language === "en" ? (
          <section className={styles.card} aria-labelledby="channel-deletion-title" lang="en">
            <h2 id="channel-deletion-title">Delete data from Facebook, Instagram and WhatsApp</h2>
            <p>
              With a FanMind account: open the contact and choose &quot;Delete contact and
              data&quot;, or delete the whole account as described above. Disconnecting alone does
              not delete messages.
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
          <h2 id="retention-title">Aufbewahrungsgrenzen</h2>
          <p>
            Nicht gesetzlich aufzubewahrende Kontodaten werden aus dem aktiven
            FanMind-System entfernt. Rechnungs- und steuerrechtliche Nachweise sowie
            technisch nicht selektiv bearbeitbare Sicherungskopien können den
            veröffentlichten gesetzlichen beziehungsweise technischen
            Aufbewahrungsfristen unterliegen.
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

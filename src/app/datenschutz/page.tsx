import type { Metadata } from "next";
import Link from "next/link";
import LegalTopHeader from "@/components/LegalTopHeader";
import styles from "./datenschutz.module.css";

export const metadata: Metadata = {
  title: "Datenschutzerklärung",
  description:
    "Transparenz zur Verarbeitung personenbezogener Daten bei FanMind.",
};

type PrivacySection = {
  id: string;
  icon: string;
  title: string;
  content: React.ReactNode;
};

const sections: PrivacySection[] = [
  {
    id: "verantwortlicher",
    icon: "⌂",
    title: "Verantwortlicher",
    content: (
      <>
        <p>
          Verantwortlich für diese Website und die beschriebenen FanMind-Dienste ist:
        </p>
        <address className={styles.addressBlock}>
          <strong>FanMind</strong>
          <span>
            Brigitte Erika Guggenberger, Einzelunternehmen – Geschäftsbezeichnung FanMind
          </span>
          <span>Bahnstraße 11, Stiege 2, Tür 1</span>
          <span>2351 Wiener Neudorf</span>
          <span>Österreich</span>
          <span>
            E-Mail: <a href="mailto:fanmind@fanmind.ch">fanmind@fanmind.ch</a>
          </span>
          <span>
            Website: <a href="https://fanmind.ch">https://fanmind.ch</a>
          </span>
        </address>
        <p>
          Inhaberin und rechtliche Betreiberin ist Brigitte Erika Guggenberger. Operativer Ansprechpartner ist Bernd Guggenberger. Die
          vollständigen Anbieter- und Betreiberangaben ergeben sich ergänzend
          aus dem <Link href="/impressum">Impressum</Link>.
        </p>
        <p>
          Datenschutzanfragen können an <a href="mailto:fanmind@fanmind.ch">fanmind@fanmind.ch</a>{" "}
          gerichtet werden.
        </p>
      </>
    ),
  },
  {
    id: "gegenstand",
    icon: "i",
    title: "Worum es in dieser Datenschutzerklärung geht",
    content: (
      <>
        <p>
          Diese Datenschutzerklärung beschreibt, wie FanMind personenbezogene Daten im Zusammenhang
          mit der Website, Registrierung, Demo- und Login-Funktionen, geschützten Workspaces,
          Kontaktverwaltung, KI-Vorschlägen, Kontaktwissen, Notizen, Follow-ups, Roadmap,
          Support sowie gegebenenfalls Zahlungs- und Abrechnungsprozessen verarbeitet.
        </p>
        <p>
          FanMind ist ein KI-gestütztes CRM und ein Copy-&-Open-Assistent für Fan-, Kunden- und
          Community-Beziehungen. FanMind unterstützt Nutzerinnen und Nutzer dabei, Kontakte zu
          verwalten, Kontextinformationen zu speichern, KI-gestützte Antwortvorschläge zu erstellen
          und Follow-ups manuell zu organisieren. FanMind ist kein Bot und versendet keine
          Nachrichten automatisch. Antwortvorschläge werden vom Menschen geprüft, kopiert,
          angepasst oder verworfen. Den Versand löst immer ein Mensch aus: in der Regel im
          jeweiligen Kanal außerhalb von FanMind, bei verbundenem WhatsApp und, soweit
          freigeschaltet, bei Facebook- und Instagram-Direktnachrichten auch durch Klick auf
          den Sendeknopf in FanMind.
        </p>
      </>
    ),
  },
  {
    id: "begriffe",
    icon: "§",
    title: "Begriffe",
    content: (
      <>
        <ul>
          <li><strong>Personenbezogene Daten</strong> sind Informationen, die sich auf eine identifizierte oder identifizierbare Person beziehen.</li>
          <li><strong>Verarbeitung</strong> meint jeden Umgang mit solchen Daten, etwa Erheben, Speichern, Ändern, Auslesen, Übermitteln oder Löschen.</li>
          <li><strong>Verantwortlicher</strong> entscheidet über Zwecke und Mittel der Verarbeitung.</li>
          <li><strong>Auftragsverarbeiter</strong> verarbeitet Daten im Auftrag und nach Weisung eines Verantwortlichen.</li>
          <li><strong>Nutzer / Kunde</strong> bezeichnet Personen oder Organisationen, die FanMind verwenden oder einen Workspace betreiben.</li>
          <li><strong>Kontakt / Fan / Community-Mitglied</strong> bezeichnet Dritte, deren Daten von Nutzern in FanMind eingetragen, importiert oder gespeichert werden.</li>
        </ul>
      </>
    ),
  },
  {
    id: "serverdaten",
    icon: "▦",
    title: "Website- und Serverdaten",
    content: (
      <>
        <p>
          Beim Aufruf der Website und der Anwendung können technische Zugriffsdaten verarbeitet
          werden, insbesondere IP-Adresse, Datum und Uhrzeit, aufgerufene Seiten, Browser,
          Gerätetyp, Betriebssystem, Referrer, Statuscodes sowie Fehler- und Sicherheitslogs.
        </p>
        <p>
          Zwecke sind die Auslieferung der Website, Sicherheit, Fehleranalyse,
          Missbrauchsprävention und Stabilität. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO.
          Minimierte Webhook- und Serverfehler-Diagnosen werden im technischen Standard höchstens
          30 Tage vorgehalten. PM2-Anwendungslogs werden täglich rotiert und in höchstens 14
          Rotationen gehalten; journald ist auf höchstens 14 Tage begrenzt. Bei einem bestätigten
          Sicherheitsvorfall kann eine gesonderte, erforderliche Beweissicherung länger bestehen.
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    icon: "◌",
    title: "Cookies, Sessions und vergleichbare Technologien",
    content: (
      <>
        <p>
          FanMind verwendet technisch notwendige Cookies und vergleichbare Speicherungen, darunter
          <code>fanmind_sb_access_token</code>, <code>fanmind_sb_refresh_token</code>,
          <code>fanmind_locale</code> sowie gegebenenfalls weitere technisch notwendige
          Session- oder Login-Informationen.
        </p>
        <p>
          Diese Speicherungen dienen Login, Session-Verwaltung, geschütztem Workspace,
          Spracheinstellung, Sicherheit sowie Demo- und Login-Funktion. Rechtsgrundlagen sind
          Art. 6 Abs. 1 lit. b DSGVO für Login und Account sowie Art. 6 Abs. 1 lit. f DSGVO für
          Sicherheit und stabile Bereitstellung.
        </p>
        <p>
          Optionale Marketing-Messung wird erst nach einer ausdrücklichen Einwilligung aktiviert.
          Die Auswahl wird im Cookie <code>fanmind_marketing_consent</code> höchstens 180 Tage
          gespeichert. Sie kann jederzeit über die dauerhaft erreichbaren
          Datenschutz-Einstellungen geändert werden. Ohne Einwilligung lädt FanMind keinen Meta
          Pixel und baut hierfür keine Verbindung zu Meta auf.
        </p>
      </>
    ),
  },
  {
    id: "marketing-messung",
    icon: "◉",
    title: "Optionale Marketing-Messung mit Meta Pixel",
    content: (
      <>
        <p>
          FanMind kann den Meta Pixel von Meta Platforms Ireland Limited einsetzen, um nach
          ausdrücklicher Marketing-Einwilligung Vorgänge auf freigegebenen öffentlichen Seiten
          von <code>fanmind.ch</code> zu messen.
          Dafür wird das Script <code>connect.facebook.net/en_US/fbevents.js</code> erst nach der
          Einwilligung geladen. Im aktuell freigegebenen Stand wird ausschließlich das Standardevent
          <code>PageView</code> für zulässige öffentliche Seitenaufrufe und ohne zusätzliche
          FanMind-Eventparameter ausgelöst.
        </p>
        <p>
          Zweck ist die grundlegende Messung der Wirksamkeit von FanMind-Marketing. Rechtsgrundlage
          ist die Einwilligung nach Art. 6 Abs. 1 lit. a DSGVO. Dabei können technisch bedingt unter
          anderem IP-Adresse, Browser- und Geräteinformationen, Referrer, aufgerufener Pfad,
          Zeitstempel sowie von Meta gesetzte Kennungen verarbeitet werden. Eine Verarbeitung durch
          Meta außerhalb der EU/des EWR kann nicht ausgeschlossen werden und richtet sich nach den
          anwendbaren Meta-Datenschutz- und Transferregelungen.
        </p>
        <p>
          FanMind übermittelt über diese Integration keine E-Mail-Adressen, Namen, Telefonnummern,
          Account-, Workspace-, Kontakt-, CRM-, Nachrichten-, Prompt-, KI- oder Zahlungsinhalte.
          Geschützte CRM-, Admin-, Einstellungen-, Billing- und dynamische Kontaktrouten sowie
          unsichere Query- oder Fragmentwerte sind von der Pixel-Ausführung ausgeschlossen. Gleiches
          gilt für same-origin Referrer aus solchen geschützten oder nicht freigegebenen FanMind-Seiten.
          Erweitertes Matching, automatische Nutzerzuordnung, Conversions API und serverseitiges
          Meta-Tracking sind nicht aktiviert. Die vorbereiteten Eventnamen für spätere
          Conversion-Messungen werden ohne gesonderte fachliche und datenschutzrechtliche Prüfung
          nicht ausgelöst.
        </p>
        <p>
          Die Einwilligung kann jederzeit über den Button
          <strong> Datenschutz-Einstellungen</strong> mit Wirkung für die Zukunft widerrufen werden.
          FanMind blockiert danach weitere Pixel-Events und entfernt die bekannten, für den aktuellen
          Host zugänglichen First-Party-Meta-Cookies <code>_fbp</code> und <code>_fbc</code>. Bereits
          bei Meta verarbeitete Daten werden durch den lokalen Widerruf nicht rückwirkend gelöscht.
        </p>
      </>
    ),
  },
  {
    id: "registrierung",
    icon: "☉",
    title: "Registrierung und Nutzerkonto",
    content: (
      <>
        <p>
          Bei Registrierung und Nutzung eines Nutzerkontos können Name, E-Mail-Adresse,
          Authentifizierungsdaten, Organisation, Agentur, Club- oder Creator-Name, Rolle,
          optionale Nachricht, Sprache, Plan, Paket, Commercial Option, Zustimmung zu
          Zahlungsbedingungen, Zustimmungszeitpunkt, Nutzer-ID, Workspace-Zuordnung sowie
          Login- und Sessiondaten verarbeitet werden.
        </p>
        <p>
          Passwörter werden nicht im Klartext durch FanMind verarbeitet, sondern über die
          eingesetzte Authentifizierungsinfrastruktur verarbeitet. Zwecke sind Kontoerstellung,
          Login, Workspace-Anlage, Zugriffsschutz, Paket-/Planlogik, Support und
          Vertragsdurchführung. Rechtsgrundlagen sind Art. 6 Abs. 1 lit. b DSGVO sowie Art. 6
          Abs. 1 lit. f DSGVO für Sicherheit und Missbrauchsprävention.
        </p>
      </>
    ),
  },
  {
    id: "demo",
    icon: "▶",
    title: "Demo-Zugang",
    content: (
      <>
        <p>
          FanMind kann öffentliche oder temporäre Demo-Zugänge bereitstellen. Nutzerinnen und
          Nutzer sollen keine echten personenbezogenen Daten in öffentliche Demo-Zugänge eingeben.
          Demo-Inhalte können für andere Demo-Nutzer sichtbar sein, falls ein öffentlicher
          Demo-Modus genutzt wird.
        </p>
        <p>
          Der aktuelle temporäre Demo-Zugang ist auf eine Stunde begrenzt und wird danach zur
          Bereinigung vorgemerkt. Ein pseudonymer Browser-Schutz-Cookie kann zur
          Missbrauchsprävention bis zu 30 Tage bestehen. Echte Account-Verbindungen sind im
          Demo-Modus deaktiviert. Zwecke sind Produktdemonstration, Testzugang und
          Missbrauchsschutz.
        </p>
      </>
    ),
  },
  {
    id: "workspace",
    icon: "▣",
    title: "Workspace- und Profildaten",
    content: (
      <p>
        FanMind verarbeitet Workspace-ID, Workspace-Name, owner_user_id, Mitglieder, Rollen,
        Plan-ID, Paketstatus, gegebenenfalls Billing-Status, Sprache, Einstellungen und
        Profilinformationen. Diese Daten dienen Mandanten- und Workspace-Zuordnung,
        Zugriffskontrolle, Produktbereitstellung, Paketlogik und Support.
      </p>
    ),
  },
  {
    id: "kontakte",
    icon: "☷",
    title: "Kontakt-, Fan- und Community-Daten",
    content: (
      <>
        <p>
          Nutzer können Kontaktdaten wie Anzeigename, Display Name, Handle, Benutzername,
          Plattform, Quelle, Sprache, Status, Tags, Zusammenfassung, interne Notizen, Kontakt-ID,
          Workspace-ID, Reply-Target-URL und Zeitstempel speichern.
        </p>
        <p>
          Zwecke sind Kontaktverwaltung, Kontextspeicherung, Vorbereitung von Antworten,
          Nachvollziehbarkeit, manuelle Follow-ups und Fan-/Kundenbeziehungsmanagement. Wenn
          Nutzer oder Kunden Daten Dritter in FanMind eintragen oder importieren, sind sie dafür
          verantwortlich, dass sie dafür eine Rechtsgrundlage haben und betroffene Personen
          ordnungsgemäß informieren.
        </p>
        <p>
          Bei aktiviertem WhatsApp kann zu einem Kontakt eine Telefonnummer gespeichert werden, von
          dir eingetragen oder aus einer eingehenden WhatsApp-Nachricht übernommen. Sie dient dazu,
          Nachrichten diesem Kontakt zuzuordnen und darauf zu antworten.
        </p>
      </>
    ),
  },
  {
    id: "nachrichten",
    icon: "✉",
    title: "Nachrichten, Kontexte und manuelle Eingaben",
    content: (
      <p>
        FanMind kann eingehende Nachrichten, ausgehende manuelle Nachrichten, Entwürfe, Notizen,
        eingefügten Chat-Kontext, Plattform, Quelle, Richtung wie inbound, outbound oder note,
        Autorlabel, Originaltextauszüge, Links, Quell-URLs, Anhänge-Metadaten soweit vorhanden
        und Zeitstempel verarbeiten. Diese Daten werden zur manuellen Bearbeitung und
        KI-Unterstützung verarbeitet. FanMind sendet keine Nachrichten automatisch.
      </p>
    ),
  },
  {
    id: "kontaktwissen",
    icon: "◷",
    title: "Kontaktwissen, Notizen und Follow-ups",
    content: (
      <>
        <p>
          Kontaktwissen-Einträge können Inhalt, Typ, Wichtigkeit, Kontaktbezug und Zeitstempel
          enthalten. Follow-ups können Grund, Fälligkeitsdatum, Priorität, Status, Kontaktbezug
          und Zeitstempel enthalten.
        </p>
        <p>
          Zwecke sind Erinnerung, Beziehungskontext, manuelle Nachverfolgung und strukturierte
          Arbeit im Workspace.
        </p>
      </>
    ),
  },
  {
    id: "ki",
    icon: "✧",
    title: "KI-Funktionen mit OpenAI",
    content: (
      <>
        <p>
          FanMind nutzt OpenAI über serverseitige API-Aufrufe, soweit eine KI-Funktion ausgelöst
          wird. Bei KI-Antwortvorschlägen können Kontakt-ID, Anzeigename, Quelle,
          Plattform, Sprache, Status, Tags, Zusammenfassung, relevante interne Fan-Notizen,
          eingefügter Chat-Kontext, eine begrenzte Auswahl der vorhandenen Nachrichtenhistorie, eingehende
          Nachricht, gewünschter Antwortmodus und vorhandener Analysebericht verarbeitet werden.
        </p>
        <p>
          Bei Kontaktanalysen können Kontaktdaten, interne Notizen, Kontaktwissen, gespeicherte
          Nachrichten oder Kontexte, ausgewählte Nachrichtenhistorie, Anhänge nur als Hinweis und
          ein generierter Analysebericht verarbeitet werden. Es wird keine Bildanalyse behauptet.
        </p>
        <p>
          Das Handle eines Kontakts wird nicht als eigenes Feld an OpenAI übermittelt.
          Telefonnummern, E-Mail-Adressen oder Kennungen können dennoch enthalten sein, wenn sie in
          Nachrichtentexten, Namen, Notizen, Kontaktwissen oder Analyseberichten stehen.
        </p>
        <p>
          Der öffentliche Informationschat auf der Landingpage ist ohne Anmeldung nutzbar.
          Erst nach deiner ausdrücklichen Zustimmung werden deine Frage und höchstens vier
          vorangegangene Beiträge zur Beantwortung an OpenAI übermittelt. Der sichtbare Verlauf
          bleibt im Arbeitsspeicher dieses Browserfensters und wird nicht als Kontakt oder
          Kundengespräch gespeichert. Ein neues Gespräch oder das Neuladen der Seite entfernt
          diesen sichtbaren Verlauf. Es werden keine privaten Workspace-Daten als Kontext geladen.
          Technische Nutzungs- und Kostenzähler ohne Nachrichtentext sowie die bestehenden
          missbrauchsbegrenzenden, gehashten Anfragezähler werden serverseitig verarbeitet.
          Ohne Zustimmung wird keine Chat-Anfrage ausgelöst. Du kannst die weitere Verarbeitung
          jederzeit beenden, indem du keine neue Frage sendest oder ein neues Gespräch beginnst.
        </p>
        <p>
          Im angemeldeten Dashboard ist die KI-Beantwortung im Support zunächst ausgeschaltet.
          Nur nach deiner gesonderten Zustimmung werden die aktuelle Supportfrage und die letzten
          zwei eigenen Supportfragen mit Antworten an OpenAI übermittelt. Dafür werden keine
          CRM-Daten automatisch abgefragt und keine Konto- oder Workspace-Kennungen an das
          KI-Modell übermittelt. Ohne diese Zustimmung bleibt die freigegebene lokale Wissensbasis
          nutzbar. Die Einwilligung lässt sich im Hilfe-Panel widerrufen und wird nach Neuladen,
          Kontowechsel oder Schließen des Panels erneut abgefragt. Bereits gespeicherte
          Supportnachrichten unterliegen weiterhin den unten beschriebenen Export- und Löschregeln.
          Technische Nutzungs- und Kostenzähler enthalten keine Nachrichtentexte.
        </p>
        <p>
          Der OpenAI API-Key wird nur serverseitig verwendet und darf niemals im Browser erscheinen.
          Produktive KI-Anfragen verwenden <code>store: false</code>. Eingabelängen werden
          begrenzt. KI-Funktionen liefern Vorschläge, Entwürfe,
          Zusammenfassungen und Analysen; es findet keine automatische Entscheidung mit rechtlicher
          Wirkung und keine automatische Nachrichtenversendung statt. Nutzer prüfen und verwenden
          Vorschläge eigenverantwortlich.
        </p>
        <p>
          Rechtsgrundlagen sind Art. 6 Abs. 1 lit. b DSGVO, soweit die KI-Funktion Teil des
          Vertrags oder Funktionsumfangs ist, sowie Art. 6 Abs. 1 lit. f DSGVO für Sicherheit,
          Fehleranalyse, Missbrauchsprävention und Qualitätssicherung.
        </p>
      </>
    ),
  },
  {
    id: "automatisierte-entscheidung",
    icon: "⚖",
    title: "Keine automatisierte Entscheidung",
    content: (
      <p>
        FanMind trifft keine ausschließlich automatisierten Entscheidungen, die gegenüber
        betroffenen Personen rechtliche Wirkung entfalten oder sie in ähnlicher Weise erheblich
        beeinträchtigen. KI-Funktionen erstellen Vorschläge, Entwürfe, Zusammenfassungen und
        Analysen. Die Entscheidung über Nutzung, Anpassung oder Versand liegt beim Menschen.
      </p>
    ),
  },
  {
    id: "kanaele",
    icon: "⌁",
    title: "Kanäle, Integrationen und externe Plattformen",
    content: (
      <>
        <p>
          <strong>Facebook und Instagram.</strong> Nutzer mit freigeschaltetem Konto können ihre
          eigene Facebook-Seite oder ihr eigenes Instagram-Profikonto verbinden. Die Anmeldung
          erfolgt bei Meta; FanMind erhält kein Passwort. Je nach erteilter Berechtigung verarbeitet
          FanMind ID und Name der Seite bzw. des Kontos, erteilte Berechtigungen und verschlüsselt
          gespeicherte Zugriffstoken (dazu deren letzte vier Zeichen); Nachrichten an und von der
          Seite bzw. dem Konto einschließlich
          bereits vorhandener Unterhaltungen; Kommentare unter eigenen Beiträgen samt Angaben zu
          diesen Beiträgen; Name und plattformbezogene ID der schreibenden Personen, Zeitstempel,
          Nachrichten- und Kommentar-IDs, Links und Angaben zu Anhängen. Kommentare beantwortest du
          selbst im Kanal. Direktnachrichten ebenso, außer das Senden aus FanMind ist für dein
          Konto freigeschaltet: Dann wird eine Antwort nur gesendet, wenn du den Sendeknopf
          drückst, und nur innerhalb von 24 Stunden nach der letzten Nachricht der Person; dabei
          gehen die Empfängerkennung und der Text an Meta. Vor dem Senden fragt FanMind bei Meta ab,
          wer die letzte eingehende Nachricht geschrieben hat, und sendet nur an diese Person. Damit nichts doppelt gesendet wird,
          speichert FanMind technische Kennungen und Prüfwerte ohne Nachrichtentext. Text und
          Verfasser von Beiträgen mit Kommentaren ruft FanMind bei Meta ab; angezeigt wird der Text
          nur bei eigenen Beiträgen deiner Seite, gespeichert wird er nicht.
        </p>
        <p>
          <strong>WhatsApp.</strong> WhatsApp ist derzeit nicht allgemein verfügbar. Nutzer mit
          freigeschaltetem Konto können eine eigene
          WhatsApp-Business-Nummer über die WhatsApp Cloud API von Meta verbinden. Dafür trägst du
          Konto-ID, Nummer-ID und einen bei Meta erzeugten Zugriffstoken in FanMind ein, bei Bedarf
          auch die PIN zur Registrierung der Nummer. FanMind speichert die Kennungen, die angezeigte
          Nummer, den Kontonamen und den Zugriffstoken (verschlüsselt, dazu dessen letzte vier
          Zeichen). Die PIN wird an Meta weitergegeben und nicht gespeichert. Beim
          Verbinden prüft FanMind deine Angaben mit dem Zugriffstoken bei Meta und meldet sich dort für
          den Empfang der Nachrichten an. Von Personen, die an
          diese Nummer schreiben, verarbeitet FanMind Telefonnummer, Profilname, Textnachrichten,
          Nachrichten-ID und Zeitstempel. Bilder, Sprachnachrichten und Dateien werden nicht
          übernommen. Eine Antwort wird nur gesendet, wenn du den Sendeknopf drückst, und nur
          innerhalb von 24 Stunden nach der letzten Nachricht der Person; dabei gehen
          Empfängernummer und Text an Meta. Damit nichts doppelt ankommt oder gesendet wird,
          speichert FanMind technische Quittungen und Prüfwerte ohne Nachrichtentext.
        </p>
        <p>
          <strong>KI.</strong> Löst du eine KI-Funktion aus, werden die dafür nötigen Ausschnitte
          auch aus diesen Kanälen an OpenAI übermittelt.
        </p>
        <p>
          <strong>Rollen.</strong> Für die Daten der Personen, die schreiben oder kommentieren, ist
          verantwortlich, wer die Seite, das Konto oder die Nummer betreibt. Bei den Konten unserer
          Kunden verarbeitet FanMind diese Daten in deren Auftrag. Anfragen dieser Personen, die bei
          uns eingehen, leiten wir an den Betreiber weiter und unterstützen ihn bei der Bearbeitung.
          Bei unserem eigenen Konto sind wir selbst verantwortlich. Für die Dienste Facebook,
          Instagram und WhatsApp selbst gelten die Datenschutzrichtlinien von Meta und WhatsApp.
        </p>
        <p>
          <strong>Wenn du dein eigenes Instagram-Konto verbindest.</strong> Das geht, sobald die
          Verbindung für dein FanMind-Konto verfügbar ist, und nur mit einem Instagram-Profikonto.
          Verantwortlich für die Daten der Personen, die dir schreiben oder bei dir kommentieren,
          bist dann du als Betreiber des Kontos. FanMind verarbeitet sie in deinem Auftrag. Dafür
          ist eine Vereinbarung zur Auftragsverarbeitung nötig; wie du sie erhältst, steht unter{" "}
          <Link href="/avv">/avv</Link>. Du sorgst für die Rechtsgrundlage und informierst die
          betroffenen Personen. Die in dieser Erklärung genannten Rechtsgrundlagen für unsere eigene
          Verarbeitung gelten dafür nicht.
        </p>
        <p>
          Von Instagram laden wir die Kennung und den Benutzernamen deines Kontos, die erteilten
          Berechtigungen und einen Zugriffstoken, den wir verschlüsselt speichern. Verbindest du die
          Nachrichten, laden wir Direktnachrichten an dich und von dir, auch aus bereits vorhandenen
          Unterhaltungen, mit Kennung und Namen oder Benutzernamen der anderen Person, Text, Angaben
          und Links zu Anhängen und Zeitpunkt. Verbindest du Kommentare, soweit angeboten, übernehmen
          wir Kommentare unter deinen Beiträgen mit Angaben zum Beitrag. Zweck ist, dass du diese
          Nachrichten und Kommentare in FanMind ansehen, Kontakten zuordnen und bearbeiten kannst.
          Gesendet wird nur, wenn du selbst den Sendeknopf drückst und das Senden für dein Konto
          freigeschaltet ist.
        </p>
        <p>
          Empfänger sind Meta (Instagram), Supabase (Datenbank) und Exoscale (Betrieb der
          Anwendung). OpenAI erhält Ausschnitte nur, wenn du eine KI-Funktion anklickst.
        </p>
        <p>
          Beim Trennen entfernen wir den Zugriffstoken. Übernommene Kontakte, Nachrichten und
          Kommentare bleiben gespeichert, bis du sie löschst („Kontakt und Daten löschen“) oder dein
          Workspace gelöscht wird. Gib zusätzlich bei Meta die Freigabe für FanMind zurück.
        </p>
        <p>
          <strong>Du hast einem Konto geschrieben, das FanMind nutzt?</strong> Dann richte Auskunft,
          Berichtigung, Löschung oder Widerspruch an die Person oder Firma, die dieses Konto
          betreibt. Du kannst dich auch an{" "}
          <a href="mailto:fanmind@fanmind.ch">fanmind@fanmind.ch</a> wenden; wir leiten deine
          Anfrage weiter.
        </p>
        <p>
          <strong>Unser eigenes Instagram-Konto (fanmind.crm).</strong> Verantwortlich ist Brigitte
          Erika Guggenberger (Anschrift im Abschnitt „Verantwortlicher“). Wenn du diesem Konto
          schreibst, lesen wir deine Nachricht in FanMind und antworten dir in Instagram oder,
          sobald freigeschaltet, aus FanMind. Wir bekommen dafür von Instagram deinen Namen oder Benutzernamen, eine Kennung,
          den Text, Angaben und Links zu Anhängen und den Zeitpunkt und speichern auch unsere
          Antworten. Beim Verbinden werden auch frühere Unterhaltungen geladen. Kommentare übernehmen
          wir für dieses Konto nicht.
        </p>
        <p>
          Zweck ist, Anfragen zu beantworten und den Verlauf nachzuvollziehen. Geht es um einen
          Vertrag mit dir oder seine Vorbereitung, ist die Rechtsgrundlage Art. 6 Abs. 1 lit. b
          DSGVO, sonst unser berechtigtes Interesse an diesem Zweck (Art. 6 Abs. 1 lit. f DSGVO). Du
          musst uns nicht schreiben. Ohne diese Angaben können wir dir dort aber nicht antworten.
        </p>
        <p>
          Für die Verarbeitung auf Instagram selbst ist Meta Platforms Ireland Limited
          verantwortlich; es gilt die Datenschutzrichtlinie von Meta. Meta kann Daten in den USA
          verarbeiten; Meta Platforms, Inc. ist nach dem EU-U.S. Data Privacy Framework
          zertifiziert. In unserem Auftrag arbeiten Supabase Pte. Ltd., Singapur (Datenbank), und
          Exoscale, Akenes SA, Schweiz (Betrieb der Anwendung). Nutzen wir eine KI-Funktion, gehen
          die dafür nötigen Ausschnitte an OpenAI Ireland Ltd. Für Übermittlungen in Länder ohne
          Angemessenheitsbeschluss der EU sehen die Verträge mit diesen Anbietern
          EU-Standardvertragsklauseln vor. Auf Anfrage sagen wir dir, wo du sie einsehen kannst.
        </p>
        <p>
          Wir löschen Unterhaltungen spätestens 24 Monate nach der letzten Nachricht, außer wir
          brauchen sie länger für einen Vertrag oder wegen gesetzlicher Pflichten. In Sicherungen
          können sie noch eine Zeit lang enthalten sein.
        </p>
        <p>
          <strong>Du kannst der Verarbeitung aus Gründen, die sich aus deiner besonderen Situation
          ergeben, widersprechen.</strong> Du kannst auch Auskunft, Berichtigung oder Löschung
          verlangen: <a href="mailto:fanmind@fanmind.ch">fanmind@fanmind.ch</a>. Deine weiteren
          Rechte und die Beschwerde bei der Datenschutzbehörde stehen im Abschnitt
          „Betroffenenrechte“. Bitte schicke uns über Instagram nichts Vertrauliches und keine
          Gesundheitsdaten.
        </p>
        <p>
          <strong>Unsere eigene Facebook-Seite (FanMind).</strong> Verantwortlich ist Brigitte Erika
          Guggenberger (Anschrift im Abschnitt „Verantwortlicher“). Wenn du unserer Seite eine
          Nachricht schreibst, lesen wir sie in FanMind; antworten können wir über Facebook
          oder, sobald freigeschaltet, aus FanMind. Wir bekommen dafür von Facebook deinen Namen, eine Kennung, den Text, Angaben zu
          Anhängen samt Links und den Zeitpunkt und speichern auch unsere Antworten. Beim Verbinden
          werden auch frühere Unterhaltungen geladen. Kommentare übernehmen wir nicht nach FanMind.
          Kommentierst du unter unseren Beiträgen, sehen wir deinen Namen und Kommentar auf Facebook
          und antworten gegebenenfalls dort (Art. 6 Abs. 1 lit. f DSGVO). Du kannst dem widersprechen.
        </p>
        <p>
          Zweck ist, Anfragen zu beantworten und den Verlauf nachzuvollziehen. Geht es um einen
          Vertrag mit dir oder seine Vorbereitung, ist die Rechtsgrundlage Art. 6 Abs. 1 lit. b
          DSGVO, sonst unser berechtigtes Interesse an diesem Zweck (Art. 6 Abs. 1 lit. f DSGVO). Du
          musst uns nicht schreiben. Ohne diese Angaben können wir dir dort aber nicht antworten.
        </p>
        <p>
          Für die Verarbeitung auf Facebook und im Messenger selbst ist Meta Platforms Ireland
          Limited verantwortlich; es gilt die Datenschutzrichtlinie von Meta. Meta kann Daten in den
          USA verarbeiten; Meta Platforms, Inc. ist nach dem EU-U.S. Data Privacy Framework
          zertifiziert. In unserem Auftrag arbeiten Supabase Pte. Ltd., Singapur (Datenbank), und
          Exoscale, Akenes SA, Schweiz (Betrieb der Anwendung). Nutzen wir eine KI-Funktion, gehen
          die dafür nötigen Ausschnitte an OpenAI Ireland Ltd. Für Übermittlungen in Länder ohne
          Angemessenheitsbeschluss der EU sehen die Verträge mit diesen Anbietern
          EU-Standardvertragsklauseln vor. Auf Anfrage sagen wir dir, wo du sie einsehen kannst.
        </p>
        <p>
          Wir löschen Unterhaltungen spätestens 24 Monate nach der letzten Nachricht, außer wir
          brauchen sie länger für einen Vertrag oder wegen gesetzlicher Pflichten. Je Gespräch
          behalten wir in FanMind derzeit höchstens die neuesten 50 Nachrichten. In Sicherungen
          können sie noch eine Zeit lang enthalten sein.
        </p>
        <p>
          <strong>Du kannst der Verarbeitung aus Gründen, die sich aus deiner besonderen Situation
          ergeben, widersprechen.</strong> Du kannst auch Auskunft, Berichtigung oder Löschung
          verlangen: <a href="mailto:fanmind@fanmind.ch">fanmind@fanmind.ch</a>. Deine weiteren
          Rechte und die Beschwerde bei der Datenschutzbehörde stehen im Abschnitt
          „Betroffenenrechte“. Bitte schicke uns über Facebook nichts Vertrauliches und keine
          Gesundheitsdaten.
        </p>
        <p>
          <strong>Besuch unserer Facebook-Seite.</strong> Meta stellt uns zusammengefasste
          Statistiken zur Nutzung der Seite bereit (Seiten-Insights). Dafür sind wir gemeinsam mit
          Meta Platforms Ireland Limited verantwortlich (Art. 26 DSGVO). Meta übernimmt danach die
          Hauptverantwortung, informiert dich und beantwortet deine Anfragen zu diesen Daten; die
          Vereinbarung steht unter{" "}
          <a href="https://www.facebook.com/legal/terms/page_controller_addendum">https://www.facebook.com/legal/terms/page_controller_addendum</a>.
          Unsere Rechtsgrundlage ist unser berechtigtes Interesse, die Seite zu verstehen und zu
          verbessern (Art. 6 Abs. 1 lit. f DSGVO). Du kannst dem widersprechen.
        </p>
        <p>
          <strong>Trennen und Löschen.</strong> Beim Trennen entfernt FanMind den bei sich gespeicherten
          Zugriffstoken. Die bei Meta erteilte Berechtigung und die dortige Anmeldung für
          Benachrichtigungen hebt FanMind dabei nicht auf. Entferne deshalb zusätzlich bei Meta die
          Freigabe für FanMind bzw. widerrufe den Zugriffstoken. Meldet Meta nach dem Trennen noch
          Ereignisse, übernimmt FanMind sie nicht als Nachrichten oder Kommentare; es können gekürzte
          Diagnosedaten entstehen (siehe Speicherdauer). Angaben zur Verbindung bleiben bis zur
          Löschung des Workspace gespeichert. Bereits übernommene Kontakte, Nachrichten und Kommentare
          bleiben gespeichert, bis sie im Workspace gelöscht werden oder der Workspace gelöscht wird.
          Auch wer nur an eine verbundene Seite, ein Konto oder eine Nummer geschrieben hat, kann die
          Löschung verlangen:{" "}
          <a href="mailto:fanmind@fanmind.ch">fanmind@fanmind.ch</a>. Anleitung:{" "}
          <Link href="/account-deletion">https://fanmind.ch/account-deletion</Link>
        </p>
        <p>
          <strong>Weitere Kanäle.</strong> Wenn Telegram oder andere Anbieter produktiv aktiviert
          sind, können je nach Verbindung Konto- und Chat-Kennungen, Namen, Nachrichteninhalte,
          Zeitstempel und Zugriffstoken verarbeitet werden. Manuelle Eingaben bleiben möglich.
          FanMind betreibt kein Scraping und versendet nichts automatisch.
        </p>
      </>
    ),
  },
  {
    id: "zahlung",
    icon: "▭",
    title: "Zahlungs- und Abrechnungsdaten",
    content: (
      <>
        <p>
          Die Registrierung selbst löst keine Zahlung aus. Soweit Zahlungen produktiv aktiviert
          sind oder über FanMind gestartet werden, kann FanMind Stripe als Zahlungsdienstleister
          einsetzen. Derzeit ist eine Zahlung nur verfügbar, soweit der Checkout produktiv
          konfiguriert und freigeschaltet ist.
        </p>
        <p>
          Mögliche Daten sind Nutzer-ID, Workspace-ID, E-Mail-Adresse, Plan, Paket, Commercial
          Option, Preis-ID, monatliche Gebühr, Laufzeit, Commitment, Stripe Checkout
          Session ID, Stripe Customer ID, Stripe Subscription ID, Zahlungsstatus, Rechnungsstatus,
          Rechnungsbetrag, Link zu Rechnung oder PDF, Rechnungsadresse, Steuer-ID oder UID sowie
          Zahlungsdaten, soweit bei Stripe eingegeben.
        </p>
        <p>
          FanMind speichert keine vollständigen Bankdaten oder IBAN im Klartext in der Anwendung.
          Zahlungsdaten werden, soweit aktiviert, durch den Zahlungsdienstleister verarbeitet.
          Rechtsgrundlagen sind Art. 6 Abs. 1 lit. b DSGVO für Vertrag und Zahlung sowie Art. 6
          Abs. 1 lit. c DSGVO für gesetzliche Aufbewahrungs- und Steuerpflichten.
        </p>
      </>
    ),
  },
  {
    id: "support",
    icon: "?",
    title: "Kontakt, Support und Demo-Anfragen",
    content: (
      <>
        <p>
          Bei Kontakt-, Support- oder Demo-Anfragen können Name, E-Mail-Adresse,
          Unternehmen, Organisation, Rolle, Nachricht, Kommunikationsverlauf, technische Metadaten
          und Supportanliegen verarbeitet werden. Zwecke sind Beantwortung der Anfrage, Vorbereitung
          von Demo, Vertragsanbahnung, Support und Nachweisführung. Rechtsgrundlagen sind
          Art. 6 Abs. 1 lit. b DSGVO bei Vertragsbezug und Art. 6 Abs. 1 lit. f DSGVO
          bei allgemeiner Kommunikation.
        </p>
        <p>
          Bei aktiviertem Supportverlauf werden eigene Fragen, Antworten, Zeitpunkte und
          ausgewählter Hilfekontext dem angemeldeten Konto und aktuellen Workspace zugeordnet,
          damit das Gespräch später fortgesetzt werden kann. Eine Übergabe des Gesprächs an
          den Plattform-Owner erfolgt nur nach gesonderter Freigabe des ausgewählten Verlaufs.
          Spätere Nachrichten werden dadurch nicht automatisch mit freigegeben. Bitte keine
          Passwörter, Zugangsschlüssel oder unnötigen sensiblen Daten in den Supportchat eingeben.
        </p>
        <p>
          Eigene gespeicherte Supportnachrichten und Übergabehinweise werden im eingerichteten
          Löschbetrieb nach 30 Tagen entfernt. Abgeschlossene Fälle der Support-Zentrale werden
          nach 30 Tagen ab Abschluss entfernt; abgelaufene offene Prüfungen nach 31 Tagen ab
          ihrem Ablauf. Abgeschlossene technische Löschlaufprotokolle werden nach 90 Tagen
          entfernt. Diese Regeln betreffen den Supportbestand und sind keine Zusage zur
          sofortigen Entfernung sämtlicher Konto-, Provider- oder Backup-Daten.
        </p>
        <p>
          Der eigene aufbewahrte Supportverlauf kann bei aktivierter Funktion im angemeldeten
          Hilfebereich als JSON heruntergeladen und ausdrücklich gelöscht werden. Dies ersetzt
          keine vollständige Konto- oder Workspace-Auskunft beziehungsweise Löschung.
          Weitere Datenschutzanfragen und Fragen zum Umfang können an
          <a href="mailto:fanmind@fanmind.ch"> fanmind@fanmind.ch</a> gerichtet werden.
          Die Zuordnung und Identität werden vor der Bereitstellung geprüft.
        </p>
      </>
    ),
  },
  {
    id: "email",
    icon: "@",
    title: "E-Mail-Versand und Systembenachrichtigungen",
    content: (
      <>
        <p>
          Für transaktionale E-Mails und Benachrichtigungen können E-Mail-Dienstleister eingesetzt
          werden, soweit dies für Betrieb, Registrierung, Support oder Benachrichtigungen
          erforderlich ist. Im Code ist Resend als optionaler Dienst für Anfragen vorbereitet.
        </p>
        <p>
          Soweit Resend tatsächlich konfiguriert ist, kann die Versandregion der Domain gewählt
          werden. Nach den aktuellen Anbieterangaben werden Konto-, E-Mail-Metadaten, Logs und
          API-Aufzeichnungen jedoch unabhängig von dieser Senderegion in den USA gespeichert.
          Eine EU-Senderegion ist daher kein Nachweis für EU-Datenspeicherung; DPA,
          Unterauftragsliste und Transfergrundlage werden kontobezogen geprüft.
        </p>
      </>
    ),
  },
  {
    id: "empfaenger",
    icon: "↗",
    title: "Empfänger und Auftragsverarbeiter",
    content: (
      <>
        <p>
          Daten können an Dienstleister und Empfänger übermittelt werden, soweit dies für Betrieb,
          Vertrag, Support, Sicherheit oder gesetzliche Pflichten erforderlich ist.
        </p>
        <ul>
          <li>Exoscale als Hosting-/Serveranbieter, soweit FanMind produktiv auf Exoscale betrieben wird.</li>
          <li>Supabase für Authentifizierung, Datenbank, PostgREST und Session-/Account-Verwaltung.</li>
          <li>OpenAI für KI-Antwortvorschläge und Analysefunktionen, soweit ausgelöst.</li>
          <li>Stripe für Zahlungsabwicklung, soweit Checkout produktiv aktiviert ist.</li>
          <li>E-Mail-Dienstleister, soweit aktiv.</li>
          <li>Meta (Facebook, Instagram, WhatsApp), soweit ein Nutzer einen dieser Kanäle verbindet: Anmeldung bzw. Verbindung und Empfang oder Abruf von Nachrichten und Kommentaren, bei WhatsApp und, soweit freigeschaltet, bei Facebook- und Instagram-Direktnachrichten auch Versand der vom Nutzer ausgelösten Antworten. Eine Verarbeitung durch Meta außerhalb der EU/des EWR kann nicht ausgeschlossen werden.</li>
          <li>Meta für den Meta Pixel ausschließlich nach ausdrücklicher Marketing-Einwilligung.</li>
          <li>GitHub/GitHub Actions für Code und Deployment, nicht als regulärer Empfänger von Workspace-Inhalten.</li>
          <li>Steuerberatung, Buchhaltung, Rechtsberatung, Behörden oder Gerichte, soweit erforderlich.</li>
        </ul>
      </>
    ),
  },
  {
    id: "drittland",
    icon: "◎",
    title: "Drittlandübermittlungen",
    content: (
      <>
        <p>
          Einige Dienstleister können Daten außerhalb der EU/des EWR verarbeiten. Eine Übermittlung
          erfolgt nur, soweit hierfür eine datenschutzrechtliche Grundlage besteht, zum Beispiel ein
          Angemessenheitsbeschluss, Standardvertragsklauseln oder sonstige geeignete Garantien.
          Welche Grundlage für einen bestimmten Anbieter gilt, sagen wir dir auf Anfrage.
        </p>
      </>
    ),
  },
  {
    id: "speicherdauer",
    icon: "◴",
    title: "Speicherdauer",
    content: (
      <ul>
        <li>Minimierte Webhook- und Serverfehler-Diagnosen werden standardmäßig nach 30 Tagen gelöscht. PM2-Anwendungslogs werden täglich rotiert und in höchstens 14 Rotationen gehalten; journald ist auf 14 Tage begrenzt.</li>
        <li>Die Marketing-Consent-Auswahl wird höchstens 180 Tage gespeichert und kann jederzeit geändert werden. Meta-Pixel-Daten entstehen bei FanMind erst nach Einwilligung; für eine weitere Verarbeitung bei Meta gelten die dortigen Aufbewahrungsregeln.</li>
        <li>Temporäre öffentliche Demo-Zugänge laufen nach einer Stunde ab und werden zur Bereinigung vorgemerkt. Der pseudonyme Browser-Schutz-Cookie bleibt höchstens 30 Tage bestehen.</li>
        <li>Account- und Workspace-Daten werden für die Dauer des Nutzerkontos, Vertrags oder freigegebenen Zugangs gespeichert. Bestätigte Account-Löschanfragen haben ein reguläres Bearbeitungsziel von höchstens 30 Tagen; laufende Verträge, notwendige Eigentumsübertragung oder gesetzliche Pflichten können einzelne Schritte begründet blockieren.</li>
        <li>Kontakt-, Fan-, Nachrichten-, Kontaktwissen- und Follow-up-Daten bleiben für die Dauer des Workspace oder bis zur Löschung durch Nutzer oder Kunde gespeichert, soweit keine Pflichten entgegenstehen. Für unsere eigene Facebook-Seite und unser eigenes Instagram-Konto gelten die Fristen im Abschnitt „Kanäle, Integrationen und externe Plattformen“.</li>
        <li>Verbindungsdaten zu Facebook, Instagram und WhatsApp bleiben auch nach dem Trennen bis zur Löschung des Workspace gespeichert; der Zugriffstoken wird beim Trennen entfernt. Technische Kennungen und Prüfwerte ohne Nachrichtentext zu Antworten, die aus FanMind auf Facebook oder Instagram gesendet werden, bleiben, bis der Kontakt oder der Workspace gelöscht wird. Technische WhatsApp-Empfangsquittungen ohne Nachrichtentext (Kennungen der Nummer und der Nachricht, Prüfwert, Status und Zeitpunkte) bleiben auch nach Löschung eines Kontakts gespeichert, damit erneut zugestellte Nachrichten erkannt werden; sie werden mit der Löschung des Workspace gelöscht.</li>
        <li>Aus Facebook, Instagram und WhatsApp übernommene Kontakte, Nachrichten und Kommentare werden derzeit nicht automatisch nach einer festen Frist gelöscht. Sie bleiben, bis sie im Workspace gelöscht werden oder der Workspace gelöscht wird. Für unsere eigene Facebook-Seite und unser eigenes Instagram-Konto gelten die Fristen im Abschnitt „Kanäle, Integrationen und externe Plattformen“. Je Gespräch werden derzeit höchstens die neuesten 50 Nachrichten behalten, ältere werden entfernt.</li>
        <li>KI-Ausgaben und Analyseberichte werden gespeichert, solange sie im Workspace vorhanden sind oder für Nachvollziehbarkeit, Support und Produktfunktion erforderlich sind.</li>
        <li>Die verschlüsselte Mobile-Offline-Kontaktübersicht ist auf 50 Einträge und 24 Stunden begrenzt. Die vorbereitete, noch zustellungsfreie Mobile-Push-Registrierung läuft 30 Tage nach der letzten bestätigten Aktivität ab.</li>
        <li>Zahlungs- und Rechnungsdaten werden gemäß gesetzlichen Aufbewahrungspflichten gespeichert.</li>
        <li>Verschlüsselte lokale Backups werden zählerbasiert gehalten: je ein täglicher, wöchentlicher und monatlicher Stand für Datenbank, Storage und Serverkonfiguration sowie je ein wöchentlicher und monatlicher Full-Stand. Für Offsite-Backups ist dieselbe Auswahl derzeit nur als read-only Löschplan geprüft; eine vollständig ausgeführte zeitliche Offsite-Löschregel bleibt vor Vertragsfreigabe nachzuweisen.</li>
        <li>Wo keine feste Endfrist genannt ist, gelten Zweckfortfall, veranlasste Löschung, Vertragsende und gesetzliche Pflichten als Kriterien.</li>
      </ul>
    ),
  },
  {
    id: "sicherheit",
    icon: "◇",
    title: "Datensicherheit",
    content: (
      <>
        <p>
          FanMind setzt technische und organisatorische Maßnahmen ein, um personenbezogene Daten zu
          schützen. Dazu gehören HTTPS/TLS, serverseitige API-Keys, keine OpenAI-Keys im Browser,
          Supabase Auth, Session-Cookies, Workspace-Zuordnung, Zugriffsbeschränkungen,
          RLS-/Workspace-Trennung soweit technisch umgesetzt, Service-Role-Key nur serverseitig,
          verschlüsselte Speicherung externer Tokens soweit produktiv genutzt,
          Eingabelängenbegrenzung bei KI, keine automatische Sendefunktion,
          Protokollierung sicherheitsrelevanter Ereignisse, Backups und regelmäßige technische
          Prüfung.
        </p>
      </>
    ),
  },
  {
    id: "besondere-daten",
    icon: "!",
    title: "Besondere Kategorien personenbezogener Daten",
    content: (
      <p>
        FanMind ist nicht dafür vorgesehen, besondere Kategorien personenbezogener Daten nach
        Art. 9 DSGVO zu verarbeiten. Nutzer sollen keine sensiblen Daten wie Gesundheitsdaten,
        politische Meinungen, religiöse oder weltanschauliche Überzeugungen,
        Gewerkschaftszugehörigkeit, sexuelle Orientierung oder biometrische Daten eingeben oder
        importieren, sofern hierfür keine ausdrückliche Rechtsgrundlage besteht und dies nicht
        erforderlich ist.
      </p>
    ),
  },
  {
    id: "minderjaehrige",
    icon: "⌾",
    title: "Minderjährige",
    content: (
      <p>
        FanMind richtet sich nicht gezielt an Minderjährige. Nutzer dürfen Daten Minderjähriger nur
        eintragen oder importieren, wenn sie dafür eine ausreichende Rechtsgrundlage haben und dies
        erforderlich ist.
      </p>
    ),
  },
  {
    id: "kundendaten",
    icon: "☑",
    title: "Verantwortlichkeit von Kunden für Daten Dritter",
    content: (
      <>
        <p>
          Wenn Kunden oder Nutzer Daten von Fans, Kontakten, Community-Mitgliedern oder sonstigen
          Dritten in FanMind eingeben, importieren oder speichern, bleiben sie für die
          Rechtmäßigkeit dieser Verarbeitung verantwortlich. Sie müssen insbesondere eine
          Rechtsgrundlage haben, betroffene Personen informieren, keine unnötigen Daten importieren,
          Lösch- und Auskunftsrechte beachten und keine sensiblen Daten ohne klare Rechtsgrundlage
          verarbeiten.
        </p>
        <p>
          Soweit FanMind personenbezogene Daten im Auftrag eines Kunden verarbeitet, ist dafür eine
          Vereinbarung zur Auftragsverarbeitung nach Art. 28 DSGVO erforderlich. Näheres steht unter{" "}
          <Link href="/avv">/avv</Link>.
        </p>
      </>
    ),
  },
  {
    id: "rechte",
    icon: "♢",
    title: "Betroffenenrechte",
    content: (
      <>
        <p>
          Betroffene Personen haben nach Maßgabe der DSGVO Rechte auf Auskunft, Berichtigung,
          Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit, Widerspruch, Widerruf von
          Einwilligungen und Beschwerde bei einer Aufsichtsbehörde. Anfragen können an
          <a href="mailto:fanmind@fanmind.ch"> fanmind@fanmind.ch</a> gerichtet werden.
        </p>
        <p>
          Zuständige Aufsichtsbehörde in Österreich ist die Österreichische Datenschutzbehörde,
          Barichgasse 40-42, 1030 Wien, Österreich, E-Mail: <a href="mailto:dsb@dsb.gv.at">dsb@dsb.gv.at</a>,
          Telefon: +43 1 52 152-0.
        </p>
      </>
    ),
  },
  {
    id: "widerruf",
    icon: "↺",
    title: "Widerruf und Widerspruch",
    content: (
      <p>
        Einwilligungen können mit Wirkung für die Zukunft widerrufen werden. Gegen Verarbeitungen
        auf Grundlage berechtigter Interessen kann aus Gründen der besonderen Situation
        widersprochen werden. Direktwerbung kann jederzeit widersprochen werden.
      </p>
    ),
  },
  {
    id: "aenderungen",
    icon: "✎",
    title: "Änderungen dieser Datenschutzerklärung",
    content: (
      <p>
        Wir können diese Datenschutzerklärung anpassen, wenn sich FanMind, technische Funktionen,
        eingesetzte Dienstleister oder rechtliche Anforderungen ändern. Die aktuelle Fassung ist
        unter <Link href="/datenschutz">/datenschutz</Link> abrufbar.
      </p>
    ),
  },
];

export default function DatenschutzPage() {
  return (
    <main id="top" className={styles.page}>
      <div className={styles.watermark} aria-hidden="true" />
      <div className={styles.dotPattern} aria-hidden="true" />
      <LegalTopHeader active="datenschutz" />
      <div className={styles.shell}>
        <section className={styles.hero} aria-labelledby="privacy-title">
          <h1 id="privacy-title">Datenschutzerklärung</h1>
          <p>Transparenz zur Verarbeitung personenbezogener Daten bei FanMind</p>
          <span className={styles.statusPill}>▣ Stand: 1. Januar 2027</span>
        </section>

        <article className={styles.timeline} aria-label="Datenschutzerklärung Inhalt">
          {sections.map((section, index) => (
            <section className={styles.section} id={section.id} key={section.id} aria-labelledby={`${section.id}-title`}>
              <div className={styles.iconWrap} aria-hidden="true">{section.icon}</div>
              <div className={styles.sectionBody}>
                <h2 id={`${section.id}-title`}>{index + 1}. {section.title}</h2>
                {section.content}
              </div>
            </section>
          ))}
        </article>
      </div>
      <a className={styles.backToTop} href="#top" aria-label="Zurück nach oben">↑</a>
    </main>
  );
}


# FanMind Legal Completion Status

Stand: 8. November 2026

Dieses Dokument trennt bestätigte öffentliche Fakten von Angaben, die noch durch Bernd, Steuerberatung oder Rechtsberatung verbindlich freigegeben werden müssen. Es ist keine Rechtsberatung und ersetzt keine unterzeichneten Vertragsunterlagen.

## Öffentlich bestätigt

- Marke/Produkt: FanMind
- Betreiberin und Vertragspartnerin: Brigitte Erika Guggenberger, Einzelunternehmen unter der Geschäftsbezeichnung FanMind
- Gewerbeinhaberin: Brigitte Erika Guggenberger; operativer Ansprechpartner: Bernd Guggenberger
- Gewerbestandort: Bahnstraße 11, Stiege 2, Tür 1, 2351 Wiener Neudorf, Österreich
- GISA-Zahl: 40314440 (amtlicher Auszug vom 02.11.2026; Original privat geprüft und mit SHA-256-Beleg im externen Register bestätigt)
- Gewerbebeginn: 29.10.2026
- Gewerbewortlaut: Dienstleistungen in der automatischen Datenverarbeitung und Informationstechnik
- Allgemeine Kontaktadresse: `fanmind@fanmind.ch`
- Website: `https://fanmind.ch`
- Produktgrenze: keine automatische Nachrichtenversendung; der Mensch prüft und sendet final selbst
- Integrationen werden nur als aktiv bezeichnet, wenn sie technisch und rechtlich freigegeben sind
- Checkout, Zahlungen und Rechnungen werden getrennt vom Kommunikationsworkflow über den ausgewiesenen Zahlungsanbieter abgewickelt

## Noch verbindlich zu entscheiden oder zu prüfen

- [ ] etwaiger künftiger Rechtsformzusatz nach einer bestätigten Firmenbucheintragung
- [x] UID ATU66320126 amtlich über EU-VIES am 08.11.2026 gültig und Brigitte Erika Guggenberger an der Geschäftsanschrift zugeordnet; Veröffentlichung im vorbereiteten Impressum. Dies bestätigt keine Stripe-Identitäts- oder Steuerfreigabe.
- [ ] etwaige Firmenbuchnummer und Firmenbuchgericht
- [ ] finale B2B-AGB für die Capacity-Monatspakete und Einordnung bestehender
      Legacy-Verträge
- [ ] finale Zahlungs-, Kündigungs- und Referral-Bedingungen
- [ ] Vertrags- und Zustimmungsversion sowie steuerliche Behandlung von
      Paketwechseln gemäß der
      [externen Prüfliste](legal/EXTERNAL_APPROVAL_REGISTER.md#capacity-monatspakete-und-paketwechsel)
- [x] technische und fachliche AVV-Arbeitsfassung mit Rollen, Gegenstand,
      Dauer, Weisungen, Datenarten, Personengruppen, TOM, Löschung/Rückgabe
      und Unterstützungspflichten vorbereitet
- [ ] rechtsgeprüfte und unterzeichnungsfähige AVV aus der Arbeitsfassung
- [x] technische Anbieterliste mit Zweck, Aktivierungsstatus und offiziellen
      DPA-Prüfeinstiegen vorbereitet
- [x] maschinenlesbares externes Freigaberegister mit fail-closed
      Vollständigkeitsprüfung und privater Beweis-Hash-Regel vorbereitet
- [ ] kontobezogen bestätigte Unterauftragsverarbeiter,
      Verarbeitungsregionen und wirksam akzeptierte Anbieter-DPAs
- [ ] Drittland-/Transfergrundlagen, soweit relevant
- [ ] Meta-Kanalverarbeitung und Profiling/Kommunikationsanalyse: konkrete Rechtsgrundlage, transparente Betroffeneninformation, Widerspruch/Korrektur/Löschung, Meta-DPA/Transfers, Fristen und gegebenenfalls DSFA extern prüfen
- [x] im Code belegte Aufbewahrungs-, Ablauf- und Löschgrenzen in einem
      technischen Retention-Register zusammengeführt
- [ ] rechtlich und geschäftlich bestätigte Endfristen für CRM-, Support-,
      Vertrags-, Rechnungs-, Backup- und KI-Kostenereignisse
- [ ] steuerliche Freigabe der Rechnungs- und Umsatzsteuerlogik

## Intern vorbereiteter Abschlussstand

- `docs/legal/AVV_WORKING_DRAFT.md` enthält die überprüfbare fachliche
  Arbeitsfassung und grenzt sie ausdrücklich von einer unterschriebenen AVV ab.
- `docs/legal/RETENTION_REGISTER.md` trennt implementierte technische Grenzen
  von noch offenen rechtlichen Entscheidungen und externen
  Produktionsnachweisen.
- `docs/legal/EXTERNAL_APPROVAL_REGISTER.md` ordnet UID-/Registerwerte,
  Rechts-/Steuerfreigaben, Anbieter-DPAs, Regionen, Transfers, Fristen und den
  AVV-Unterschriftsweg einem konkreten Nachweis zu.
- `docs/legal/external-approval-evidence.json` speichert keine vertraulichen
  Vertragsunterlagen, sondern nur Status und später deren SHA-256-Beweis-Hash.
  `npm run legal:evidence:require-complete` bleibt bis zum realen externen
  Abschluss absichtlich rot.
- `npm run legal:evidence:hash` erzeugt aus einer privaten, nicht verlinkten
  Belegdatei ausschließlich die registrierbare SHA-256-Referenz. Der Befehl
  gibt weder Pfad noch Inhalt aus und verändert den Freigabestatus nicht.
- `npm run legal:evidence:handoff` erzeugt die verbleibende 25-von-27-Control-
  Aufgabenliste nach Zuständigkeit. Sie gibt keine Werte, Pfade,
  Kontokennungen, Beleginhalte oder vorhandenen Hashes aus und verändert das
  Register nicht.
- Die Datenschutzerklärung nennt das aktuell allein verdrahtete parameterlose
  Meta-Event `PageView` konsistent mit Code und Produktwahrheit.
- Die im Repository belegten Demo-, Consent-, Diagnose-, Log-, Mobile-,
  Account-Lösch- und Backup-Grenzen sind transparent zusammengeführt.

## Verbindliche Veröffentlichungsregel

Öffentliche Rechtsseiten dürfen keine internen Platzhalter, geratenen Rechtsformen, unbestätigten UID-/Registerangaben oder widersprüchlichen Vertretungsregeln enthalten. Noch nicht freigegebene Angaben werden als offener Abschlussstatus beschrieben und vor einer Vertragsunterzeichnung in den jeweils gültigen Unterlagen bereitgestellt.

## AVV-Status

`/avv` ist eine transparente Informations- und Anforderungsseite. Sie ist ausdrücklich keine unterschriebene AVV. Vor einem Pilot- oder Produktivbetrieb mit echten Drittpersonendaten muss die aktuelle Vertragsfassung angefordert, geprüft und von den beteiligten Parteien bestätigt werden.

## Definition of Done

- [x] Betreiber, Vertragspartner und Vertretungsregelung sind in der kanonischen Produktwahrheit festgelegt.
- [ ] Steuerberatung bestätigt UID-/Register-/Rechnungsangaben.
- [ ] Rechtsprüfung bestätigt Impressum, AGB, Zahlungsbedingungen, Referral-Bedingungen, Datenschutz und AVV.
- [x] Die bereits freigegebenen Betreiber-, Kontakt-, Preis-, Produkt- und
      technischen Retention-Werte sind zentral dokumentiert und öffentlich
      konsistent verwendet.
- [x] CI verhindert alte Kontaktadressen, veraltete Preise, widersprüchliche
      Meta-Events und öffentliche Platzhalter.
- [x] CI validiert das externe Rechts-/Steuer-/Anbieterregister und verhindert
      bestätigte Statuswerte ohne Beweis-Hash.
- [x] Production-Smoke-Test prüft `/impressum`, `/datenschutz`, `/avv`,
      `/agb` und `/zahlungsbedingungen`.
- [ ] Extern freigegebene UID-, Register-, Anbieter-, Transfer-, Steuer- und
      Rechtswerte werden nach Bestätigung zentral ergänzt.


## Kommerzieller Start – Prüfung vom 06.11.2026

Vorbereitung und konkrete Restarbeiten: `docs/legal/COMMERCIAL_LAUNCH_REVIEW_2026-11-06.md`. Das vorhandene Stripe-Konto ist technisch zahlungs- und auszahlungsfähig, aber auf Bernd statt auf die bestätigte Betreiberin registriert; alte Kontakt-/Adressdaten bleiben dort unverändert. Stripe Tax ist aktiv, jedoch ohne Steuerregistrierung. Es ist keine steuerliche Freigabe. Kein Merge, Deployment, Provider-/Kontoänderung oder echter Zahlungstest wurde damit autorisiert.


## Stripe-Unternehmensdaten – 08.11.2026

Steuernummer aus dem vorgelegten Nachweis im vorgesehenen Stripe-Steuerfeld gespeichert; nicht öffentlich im Impressum. UID amtlich bestätigt und separat gespeichert. Rechtsgültiger Unternehmensname, Supportadresse und Support-E-Mail korrigiert; Telefonnummer beibehalten. Der frühere Kontovertreter Bernd bleibt als verifizierte Einzelperson bestehen: vollständige rechtliche Identitätsberichtigung, Vollmacht und allfällige persönliche Prüfung sind noch offen. Stripe Tax hat weiterhin keine Registrierung; keine OSS- oder Steuerbefreiung abgeleitet. Aktuelle Nachweise: `docs/operations/STRIPE_COMPANY_REVIEW_20261108.md`.

## Meta-Review und Behördenanfragen — Ergänzung14.11.2026

Die Einführung ist vom Owner beauftragt. Die genaue Fassung des
[Behördenanfrageverfahrens](legal/AUTHORITY_REQUEST_PROCESS.md) samt
[vertraulicher Registervorlage](legal/templates/AUTHORITY_REQUEST_REGISTER_TEMPLATE.md)
bleibt die unveränderte freigegebene Fassung. Die vom Owner übermittelte
Betreiberzustimmung vom14.11.2026 ist unter Prüfvorbehalten dokumentiert.
[Aktueller Teilfreigabestatus](legal/AUTHORITY_REQUEST_RELEASE_STATUS.md):
qualifizierte Rechtsprüfung und betriebliche Einführung offen; Meta-Einreichung
nicht freigegeben. Vertretung, Fallraum/Transfer und Einweisung bleiben zu
belegen. Keine tatsächliche Prozessimplementierung daraus ableiten.
Das bestehende externe Register bleibt maßgeblich; keine offene Freigabe wurde
umgestellt. Ausschließlich der historische National-Security-Sachverhalt ist
durch ausdrückliche Owner-Erklärung vom14.11.2026 für14.11.2025–einschließlich
14.11.2026 bestätigt: keine entsprechende Meta-Datenweitergabe.
[Begrenzter Tatsachennachweis](legal/META_NATIONAL_SECURITY_ATTESTATION_20261114.md).
Keine sonstige Behörden-/Prozess- oder Rechtsfreigabe daraus ableiten.
Reviewnachweise und Blocker: [Vorbereitung](operations/META_APP_REVIEW_READINESS_20261114.md).

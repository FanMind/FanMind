# FanMind Finaler Go-Live-Smoke-Test

## Zweck

Dieser Test trennt automatische, read-only Prüfungen von den wenigen Schritten, die einen echten angemeldeten Nutzer, Stripe und den Adminbereich benötigen.

Produktionsdaten werden nicht gelöscht, verändert oder wiederhergestellt. Referral-Billing, Social-Senden und nicht freigegebene KI-Add-ons bleiben deaktiviert.

## Integrierter Pilot-Smoke auf Staging

Vor dem Start den Release-Commit mit `/api/version` und
`runtimeEnvironment=staging` bestätigen. Den erfolgreichen Restore und das
gebundene einmalige Staging-Backup samt Workflow-Run belegen. Die Schritte zum
Test-Checkout und zum Rechnungsportal stehen in
[Capacity Billing](AI_CAPACITY_BILLING_V2.md) und
[Stripe Customer Portal](STRIPE_CUSTOMER_PORTAL.md). Für diesen Pilot ausschließlich
synthetische Konten und Stripe-Testmodus verwenden.

| Ablauf | Erforderlicher Nachweis auf dem Pilot-Commit |
| --- | --- |
| Registrierung und Zugriff | Bestätigungs-E-Mail, erster Login, Workspace-Erstellung und abgewiesener Zugriff aus einem zweiten synthetischen Workspace |
| Creator und CRM | Gebundener Creator-Kontext, Kontaktdetail, KI-Antwortvorschlag, manuelles Kopieren, gespeichertes Follow-up und private Medien im vorgesehenen Dienstkontext |
| Billing und Rechnungen | Testzahlung, Webhook und Freischaltung, KI-Kontingent und Verbrauch, richtige Rechnung im Testportal, Paketwechsel zum Periodenwechsel, Verlängerung, fehlgeschlagene Zahlung und Wiederherstellung, Kündigung und Rücknahme |
| Datenschutz und Betrieb | Löschpfade einschließlich physischer Medienbereinigung, gesunder Zielstand, verlinkte Backup- und Restore-Belege |

Je Ablauf den tatsächlichen Status, Zeitpunkt und Beleg am zentralen
[Pilot-Issue #1258](https://github.com/FanMind/FanMind/issues/1258) festhalten.
Android-Build und [Play-Realgerätabnahme](../mobile/DEVICE_ACCEPTANCE.md) mit ihren
jeweiligen Release-Belegen erfassen. Der Live-Billing-Ablauf in Gate C gehört zum
separaten Production-Verfahren und setzt dessen konkrete Freigabe voraus.

## Offene Punkte vor kostenlosen Zugängen in Production

- [ ] Synthetische Admin-CRM-Abnahme in Production: dauerhaft, befristet, gesperrt,
      jeweils mit Anmeldung und direktem Lesezugriff. Bis dahin keine weiteren echten
      Freigaben ([Rollout](ADMIN_CRM_ACCESS_ROLLOUT.md), Abschnitt 4a).
- [ ] `20261228220000_account_workspace_provisioning.sql` in Production anwenden, damit
      neue Konten einen Workspace erhalten.
- [ ] Vorher den Authorization-Contract der Production-Sicherung um
      `ensure_current_user_account_workspace(text)` und
      `prepare_account_workspace_for_admin_crm(uuid)` erweitern und kontrolliert
      installieren. Er weist zusätzliche SECURITY-DEFINER-Funktionen ab
      ([Backup-Worker](BACKUP_WORKER.md)); die nächste Sicherung würde sonst scheitern.

## Gate A – automatisch und read-only

Ausführen:

```bash
FANMIND_GO_LIVE_BASE_URL=https://fanmind.ch \
FANMIND_EXPECTED_RELEASE_COMMIT=<main-commit> \
FANMIND_EXPECTED_RUNTIME_ENVIRONMENT=production \
npm run smoke:go-live:public
```

Geprüft werden:

- Landingpage Deutsch und Englisch;
- Login und Registrierung;
- Roadmap und öffentliche Rechtsseiten;
- `/api/version` mit exaktem Release-Commit und `runtimeEnvironment=production`;
- `/api/health` und alle veröffentlichten Komponenten;
- öffentliche FanMind-Preise von 99 / 199 / 312 € netto pro Monat mit 0 € Einrichtung;
- Ausschluss alter 299-€- und Pilot-CTAs;
- Kontaktwissen- und Human-in-the-loop-Produktwahrheit.

Nach jedem erfolgreichen Production-Deployment startet zusätzlich der Workflow `FanMind Final Go-Live Readiness` automatisch.

## Gate B – Demo- und Produktkern

Im privaten Browserfenster:

1. `https://fanmind.ch` öffnen.
2. kostenlose Demo starten.
3. Dashboard laden.
4. Kontakte öffnen.
5. Sandra M. oder einen Demo-Kontakt öffnen.
6. Nachrichtenkontext prüfen.
7. KI-Antwortvorschläge erzeugen.
8. einen Vorschlag kopieren.
9. Kontaktwissen speichern.
10. Follow-up speichern.
11. Follow-up-Liste öffnen.
12. abmelden und erneut anmelden.

Erwartung:

- keine Endlosschleife;
- keine automatische Sendung;
- Demo-Daten bleiben von realen Kundendaten getrennt;
- keine Schreibmöglichkeit in fremde Workspaces;
- klare Fehleranzeige statt leerer oder falscher Erfolgszustände.

## Gate C – echter Billing-Lifecycle

Nur mit einem eigens dafür vorgesehenen internen Testkonto und dem freigegebenen `internal_daily_test`-Ablauf durchführen. Für den Smoke-Test bleibt öffentlicher Checkout ausgeschlossen.

1. internes Testkonto beziehungsweise Test-Workspace anlegen oder auswählen;
2. im Adminbereich bestätigen, dass es als interner Test gekennzeichnet und vom Referral ausgeschlossen ist;
3. den freigegebenen 1-€/Tag-Live-Testcheckout starten;
4. Stripe Checkout vollständig abschließen;
5. Rückleitung zu FanMind prüfen;
6. Dashboard und Billing-Status prüfen;
7. `/settings/package` öffnen;
8. `/settings/invoices` öffnen und Rechnung beziehungsweise Stripe-Beleg prüfen;
9. Admin Billing öffnen und denselben Workspace kontrollieren;
10. in Stripe den Webhook-Erfolg und HTTP 200 bestätigen;
11. Testabo kontrolliert kündigen beziehungsweise beenden;
12. nach Webhook-Verarbeitung den gekündigten Status in FanMind bestätigen.

Erwartung:

- kein Referral-Rabatt;
- keine KI-Add-ons;
- keine falsche Umsatzsteuerdarstellung;
- Rechnung gehört ausschließlich zum Test-Workspace;
- keine fremden Rechnungen sichtbar;
- Statusänderungen werden durch den Webhook übernommen.

## Gate D – Admin und Betrieb

1. `/admin/operations` öffnen;
2. Health, Release-Commit, Worker und letzte Jobs prüfen;
3. `/admin/billing` öffnen;
4. Test-Workspace und Billing-Status prüfen;
5. Admin-Benachrichtigungen prüfen;
6. keine frei eingebbare Shell- oder Restore-Aktion aus dem Browser ausführen.

## Gate E – Abschlussentscheidung

### Technisch freigegeben

Nur wenn:

- automatischer Read-only-Test grün;
- Demo-Produktkern grün;
- Billing-Lifecycle grün;
- Rechnung und Admin-Billing grün;
- Stripe-Webhook 200;
- Production-Commit stimmt;
- keine P0-Fehler offen.

### Kommerziell freigegeben

Zusätzlich erforderlich:

- externe Steuerbestätigung;
- externe Rechtsprüfung der relevanten B2B-Unterlagen;
- finale Entscheidung zu UID, Firmenbuch und Rechnungsangaben;
- Referral-Billing bleibt bis zu seiner separaten Freigabe deaktiviert.

## Ergebnisprotokoll

| Bereich | Ergebnis | Nachweis / Notiz |
| --- | --- | --- |
| Public Read-only | offen | |
| Demo und Produktkern | offen | |
| Login erneut | offen | |
| Billing Checkout | offen | |
| Paket | offen | |
| Rechnung | offen | |
| Admin Billing | offen | |
| Stripe Webhook 200 | offen | |
| Operations Center | offen | |
| Technische Freigabe | offen | |
| Steuer-/Rechtsfreigabe | separat offen | |

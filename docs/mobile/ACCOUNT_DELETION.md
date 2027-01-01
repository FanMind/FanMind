# FanMind Account- und Datenlöschung

## Ziel

FanMind bietet eine leicht auffindbare vollständige Account-Löschanfrage:

- direkt in der nativen App unter `Konto`;
- außerhalb der App über `https://fanmind.ch/account-deletion`;
- nach Anmeldung im geschützten Webbereich unter `/settings/account-deletion`.

Der Prozess löscht nicht nur den App-Zugang und ist keine bloße Deaktivierung. Er ist bewusst von der Abo-Kündigung getrennt.

## Nutzerablauf

1. Nutzer öffnet die Löschfunktion in Mobile oder Web.
2. FanMind lädt ausschließlich den eigenen aktiven Löschstatus.
3. Der Nutzer bestätigt:
   - die E-Mail-Adresse des angemeldeten Accounts;
   - exakt die Phrase `KONTO LÖSCHEN`.
4. FanMind legt idempotent höchstens eine aktive Löschanfrage an.
5. Die sichtbare maximale Bearbeitungsfrist beträgt 30 Tage.
6. Die App führt nach erfolgreicher Aufnahme sofort den vorhandenen sicheren Logout-/SecureStore-Purge einschließlich der verschlüsselten Offline-Kontaktübersicht aus.
7. Solange der Status `pending` oder `blocked` ist, kann der Nutzer nach erneuter Anmeldung mit `LÖSCHANFRAGE ABBRECHEN` widerrufen. Die widerrufene Queue-Zeile wird vollständig entfernt, damit keine rohe User-ID aus einer alten Anfrage zurückbleibt.
8. Ab Status `processing` ist kein automatischer Widerruf mehr möglich.

Temporäre Demo-Accounts verwenden weiterhin ihre separate automatische Ablaufbereinigung und können keine parallele Löschanfrage anlegen.

## Server- und Datenbankgrenze

Migration:

```text
supabase/migrations/20260724103000_account_deletion_requests.sql
```

Die Tabelle `account_deletion_requests` ist ausschließlich für die serverseitige Service Role zugänglich:

- RLS ist aktiv;
- `PUBLIC`, `anon` und `authenticated` erhalten keine Tabellenrechte;
- Browser und Mobile lesen oder schreiben die Tabelle niemals direkt;
- API-Zugriff benötigt eine gültige Cookie- oder Mobile-Bearer-Sitzung;
- pro Auth-User ist höchstens eine aktive Anfrage zulässig;
- Status, Deadline und Blocker werden öffentlich auf eine minimale Darstellung reduziert;
- E-Mail, User-ID, Providertexte oder Secrets werden nicht an den Client zurückgegeben.

Die Request-Tabelle besitzt absichtlich keinen Foreign Key zu `auth.users`. Dadurch bleibt nach der Auth-Löschung eine pseudonyme Abschlussreferenz bestehen. Die ursprüngliche User-ID wird nach erfolgreicher Löschung durch einen serverseitigen HMAC-SHA-256-Wert ersetzt.

## Destruktive Bearbeitung

Processor:

```text
scripts/operations/process-account-deletion.mjs
```

Das normale Deployment installiert den Processor als:

```text
/usr/local/lib/fanmind-ops/process-account-deletion.mjs
```

Es gibt keinen Timer und keine automatische Ausführung.

### Dry-Run – verbindlicher Standard

```bash
sudo -n env FANMIND_ENV_FILE=/var/www/fanmind/.env.production \
  /usr/bin/node /usr/local/lib/fanmind-ops/process-account-deletion.mjs \
  --request-id=<UUID>
```

Der Dry-Run gibt ausschließlich aus:

- Modus;
- Requeststatus;
- Anzahl eigener Workspaces;
- Anzahl anderer Workspace-Mitglieder;
- Subscription-Blocker als Boolean;
- Eignung als Boolean;
- `ACCOUNT_DELETION_DATABASE_DEPENDENCIES`: `clear`, `release_required` (Zeilen würden die Auth-Löschung blockieren und die Freigabe-SQL fehlt) oder `check_failed` (Prüfung nicht möglich);
- `ACCOUNT_DELETION_FOREIGN_WORKSPACE_AFFECTED_COUNT`: Anzahl fremder Workspaces mit Bezügen auf das Konto (Zahl, `at_least_<n>` oder `unknown`);
- `ACCOUNT_DELETION_CHARACTER_IMAGE_COUNT`: Anzahl der Charakterbilder in den eigenen Workspaces.

`ACCOUNT_DELETION_RESULT=dry_run_success` allein ist keine Freigabe. Die Zeile bedeutet nur, dass der Probelauf gestartet ist; er kann danach noch mit einem Fehlercode abbrechen. Vor `--execute` müssen zusätzlich `ACCOUNT_DELETION_ELIGIBLE=true`, `ACCOUNT_DELETION_DATABASE_DEPENDENCIES=clear` und eine Bildanzahl ohne nachfolgendes `ACCOUNT_DELETION_FATAL` vorliegen. Die Zahl fremder Workspaces ist vor der Freigabe zu bewerten.

Er gibt keine E-Mail-Adresse, User-ID, Tokens, Schlüssel, Workspace-ID, Providerantwort oder Kundendaten aus.

### Execute – dreifach gesperrt

Eine destruktive Verarbeitung benötigt gleichzeitig:

1. `--execute`;
2. `--confirm=<dieselbe Request-ID>`;
3. `FANMIND_ACCOUNT_DELETION_EXECUTION_ENABLED=true`.

Zusätzlich muss `FANMIND_ACCOUNT_DELETION_HASH_SECRET` mit mindestens 32 zufälligen Bytes konfiguriert sein.

Beispiel ausschließlich nach dokumentierter Freigabe:

```bash
sudo -n env FANMIND_ENV_FILE=/var/www/fanmind/.env.production \
  /usr/bin/node /usr/local/lib/fanmind-ops/process-account-deletion.mjs \
  --request-id=<UUID> \
  --execute \
  --confirm=<dieselbe UUID>
```

Bei einem unterbrochenen Lauf mit Status `processing` ist zusätzlich `--resume` erforderlich. Der Resume-Pfad prüft zuerst, ob der Auth-User noch existiert. Ist er noch vorhanden, läuft die normale Verarbeitung mit allen Sperren erneut. Ist er bereits gelöscht, werden verbliebene Charakterbilder ausschließlich für nicht mehr vorhandene Workspaces entfernt und danach die Post-Delete-Verifikation, die Abschlussbenachrichtigung und die Pseudonymisierung fortgesetzt. Ein `--resume` ohne `--execute` meldet nur die verbliebene Bildanzahl und löscht nichts.

Ein ausführender Lauf meldet die entfernten Bilder als `ACCOUNT_DELETION_CHARACTER_IMAGES_REMOVED=<Anzahl>`. Gelöschte Bilder lassen sich nicht wiederherstellen, auch wenn ein späterer Schritt scheitert.

Der Processor:

1. lädt Anfrage und Auth-User ausschließlich serverseitig;
2. bestätigt, dass Request- und Auth-Identität sowie E-Mail exakt zusammenpassen;
3. ermittelt alle eigenen Workspaces;
4. blockiert bei anderen Workspace-Mitgliedern;
5. blockiert bei aktivem oder ungeklärtem Stripe-Abo;
6. setzt den Request erst danach auf `processing`;
7. entfernt die Chat-Medien und die Charakterbilder (Bucket `chat-characters`) der eigenen Workspaces; bei einem Fehler bleibt der Auth-User bestehen;
8. löscht den Auth-User ausschließlich über die Supabase Admin API;
9. verifiziert, dass Profil, Mitgliedschaften, eigene Workspaces und deren Charakterbilder nicht mehr im aktiven System vorhanden sind;
10. versendet eine Abschlussbestätigung, sofern der Mailprovider verfügbar ist;
11. entfernt User-ID, Workspace-ID und nach erfolgreicher Zustellung auch die E-Mail aus der Request-Zeile;
12. behält ausschließlich die HMAC-Referenz und technische Abschlussmetadaten.

Eine fehlgeschlagene Zustellung verändert die abgeschlossene Kontolöschung nicht. Der Request bleibt dann als `completed_notification_pending` mit der minimal notwendigen E-Mail-Adresse für einen kontrollierten Zustellversuch sichtbar.

### Geschützter Hand-Workflow

`.github/workflows/production-account-deletion.yml` (Actions: `FanMind Production Account Deletion`) startet den installierten Processor auf dem Production-Server ohne SSH. Nur `main`, nur das Inhaberkonto, Umgebung `production`, nie gleichzeitig mit einem Deployment.

Eingaben:

- `action`: `check` (Standard, nur lesend), `dry-run` (nur lesend), `execute`, `resume`;
- `confirmation`: `production-account-deletion-<action>`;
- `expected_current_release`: `releaseCommit` aus `https://fanmind.ch/api/version`;
- `request_id`: außer bei `check` die Antrags-ID in Kleinbuchstaben, aus der Betriebsmail zum Löschantrag;
- `execution_confirmation`: nur bei `execute` `execute-account-deletion-<request_id>`, bei `resume` `resume-account-deletion-<request_id>`.

#### Ablauf je Löschung

Der Freigabeschalter ist nur für die einzelne Löschung an.

1. `check` und `dry-run`; die Ausgabe bewerten, insbesondere `ACCOUNT_DELETION_FOREIGN_WORKSPACE_AFFECTED_COUNT`.
2. Einstellungs-Workflow mit `enable`.
3. `execute`. **Den Lauf nie abbrechen.**
4. Einstellungs-Workflow mit `disable`, auch wenn `execute` gescheitert ist und nicht sofort fortgesetzt wird.

`execute` und `resume` wiederholen den Probelauf unmittelbar davor und brechen ohne `ELIGIBLE=true`, `DATABASE_DEPENDENCIES=clear` und eine reine Zahl fremder Workspaces ab (`unknown` stoppt). Ausnahme bei `resume`: Ist der Login bereits gelöscht, meldet der Processor `auth_user_already_absent` und `dry_run_resume_ready` ohne diese Angaben. Jeder `execute`- und `resume`-Lauf, auch ein gescheiterter, erinnert am Ende mit `PRODUCTION_ACCOUNT_DELETION_NEXT=disable_execution_switch`. Bricht der Lauf schon in der Eingabeprüfung oder durch Abbruch ab, fehlt die Erinnerung.

Nach einem Abbruch oder Fehler zuerst `dry-run`: Bei `ACCOUNT_DELETION_REQUEST_STATUS=processing` mit `resume` fortsetzen, bei `pending` oder `blocked` erneut `execute`. `another_run_active` bedeutet, dass ein Programm eines früheren Laufs noch arbeitet: warten, dann wieder mit `dry-run` beginnen. Die Sperre ist `/run/fanmind-account-deletion.lock`; Läufe von Hand auf dem Server werden nur mit `flock -n /run/fanmind-account-deletion.lock` davor erfasst.

Vor jeder Aktion werden das installierte Programm und seine drei Hilfsdateien per Prüfsumme mit dem Live-Commit verglichen (die Prüfsummen bildet ein GitHub-Job, auf dem Server wird nichts ausgecheckt). Bei `installed_program_differs_from_release` wird nichts gestartet. Alte Läufe lassen sich nicht mit "Re-run" wiederholen; immer neu starten.

Das Repository und seine Protokolle sind öffentlich. Die Antrags-ID und jede Eingabe in unerwarteter Form werden maskiert, ausgegeben werden nur feste `ACCOUNT_DELETION_*`-Codes. Nie mit aktiviertem Debug-Logging starten. Eine Liste offener Anträge gibt es aus demselben Grund nicht: Ohne ID wäre sie nutzlos.

`check` meldet den Freigabeschalter als `true`, `not_true` oder `missing` sowie Hash-Secret, `RESEND_API_KEY` und `FANMIND_NOTIFICATION_FROM` als `present`, `missing` oder `too_short`, nie Werte. Eine offene Abschlussmail (`completed_notification_pending`) erledigt der Workflow nicht.

#### Einstellungs-Workflow

`.github/workflows/production-account-deletion-settings.yml` (Actions: `FanMind Production Account Deletion Settings`) mit `action`, `confirmation` = `production-account-deletion-settings-<action>` und `expected_current_release`:

- `check`: nur lesend; Schalter `true`, `not_true`, `missing`, `duplicate` oder `conflict`, Secret `present`, `missing`, `too_short`, `duplicate` oder `conflict`;
- `enable`: erzeugt ein fehlendes Hash-Secret auf dem Server (48 Byte Zufall) und setzt den Schalter auf `true`; ein vorhandenes Secret wird nie ersetzt, ein zu kurzes oder doppeltes führt zum Abbruch;
- `disable`: setzt nur den Schalter auf `false`. Steht daneben eine ungewöhnliche Form (zum Beispiel `export ...`), werden die einfachen Zeilen trotzdem ausgeschaltet und der Lauf endet rot; die Form muss dann von Hand geklärt werden.

**Nicht gleichzeitig** mit `operations-monitor-production-control.yml` oder `server-error-production-control.yml` starten: Beide ersetzen dieselbe `.env.production` und haben eine eigene Concurrency-Gruppe.

`check` meldet mit `LEFTOVER_FILES` die Anzahl liegengebliebener Dateien `.env.production.account-deletion-new-*` eines abgebrochenen Laufs. Sie können Geheimnisse enthalten; der Workflow löscht sie nicht.

Vor der ersten Änderung entsteht genau eine Kopie `.env.production.account-deletion-before` (`root`, `0600`); sie wird nie überschrieben. Die Kopie enthält Geheimnisse, ihr Löschen braucht eine eigene Freigabe. Sie ist veraltet, sobald die Datei anders geändert wurde, und wird nach der ersten Löschung nicht mehr zurückgespielt: Die Abschlussreferenzen hängen am Hash-Secret. Kein Dienst-Neustart, der Processor liest die Datei bei jedem Lauf.

Beide Workflows brauchen kein Deployment. Rückweg: Schalter mit `disable` ausschalten, den Merge zurücknehmen. Eine ausgeführte Löschung lässt sich nicht zurücknehmen.

### Datenbankfreigabe vor der ersten Löschung

Zeilen in `chat_characters.created_by_user_id`, `workspace_chat_admin_capabilities.granted_to_user_id`, `ai_capacity_workspace_entitlements` und `workspace_analysis_settings.confirmed_by` können die Auth-Löschung verhindern. Die Freigabe liegt als kontrollierte SQL-Datei vor, die kein Deployment anwendet:

```text
supabase/controlled/20261230120000_account_deletion_restrict_release.sql
supabase/controlled/20261230120000_account_deletion_restrict_release_rollback.sql
```

Sie wird nur nach dokumentierter Freigabe und frischem Backup mit `psql -v ON_ERROR_STOP=1` angewendet. Fehlt sie und gibt es blockierende Zeilen, endet `--execute` mit `database_dependency_release_required`, bevor etwas gelöscht wird. Der Rückweg bricht ab, wenn inzwischen Charaktere ohne Ersteller existieren.

Zusammen mit `20261230120000` und ebenfalls vor der ersten Löschung wird `supabase/controlled/20261231120000_analysis_disabled_notice.sql` (Rückweg: `..._rollback.sql`) angewendet. Schaltet eine Kontolöschung Analysen in einem fremden Workspace ab, erhält dessen Inhaber damit einen Hinweis in der App. Ohne diese Datei läuft die Löschung unverändert; Abschaltungen aus dieser Zeit werden nicht nachgetragen.

Zusätzlich beschränkt `supabase/controlled/20261230130000_chat_characters_folder_rule_lowercase.sql` (Rückweg: `..._rollback.sql`) die Ordnerregel des Buckets auf kleingeschriebene UUIDs. Sie wird nur angewendet, wenn `20260920231000_chat_admin_profile_image_storage.sql` eingespielt ist, und immer nach dieser Datei.

### Fehler bei der Bildlöschung

`ACCOUNT_DELETION_FATAL` nennt einen festen Code: `character_image_storage_failed` (Storage nicht erreichbar oder unerwartete Antwort), `character_image_inventory_failed` (Bildliste nicht vollständig lesbar), `character_image_delete_failed` (Löschen abgelehnt), `character_image_absence_failed` (Bilder nach dem Löschen noch vorhanden) oder `character_image_binding_invalid` (ungültige Workspace-ID). Tritt der Fehler vor der Auth-Löschung auf, bleibt der Auth-User bestehen und der Antrag in `processing`; nach Behebung der Ursache mit `--resume` fortsetzen. Ein fehlender Bucket gilt als nichts zu löschen.

### Offene Abschlussmail erledigen

Nur für Requests mit `completed_notification_pending`. Beide Befehle löschen kein Konto und keine Workspace-Daten. Ohne `--execute` sind sie ein Dry-Run, für die Ausführung gelten dieselben Sperren wie oben (`--execute`, `--confirm=<Request-ID>`, Freigabeschalter, Hash-Secret).

- `--retry-notification`: versendet die Abschlussmail erneut. Bei Erfolg wird der Request `completed` und die Adresse im selben Schreibvorgang entfernt. Bei einem Fehler bleibt er offen, und der Befehl endet mit Exit-Code 1.
- `--close-without-notification`: schließt den Request bewusst ohne Mail ab, wenn die Zustellung dauerhaft scheitert. Die Adresse wird entfernt, `completion_notification_sent_at` bleibt leer und `last_error_code` wird `completion_notification_abandoned`.

```bash
sudo -n env FANMIND_ENV_FILE=/var/www/fanmind/.env.production \
  /usr/bin/node /usr/local/lib/fanmind-ops/process-account-deletion.mjs \
  --request-id=<UUID> \
  --retry-notification \
  --execute \
  --confirm=<dieselbe UUID>
```

Unbekannte, doppelte oder falsch geschriebene Argumente (zum Beispiel `--retry-notification=true`) brechen mit `arguments_invalid` ab, bevor etwas gelesen oder geändert wird.

Doppelter Versand: Bei `mail_delivery_failed` (auch bei Zeitüberschreitung) und bei `notification_record_failed` kann die Mail trotzdem zugestellt sein. Deshalb:

- Vor jedem weiteren Versuch den Requeststatus und das Versandprotokoll des Mailanbieters prüfen. Ist die Mail dort zugestellt, nicht nach Ablauf der 24 Stunden erneut senden.
- Pro Request nie zwei Läufe gleichzeitig starten.
- Der feste `Idempotency-Key` je Request verhindert einen Doppelversand beim Anbieter nur 24 Stunden lang und nur bei unverändertem Inhalt. Wird in dieser Zeit `FANMIND_NOTIFICATION_FROM` oder der Mailtext geändert, lehnt der Anbieter den Versuch ab (`mail_delivery_failed`).

Es gibt keine automatische Frist. Offene Requests bleiben, bis einer der beiden Befehle ausgeführt wird, und müssen deshalb regelmäßig geprüft werden. Eine Höchstfrist für die Adresse ist noch nicht festgelegt. Offene Fälle ohne Personenbezug auflisten (nur lesend):

```sql
select id, completed_at, processing_deadline_at, last_error_code
from public.account_deletion_requests
where status = 'completed_notification_pending'
order by completed_at;
```

## Workspace-Grenzen

### Alleiniger Owner

Hat der Nutzer einen eigenen Workspace ohne weitere Mitglieder und kein aktives beziehungsweise ungeklärtes Abo, kann der Account verarbeitet werden. Die bestehende Datenbank nutzt für den Auth-/Workspace- und CRM-Kern geprüfte Cascades. Der Processor verifiziert den aktiven Zustand nach der Admin-Löschung.

### Owner mit weiteren Mitgliedern

Die Anfrage erhält `blocked` und `requires_ownership_transfer=true`. FanMind löscht weder den gemeinsamen Workspace noch Daten anderer Mitglieder. Eine Verantwortungsübertragung oder kontrollierte Workspace-Auflösung ist zuerst separat zu dokumentieren.

### Reines Workspace-Mitglied

Die Auth-Löschung darf die eigene Membership und das persönliche Profil entfernen, aber keinen fremden Workspace und keine fremden Kontakte löschen.

## Subscription-Grenze

Eine Account-Löschung ist kein Ersatz für einen vertraglichen Kündigungsprozess. Existiert eine Stripe-Subscription und ist das wirksame Ende noch nicht erreicht beziehungsweise der Billingstatus ungeklärt, bleibt die Anfrage blockiert.

Der Löschprocessor:

- kündigt kein Abo automatisch;
- verändert keine Stripe-Subscription;
- setzt keine Preise oder Billing-Felder;
- löscht keine Rechnungsnachweise.

## Aufbewahrung

Aus dem aktiven FanMind-System werden nicht gesetzlich aufzubewahrende Account- und Workspace-Daten entfernt. Ausgenommen bleiben, soweit erforderlich:

- Rechnungs- und steuerrechtliche Nachweise;
- Sicherheits-/Missbrauchsnachweise in minimaler, pseudonymer Form;
- technisch nicht selektiv bearbeitbare verschlüsselte Sicherungskopien bis zum Ablauf ihrer veröffentlichten Retention.

Backups werden nicht als Nebenwirkung einer einzelnen Account-Löschung verändert oder remote gelöscht.

## Mailgrenze

Resend wird ausschließlich serverseitig verwendet. Die Operations-Benachrichtigung enthält:

- Request-ID;
- Quelle;
- Deadline;
- Blocker als Boolean.

Sie enthält keine Account-E-Mail, User-ID, Tokens, Secrets oder Kundendaten. Die Account-E-Mail wird nur für die persönliche Eingangs- und Abschlussbestätigung verwendet.

## Production-Rollout

1. Fach-PR vollständig grün prüfen und mergen.
2. Exakten Release und gesunde Anwendung bestätigen.
3. Frisches verschlüsseltes Datenbank-Backup erzeugen.
4. `.age`-/`.sha256`-Paar checksum-only verifizieren.
5. Migration mit `psql -v ON_ERROR_STOP=1` anwenden.
6. Tabelle, Constraint, RLS und Rollenrechte prüfen.
7. ausschließlich mit einem synthetischen Test-Auth-User einen Antrag erzeugen.
8. Status und 30-Tage-Deadline prüfen.
9. Antrag widerrufen und bestätigen, dass keine Account-/Workspace-Daten verändert wurden.
10. Processor ausschließlich im Dry-Run gegen einen synthetischen offenen Request prüfen.
11. Keine echte destruktive Kundenlöschung als Release-Smoke ausführen.
12. Public Health, Landingpage, Login, Registrierung, Passwort-Recovery und `/account-deletion` prüfen.

## Reale Store-Abnahme

Nach einem signierten internen Build:

- Mobile: `Konto` → `Account und Daten löschen` muss leicht auffindbar sein;
- Antrag mit synthetischem Testkonto auf realem Gerät prüfen;
- sichere lokale Abmeldung und SecureStore-Purge einschließlich Offline-Kontaktübersicht prüfen;
- Webressource ohne installierte App öffnen;
- Widerruf nach erneuter Anmeldung prüfen;
- Google Play Data Safety und App Store Datenschutz-/Reviewangaben mit exakt diesem veröffentlichten Prozess befüllen.

Die realen signierten Geräte- und Storetests bleiben bis zu EAS-/Apple-/Google-Zugängen in Issue `#690` sichtbar extern.

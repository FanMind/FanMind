# Threads (Meta): Lesevorschau für Antworten und Erwähnungen

Auftrag von Bernd am 1. Januar 2027 (FM-CR-THREADS-READ-PREVIEW-20270101).
Quellstand vorbereitet, **ausgeschaltet, nur für Staging, noch nicht mit Meta
getestet**. Threads nutzt den Sicherheits- und Datenvertrag aus
[TIKTOK_X_CONNECTIONS.md](TIKTOK_X_CONNECTIONS.md); hier steht nur, was abweicht.

## Was Meta erlaubt (geprüft am 1. Januar 2027)

| Funktion | Offizielle Schnittstelle | In FanMind |
|---|---|---|
| Antworten unter eigenen Beiträgen lesen | ja, `threads_read_replies` | vorbereitet |
| Erwähnungen lesen | ja, `threads_manage_mentions`; ohne erweiterten Zugriff nur von Threads-Testern | vorbereitet |
| Antworten senden | ja, `threads_content_publish` und `threads_manage_replies`, höchstens 1.000 in 24 Stunden | nicht enthalten, Recht wird nicht angefragt |
| Direktnachrichten | in Dokumentation, Berechtigungsliste und Änderungsprotokoll nicht vorhanden | nicht möglich |
| Sofortmeldung (Webhook) | ja, braucht laut Meta erweiterten Zugriff und ein verifiziertes Unternehmen | nicht enthalten |

- Private Konten: Antworten und Erwähnungen daraus liefert Meta nicht.
- Eigene Konten mit der Rolle „Threads-Tester“ können vor der App-Prüfung
  zustimmen. Fremde Creator brauchen App-Prüfung und veröffentlichte App, für
  den erweiterten Zugriff auch die Unternehmensprüfung.
- Eine Gebühr für die Schnittstelle nennt Meta auf den geprüften Seiten nicht.
  Das ist kein Beleg für dauerhafte Kostenfreiheit.

## Umfang

Der Abruf läuft nur auf Klick, höchstens alle 15 Minuten: die fünf neuesten
eigenen Beiträge, je eine Seite ihrer Antworten und eine Seite Erwähnungen.
Angezeigt werden höchstens 20 Einträge, neueste zuerst. Eigene, verborgene,
leere und unklare Einträge werden ausgelassen. Es entstehen keine Fans, keine
CRM-Nachrichten und keine KI-Verarbeitung. Geantwortet wird selbst auf Threads.

Abweichungen von X/TikTok:

- Der Ein-Stunden-Schlüssel wird sofort gegen einen 60-Tage-Schlüssel getauscht.
  Ein Abruf erneuert ihn, wenn weniger als 30 Tage bleiben. Ist er abgelaufen,
  hilft nur eine neue Anmeldung. Ohne Abrufe läuft er ab; es gibt keinen
  Hintergrunddienst.
- Meta dokumentiert keinen Widerruf durch die App. Trennen löscht den Schlüssel in
  FanMind und fordert dazu auf, FanMind auch bei Threads zu entfernen.
- Meta nennt beim Tausch die erteilten Rechte nicht. FanMind speichert sie deshalb
  als unbekannt. Fehlt das Recht für Erwähnungen, bleiben Antworten lesbar.

## Einschalten auf der Testseite (noch nicht erfolgt)

**Welche Meta-App:** Laut Meta lässt sich ein hinzugefügter Anwendungsfall nicht
mehr entfernen, seine Pflichtrechte ebenso wenig. Angeboten werden nur verträgliche;
mit dem Anwendungsfall „Facebook Login“ verträgt sich Threads laut Meta nicht, mit
der Seitenverwaltung schon. Deshalb gilt diese Reihenfolge:

- Zuerst nur ansehen, ob die Test-App `1547928503809961` Threads anbietet.
- Sonst eine eigene Meta-App nur für Threads, mit Zustimmung des Owners.
- In die App „FanMind“ nichts eintragen, bevor Meta über Instagram entschieden hat,
  und auch danach nur mit Zustimmung des Owners.

Vor jedem Speichern wird der Schritt abgestimmt.

1. In der so gewählten App den Anwendungsfall Threads einrichten, das eigene Konto als
   Threads-Tester eintragen und in dessen Einstellungen hinterlegen:

   | Feld bei Meta | Adresse |
   |---|---|
   | Redirect Callback URL | `https://staging.fanmind.ch/api/integrations/social/threads/callback` |
   | Deauthorize callback URL | `https://staging.fanmind.ch/api/integrations/social/threads/deauthorize` |
   | Data Deletion Requests URL | `https://staging.fanmind.ch/api/integrations/social/threads/data-deletion` |
2. `supabase/controlled/social_provider_threads.sql` über den geschützten Ablauf
   einspielen: erst `verify-threads`, dann `apply-threads`, siehe
   [SOCIAL_PROVIDER_SCHEMA_STAGING.md](../operations/SOCIAL_PROVIDER_SCHEMA_STAGING.md).
3. Threads-App-Secret (nicht das Secret der Meta-App) in der geschützten GitHub-Umgebung
   `staging` als `FANMIND_STAGING_THREADS_APP_SECRET` speichern. Nie in Chat,
   Eingabefeld eines Workflows oder Repository.
4. Workflow `staging-meta-runtime.yml` auf dem ausgelieferten Main-Commit starten:
   `action=configure-threads`, `threads_app_id`, als `app_id` immer die App, die die
   Testseite für Facebook nutzt (auch wenn Threads in einer anderen App liegt),
   `confirmation=staging-meta-configure-threads`. Er setzt alle nötigen Serverwerte,
   erzeugt den Token-Schlüssel nur, solange noch keine Verbindung gespeichert ist,
   startet die Testseite neu und stellt bei einem Fehler den alten Stand her.
   Freigeschaltet wird der Workspace aus `FANMIND_STAGING_THREADS_WORKSPACE_ID`,
   sonst der aus `FANMIND_STAGING_WHATSAPP_WORKSPACE_ID`.

Ausschalten: `action=disable-threads`. App-Secret und Token-Schlüssel bleiben dabei
auf dem Server, damit Trennen und Metas Löschanfragen weiter funktionieren.
Threads gilt erst als aus, wenn der Lauf `STAGING_META_CONFIGURATION=PASS` und für
Threads `enabled:false` meldet. Bei `FAIL` oder fehlender Meldung gilt es als an.

Das Einschalten bricht ab, wenn auf dem Testserver noch eine alte Freigabe für X oder
TikTok steht und der gemeinsame Schalter `FANMIND_SOCIAL_PILOT_ENABLED` aus ist, denn
sonst ginge dieser Kanal mit an. Dann zuerst die alte Freigabe klären.

Ohne alle diese Werte bleibt die Threads-Karte unsichtbar und jede Aktion wird
abgelehnt. Production ist strukturell gesperrt. Zurücknehmen: Schalter aus,
Verbindung trennen, Merge zurücknehmen.

### Rückweg für die Datenbank

Die Erweiterung bleibt dauerhaft und wird nur vorwärts korrigiert; es gibt bewusst
kein Rücknahme-SQL. Sie erlaubt nur einen weiteren Anbieternamen und ändert keine
vorhandenen Zeilen und Rechte. Ohne Schalter kann niemand sie nutzen, und der alte
Programmstand läuft damit weiter. Zurücknehmen heißt daher: Schalter aus,
Threads-Verbindungen trennen, Merge zurücknehmen, Schema belassen. Ein Fehler im
Schema bekommt eine neue geprüfte Datei mit eigener Prüfsumme.

## Abmeldung und Datenlöschung durch Meta

Meta ruft beide Adressen selbst auf, ohne FanMind-Anmeldung. Gültig ist nur eine
mit dem Threads-App-Secret signierte Anfrage (`signed_request`, HMAC-SHA256).
FanMind löscht dann die Verbindung dieses Threads-Kontos samt Schlüssel, sofern
sie nicht erst nach der Anfrage entstanden ist. Weitere Threads-Daten speichert
FanMind nicht. Es gibt drei Ergebnisse:

| Ergebnis | Datenlöschung | Abmeldung |
|---|---|---|
| gelöscht | Code, Statusseite bestätigt die Löschung | `removed: true` |
| nichts vorhanden | Code, Statusseite sagt, dass nichts gespeichert war | `removed: false` |
| neuere Verbindung | 409, kein Code und keine Bestätigung | `removed: false` |

Das Ergebnis ist im Code mitsigniert. Code und Statusseite enthalten keine
Kontodaten und werden nicht gespeichert. Ein neues App-Secret macht alte Codes
ungültig. Die Statusseite bittet darum, FanMind auch bei Threads zu entfernen.
Das Serverprotokoll enthält je Anfrage nur `THREADS_REMOVAL action=… result=…`
mit festen Werten, auch bei Fehlern (503), nie Kontonummer oder Anfrage.
Aufrufe ohne gültige Signatur schreiben je Art höchstens eine Zeile pro Minute;
`skipped=…` zählt die ausgelassenen. Sie erreichen die Datenbank nicht und können
echte Anfragen von Meta nicht aussperren.

Ist Threads verbunden, weist auch die Kontolöschung in FanMind darauf hin, FanMind
bei Threads zu entfernen.

Beide Adressen arbeiten auch bei ausgeschaltetem Pilot, brauchen aber das
App-Secret und die geprüfte Testumgebung. Solange Schritt 4 fehlt, antworten sie
mit 503. Ob Metas Kontonummer in der Anfrage der gespeicherten entspricht, zeigt
erst der echte Test: nach dem Entfernen von FanMind bei Threads muss die
Verbindung in FanMind verschwunden sein.

Danach offen: echter Test mit eigenem Konto, dauerhafte Übernahme der Antworten in
Fans und Posteingang samt KI-Vorschlag, Antworten aus FanMind, Datenschutztext.

## Quellen

- [Apps und Anwendungsfälle](https://developers.facebook.com/documentation/development/create-an-app), [Datenlöschung](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback.md) und [Einrichtung in der Meta-App](https://developers.facebook.com/documentation/development/create-an-app/threads-use-case)
- [Webhooks](https://developers.facebook.com/documentation/threads/webhooks)
- [Antworten lesen](https://developers.facebook.com/documentation/threads/retrieve-and-manage-replies/replies-and-conversations)
- [Antworten erstellen](https://developers.facebook.com/documentation/threads/retrieve-and-manage-replies/create-replies)
- [Erwähnungen](https://developers.facebook.com/documentation/threads/threads-mentions)
- [Anmeldung](https://developers.facebook.com/documentation/threads/get-started/get-access-tokens-and-permissions) und [60-Tage-Schlüssel](https://developers.facebook.com/documentation/threads/get-started/long-lived-tokens)
- [Berechtigungen](https://developers.facebook.com/docs/permissions), [Limits](https://developers.facebook.com/documentation/threads/overview), [Änderungen](https://developers.facebook.com/documentation/threads/changelog)

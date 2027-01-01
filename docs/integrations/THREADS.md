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

1. In der Meta-App den Anwendungsfall Threads einrichten, das eigene Konto als
   Threads-Tester eintragen und die Rückkehradresse
   `https://staging.fanmind.ch/api/integrations/social/threads/callback` hinterlegen.
   Meta verlangt dort auch Adressen für Deautorisierung und Datenlöschung; diese
   Endpunkte sind für Threads noch nicht gebaut.
2. `supabase/controlled/social_provider_threads.sql` auf Staging einspielen. Ein
   geschützter Ablauf dafür fehlt noch. Das Grundschema aus
   `social_provider_connections.sql` muss vorhanden sein. Danach meldet dessen
   Verify-Ablauf erwartungsgemäß eine Abweichung und muss zuerst um diese
   Erweiterung ergänzt werden.
3. Serverwerte setzen: `FANMIND_THREADS_CLIENT_ID`, `FANMIND_THREADS_CLIENT_SECRET`
   (eigene Threads-App-ID, nicht die Facebook-App-ID) und
   `FANMIND_THREADS_PILOT_APPROVED=true`, zusätzlich die gemeinsamen
   `FANMIND_SOCIAL_*`-Werte.

Ohne alle diese Werte bleibt die Threads-Karte unsichtbar und jede Aktion wird
abgelehnt. Production ist strukturell gesperrt. Zurücknehmen: Schalter aus,
Verbindung trennen, Merge zurücknehmen.

Danach offen: echter Test mit eigenem Konto, dauerhafte Übernahme der Antworten in
Fans und Posteingang samt KI-Vorschlag, Antworten aus FanMind, Datenschutztext.

## Quellen

- [Webhooks](https://developers.facebook.com/documentation/threads/webhooks)
- [Antworten lesen](https://developers.facebook.com/documentation/threads/retrieve-and-manage-replies/replies-and-conversations)
- [Antworten erstellen](https://developers.facebook.com/documentation/threads/retrieve-and-manage-replies/create-replies)
- [Erwähnungen](https://developers.facebook.com/documentation/threads/threads-mentions)
- [Anmeldung](https://developers.facebook.com/documentation/threads/get-started/get-access-tokens-and-permissions) und [60-Tage-Schlüssel](https://developers.facebook.com/documentation/threads/get-started/long-lived-tokens)
- [Berechtigungen](https://developers.facebook.com/docs/permissions), [Limits](https://developers.facebook.com/documentation/threads/overview), [Änderungen](https://developers.facebook.com/documentation/threads/changelog)

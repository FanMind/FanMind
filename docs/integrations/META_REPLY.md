# Antworten auf Facebook- und Instagram-Direktnachrichten

Stand 31.12.2026. Implementiert, nicht eingeschaltet, nicht gegen Meta getestet.

## Verhalten

- Gesendet wird nur, wenn der Inhaber auf der Kontaktseite den Sendeknopf drückt.
  Kein Job, Webhook oder KI-Code sendet. Kommentare werden nicht beantwortet.
- Nur innerhalb von 24 Stunden nach der letzten von Meta empfangenen Nachricht.
  `HUMAN_AGENT` und andere Nachrichten-Tags sind nicht gebaut.
- Textlimit: Facebook unter 2000 Zeichen, Instagram höchstens 1000 Byte UTF-8.
- Kein automatischer Wiederholversuch. Ein Anfrageschlüssel gilt einmal, derselbe
  Text ist 10 Minuten gesperrt. Unklarer Ausgang bleibt `unknown`.
- Metas Echo der eigenen Nachricht wird über die Nachrichten-ID erkannt.
- Importierte Facebook-Unterhaltungen (`t_...`): Der Empfänger wird vor dem Senden
  über `GET /{conversation-id}?fields=participants` bestimmt.
- Vor jedem Senden: `GET /{message-id}?fields=from` zur neuesten von Meta
  empfangenen Nachricht der Unterhaltung. Nur wenn ihr Verfasser der Empfänger ist,
  wird gesendet, sonst `recipient_unknown` (z. B. nach dem Zusammenführen zweier
  Kontakte). Meta liefert Details nur zu den 20 neuesten Nachrichten einer
  Unterhaltung; ist die eingehende älter, wird nicht gesendet.
- Verbinden und angeforderte Berechtigungen sind unverändert.

## Beitragstext

Bei Kommentaren liest die Kontaktseite den Text der höchstens fünf neuesten
Beiträge (`GET /{post-id}?fields=message,from`), nur mit
`pages_read_engagement` und nicht bei pausierter Verarbeitung. Angezeigt wird nur,
was die eigene Seite verfasst hat. Nichts wird gespeichert oder protokolliert.

## Einschalten (gesonderte Freigabe)

1. `supabase/controlled/20261231130000_meta_reply_send_requests.sql` einspielen.
   Rückweg: `..._rollback.sql`. Voraussetzung: `20260803120000` oder, falls die Migration
   fehlt (Produktion, gelesen am 01.01.2027), vorher
   `supabase/controlled/20270101120000_production_instagram_receive.sql`.
2. `FANMIND_META_REPLY_ENABLED=true` und `FANMIND_META_REPLY_WORKSPACE_ID`. In
   Production ist ohne gültige ID niemand zugelassen, ein `all` gibt es nicht.
   Testsysteme bleiben ohne die ID offen. Antworten sind zusätzlich an den Kanal
   der Nachricht gebunden.

Ohne Tabelle wird nichts gesendet (`storage_unavailable`).

## Testseite (staging.fanmind.ch)

Beide Läufe starten nur von `main`, mit dem exakten Main-Commit als
`reviewed_commit`. Sie teilen die Sperrgruppe `fanmind-staging-deploy` mit der
Auslieferung und laufen daher nie gleichzeitig mit ihr. GitHub hält je Gruppe nur
einen wartenden Lauf; ein neuerer verdrängt ihn.

Einschalten:

1. „FanMind Meta Reply Schema Staging“: `verify`
   (`verify-meta-reply-schema`), bei `META_REPLY_SCHEMA_STATE=absent` danach
   `apply` (`apply-meta-reply-schema`). Ziel ist nur die Testdatenbank
   `vshyhvgcmrlagvfnvomc`.
2. Denselben Commit auf der Testseite bereitstellen.
3. Repository- oder Environment-Variable
   `FANMIND_STAGING_META_REPLY_WORKSPACE_ID` setzen (eigener Arbeitsbereich).
   Nur diese Variable zählt; ohne sie bricht `enable-meta-reply` ohne Änderung
   ab (`STAGING_META_CONFIGURATION=FAIL`).
4. „FanMind Staging Meta Runtime“: `enable-meta-reply`
   (`staging-meta-enable-meta-reply`, `app_id` wie bisher). Ohne lesbare
   Tabelle bricht der Lauf ohne Änderung ab
   (`STAGING_META_REPLY_TABLE=UNAVAILABLE`).

Ausschalten: `disable-meta-reply` (`staging-meta-disable-meta-reply`). Die
Tabelle und das Sendeprotokoll bleiben. Das Entfernen der Tabelle
(`..._rollback.sql`) hat bewusst keine Workflow-Aktion.

Die beiden Aktionen sichern vorher `.env.production`
(`.env.production.meta-before-<Lauf>`) und stellen sie bei einem Fehler wieder
her. Für Produktion siehe „Replying by click on Production“ in
`docs/operations/META_PRODUCTION_OAUTH.md`.

## Meta-Quellen

- https://developers.facebook.com/docs/messenger-platform/send-messages/
- https://developers.facebook.com/docs/messenger-platform/reference/send-api/
- https://developers.facebook.com/docs/messenger-platform/error-codes
- https://developers.facebook.com/docs/messenger-platform/conversations/
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/conversations-api
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api
- https://developers.facebook.com/docs/graph-api/reference/page-post/

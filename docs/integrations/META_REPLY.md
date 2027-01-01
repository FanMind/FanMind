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
   `supabase/controlled/20270101230000_meta_customer_channel_indexes.sql`.
2. `FANMIND_META_REPLY_ENABLED=true`, optional `FANMIND_META_REPLY_WORKSPACE_ID`.

Ohne Tabelle wird nichts gesendet (`storage_unavailable`).

## Meta-Quellen

- https://developers.facebook.com/docs/messenger-platform/send-messages/
- https://developers.facebook.com/docs/messenger-platform/reference/send-api/
- https://developers.facebook.com/docs/messenger-platform/error-codes
- https://developers.facebook.com/docs/messenger-platform/conversations/
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/conversations-api
- https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api
- https://developers.facebook.com/docs/graph-api/reference/page-post/

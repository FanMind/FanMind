# ChatAdmin Antwort-Bedeutungen – Stand 13.12.2026

- Neu: `src/lib/chatAdminReplyIntentPolicy.mjs` (KI Aufgabe 27,
  ChatAdmin 5). Die drei Antwortvorschlaege haben eine feste
  deutsche Bedeutung: kurz (Recommended), warm (Softer) und
  verkaufsstark (Stronger). Bei Verkaufs-Stopp, Nachsorge oder
  Abkuehlung faellt verkaufsstark auf warm zurueck.
  Kein automatisches Senden.
- Verdrahtung: `ChatAdminClient.tsx` zeigt die Bedeutung unter
  jedem Vorschlag, im Fan-Gesprächsfenster und im losen
  Composer. Die Reihenfolge bleibt immer kurz, warm,
  verkaufsstark.
- Test: `tests/chat-admin-reply-intents.test.mjs`, lokal 3/3
  grün, in `test:operations` registriert. Capacity-Pin fuer
  `package.json` in
  `docs/operations/ai-capacity-staging-integration.json`
  aktualisiert.

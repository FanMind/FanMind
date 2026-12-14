# ChatAdmin Antwortstil – Stand 13.12.2026

- Verboten in Kundennachrichten: Unsicherheits- und Meta-Sätze
  über Verfügbarkeit, Freigabe oder Bestätigung (erst prüfen
  oder klären müssen, auf Freigabe oder Bestätigung warten,
  noch nicht bestätigen können, Verfügbarkeit prüfen).
- Neuer Stil: selbstsicher, warm und rar (persönlich, nicht für
  jeden), nach dem Wunschmotiv fragen und zum erlaubten Angebot
  führen. Fehlende Details werden nicht erfunden und nicht als
  Nichtverfügbarkeit verkauft; keine erfundene Knappheit.
- Technik: `replyQualityPolicy.mjs` erkennt die verbotenen
  Formulierungen in Deutsch und Englisch, löst einen
  Umschreibe-Versuch aus und scheitert sonst ohne Kundentext.
  Alte gespeicherte Antworten mit Meta-Sätzen werden beim
  Wiederladen blockiert. Anweisungen in
  `FANMIND_REPLY_QUALITY_INSTRUCTIONS` und
  `CHAT_ADMIN_REPLY_INSTRUCTIONS` angepasst.
- Tests: `tests/reply-quality-policy.test.mjs` 25/25 lokal
  grün, Nachbar-Tests 162/163 (ein Windows-CRLF-Vorbestand).
  Zwei alte Fixtures mit „Ich kläre …“ auf den neuen Stil
  umgestellt.

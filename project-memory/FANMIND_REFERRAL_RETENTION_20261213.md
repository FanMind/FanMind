# Fanmind Referral und ChatAdmin Retention – Stand 13.12.2026

- Neu: `src/lib/referralAttributionPolicy.mjs` (P1 Aufgabe 12).
  Ein neuer Fan zählt nur mit Code bei der Registrierung und
  erstem bezahlten Kauf im 30-Tage-Fenster. Eigenwerbung und
  doppelte Zählung sind blockiert. Keine Auszahlung, nur die
  Entscheidung, ob eine Zuordnung gespeichert werden darf.
  Verdrahtung in Registrierung und ersten Kauf bleibt offen.
- Neu: `src/lib/chatAdminRetentionPolicy.mjs` (ChatAdmin 19).
  Nur Einstufung `retain` oder `review_required`, niemals eine
  Löschung. Die Fristen sind Konzeptwerte und brauchen eine
  Rechtsbestätigung (Bernd/Anwalt), bevor es je einen echten
  Löschprozess geben darf. Löschen bleibt Owner-Aktion.
- Tests: `tests/referral-attribution.test.mjs` und
  `tests/chat-admin-retention.test.mjs`, lokal 6/6 grün.

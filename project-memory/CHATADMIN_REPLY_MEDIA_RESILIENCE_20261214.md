# ChatAdmin Antwort- und Medien-Fix – Stand 14.12.2026

- Retest auf bc76d355: Bei Aurela kam `reply_generation_failed`,
  keine drei Vorlagen. Foto im Chat nur als Vorschau, nicht
  auswählbar oder kopierbar.
- Ursache Antwort: Jeder Fehler der Medien-Erdung (z. B.
  `media_pricing_v2_not_enabled`, Ordner-/Objektfehler) lief in
  denselben allgemeinen 503 und tötete auch reine Text-Antworten.
  Die Route unterschied Medienfehler nicht von Providerfehlern.
- Fix: Die Route fängt `ChatAdminMediaError` an allen vier
  Erdungsstellen ab und arbeitet dann ohne ungeprüftes
  Medien-Inventar weiter (gleiche Form wie Medien deaktiviert).
  Andere Fehler bleiben `reply_generation_failed`. Übrige
  Medienfehler geben jetzt ihren eigenen Code statt des
  allgemeinen Fehlers zurück. Preise bleiben serverseitig
  gebunden; ohne Erdung gibt es keine Medien-Zusagen.
- Fix Medien: Bibliotheks-Fotos sind jetzt per Button auswählbar
  (markiert, `aria-pressed`) und per „Bild kopieren“ als PNG in
  der Zwischenablage ablegbar, auch aus der Vorschau. Videos
  sind auswählbar, aber nicht kopierbar.
- Tests: API-Integration 122/122 (neu: Erdungsfehler ergibt drei
  Antworten, Nicht-Medienfehler bleibt 503). Komponenten in
  echtem Chrome 59/59 (neu: Foto auswählen und kopieren statt
  nur Vorschau, Kernlauf Model → Fan → drei Antworten).
  Medien-/Qualitäts-Suiten 50/50. Typecheck und Lint grün.
- Grenze: Aurela-Live-Retest braucht Bernds Operator-Sitzung.
  Ein Provider-Gesamtausfall wäre davon getrennt und bliebe als
  Fehler sichtbar; der Staging-Harness scheitert derzeit an
  Probe (`admin_denial`, einmal Runner-APT 403), nicht an der
  Antwort-Erzeugung.

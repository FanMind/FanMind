# ChatAdmin Venice Format-Vertrag – Stand 14.12.2026

- Root Cause: Der Chat-Completions-Pfad (Venice, OpenRouter,
  Mistral) erhielt nie das strikte JSON-Schema des
  Responses-Pfads. Venice erfand eigene Ausgabeformen:
  geschlüsselte Varianten (direct/warm/sales), gruppierte
  Arrays (A:[...]), invertierte Objekte (Antworttexte als
  Schlüssel), Prosa um das JSON, Einzelvarianten. Live-
  Preflight 49397624720: 31/33 `ai_provider_invalid_output`.
- Fix in `src/lib/chatAdminAiProvider.mjs`:
  `CHAT_ADMIN_AI_OUTPUT_CONTRACT` wird an die Systemanweisung
  gehängt (ausschließlich `{"replies":[kurz, warm,
  verkaufsstark]}`, exakt drei Einträge, keine weiteren
  Schlüssel, kein Text davor/danach). Der Parser nimmt das
  erste balancierte, parsebare JSON im Rohtext und kennt
  replies-Array, invertierte Schlüssel-Objekte, geschlüsselte
  Varianten und gruppierte Arrays; nummerierte Listen bleiben
  letzte Toleranz.
- Semantik und Qualitäts-Gate prüfen danach unverändert jede
  Antwort (Persona, nie virtuell/KI/kein Mensch, keine
  Meta-Unsicherheit, Erwachsene/Einwilligung, nur belegte
  Angebote, kein Auto-Send). Toleranz öffnet keine
  inhaltliche Lücke.
- Tests: neue Stub-Tests für Vertrag und alle Ausgabeformen;
  Fokus-Suiten 140/140 grün, Nachbarn 153/154 (ein bekanntes
  Windows-CRLF-Artefakt in unberührter Workflow-Datei).
- Nächster Schritt: PR #1631 mergen, Venice-Preflight (33
  Fälle) auf neuem main wiederholen, PASS-Zahl auswerten,
  dann nur Staging deployen und Version beweisen.

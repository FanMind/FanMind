# ChatAdmin Venice Live-Preflight – Stand 14.12.2026

- Bernd hat `VENICE_API_KEY` als Secret der GitHub-Umgebung
  `staging` hinterlegt (nur Name geprüft, nie Wert gelesen).
  OpenRouter/Mistral folgen später; die Kette überspringt
  fehlende Keys.
- Wichtig: Das GitHub-Secret allein erreicht die App auf dem
  Host nicht. Für echte Aurela-Antworten muss Bernd zusätzlich
  `VENICE_API_KEY=...` in `/var/www/fanmind-staging/
  .env.production` eintragen und den Dienst neu starten
  (`systemctl restart fanmind-staging.service`), außerhalb
  eines Deploy-Laufs. Danach normal deployen.
- Neuer Live-Test ohne Datenbank und Kundendaten:
  `chat-admin-venice-preflight` fährt die 33 synthetischen
  Persona-Beispiele mit synthetischem Model durch Venice,
  Semantik und Qualitäts-Gate und druckt je Fall das Ergebnis.
  Stub-Tests 3/3 grün; Live-Lauf folgt per Workflow.
- Stand App: Provider-Kette aus PR #1624 ist auf Staging
  (Version `194063d9`, Smoke grün). Ohne Host-Key meldet die
  Antwort-Erzeugung sichtbar `ai_unavailable`.
- Erster Live-Lauf 49322576701: 33/33 FAIL, alle schnell
  (Provider-Ebene, keine Qualitätsaussage). Preflight loggt
  jetzt je Fall Fehlercode plus HTTP-Status zur Diagnose.
- Diagnose-Lauf 49325604494: alle Fälle
  `ai_provider_failed/http_402`. Der Key ist also gültig
  (kein 401), Venice verlangt Guthaben/API-Abrechnung.
  Bernd-Aktion: Venice-Konto aufladen, danach Preflight
  erneut starten, dann Host-Key eintragen (siehe oben).
  Keine Käufe durch den Agenten.
- App-Stand final: Staging `dc655137` (Deploy 49325826339,
  Host-Tests 2749/2767 ohne Fehler, Smoke grün).

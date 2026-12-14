# Staging Provider-Key-Auslieferung – Stand 14.12.2026

- Befund: `VENICE_API_KEY` liegt nur als Secret der GitHub-
  Umgebung `staging`. Die Host-App liest ihn dort nicht; sie
  nutzt `/var/www/fanmind-staging/.env.production`
  (EnvironmentFile des Dienstes).
- Bisheriger Weg: `provision-staging-host` schreibt diese
  Datei aus GitHub-Secrets (z. B. `STAGING_OPENAI_API_KEY`
  wird zu `OPENAI_API_KEY`, JSON-formatiert, Modus 600).
  Volles Provisionieren nur für einen Key wäre riskant, weil
  es die Datei aus einer festen Liste neu schreibt.
- Neu: Der Staging-Deploy liefert die Keys über denselben
  sicheren Kanal aus. Neuer Schritt im Deploy-Workflow liest
  `VENICE_API_KEY`, `OPENROUTER_API_KEY`, `MISTRAL_API_KEY`
  aus den Staging-Secrets und schreibt sie per
  `staging-provider-env` in dieselbe Host-Datei (ersetzen
  oder anhängen, Modus 600, atomar). Kein Wert wird geloggt;
  das Log zeigt nur `configured` oder `skipped` je Name.
  Fehlende Keys bleiben übersprungen (OpenRouter/Mistral
  später). Der Deploy startet den Dienst danach wie bisher
  neu, so die App die Keys ohne Extra-Schritt liest.
- Tests: Auslieferung 4/4 (anhängen, ersetzen, idempotent,
  kein Wert im Log). Deploy-Policy lokal unverändert
  (bekannter Windows-CRLF-Artefakt), Linux-CI entscheidet.
- Aurela-Live-Test bleibt an Bernds Operator-Sitzung gebunden
  (Refresh-Token liegt nur in seinem Browser). Dazu kommt:
  Venice meldete zuletzt HTTP 402 (kein Guthaben). Beides
  steht als genau ein Bernd-Schritt im Abschlussbericht.

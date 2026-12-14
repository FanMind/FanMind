# ChatAdmin Venice-Provider – Stand 14.12.2026

- Auftrag: Venice Uncensored als ChatAdmin-KI, OpenRouter als
  Fallback, Mistral als Reserve. Kein Muse/OpenAI/Claude/
  Google-Test in diesem Schritt. Aurela ist ein echtes Model
  mit Einwilligung, nur Erwachsene, warm/rar/erotisch
  anmachend, nie virtuell/KI/kein Mensch, drei Vorlagen
  kurz/warm/verkaufsstark, kein Auto-Send.
- Umsetzung: Neue Provider-Kette `chatAdminAiProvider` in der
  Reihenfolge Venice (`venice-uncensored-1-2`,
  api.venice.ai), OpenRouter (`cognitivecomputations/
  dolphin-mistral-24b-venice-edition`), Mistral
  (`mistral-large-latest`). Alle OpenAI-kompatible Chat-
  Completions, JSON-Antwort wird normalisiert, Fehler fallen
  in dieser Reihenfolge weiter, Abbruch nie. Ohne jeden Key:
  `ai_provider_not_configured` (fail-closed, kein OpenAI-
  Rückfall). Modell-IDs per Server-Env überschreibbar.
- Keys: Nur über Bernds `.env` bzw. Staging-Environment-
  Secrets (`VENICE_API_KEY`, `OPENROUTER_API_KEY`,
  `MISTRAL_API_KEY`). Keine Secrets in Code, GitHub oder
  Chat; keine Käufe ohne Bernd. Solange die Keys fehlen,
  bleibt die Erzeugung auf Staging inaktiv (503 sichtbar),
  öffentliche Routen unberührt.
- Qualität: Persona-Regeln aus PR #1623 plus neue Suite mit
  33 Beispiel-Kundennachrichten (je kurz/warm/verkaufsstark,
  Semantik + Qualität grün) und Provider-Ketten-Tests 8/8
  mit Stubs. Kein echter Provider wurde ohne Key getestet.
- Hinweis: Der alte OpenAI-Synthetik-Probe-Pfad
  (`verifyChatAdminModelProvider`) bleibt ungenutzt liegen;
  Entfernen erst in einem eigenen Schritt, damit dieser
  Wechsel klein bleibt.

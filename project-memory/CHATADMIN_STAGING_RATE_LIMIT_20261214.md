# ChatAdmin Staging Rate Limit – Stand 14.12.2026

- Befund: Die ChatAdmin-Antwortroute begrenzte jeden Nutzer
  auf 20 Generationen je 10 Minuten (Scope ai_reply_user_ip).
  Jeder Klick kostet 1 Einheit, die Qualitäts-Umschreibung
  eine zweite. Bernd/Geri liefen beim Testen auf Staging in
  `rate_limited` (HTTP 429).
- Fix: `resolveChatAdminReplyRateLimitMax` in
  `src/lib/aiExecutionPolicy.mjs` liest die Server-Env
  `FANMIND_CHAT_ADMIN_REPLY_RATE_LIMIT_MAX`. Standard bleibt
  20; fehlerhafte Werte fallen auf 20 zurück; Maximum 1000.
  Production ist ohne Env unverändert.
- Staging: GitHub-Staging-Variable (kein Secret) steht auf
  300 je 10 Minuten und wird per Deploy über
  `staging-provider-env.mjs` als
  `STAGING_SETTING_FANMIND_CHAT_ADMIN_REPLY_RATE_LIMIT_MAX`
  in die Host-.env.production geschrieben (nur Ganzzahlen,
  Wert wird nicht geloggt).
- Tests: Resolver (Standard/Override/Deckel/Müll) und
  Setting-Auslieferung (gültig/ungültig/fehlend) grün,
  Fokus-Suiten 137/137.
- Nächster Schritt: PR mergen, nur Staging deployen
  (protected Pfad), Version und Limit-Auslieferung im
  Deploy-Log beweisen.

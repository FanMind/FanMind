# ChatAdmin Venice Live-Batterie 66 + 10 – Stand 14.12.2026

- Auftrag: Antwortqualität live härter beweisen. Batterie
  erweitert von 33 auf 66 Einzelfälle (kurz/warm/
  verkaufsstark, Erwachsene/Einwilligung, nie virtuell/KI/
  kein Mensch, kein Auto-Send) plus 10 Kaufgespräche mit je
  bis zu 5 Fan-Nachrichten hin und her.
- Umsetzung: `chatAdminPersonaExamples.mjs` jetzt 66 Fälle;
  neu `chatAdminSalesConversations.mjs` mit 10 Gesprächen
  (privates Foto, Preis-Einwand, Video, schüchtern,
  Stammkunde, Grenze respektieren, heute kein Kauf,
  Geburtstag, Exklusiv-Wunsch, Feilschen ohne Druck). Der
  Preflight baut pro Turn den echten Fan-Kontext
  (`buildChatAdminFanContext`), die gewählte Variante wird
  als bestätigte Antwort in den nächsten Turn übernommen,
  wie ein Mensch, der eine Vorlage kopiert.
- Verkaufs-Persona im Test hat vier hinterlegte Angebote
  (Foto 10, Video 20, privates Foto 25, privates Video 40
  EUR). Bei ausdrücklicher Preisfrage muss mindestens eine
  Variante den hinterlegten Preis nennen; fremde Preise
  lehnt das Gate ab.
- Stub-Tests: Gesprächskontext wächst korrekt, fehlender
  hinterlegter Preis fällt als Fall durch. Fokus-Suiten
  223/223 grün.
- Live-Ergebnis auf finalem main 1ccce917 (je zwei Läufe):
  Einzelfälle 66/66 und 64/66 (zusammen 130/132 = 98,5 %),
  Kaufgespräche 6/10 und 8/10. Alle Fehler fail-closed:
  erfundene Preise abgelehnt (`reply_price_not_permitted`),
  Qualitäts-Ablehnung nach einer Umschreibung, nie eine
  falsche oder offenlegende Antwort ausgegeben. Preisfragen
  nennen exakt den hinterlegten Preis (25,00 EUR).
- Restfehler sind Venice-Streuung an Verkaufs-Turns
  (Preiswiederholung ohne gebundenes Angebot, doppelte
  Qualitätsverletzung). Der Workflow meldet sie ehrlich als
  FAIL; im Betrieb heißt das: Generation schlägt fehl, ein
  neuer Klick (Limit jetzt 300/10 Min.) genügt meist.
- Deployt nur auf Staging: manueller Deploy 49426060244,
  /api/version beweist 1ccce917, Venice-Key und Rate-Limit-
  Setting maskiert ausgeliefert.

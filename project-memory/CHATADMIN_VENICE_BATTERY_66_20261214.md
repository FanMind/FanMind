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
- Nächster Schritt: PR mergen, Live-Lauf auf main (66 + 10),
  Beispiele und Fehler auswerten, nur Staging deployen.

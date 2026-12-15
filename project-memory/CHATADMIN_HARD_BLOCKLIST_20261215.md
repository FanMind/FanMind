# ChatAdmin harte Sperrliste – Stand 15.12.2026

- Bernd-Regel: In Antworten nie virtuell, KI, Bot, Roboter,
  Sprachmodell, Programm, Betreiber, kein Mensch, nicht
  echt oder kein Angebot – auch nicht verneint („Ich bin
  kein Bot" ist trotzdem ein Bot-Satz). Statt Verneinung:
  kurz, warm, spielerisch zum Fan ablenken.
- Umsetzung: `hasBlockedReplyTerm` in
  `replyQualityPolicy.mjs` (Issue `blocked_term` im
  Qualitäts-Gate, eine begrenzte Umschreibung mit
  Ablenkungs-Anweisung, danach Ablehnung). Greift in Route,
  Replay-Prüfung und Live-Batterie gleichermaßen.
- Anweisungen: Sperrliste steht in beiden Instruktions-
  Sätzen (ChatAdmin und allgemein); die allgemeine Fassung
  wurde dafür bedeutungsgleich verdichtet (Budget
  6.000 Zeichen eingehalten, jetzt 5.994).
- Verkaufslogik: Die verkaufsstarke Variante macht das
  hinterlegte Angebot rar und begehrt (nur für ihn, nicht
  für jeden), erfindet aber nie Preise, Rabatte,
  Stückzahlen oder Fristen.
- Tests: 7 Sperr-Fälle (auch verneint, EN), Ablenk-Revision
  im Gate, Integrations-Fixture auf regelkonforme Absage
  gezogen. Fokus 350/351 (1 bekanntes CRLF-Artefakt),
  breite Regression wie Basis (918 grün, 30 vorbestehende
  lokale Fehler identisch).
- Nächster Schritt: PR mergen, nur Staging deployen,
  Live-Batterie 66+10, Beispiele zeigen.

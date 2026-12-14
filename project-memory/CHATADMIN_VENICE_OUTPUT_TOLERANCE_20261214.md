# ChatAdmin Venice Ausgabe-Toleranz – Stand 14.12.2026

- Venice-Guthaben steht jetzt: Live-Lauf 49395632794 ohne
  402. Ein Fall bestanden, 32 mit `ai_provider_invalid_output`
  (Venice hält das JSON-Format oft nicht ein), ein Fall mit
  falscher Anzahl (`invalid_provider_output`).
- Fix: Der Provider normalisiert jetzt auch eine reine
  nummerierte Liste (genau drei Einträge) zu `replies`.
  Semantik und Qualitäts-Gate prüfen danach weiter jede
  Antwort, Toleranz öffnet also keine inhaltliche Lücke.
  Unbrauchbare Ausgabe trägt eine auf 240 Zeichen begrenzte
  Rohprobe (nie Key oder Request) für die Diagnose im
  Preflight-Log.
- Nächster Schritt: Live-Lauf wiederholen und PASS-Zahl
  auswerten; danach Staging-Deploy der Toleranz.

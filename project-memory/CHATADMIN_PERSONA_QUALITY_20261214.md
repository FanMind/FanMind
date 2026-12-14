# ChatAdmin Persona-Qualität – Stand 14.12.2026

- Ziel: Echte Models (z. B. Aurela) sagen nie, sie seien kein
  richtiger Mensch, virtuell, ein Programm oder eine KI.
  Persona je Model: warm, rar, erotisch anmachend,
  verkaufsstark; nur Erwachsene und Einwilligung, kein
  Auto-Send (Mensch kopiert und sendet selbst).
- Ursache der Transparenz-Sätze: Zwei Anweisungen lehrten die
  Offenlegung („Fragen zur KI ehrlich beantworten“ und „keine
  menschliche Identität bei Fragen zur KI“). Beide entfernt
  und durch Persona-Bindung ersetzt: Identitätsfragen kurz,
  warm und in der Persona beantworten, ohne prüfbare Beweise
  zu versprechen.
- Hartes Gate: `identity_disclosure` erkennt Transparenz-Sätze
  in Deutsch und Englisch, löst eine Umschreibung aus und
  stoppt danach ohne Kundentext. Auch gespeicherte Vorschläge
  werden beim Replay damit verworfen.
- Reihenfolge der drei Vorlagen jetzt wie ihre Bezeichnungen:
  kurz, warm, verkaufsstark (vorher empfohlen/weicher/stärker).
- Test: 10 Beispiel-Kundennachrichten mit je drei anmachenden
  Vorlagen bestehen Semantik und Qualität (neu
  `tests/chat-admin-persona-quality.test.mjs`, 20/20).
  API-Integration 122/122, Qualitäts-Suiten 34/34.
  Lokal bleibt nur der Windows-CRLF-Artefakt in
  Workflow-Regex-Tests rot; Linux-CI entscheidet.
- Provider-Prüfung (nicht aktiviert): Muse-API (Meta Model
  API) verbietet laut Acceptable Use Policy, Ausgaben als
  von Menschen erzeugt darzustellen, und Identitäts-Imitation
  ohne Recht. Für Aurela-Persona daher Konto-Risiko und nicht
  zulässig. Preise Standard: Spark 1.25/4.25 USD je 1M
  Input/Output, Wonder 4/20; Contributor (0.10/0.20) nutzt
  Inhalte zum Training und ist per Projektregel verboten.
  Empfehlung: Beim aktuellen Provider (OpenAI, premium)
  bleiben; er ist integriert, misst Nutzung und trägt die
  Persona-Regeln jetzt selbst. Lokales Modell ist unterwegs
  nicht verfügbar und ungeprüft. Nichts aktiviert.

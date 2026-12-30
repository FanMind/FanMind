# Getrennte Produkt-Roadmaps — Owner-Entscheidung 21.10.2026

## Verbindliche Abgrenzung
- **Öffentliche FanMind-Roadmap**: ausschließlich FanMind-Produktfunktionen. Quelle: `src/config/roadmap.ts`; dargestellt auf Landingpage, /roadmap und in der Admin-Roadmap. Kein ChatAdmin-Entwicklungsstatus, keine ChatAdmin-Hakerl auf der Landingpage.
- **ChatAdmin**: eigene Anwendung im Repository `Bernds-tech/ChatAdmin`, seit 28.12.2026 nicht mehr Teil von FanMind.
- Geteilte technische Komponenten bleiben möglich, erzeugen aber keine pauschale gegenseitige Release-Abhängigkeit. Echte technische Abhängigkeiten ausdrücklich dokumentieren.
- Keine Umbenennung einer ChatAdmin-Funktion in eine angebliche FanMind-Funktion; keine Verkaufs-/Live-Freigabe aus bloßer CI ableiten.

## Statuslogik
- DONE: klar abgegrenzte Arbeit mit Beleg abgeschlossen (nicht automatisch produktiv).
- TESTED: nachweislich getestet, Zielaktivierung ggf. offen.
- LIVE: Zielumgebung tatsächlich aktiviert und abgenommen.
- SALES_READY: echte Verkaufs- und Vertrags-/Zahlungsvoraussetzungen erfüllt.
- PARTIAL / BLOCKED / LATER: offen, extern blockiert oder bewusst zurückgestellt.

## FanMind — öffentliche Roadmap / interne Abschlussabgrenzung
- Phase 1 Produktkern und Phase 2 Import-Basis: bereits in `src/config/roadmap.ts` als erledigt markiert. Bestehende Hakerl beibehalten.
- Phase 4 Produktions-/Billing-Basis: die bestehende Roadmap markiert technische Teilpunkte als erledigt; **nicht** mit uneingeschränkter kommerzieller Freigabe gleichsetzen. Steuer-/UID-/Vertragsbedingungen getrennt behandeln.
- Phase 5: getrenntes Staging, Release-Checks und Governance sind in der Roadmap als erledigt markiert; vollständiger Restore, Registrierung, KI-/Billing-Gesamtabnahme und Security/Meta bleiben PARTIAL.
- Phase 6: signiertes Android-Artefakt DONE; Google-Play-/Geräte- und Push-Zustellabnahme PARTIAL.
- Phase 3 und 7: echte Social-Provider-Verbindungen nicht als LIVE ausgeben; Creator-Teilfunktionen von der externen Kanalabnahme trennen.
- Phasen 8 ff.: als später/teilweise begonnen kennzeichnen, keine vorgezogene Freigabe.

Quellen: #874 (Finishline), #492 (Roadmap-Status), `src/config/roadmap.ts`. Alte Issue-Checklisten und aktuellere Runtime-/Owner-Entscheidungen sind bei Widerspruch getrennt zu prüfen; kein automatisches Grün.

## Ausführung und Schutzgrenzen
Dieser Roadmap-Abgleich ist Dokumentation, **kein** Merge, Deploy, Schema-Apply, Checkout, Provider- oder Host-Eingriff. Bestehende produktive Funktionen bleiben unverändert. Eine neue Roadmap-Markierung benötigt ihren konkreten Nachweis und den richtigen Produktbereich.

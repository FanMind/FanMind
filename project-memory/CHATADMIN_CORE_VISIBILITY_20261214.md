# ChatAdmin Kern-Sichtbarkeit – Stand 14.12.2026

- Abnahme-Kern: Kundennachricht einfügen, Model wählen, drei
  Antwortvorschläge kurz/warm/verkaufsstark ohne Meta-Unsicherheit,
  dazu Model-Fotos/Videos sichtbar, hochladbar und auswählbar.
  Zahlung, 70/30 und Bestell-Panel sind nicht Abnahme-Kern.
- Neu: Jede Antwort zeigt ihr Art-Wort kurz, warm oder
  verkaufsstark, auch gespeicherte Vorschläge nach dem Neuladen.
  Vorher fehlte verkaufsstark in der Anzeige ganz.
- Stil-Gate: Auch nicht sicher sagen/bestaetigen und Formen mit
  dir das werden jetzt verworfen und einmal umgeschrieben, sonst
  ohne Kundentext gestoppt. Sichere Verkaufssätze bleiben erlaubt.
- Medien: Bibliothek mit Upload, Ordner-/Angebots-Auswahl und
  Freigabe bleibt unverändert vorhanden und per Browser-Test
  abgedeckt. Sichtbarkeit auf Staging hängt an den Host-Schaltern.
- Tests: Unit 55/55, Browser-Komponenten 54/54 in echtem Chrome,
  Build, Typecheck und Lint lokal grün. Quelle: PR #1618,
  erster Commit 4d6aeb91. Staging-Deploy folgt erst nach grüner
  CI und Merge, nur Staging, kein Production.

# ChatAdmin UI-Wording ohne KI – Stand 14.12.2026

- Auftrag: Keine KI-/Virtuell-/kein-Mensch-Sprache in der
  ChatAdmin-Oberfläche. Button heißt jetzt überall
  „3 Antwortvorlagen erzeugen" (Fan-Flow und manueller
  Composer).
- Ersetzt: „KI-Vorschlag" → „Antwortvorlage", „Verwendeter
  KI-Vorschlag" → „Verwendete Antwortvorlage", „KI-Vorschau"
  → „Antwort-Vorschau", „KI-Anfragen" → „Antwortentwürfe",
  neutrale Angebots-Hinweise ohne KI-Subjekt, verständliche
  rate_limited-Meldung („Zu viele Anfragen in kurzer Zeit.
  Bitte kurz warten und erneut versuchen.").
- Mitgezogen: E2E-Staging-Spec (Button-/Label-Namen) und die
  Quelltext-Tests (crm-layout verriegelt jetzt: keine
  KI-Vorschlag/KI-Antworten-Texte mehr im Client).
- Bewusst unverändert: allgemeine KI-Texte außerhalb von
  ChatAdmin (Landing, Support, allgemeine Antwort-Route mit
  „Zu viele KI-Anfragen") – eigener Scope, Bernd-Entscheid.
- Tests lokal: betroffene Suiten wie Basis (75 grün, 6
  vorbestehende lokale Umgebungfehler identisch auf main).

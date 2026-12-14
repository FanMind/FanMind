# ChatAdmin Preis-Revision – Stand 14.12.2026

- Befund aus der Live-Batterie (66 + 10): 62/66 Einzelfälle,
  aber 8/10 Kaufgespräche rot – fast immer
  `reply_price_not_permitted`. Venice erfindet in
  verkaufsnahen Turns gern einen Preis; das Gate lehnte zu
  Recht ab, die Generation war aber sofort tot. Für den
  Operator heißt das: genau an den Geld-Turns Fehlschlag.
- Fix 1 (Vertrag): Der Provider-Ausgabevertrag sagt jetzt
  ausdrücklich: keinen Preis und keine Zahl mit Währung
  nennen, wenn die Daten kein konkretes Angebot mit genau
  diesem Preis enthalten.
- Fix 2 (Revision): Semantik-Ablehnungen tragen jetzt die
  verworfenen Entwürfe (`error.drafts`). Das Qualitäts-Gate
  gewährt genau eine begrenzte Umschreibung mit dem
  verletzten Regel-Code (reply_price_not_permitted,
  reply_ignores_message_intent, invalid_provider_output) –
  wie bisher bei Qualitäts-Issues. Fehler ohne Drafts und
  alle Provider-/Transportfehler bleiben sofort fatal; der
  bestehende Vertragstest dazu ist unverändert grün.
- Wirkung: Erfundener Preis wird einmal korrigiert statt
  die Generation zu töten. Bleibt der Verstoß, bleibt der
  sichere Fehler (400/Fehlschlag, nie ein falscher Preis).
  Jede Stufe wird weiter als Usage-Versuch bezeugt.
- Tests: neue Gate-Tests (Revision erholt sich, Verstoß
  bleibt fatal, fremde Codes ohne Revision), Drafts-Test an
  der Semantik, Vertrags-Test. Fokus-Suiten 327/327 grün;
  10 Integrations-Zähler auf zwei Versuche gezogen.
- Nächster Schritt: PR mergen, Live-Batterie (66 + 10)
  wiederholen, nur Staging deployen.

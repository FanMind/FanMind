# ChatAdmin Kauf-Fortsetzung – Stand 14.12.2026

- Befund aus der Live-Batterie: Nach einem erfolgreichen
  Preis-Turn starben die Kaufgespräche am nächsten Turn
  („Wie bekomme ich es?", „Das gönne ich mir") an
  `reply_price_not_permitted`. Das Angebot war im Kontext
  nicht mehr angefragt, Venice wiederholte den wahren Preis
  aus dem Verlauf, die Semantik lehnte ab.
- Fix 1: Die bestätigte Angebots-Bindung
  (`resolveConfirmedOfferFollowUp`) erkennt jetzt neben
  Inhaltsfragen auch klare Kauf-Fortsetzungen (wie bekomme
  ich es, ich nehme es, gönne ich mir, wie geht es weiter,
  her damit), auch als letzter Satz mehrteiliger
  Nachrichten. Ablehnung vetoed über die neue exportierte
  Prüfung `isChatAdminOfferRefusal`; Zögern („Ich denke
  kurz nach") bindet weiterhin nichts.
- Fix 2: Unlesbare Provider-Ausgabe
  (`ai_provider_invalid_output`) bekommt im Qualitäts-Gate
  dieselbe eine begrenzte Umschreibung (ohne Drafts).
  Provider- und Transportfehler bleiben fatal.
- Tests: Bindungs-Test (Fortsetzung bindet Foto-Angebot,
  Ablehnung/Zögern nie), Gate-Test für Format-Revision.
  Fokus 329/329 grün; breite ChatAdmin-Regression wie Basis
  (916 grün, 30 vorbestehende lokale Umgebungsfehler
  identisch auf main).
- Nächster Schritt: PR mergen, Live-Batterie (66 + 10)
  zweimal fahren, nur Staging deployen.

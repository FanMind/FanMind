# Vorschlag: Stripe-Nummern gelöster Käufe beim Löschen eines Kontos

Stand: 2. Jänner 2027. Vorschlag, Fristen nicht entschieden, als Entwurf gebaut. Keine
Rechtsberatung. Muss vor dem Verkaufsstart geregelt sein.

## Das Problem

„Neuen Kauf erlauben“ (`20270102120000_capacity_repurchase.sql`) löst die
Ereignisse des erstatteten Kaufs vom Arbeitsbereich. Andere Abrechnungsereignisse
verschwinden mit dem Arbeitsbereich (`on delete cascade`), die gelösten nicht:
Kunden-, Abo-, Rechnungs- und Zahlungsnummern von Stripe bleiben ohne Frist in
`workspace_stripe_billing_events`. Über Stripe lassen sie sich einer Person
zuordnen.

Solange der Arbeitsbereich besteht, werden die Nummern gebraucht: An ihnen
erkennt die Datenbank späte Meldungen des alten Kaufs.

## Was aufbewahrt werden muss

- Rechnungen, Gutschriften und Zahlungsbelege: grundsätzlich sieben Jahre ab
  Ende des Kalenderjahres ([§ 132 BAO](https://www.ris.bka.gv.at/eli/bgbl/1961/194/P132/NOR12056847),
  [WKO](https://www.wko.at/steuern/aufbewahrungspflichten)), bei anhängigen
  Verfahren länger. Die WKO nennt zehn Jahre für elektronische Leistungen an
  Privatpersonen in anderen EU-Staaten, wenn der One-Stop-Shop genutzt wird.
- Diese Belege liegen bei Stripe, nicht in FanMind. Die Ereignisliste enthält
  keine Rechnung, keinen Betrag und keinen Namen. Unser Verständnis: Sie ist
  kein Beleg und muss dafür nicht aufbewahrt werden. Das bestätigt die
  Steuerberatung.

## Vorschlag

1. **Beim Löschen des Kontos** werden die Ereignisse gelöster Käufe zusammen mit
   dem Arbeitsbereich gelöscht, wie alle anderen Abrechnungsereignisse.
2. **Rechnungen und Erstattungen bleiben** für die gesetzliche Frist bei Stripe
   und zusätzlich in einer geordneten Ablage der Inhaberin. Beim Löschen eines
   Kontos werden sie dort nicht gelöscht.
3. **Ereignisse ohne Arbeitsbereich**, etwa eine Meldung, die erst nach dem
   Löschen eintrifft, werden nach 90 Tagen gelöscht. Die 90 Tage sind unser
   Vorschlag. Ausgenommen sind gelöste Käufe bestehender Arbeitsbereiche.
4. **Meldungen und Protokoll im Adminbereich** zum gelöschten Arbeitsbereich
   enthalten ebenfalls Rechnungsnummern (`admin_notifications`,
   `operations_audit_log`). Vorschlag: nach 365 Tagen entfernen, wenn der
   Arbeitsbereich nicht mehr besteht.
5. Datenschutzerklärung und `RETENTION_REGISTER.md` nennen danach dieselben Fristen.

## Umsetzung (Entwurf, nicht eingespielt)

`supabase/controlled/20270102140000_released_purchase_retention.sql` samt
Rückweg. Die abgenommene Neukauf-Datei bleibt unverändert. Die neue Datei:

- merkt sich beim Lösen, zu welchem Arbeitsbereich der Kauf gehörte, und löscht
  die gelösten Ereignisse zusammen mit dem Arbeitsbereich;
- löscht abgelaufene Ereignisse ohne Arbeitsbereich und abgelaufene Meldungen zu
  fremden Rabatten. Im Protokoll bleibt die Entscheidung des Admins stehen, nur
  die Rechnungsnummer verschwindet;
- räumt bei jeder neuen Stripe-Meldung auf, höchstens 100 Einträge je Art. Kommt
  länger keine Meldung, verschiebt sich das Löschen bis zur nächsten. Die Fristen
  sind deshalb keine Höchstfristen. Ein Fehler beim Aufräumen verwirft die
  Stripe-Meldung nicht. Ist eine Tabelle gesperrt, wartet das Aufräumen je Sperre
  höchstens eine Sekunde und wird dann bis zur nächsten Meldung ausgelassen.

Beide Fristen stehen in einer Zeile der Tabelle `billing_retention_settings` und
lassen sich ohne neue Version ändern (30 bis 3650 Tage):
`ownerless_event_days` (90) und `admin_reference_days` (365, ab Eintrag).

Einspielen direkt nach der Neukauf-Datei und vor dem ersten gelösten Kauf, sonst
bricht die Datei ab. Der Rückweg bricht ab, sobald ein Kauf gelöst wurde. Ein
geprüfter Einspielweg fehlt noch: Der Weg für die Neukauf-Datei duldet keine
weiteren Auslöser an der Ereignistabelle und muss beide Dateien zusammen kennen.
Der Vertrag der Sicherung braucht keine Änderung, lokal geprüft.

## Offen

- Steuerberatung: Fristen, und ob die Belege bei Stripe samt Ablage genügen.
- Bernd und die Inhaberin: Zustimmung zu Punkt 1 bis 4, auch dazu, dass 90 und
  365 Tage keine Höchstfristen sind.
- Datenschutzseite ergänzen, bevor der Verkauf öffnet.

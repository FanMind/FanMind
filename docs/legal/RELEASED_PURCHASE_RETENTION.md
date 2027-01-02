# Vorschlag: Stripe-Nummern gelöster Käufe beim Löschen eines Kontos

Stand: 2. Jänner 2027. Vorschlag, nicht entschieden und nicht gebaut. Keine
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
   `operations_audit_log`). Für sie ist eine eigene Frist festzulegen.
5. Datenschutzerklärung und `RETENTION_REGISTER.md` nennen danach dieselben Fristen.

## Umsetzung

Die abgenommene Neukauf-Datei bleibt unverändert. Eine weitere kontrollierte
Datei kommt direkt danach, bevor der erste Kauf gelöst wird:

- eine kleine Tabelle „gelöster Kauf“ mit Arbeitsbereich und Abo-Nummer, die beim
  Lösen automatisch gefüllt wird. Ohne sie ist die Zuordnung verloren;
- beim Löschen des Arbeitsbereichs entfernt sie auch die gelösten Ereignisse;
- der Löschlauf aus Punkt 3.

Die Sicherung muss neue Funktionen vorher kennen. Nötig sind ein Test mit lokaler
Datenbank und ein eigener geprüfter Einspielweg.

## Offen

- Steuerberatung: Fristen, und ob die Belege bei Stripe samt Ablage genügen.
- Bernd und die Inhaberin: Zustimmung zu Punkt 1 bis 4.

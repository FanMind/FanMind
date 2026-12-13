# ChatAdmin Orders Integration – PR 1603

Datum: 13. Dezember 2026
Branch: `agent/chatadmin-orders-integration`
Commit: `d0b64d87` feat(chatadmin): wire order, settlement and guard policies
Status: IMPLEMENTED_NOT_VERIFIED (bis CI grün)

## Was PR 1603 ändert

- Policies verdrahtet: Orders-, Settlement- (70/30), Delivery-, Block-, Reminder-, Channel-Rules-, Templates-, Per-Model-Settings- und AI-Reply-Comparison-Policies sind in `src/lib/chatAdmin.ts`, der Orders-Route und der UI angebunden.
- Orders-Route fail-closed: `src/app/api/chatadmin/orders/route.ts` ist owner-gebunden (`requireChatAdminCapability`, Trusted-Mutation-Check) und liefert ohne installiertes Schema `chat_admin_orders_not_installed`. Kein DELETE, keine Stripe-/Checkout-/Zahlungsausführung.
- SQL unapplied: `supabase/controlled/20261213000000_chat_admin_orders.sql` liegt nur als kontrollierte, nicht angewendete Migration vor. Keine DB-Anwendung in diesem PR.
- Delete fail-closed: In der SQL kein `DELETE`-Grant und kein `ON DELETE CASCADE`; Fremdschlüssel mit `ON DELETE RESTRICT`.
- UI: `ChatAdminOrdersPanel` in `ChatAdminClient.tsx` zeigt Bestellungen, Settlement und Erinnerungen zum gewählten Fan. Mark-Paid bestätigt nur manuell einen Zahlungseingang; es wird keine Zahlung ausgeführt.
- CI-Fixes (lokal, auf PR-Branch): kein neuer `assertChatAdminFanGeneratable`-Import in der Reply-Suggestions-Route (Inline-Statusprüfung `fan_inactive` 409, damit das gemockte Test-Harness stabil bleibt); Orders-Panel lädt erst per Klick auf „Bestellungen anzeigen“ statt beim Mount; neue Tests in `test:operations` registriert.

## Evidenz

- Tests lokal: 74/74 grün (vor den CI-Fixes, Orders/Settlement/Media-Delivery u. a.).
- Kein Deploy, keine Zahlung, keine SQL-Anwendung.

## Update 13.12.2026 – PR 1603 gemergt

- PR 1603 ist mit Merge-Commit `74188805` auf `main` gemergt, alle
  CI-Checks waren grün (`CLEAN`/`MERGEABLE`). Status VERIFIED für
  die Verdrahtung, nicht für die SQL-Anwendung.
- Neu daneben vorbereitet (eigener PR): kontrollierte Staging-Kontrolle
  für die Order-SQL nach dem bestehenden ChatAdmin-Muster:
  `scripts/operations/chat-admin-orders-migration-check.mjs`,
  `scripts/operations/chat-admin-orders-staging-runner.mjs`,
  `.github/workflows/chat-admin-orders-staging-migration.yml`
  (nur manueller Dispatch, exakt `main`-Commit, `VERIFY` lesend,
  `APPLY` nur mit exakter Bestätigung und Staging-Umgebung).
- Staging-VERIFY (Run 49155259281) meldete `ABSENT`/0 Zeilen.
  Erster APPLY (Run 49157009772) legte die Tabellen an, der
  Postflight meldete danach PARTIAL: Die Verdrahtung schreibt
  `offer_name`, die Tabelle hatte die Spalte nicht.
- PR `agent/chatadmin-orders-repair` ergänzt die Snapshot-Spalte,
  korrigiert die Postflight-Spalten bei Settlements/Deliveries
  und fügt einen fail-closed REPAIR-Mode hinzu (nur ab PARTIAL,
  nur bei 0 Orders). Danach REPAIR und VERIFY auf Staging.
- Erster REPAIR-Lauf (Run 49160835337) stoppte noch vor der
  Reparatur mit `schema_partial`: Die Vorab-Prüfung warf den
  PARTIAL-Zustand als Fehler weg, statt ihn zu übergeben.
  Folge-PR `agent/chatadmin-orders-repair-state` bildet PARTIAL
  im Repair-Mode nur als Zustand ab (`stateOrPartial`), alle
  anderen Modi bleiben streng. Danach REPAIR erneut, dann VERIFY.
- Zweiter REPAIR-Lauf (Run 49163904001) erreichte die Reparatur,
  der Postflight meldete danach weiter PARTIAL ohne Stelle.
  Folge-PR `agent/chatadmin-orders-postflight-diagnosis` benennt
  die fehlschlagende Prüfung im Fehlercode (`schema_partial_*`),
  damit der nächste Lauf die genaue Ursache zeigt.
- Dritter REPAIR-Lauf (Run 49164796837) benannte die Stelle:
  `schema_partial_settlement_split`. Die Split-Prüfung verglich
  den Datenbank-Constraint-Text zu starr. Folge-PR macht den
  Vergleich format-robust (ohne Leerzeichen/Klammern), danach
  REPAIR erneut und abschließend VERIFY.
- Vierter REPAIR-Lauf (Run 49165571421) kam eine Stufe weiter
  und benannte `schema_partial_delete_acl`: Die DELETE-ACL-Zählung
  zählte den Tabellen-Eigentümer mit. Folge-PR schließt den
  Eigentümer aus (wie im Offers-Postflight), echte DELETE-Grants
  an Rollen bleiben erkannt. Danach REPAIR erneut, dann VERIFY.
- Staging ist jetzt VERIFIED: VERIFY-Lauf 49166273598 meldet
  `CHAT_ADMIN_ORDERS_SCHEMA_STATE=VERIFIED`, 0 Zeilen. Damit ist
  die Order-SQL auf Staging installiert (nicht Production).
- Daneben neu: Statistik-Policy (Aufgabe 17, Umsatz je Model/Kanal,
  nur bezahlt, 70/30 Bernd-Regel) und Einwilligungs-/Alters-Gates
  (Aufgaben 2/13, fail-closed, nur Flag-Auswertung, keine Prüfung
  selbst) als reine Policies mit Tests.
- Verdrahtung erweitert: Die Orders-Route liefert jetzt auch
  Umsatz-Statistik je Kanal (Fan-Plattform serverseitig), und das
  Bestell-Panel zeigt sie an. Vorlagen (Begrüßung/Angebot/
  Nachfassen) lassen sich im Panel füllen und nur kopieren,
  es gibt keinen Versand-Knopf dafür.
- Gates verdrahtet: Bei der Bestell-Anlage greifen Kanal-Regeln
  für explizite Angebote (nur erlaubte Kanäle), die Kunden-
  Altersprüfung und die Model-Einwilligung, sobald die Felder
  am Datensatz stehen. Alt-Datensätze ohne Felder werden nicht
  rückwirkend blockiert; die Felder selbst sind der offene
  Daten-Schritt (kein stilles Erfinden). Das Panel zeigt jetzt
  auch die fälligen Erinnerungen als Liste.
- Die Geri-/Bernd-Abnahme ist im Bernd-Projekt als
  `CHATADMIN-ABNAHME-VORBEREITUNG.md` (8 Schritte) vorbereitet.

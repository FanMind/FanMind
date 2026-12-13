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
- Kein Verify-/Apply-Lauf wurde bisher gestartet. Der erste Lauf
  muss `VERIFY` mit `verify-chat-admin-orders` sein.

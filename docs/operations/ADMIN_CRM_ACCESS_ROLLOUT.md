# Admin-CRM-Zugang: kontrollierter Datenbank-Rollout

Stand: 15. September 2026

## Zweck und Grenze

Die Web-Anwendung benötigt die atomare RPC und die restriktive RLS-Grenze aus
`supabase/migrations/20260915221500_admin_crm_access.sql`. Ein normaler
Production-Deploy wendet diese Datei nicht an. Bis zum erfolgreichen Postflight
darf im Adminbereich kein echter Zugang vergeben, befristet oder gesperrt
werden.

Dieser Ablauf enthält keine Stripe-, Tax-, Zahlungs- oder Nutzerdatenmutation.
Das Anwenden auf Production benötigt trotzdem eine separate ausdrückliche
Production-Freigabe für genau diese Datei, den exakten gemergten Commit und das
exakte Supabase-Production-Projekt. Die Feature-Freigabe oder der Web-Deploy
ersetzen diese Freigabe nicht.

## 1. Offline-Prüfung

Auf dem exakt zu veröffentlichenden Commit:

```bash
npm run db:admin-crm-access:check
```

Erwartung: `ADMIN_CRM_ACCESS_OFFLINE_CHECK=PASS` und der im Repository
festgeschriebene SHA-256. Bei Abweichung stoppen.

## 2. Read-only Preflight

Im eindeutig geprüften Supabase-Production-Projekt im SQL Editor ausführen:

```sql
select
  to_regprocedure('public.admin_crm_read_allowed(uuid)') as read_boundary,
  to_regprocedure('public.current_admin_crm_access_state()') as access_state_rpc,
  to_regprocedure('public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz)') as access_rpc;
```

Vor dem ersten Rollout müssen alle drei Werte `null` sein. Ein partieller Zustand
wird nicht überschrieben, sondern separat untersucht.

## 3. Apply

Erst nach der separaten ausdrücklichen Production-Freigabe den unveränderten
Inhalt von `supabase/migrations/20260915221500_admin_crm_access.sql` im selben
geprüften SQL Editor genau einmal ausführen. Die Datei besitzt eine eigene
Transaktion. Keine weiteren Migrationen und kein `supabase db push` ausführen.

## 4. Unabhängiger read-only Postflight

```sql
select
  to_regprocedure('public.admin_crm_read_allowed(uuid)') is not null as read_boundary_present,
  to_regprocedure('public.current_admin_crm_access_state()') is not null as access_state_rpc_present,
  to_regprocedure('public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz)') is not null as access_rpc_present,
  not has_function_privilege('anon', 'public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz)', 'EXECUTE') as anon_denied,
  not has_function_privilege('authenticated', 'public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz)', 'EXECUTE') as authenticated_denied,
  has_function_privilege('service_role', 'public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz)', 'EXECUTE') as service_role_allowed;

select count(*) > 0 as restrictive_boundaries_present
from pg_policies
where schemaname = 'public'
  and policyname = 'admin_crm_entitlement_boundary'
  and permissive = 'RESTRICTIVE'
  and roles = array['authenticated']::name[];

select exists (
  select 1 from pg_policies
   where schemaname = 'public'
     and tablename = 'workspaces'
     and policyname = 'admin_crm_entitlement_boundary'
     and permissive = 'RESTRICTIVE'
     and roles = array['authenticated']::name[]
) as workspace_boundary_present;

select
  case
    when to_regprocedure('public.creator_workspace_access_allowed(uuid)') is null then true
    else has_function_privilege('authenticated', 'public.creator_workspace_access_allowed(uuid)', 'EXECUTE')
  end as creator_access_gate_callable;

```

Alle Werte müssen `true` sein. Wenn die Creator Foundation vorhanden ist, muss ihre eigene Regression zusätzlich aktive permanente und befristete Zugänge erlauben, abgelaufene und gesperrte Zugänge ablehnen und einen normalen Nicht-Admin-CRM-Workspace unverändert erlauben; das gilt in beiden Installationsreihenfolgen. Danach zuerst mit einem synthetischen,
bestätigten Nichtkunden testen: dauerhaft freigeben, auf ein zukünftiges Datum
befristen, sperren und nach jeder Stufe Anmeldung sowie direkten
authentifizierten Supabase-Read prüfen. Keine echte Zahlung auslösen.

## 4a. Tatsächliche Sequenzabweichung vom 19. September 2026

Der erste reale dauerhafte Admin-CRM-Grant wurde nach grünem Production-Postflight,
aber **vor** der hier geforderten synthetischen Lifecycle-Abnahme durchgeführt.
Der reale Workspace ist read-only gegengeprüft: 0 EUR, `admin_crm_access=true`,
manual/no-payment und ohne Stripe-Bindung. Er wird nicht gelöscht, zurückgesetzt oder
erneut gegrantet.

Bis die fehlende synthetische Abnahme permanent -> zukünftige Befristung -> Sperre
-> Login + direkter authentifizierter Read vollständig protokolliert ist, gilt
fail-closed: **keine weiteren realen Admin-CRM-Grants**. Der bereits gewährte Account
darf nach dem separaten FM-CR-043 Routing-Hotfix nur denselben bestehenden Zugang
erneut einloggen und read-only funktional prüfen.

Gezielte Suche am 30. Dezember 2026: In den Projektunterlagen gibt es keinen Nachweis
dieser Abnahme, und das Production-Audit enthält read-only gelesen genau einen
Eintrag, den dauerhaften Grant vom 19. September 2026. Die Abnahme bleibt für
Production offen und steht in `FINAL_GO_LIVE_SMOKE_TEST.md`.

## 4b. Eigene Fassung für Staging

Die Originaldatei legt ihre Policy auf jede öffentliche Tabelle mit `workspace_id`
und RLS. Auf Staging würde sie damit Prüfungen brechen, die für spätere Creator-,
Social-, Stripe- und WhatsApp-Tabellen einen exakten Policy-Stand verlangen, und
ChatAdmin-Tabellen verändern. Für Staging gilt deshalb ausschließlich
`supabase/controlled/20261230220000_admin_crm_access_staging.sql`
(SHA-256 `fba9aa3839978df2e25ca3a0370a0694712c208613c6b9583a335d32efcc8006`):

- dieselben drei Funktionen und Rechte wie im Original, durch einen Test gebunden;
- die Policy nur auf `workspaces` und 19 im Browser lesbaren CRM-Tabellen;
- `FOR SELECT` auf den neun Tabellen ohne Browser-Schreibrechte, damit der
  Meta-Content-Postflight gültig bleibt;
- Abbruch bei vorhandener oder teilweiser Installation, also auch auf Production.

Rückweg: `20261230220000_admin_crm_access_staging_rollback.sql`. Er bricht ab,
solange ein Workspace eine solche Freigabe trägt. Nachweis:
`tests/admin-crm-staging-pg17.cases.mjs`. Kein Deploy wendet diese Dateien an.

### Stand Staging, 30. Dezember 2026

Einmal angewendet nach Merge von PR #1669 (Ledger `20261230215526`), davor
`20261228220000_account_workspace_provisioning.sql` (Ledger `20261230214402`).
Vor dem Apply gab es keine Abweichung an den betroffenen Tabellen. Danach: drei
Funktionen mit denselben Rümpfen wie Production, 11 `ALL`- und 9 `SELECT`-Policies,
keine auf ChatAdmin-Tabellen.

In einer vollständig zurückgerollten Transaktion mit synthetischem Konto geprüft:

| Schritt | Eigener Workspace und Kontakt | `current_admin_crm_access_state()` |
| --- | --- | --- |
| dauerhaft | sichtbar | kein Eintrag |
| befristet, Zukunft | sichtbar | kein Eintrag |
| gesperrt | nicht sichtbar | `inactive` |

Fremde Kontakte waren in keinem Schritt sichtbar. Die vier vorhandenen
Workspace-Inhaber sahen weiterhin genau ihren eigenen Workspace und ihre eigenen
Kontakte. Die Leseprüfungen der Member-Datengrenze (Lauf 52850594920) und von
WhatsApp Cloud Inbound (Lauf 52850598269) bestanden danach auf `ba74d72a`.

Auf Staging nicht geprüft: echte Anmeldung im Browser, Schreiben und Löschen durch
das Konto sowie der Ablauf einer Befristung. Den Ablauf einer Befristung und das
abgewiesene Einfügen deckt nur der PostgreSQL-17-Test ab. Dieser Stand ersetzt die
Abnahme aus Abschnitt 4a für Production nicht.

## 5. Production-Nutzerfreigabe

Erst nach grünem Postflight **und** der dokumentierten synthetischen Lifecycle-Abnahme darf der Platform-Admin für weitere reale Nutzer unter
`/admin/billing?tab=customers` den bereits bestätigten Nutzer dauerhaft
kostenlos freigeben. Eine spätere Befristung oder Sperre erfolgt ausschließlich
in derselben Kundenübersicht; generische Workspace-Billing-Aktionen bleiben
gesperrt. Workspace und CRM-Daten werden nicht gelöscht.

# Production: Datenbank-Ergänzung für den Instagram-Empfang

Datei: `supabase/controlled/20270101120000_production_instagram_receive.sql`
Rückweg: `supabase/controlled/20270101120000_production_instagram_receive_rollback.sql`
Ziel: nur Production `drqkpdvtbbrrdwmtrodz`. Einspielen und Rückweg brauchen die
Zustimmung des Owners. Stand: nicht eingespielt.

## Was sie macht

- zwei Spalten `messenger_sync_continuation_*` an `social_connections`
- Dublettenschutz für externe Nachrichten- und Kommentar-IDs
- ein externes Konto kann nur einmal aktiv verbunden sein
- `(id, workspace_id)` eindeutig an `social_connections` und `conversations`
  (nur Voraussetzung für das spätere Sendeprotokoll)

Keine Tabelle, Funktion, Policy oder Datenänderung. Nicht enthalten: Nachholdienst,
Antworten, WhatsApp, Threads, Verkaufsstatus.

## Voraussetzungen beim Einschalten

- `FANMIND_META_CATCHUP_QUEUE_ENABLED` bleibt aus. Mit `true` und ohne
  Warteschlangentabelle antwortet der Webhook bei jeder DM mit 500.
- `FANMIND_META_REPLY_ENABLED` bleibt aus. `20261231130000_meta_reply_send_requests.sql`
  ist für den reinen Empfang verzichtbar und lässt sich danach unverändert einspielen.
- Ohne Nachholdienst holt nichts automatisch nach, was Meta nicht mehr zustellt.
  Dafür gibt es den Abrufknopf auf der Kanalseite.

## Sicherungsvertrag

1. **Sicherung:** frisches Datenbank-Backup nach `BACKUP_RUNBOOK.md`, danach der
   Job `verify_backup` mit Ergebnis `passed` (`BACKUP_VERIFICATION_JOB.md`).
   Zeitpunkt und Lauf-ID notieren. Der Job prüft nur Prüfsumme und Größe, er ist
   keine Wiederherstellungsprobe. Ohne `passed` nicht einspielen.
2. **Vorher zählen:** die Abfrage unten ausführen und das Ergebnis aufbewahren.
3. **Einspielen**, in einer Sitzung als `postgres`:
   `set fanmind.target_project_ref = 'drqkpdvtbbrrdwmtrodz';`, dann die Datei.
   Jede fehlgeschlagene Prüfung bricht ohne Änderung ab.
4. **Nachher zählen:** dieselbe Abfrage.
5. **Nächste Sicherung** abwarten und prüfen, dass sie wieder gelingt.

### Abfrage (nur lesend)

```sql
set default_transaction_read_only = on;
select 'rows' as check, format('connections=%s contacts=%s conversations=%s messages=%s',
  (select count(*) from public.social_connections), (select count(*) from public.contacts),
  (select count(*) from public.conversations), (select count(*) from public.conversation_messages)) as value
union all select 'ids_md5', md5(
  coalesce((select string_agg(id::text, ',' order by id) from public.social_connections), '') || '|' ||
  coalesce((select string_agg(id::text, ',' order by id) from public.contacts), '') || '|' ||
  coalesce((select string_agg(id::text, ',' order by id) from public.conversations), '') || '|' ||
  coalesce((select string_agg(id::text || md5(content), ',' order by id) from public.conversation_messages), ''))
union all select 'new_columns', count(*)::text from information_schema.columns
  where table_schema = 'public' and table_name = 'social_connections'
    and column_name in ('messenger_sync_continuation_after', 'messenger_sync_continuation_started_at')
union all select 'new_indexes', count(*)::text from pg_indexes where schemaname = 'public' and indexname in (
  'social_connections_active_external_account_unique_idx', 'social_connections_id_workspace_unique_idx',
  'conversations_id_workspace_unique_idx', 'conversation_messages_meta_external_message_unique_idx',
  'conversation_messages_meta_external_comment_unique_idx')
union all select 'cursor_check', count(*)::text from pg_constraint
  where conname = 'social_connections_messenger_sync_continuation_check'
union all select 'queue_table', coalesce(to_regclass('public.meta_conversation_catchup_jobs')::text, 'absent')
union all select 'delete_function', coalesce(to_regprocedure('public.delete_contact_with_meta_catchup(uuid,uuid)')::text, 'absent')
union all select 'client_policies', coalesce(string_agg(polname || ':' || polcmd::text, ',' order by polname), 'none')
  from pg_policy where polrelid = 'public.social_connections'::regclass
union all select 'client_rights', format('token_select=%s insert=%s update=%s',
  has_column_privilege('authenticated', 'public.social_connections', 'page_access_token_encrypted', 'SELECT'),
  has_any_column_privilege('authenticated', 'public.social_connections', 'INSERT'),
  has_any_column_privilege('authenticated', 'public.social_connections', 'UPDATE'));
```

### Erwartete Prüfwerte

| Prüfung | vorher | nachher |
| --- | --- | --- |
| `rows` | notieren (zuletzt beobachtet: 3 Kontakte, 0 Verbindungen) | unverändert |
| `ids_md5` | notieren | unverändert |
| `new_columns` | 0 | 2 |
| `new_indexes` | 0 | 5 |
| `cursor_check` | 0 | 1 |
| `queue_table`, `delete_function` | `absent` | unverändert |
| `client_rights` | `token_select=f insert=f update=f` | unverändert |
| `client_policies` | notieren | unverändert |

`rows` und `ids_md5` können sich nur durch gleichzeitige Nutzung ändern; dann die
Abweichung erklären, bevor Instagram eingeschaltet wird. Steht bei `client_rights`
vorher irgendwo `t`, kann die Vorprüfung mit `instagram_receive_client_can_...`
abbrechen. Dann nicht nachhelfen, sondern die Rechte gesondert entscheiden.

### Rückweg

1. Instagram ausschalten (`disable-instagram`).
2. Wurde später das Sendeprotokoll eingespielt: zuerst
   `20261231130000_meta_reply_send_requests_rollback.sql`.
3. In einer Sitzung: `set fanmind.target_project_ref = 'drqkpdvtbbrrdwmtrodz';`,
   dann die Rückweg-Datei.
4. Abfrage ausführen: `new_columns` 0, `new_indexes` 0, `cursor_check` 0, `rows`
   und `ids_md5` unverändert gegenüber unmittelbar vorher.

Der Rückweg entfernt nur, was die Datei selbst angelegt hat. Daten bleiben; nur
die Blätterposition eines laufenden Abrufs geht verloren. Eine Wiederherstellung
aus der Sicherung ist dafür nicht nötig und bleibt eine eigene Entscheidung.

## Test

Wegwerf-PostgreSQL 17, nie gegen eine echte Datenbank:

```bash
FANMIND_CREATOR_PG17_REQUIRED=true FANMIND_CREATOR_PG17_CONTAINER_ID=<Container-ID> \
  node --test tests/production-instagram-schema-pg17.cases.mjs
```

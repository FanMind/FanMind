# Production: Datenbank-Ergänzung für WhatsApp und das Antwort-Protokoll

Ziel: nur Production `drqkpdvtbbrrdwmtrodz`. Einspielen und Rückweg brauchen die
Zustimmung des Owners; eine Zustimmung deckt beide Schritte ab. Stand: nicht
eingespielt. Nichts davon schaltet eine Funktion ein.

| Schritt | Datei in `supabase/controlled/` | Rückweg |
| --- | --- | --- |
| 1 | `20261231130000_meta_reply_send_requests.sql` | `20261231130000_meta_reply_send_requests_rollback.sql` |
| 2 | `20270102120000_production_whatsapp.sql` | `20270102120000_production_whatsapp_rollback.sql` |

## Was neu dazukommt

Schritt 1: die leere Tabelle `meta_reply_send_requests` (Sendeprotokoll für
Antworten über Facebook und Instagram, ohne Nachrichtentext).

Schritt 2, in einer einzigen Transaktion (ganz oder gar nicht):

- Prüf-Funktion `workspace_processing_allowed_contract`
- WhatsApp-Empfang: Tabelle `whatsapp_cloud_webhook_receipts`, drei Spalten an
  `conversation_messages`, fünf Funktionen, ein Auslöser, zwei Richtlinien
- Sendeprotokoll `whatsapp_cloud_send_requests`
- Spalte `contacts.whatsapp_phone` und die Funktion, die neue Verläufe zuordnet

Keine Datenänderung. Der Dublettenschutz und die Regeln für Facebook und
Instagram bleiben unverändert. Die volle Mitglieder-Datengrenze
(`20260816120000`) ist nicht enthalten.

## Herkunft

Schritt 2 ist aus den geprüften Entwürfen P2, P3, W4 und W5 zusammengesetzt.
Empfang und Kontaktnummer entsprechen wörtlich `20260817230000` (ohne dessen
Bedingung "Mitglieder-Grenze vorhanden") und `20261231170000`. Neu sind nur
Abbruchprüfungen, eine Schlussprüfung und eine Markierung am Index.

Schritt 1 ist die unveränderte Datei, die auch die Testseite verwendet. Sie
bricht ohne ihre Voraussetzungen und beim zweiten Lauf ab, hat aber keine eigene
Zielprüfung. Eine zweite Fassung nur dafür wäre eine Kopie, die abweichen kann;
das Ziel wird darum wie unten sichtbar gegengeprüft.

## Vor dem ersten Schritt (Pflicht)

1. **Sicherungsdienst:** Der Dienst auf dem Server muss einen Vertrag verwenden,
   der die WhatsApp-Funktionen kennt. Sonst schlägt **jede** Sicherung nach
   Schritt 2 fehl. Auf dem Server, nur lesend:
   `sudo grep -c link_whatsapp_cloud_contact_thread /usr/local/lib/fanmind-ops/database-authorization-contract.mjs`
   Ergebnis 0 oder Datei fehlt: **stoppen** und zuerst den Dienst aktualisieren
   (eigener Schritt). Danach eine Sicherung mit `verify_backup` = `passed`.
2. **Projekt sichtbar gegenprüfen:** vor jeder Abfrage und jedem Lauf in der
   Adresszeile und im Projektnamen `drqkpdvtbbrrdwmtrodz` lesen. Die Einstellung
   `fanmind.target_project_ref` ist nur eine Erklärung und prüft das nicht.
3. **Sicherung** nach `BACKUP_RUNBOOK.md`, höchstens 60 Minuten alt, mit
   `verify_backup` = `passed`. Zeitpunkt und Lauf-ID notieren.
4. **Schalter aus:** WhatsApp und Antworten per Klick bleiben ausgeschaltet.

## Einspielen

1. **Vorher zählen:** die Abfrage unten in einer eigenen Sitzung ausführen und
   aufbewahren. Weicht ein Wert von der Spalte "vorher" ab: stoppen.
2. **Schritt 1:** neue Sitzung als `postgres`, ganze Datei.
3. **Schritt 2:** neue Sitzung als `postgres`:
   `set fanmind.target_project_ref = 'drqkpdvtbbrrdwmtrodz';`, dann die ganze
   Datei, Zeilenenden unverändert (LF). Während des Laufs sind Kontakte und
   Nachrichten kurz gesperrt. Bekommt er eine Sperre nicht in 5 Sekunden, bricht
   er ohne Änderung ab und kann wiederholt werden.
4. **Nachher zählen:** dieselbe Abfrage in eigener Sitzung.
5. **Sicherung auslösen** und prüfen, dass sie gelingt.

Jede fehlgeschlagene Prüfung bricht ohne Änderung ab. Bei einer Abweichung
anhalten, WhatsApp aus lassen und den Rückweg nur mit Zustimmung ausführen.

Abbrüche von Schritt 2, die eine Entscheidung brauchen (nichts selbst
reparieren): `whatsapp_foreign_team_member` (ein Mitglied, das nicht Inhaber
ist), `whatsapp_client_can_write_billing_override`,
`whatsapp_member_write_policy`, `whatsapp_client_can_read_token`.

### Abfrage (nur lesend)

```sql
set default_transaction_read_only = on;
select 'rows' as check, format('connections=%s contacts=%s conversations=%s messages=%s',
  (select count(*) from public.social_connections), (select count(*) from public.contacts),
  (select count(*) from public.conversations), (select count(*) from public.conversation_messages)) as value
union all select 'ids_md5', md5(
  coalesce((select string_agg(concat_ws(':', id, workspace_id, status), ',' order by id)
    from public.social_connections), '') || '|' ||
  coalesce((select string_agg(id::text, ',' order by id) from public.contacts), '') || '|' ||
  coalesce((select string_agg(id::text, ',' order by id) from public.conversations), '') || '|' ||
  coalesce((select string_agg(id::text || md5(content), ',' order by id) from public.conversation_messages), ''))
union all select 'reply_log', coalesce(to_regclass('public.meta_reply_send_requests')::text, 'absent')
union all select 'whatsapp_tables', count(*)::text from pg_class
  where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'whatsapp%'
union all select 'whatsapp_functions', count(*)::text from pg_proc
  where pronamespace = 'public'::regnamespace and proname like '%whatsapp_cloud%'
union all select 'check_function', count(*)::text from pg_proc
  where pronamespace = 'public'::regnamespace and proname = 'workspace_processing_allowed_contract'
union all select 'whatsapp_columns', count(*)::text from information_schema.columns
  where table_schema = 'public' and table_name in ('contacts', 'conversation_messages')
    and column_name like 'whatsapp%'
union all select 'instagram_indexes', count(*)::text from pg_indexes where schemaname = 'public' and indexname in (
  'social_connections_active_external_account_unique_idx', 'social_connections_id_workspace_unique_idx',
  'conversations_id_workspace_unique_idx', 'conversation_messages_meta_external_message_unique_idx',
  'conversation_messages_meta_external_comment_unique_idx')
union all select 'security_definer', count(*)::text from pg_proc
  where pronamespace = 'public'::regnamespace and prosecdef
union all select 'foreign_team_members', count(*)::text from public.workspace_members m
  join public.workspaces w on w.id = m.workspace_id where m.user_id is distinct from w.owner_user_id
union all select 'member_write_policies', count(*)::text from pg_policies
  where schemaname = 'public' and tablename = 'workspace_members' and permissive = 'PERMISSIVE'
    and cmd <> 'SELECT' and policyname <> 'workspace_members_insert_workspace_owner'
union all select 'billing_override_client_write', count(*)::text
  from unnest(array['anon', 'authenticated']) r, unnest(array['INSERT', 'UPDATE']) a
  where has_column_privilege(r, 'public.workspaces', 'billing_manual_override', a)
union all select 'token_readable ' || r, has_column_privilege(r, 'public.social_connections',
    'page_access_token_encrypted', 'SELECT')::text from unnest(array['anon', 'authenticated']) r
union all select 'new_objects_client_access', (
  (select count(*) from pg_class c, unnest(array['anon', 'authenticated']) r
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and (c.relname like 'whatsapp%' or c.relname = 'meta_reply_send_requests')
      and has_table_privilege(r, c.oid, 'SELECT,INSERT,UPDATE,DELETE')) +
  (select count(*) from pg_proc p, unnest(array['anon', 'authenticated']) r
    where p.pronamespace = 'public'::regnamespace and p.proname like '%whatsapp_cloud%'
      and has_function_privilege(r, p.oid, 'EXECUTE')))::text;
```

### Erwartete Prüfwerte

| Prüfung | vorher | nachher |
| --- | --- | --- |
| `rows` | notieren (02.01.2027: `connections=0 contacts=3 conversations=0 messages=0`) | wie vorher |
| `ids_md5` | notieren | wie vorher |
| `reply_log` | `absent` | `meta_reply_send_requests` |
| `whatsapp_tables` | 0 | 2 |
| `whatsapp_functions` | 0 | 6 |
| `check_function` | 0 | 1 |
| `whatsapp_columns` | 0 | 4 |
| `instagram_indexes` | 5 | 5 |
| `security_definer` | notieren (zuletzt gelesen: 39) | vorher + 6 |
| `foreign_team_members` | 0 | 0 |
| `member_write_policies` | 0 | 0 |
| `billing_override_client_write` | 0 | 0 |
| `token_readable anon`, `token_readable authenticated` | `false` | `false` |
| `new_objects_client_access` | 0 | 0 |

Die Zeilen `foreign_team_members`, `member_write_policies` und
`billing_override_client_write` wurden in Production noch nicht gelesen. Steht
dort etwas anderes als 0, nicht einspielen.

## Rückwege

Rückwärts zur Reihenfolge des Einspielens. Vorher WhatsApp in FanMind trennen,
den Token bei Meta widerrufen und die Schalter ausschalten.

1. **WhatsApp:** `set fanmind.target_project_ref = 'drqkpdvtbbrrdwmtrodz';`, dann
   `20270102120000_production_whatsapp_rollback.sql`. Bricht ab, solange eine
   WhatsApp-Verbindung aktiv ist.
2. **Antwort-Protokoll:** `FANMIND_META_REPLY_ENABLED=false`, dann
   `20261231130000_meta_reply_send_requests_rollback.sql`.
3. **Nur wenn auch der Instagram-Empfang zurück soll:**
   `20270101120000_production_instagram_receive_rollback.sql`.

**Abhängigkeit:** WhatsApp und das Antwort-Protokoll nutzen den Index
`social_connections_id_workspace_unique_idx` aus `20270101120000`. Dessen
Rückweg bricht deshalb ohne Änderung ab, solange das Antwort-Protokoll
(`instagram_receive_rollback_reply_log_first`) oder WhatsApp
(`cannot drop index ... because other objects depend on it`) noch da ist. Wer
nur Instagram abschalten will, nutzt den Schalter und keinen Datenbank-Rückweg.

Der WhatsApp-Rückweg entfernt Empfangsquittungen, Sendeprotokoll,
Telefonnummern und die WhatsApp-Kennfelder. Texte und Kontakte bleiben. Sind
danach WhatsApp-Nachrichten im Verlauf, bricht ein erneutes Einspielen bewusst ab
(`whatsapp_cloud_existing_message_requires_identity_review`).

## Bekannte Grenzen

- Eine WhatsApp-Verbindung mit gespeicherten Nachrichten lässt sich nicht
  löschen, nur trennen. Das Löschen des Kontos und einzelner Kontakte geht.
- `contacts.whatsapp_phone` kann der Inhaber wie andere Kontaktfelder lesen und
  ändern.
- Zusammenführen: Hat ein dritter, aktiver Kontakt bereits dieselbe Nummer, wie
  sie aus der WhatsApp-Kennung der Quelle abgeleitet wird, bricht das
  Zusammenführen ohne Änderung mit einem Datenbankfehler ab.
- Production behält je Gespräch nur die neuesten 50 Nachrichten (bestehender
  Auslöser). Das gilt dann auch für WhatsApp. Kommt eine Nachricht verspätet an
  und ist älter als diese 50, wird sie nicht gespeichert und der Empfang meldet
  einen Fehler (`whatsapp_cloud_receipt_message_workspace_fk`); Meta stellt sie
  dann erneut zu, bis das aufhört.

## Test

Wegwerf-PostgreSQL 17, nie gegen eine echte Datenbank:

```bash
FANMIND_CREATOR_PG17_REQUIRED=true FANMIND_CREATOR_PG17_CONTAINER_ID=<Container-ID> \
  node --test tests/production-whatsapp-schema-pg17.cases.mjs
```

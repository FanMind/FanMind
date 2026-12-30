-- Rollback of 20261230140000_contact_reference_workspace_binding.sql.
-- Restores the previous single-column cascade keys and removes only the two
-- unique indexes that the migration may have added itself (unless in use). No data
-- changes.
-- Safe to run again. Afterwards cross-Workspace references are possible again.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $rollback$
declare
  target record;
  receipts boolean := to_regclass('public.website_chat_message_receipts') is not null;
begin
  lock table public.contacts, public.conversations, public.conversation_messages,
    public.memories, public.followups in access exclusive mode;
  if receipts then
    lock table public.website_chat_message_receipts in access exclusive mode;
  end if;

  for target in
    select * from (values
      ('conversations', 'contact_id', 'contacts'),
      ('conversation_messages', 'contact_id', 'contacts'),
      ('conversation_messages', 'conversation_id', 'conversations'),
      ('memories', 'contact_id', 'contacts'),
      ('followups', 'contact_id', 'contacts'),
      ('website_chat_message_receipts', 'conversation_id', 'conversations')
    ) v(child, key_column, parent)
  loop
    continue when target.child = 'website_chat_message_receipts' and not receipts;
    execute format(
      'alter table public.%I drop constraint if exists %I, add constraint %I foreign key (%I) references public.%I (id) on delete cascade',
      target.child,
      target.child || '_' || target.key_column || '_fkey',
      target.child || '_' || target.key_column || '_fkey',
      target.key_column, target.parent);
  end loop;
end
$rollback$;

-- A key that a later script bound its own foreign key to (for example the
-- Creator foundation, applied after the migration) stays: an extra unique index
-- is harmless, dropping it would abort the whole rollback.
do $indexes$
declare
  index_name text;
begin
  foreach index_name in array array['contacts_contact_ref_binding_unique_idx','conversations_contact_ref_binding_unique_idx'] loop
    continue when to_regclass('public.' || index_name) is null;
    if exists (select 1 from pg_constraint k
                where k.contype = 'f' and k.conindid = to_regclass('public.' || index_name)) then
      raise notice 'contact_reference_binding_index_kept: %', index_name;
    else
      execute format('drop index public.%I', index_name);
    end if;
  end loop;
end
$indexes$;

notify pgrst, 'reload schema';
commit;

-- Rollback of 20261230130000_chat_characters_folder_rule_lowercase.sql:
-- restores the case-insensitive folder rule of 20260920231000.
begin;

do $contract$
begin
  if (
    select count(*) from pg_catalog.pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname in (
        'chat_admin_character_images_owner_select',
        'chat_admin_character_images_owner_insert',
        'chat_admin_character_images_owner_update',
        'chat_admin_character_images_owner_delete'
      )
  ) <> 4 then
    raise exception 'chat_characters_folder_rule_base_policies_missing';
  end if;
 end $contract$;

alter policy chat_admin_character_images_owner_select
on storage.objects
using (
  bucket_id = 'chat-characters'
  and array_length(storage.foldername(name), 1) = 2
  and public.is_current_chat_admin_workspace(
    case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then (storage.foldername(name))[1]::uuid
      else null
    end
  )
  and exists (
    select 1
    from public.chat_characters c
    where c.workspace_id = case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then (storage.foldername(name))[1]::uuid
      else null
    end
      and c.id = case
        when (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
          then (storage.foldername(name))[2]::uuid
        else null
      end
  )
);

alter policy chat_admin_character_images_owner_insert
on storage.objects
with check (
  bucket_id = 'chat-characters'
  and array_length(storage.foldername(name), 1) = 2
  and public.is_current_chat_admin_workspace(
    case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then (storage.foldername(name))[1]::uuid
      else null
    end
  )
  and exists (
    select 1
    from public.chat_characters c
    where c.workspace_id = case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then (storage.foldername(name))[1]::uuid
      else null
    end
      and c.id = case
        when (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
          then (storage.foldername(name))[2]::uuid
        else null
      end
  )
);

alter policy chat_admin_character_images_owner_update
on storage.objects
using (
  bucket_id = 'chat-characters'
  and array_length(storage.foldername(name), 1) = 2
  and public.is_current_chat_admin_workspace(
    case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then (storage.foldername(name))[1]::uuid
      else null
    end
  )
  and exists (
    select 1
    from public.chat_characters c
    where c.workspace_id = case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then (storage.foldername(name))[1]::uuid
      else null
    end
      and c.id = case
        when (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
          then (storage.foldername(name))[2]::uuid
        else null
      end
  )
)
with check (
  bucket_id = 'chat-characters'
  and array_length(storage.foldername(name), 1) = 2
  and public.is_current_chat_admin_workspace(
    case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then (storage.foldername(name))[1]::uuid
      else null
    end
  )
  and exists (
    select 1
    from public.chat_characters c
    where c.workspace_id = case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then (storage.foldername(name))[1]::uuid
      else null
    end
      and c.id = case
        when (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
          then (storage.foldername(name))[2]::uuid
        else null
      end
  )
);

alter policy chat_admin_character_images_owner_delete
on storage.objects
using (
  bucket_id = 'chat-characters'
  and array_length(storage.foldername(name), 1) = 2
  and public.is_current_chat_admin_workspace(
    case
      when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then (storage.foldername(name))[1]::uuid
      else null
    end
  )
);

commit;

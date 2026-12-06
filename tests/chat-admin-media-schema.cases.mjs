import {proveMonthlySqlNative} from './monthly-release-sql-native.cases.mjs';
import assert from 'node:assert/strict';
import {loadMediaSchemaProfile,mediaSchemaStateSql,mediaSchemaProfileSql} from '../scripts/operations/chat-admin-media-schema-profile.mjs';

// Executed on the source-recreated isolated PG17 DB, never on a target project.
export async function runMediaSchemaNativeCases(sql,profile){
 const bundle=loadMediaSchemaProfile(profile);
 assert.equal((await sql(mediaSchemaStateSql(bundle))).trim(),profile);
 await sql(mediaSchemaProfileSql(bundle));
 if(profile==='extended')await proveMonthlySqlNative(sql,'media_catalogue');
 const wrong=profile==='initial'?'extended':'initial';
 await assert.rejects(()=>sql(mediaSchemaProfileSql({...bundle,profile:wrong})),/division by zero/);
 const drifts=[
  "create table public.chat_character_media_unreviewed(id integer);",
  'alter table public.chat_character_media disable row level security;',
  'alter table public.chat_character_media disable trigger all;',
  'alter table public.chat_character_media force row level security;',
  'grant select on public.chat_character_media to anon;',
  'alter policy chat_media_read on public.chat_character_media using(true);',
  'create policy media_extra on public.chat_character_media for select to authenticated using(true);',
  'create policy media_storage_extra on storage.objects for select to anon using(true);',
  'alter table public.chat_character_media disable trigger chat_media_revision;',
  "update storage.buckets set public=true where id='chat-character-media';",
  "update storage.buckets set file_size_limit=42 where id='chat-character-media';",
  "update storage.buckets set allowed_mime_types=array['image/webp','video/mp4','video/webm'] where id='chat-character-media';",
 ];
 if(profile==='extended')drifts.push(
  'alter table public.chat_character_media drop constraint chat_media_folder_scope;',
  'alter table public.chat_character_media drop column original_filename;',
  'alter table public.chat_character_media drop column uploaded_at;',
  'revoke execute on function public.chat_admin_media_writes_allowed(uuid) from service_role;',
  'alter table public.chat_character_media_folders disable row level security;',
  'grant update on public.chat_character_media_folders to authenticated;',
  'revoke update(name) on public.chat_character_media_folders from authenticated;',
  'drop index public.chat_media_folder_sibling_name;',
  'alter policy chat_media_folder_update on public.chat_character_media_folders with check(true);',
  'alter function public.chat_admin_media_object_path(uuid,uuid,uuid,text) security definer;',
  'grant execute on function public.chat_admin_media_catalogue_write(uuid,uuid,integer,text,jsonb,jsonb) to service_role;',
  'alter table public.chat_character_media_folders disable trigger chat_media_catalogue_folder_guard;',
 );
 for(const drift of drifts){
  // psql without --quiet also emits BEGIN/DDL/ROLLBACK command tags. Assert
  // exactly one schema-state row; never confuse a command tag with that row.
  const states=(await sql(`begin;${drift}${mediaSchemaStateSql(bundle)};rollback;`)).trim().split('\n').filter(row=>/^(?:initial|extended|block)$/u.test(row));
  assert.deepEqual(states,['block'],drift);
  const exact=mediaSchemaProfileSql(bundle).replace('BEGIN READ ONLY;','').replace(/ROLLBACK;$/,'');
  await assert.rejects(()=>sql(`begin;${drift}${exact}rollback;`),/division by zero/,drift);
 }
}

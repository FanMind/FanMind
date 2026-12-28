import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CATALOGUE_MEDIA_SHA256, loadMediaSchemaProfile, mediaSchemaProfileSql, mediaSchemaStateSql } from "../scripts/operations/chat-admin-media-schema-profile.mjs";
import { mediaRuntimePreflightSql } from "../scripts/operations/staging-support-media-preflight.mjs";
import { isChatAdminStorageObjectAbsent } from "../src/lib/chatAdminStorageAbsence.mjs";
import "./chat-admin-media-host-readiness.cases.mjs";
import "./chat-admin-media-storage-control.cases.mjs";
import "./chat-admin-media-prices-control.cases.mjs";

test('media schema profiles are explicit, pinned and retain the original reference',()=>{
 const initial=loadMediaSchemaProfile(),extended=loadMediaSchemaProfile('extended');
 assert.deepEqual(initial.reference,JSON.parse(readFileSync('docs/operations/chat-admin-media-runtime-reference.json')));
 assert.equal(extended.extended.sourceSha256,CATALOGUE_MEDIA_SHA256);
 assert.deepEqual(extended.reference.catalogue.tables.map(t=>t.name),['chat_character_media','chat_character_media_folders','chat_character_media_policies']);
 assert.equal(extended.reference.catalogue.functions.length,7);
 assert.throws(()=>loadMediaSchemaProfile('auto'),/profile_invalid/);
 assert.throws(()=>mediaSchemaProfileSql({...extended,profile:"extended' OR true"}),/profile_invalid/);
 assert.match(mediaSchemaStateSql(extended),/ELSE 'block'/);
 const sql=mediaSchemaProfileSql(extended);
 assert.match(sql,/BEGIN READ ONLY/);assert.match(sql,/ROLLBACK/);
 const guards=mediaRuntimePreflightSql(extended.initialSource,'a'.repeat(40),'11111111-1111-4111-8111-111111111111','a'.repeat(40),extended);
 assert.match(guards,/file_size_limit=26214400/);assert.match(guards,/chat_media_folder_update/);
 assert.equal((guards.match(/md5\(p.prosrc\)/g)||[]).length,7);
});

test("absence cannot be inferred from empty, malformed, oversized, non-JSON or failed streams",async()=>{
 for(const response of [new Response(null,{status:404}),new Response("not-json",{status:400,headers:{"content-type":"application/json"}}),new Response("{}",{status:400}),new Response("x".repeat(1025),{status:400,headers:{"content-type":"application/json"}}),new Response("{}",{status:400,headers:{"content-type":"application/json","content-length":"1025"}}),new Response(null,{status:204})])assert.equal(await isChatAdminStorageObjectAbsent(response),false);
 for(const body of ['{"code":"AccessDenied","code":"NoSuchKey","message":"Object not found","statusCode":"404","error":"not_found"}','{"co\\u0064e":"NoSuchKey","message":"Object not found"}'])assert.equal(await isChatAdminStorageObjectAbsent(new Response(body,{status:404,headers:{"content-type":"application/json"}})),false);
 const broken=new Response(new ReadableStream({pull(controller){controller.error(Error("stream_failed"));}}),{status:400,headers:{"content-type":"application/json"}});
 await assert.rejects(isChatAdminStorageObjectAbsent(broken),/stream_failed/u);
});

test("strict legacy storage absence accepts only the documented exact error class", async () => {
  const valid={statusCode:"404",error:"not_found",message:"Object not found",code:"NoSuchKey"};
  assert.equal(await isChatAdminStorageObjectAbsent(Response.json(valid,{status:400})),true);
  assert.equal(await isChatAdminStorageObjectAbsent(Response.json({code:"NoSuchKey",message:"Object not found"},{status:404})),true);
  for(const body of [null,[],{}, {...valid,code:"NoSuchBucket"},{...valid,code:"AccessDenied"},{...valid,message:"Permission denied"},{...valid,statusCode:"403"},{...valid,error:"unauthorized"},{...valid,resource:"foreign.webp"}]) assert.equal(await isChatAdminStorageObjectAbsent(Response.json(body,{status:400})),false);
  assert.equal(await isChatAdminStorageObjectAbsent(Response.json({code:"NoSuchKey",message:"Object not found"},{status:400})),false);
});

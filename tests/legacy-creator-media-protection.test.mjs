import assert from "node:assert/strict";
import test from "node:test";
import { isChatAdminStorageObjectAbsent } from "../src/lib/chatAdminStorageAbsence.mjs";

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

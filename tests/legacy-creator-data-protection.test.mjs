import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { deleteOwnedChatAdminMedia } from "../src/lib/chatAdminMediaDeletion.mjs";
const workspaceId="12345678-1111-4111-8111-111111111111",userId="12345678-2222-4222-8222-222222222222";
const w=workspaceId,c="12345678-3333-4333-8333-333333333333",id="12345678-4444-4444-8444-444444444444";

test('usage storage preserves a server-generated event ID and leaves generic callers on database defaults',async()=>{
 const storageCode=ts.transpileModule(readFileSync('src/lib/aiUsage.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exported={},bodies=[];
 const dependencies={
  '@/lib/supabase/config':{getSupabaseHeaders:()=>({}),getSupabaseRestUrl:()=> 'https://database.invalid/ai_usage_events'},
  '@/lib/aiUsageProviderMetrics.mjs':{normalizeOpenAiResponseUsage:()=>null},
 };
 runInNewContext(storageCode,{exports:exported,AbortSignal,process:{env:{SUPABASE_SERVICE_ROLE_KEY:'synthetic-no-network'}},require(name){assert.ok(Object.hasOwn(dependencies,name),name);return dependencies[name];},fetch:async(url,init)=>{assert.equal(url,'https://database.invalid/ai_usage_events');bodies.push(JSON.parse(init.body));return new Response(null,{status:201});}});
 const input={workspaceId,userId,feature:'reply_suggestions',model:'synthetic',inputChars:100,status:'ok'};
 const eventId='ce000000-1111-4111-8111-111111111111';
 await exported.recordAiUsageEvent({...input,eventId});assert.equal(bodies[0].id,eventId);
 assert.equal(bodies[0].estimated_cost_cents,0);assert.equal(bodies[0].currency,'USD');
 await exported.recordAiUsageEvent(input);assert.equal(Object.hasOwn(bodies[1],'id'),false);
 await exported.recordAiUsageEvent({...input,eventId:"'; private"});assert.equal(bodies.length,2);
});

test('usage storage notices a failure, tries once more without the contact and never throws',async()=>{
 const code=ts.transpileModule(readFileSync('src/lib/aiUsage.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const record=async(replies,env={SUPABASE_SERVICE_ROLE_KEY:'synthetic-no-network'},extra={})=>{
  const exported={},bodies=[],log=[];
  const dependencies={'@/lib/supabase/config':{getSupabaseHeaders:()=>({}),getSupabaseRestUrl:()=>'x'},'@/lib/aiUsageProviderMetrics.mjs':{normalizeOpenAiResponseUsage:()=>null}};
  runInNewContext(code,{exports:exported,AbortSignal,process:{env},console:{error:(...parts)=>log.push(parts.join(' '))},require:name=>dependencies[name],
   fetch:async(_,init)=>{bodies.push(JSON.parse(init.body));const [status,code]=[replies.shift()].flat();if(!status)throw Error('private detail');return new Response(code?JSON.stringify({code}):null,{status});}});
  await exported.recordAiUsageEvent({workspaceId,contactId:c,feature:'reply_suggestions',model:'synthetic',inputChars:100,status:'ok',...extra});
  return {contacts:bodies.map(body=>body.contact_id),log};
 };
 assert.deepEqual(await record([201]),{contacts:[c],log:[]});
 assert.deepEqual(await record([409,201]),{contacts:[c,null],log:[]});
 assert.deepEqual(await record([0,[409,'23505']],undefined,{eventId:id}),{contacts:[c,null],log:[]},'the first try was stored after all');
 assert.deepEqual(await record([[409,'23503'],201],undefined,{eventId:id}),{contacts:[c,null],log:[]},'a deleted contact is not a stored event');
 for(const reply of [[409,'23503'],409])assert.deepEqual(await record([500,reply],undefined,{eventId:id}),{contacts:[c,null],log:['AI usage event not stored status_409']});
 assert.deepEqual(await record([500,0]),{contacts:[c,null],log:['AI usage event not stored unreachable']});
 assert.deepEqual(await record([500,409]),{contacts:[c,null],log:['AI usage event not stored status_409']});
 assert.deepEqual(await record([],{}),{contacts:[],log:['AI usage event not stored service_role_missing']});
});

test("account deletion requires exact owned metadata, physical absence and fails closed before removing metadata",async()=>{
 const config={supabaseUrl:"https://database.invalid",serviceKey:"synthetic-placeholder"},path=`${w}/${c}/${id}.webp`;
 for(const absent of [true,false]){
  const calls=[];
  const fetchImpl=async(url,init={})=>{calls.push({url,method:init.method??"GET"});if(url.includes("&select="))return Response.json([{id,workspace_id:w,character_id:c}]);if(init.method==="DELETE"&&url.endsWith("/chat-character-media"))return Response.json([{name:path}]);if(url.includes("/authenticated/"))return Response.json(absent?{statusCode:"404",error:"not_found",message:"Object not found",code:"NoSuchKey"}:{},{status:absent?400:200});return new Response(null,{status:204});};
  if(absent){await deleteOwnedChatAdminMedia({fetchImpl,config,workspaceIds:[w]});assert.ok(calls.at(-1).url.includes("deleted=eq.true"));}
  else{await assert.rejects(deleteOwnedChatAdminMedia({fetchImpl,config,workspaceIds:[w]}),/media_deletion_absence_failed/u);assert.ok(!calls.some(call=>call.method==="DELETE"&&call.url.includes("/rest/")));}
 }
});

test("account erasure deletes video MP4 paths with authenticated absence before metadata",async()=>{
 const calls=[],path=`${w}/${c}/${id}.mp4`,config={supabaseUrl:"https://database.invalid",serviceKey:"synthetic-placeholder"};
 const fetchImpl=async(url,init={})=>{calls.push({url,method:init.method??"GET",body:init.body});if(url.includes("&select="))return Response.json([{id,workspace_id:w,character_id:c,media_type:"video"}]);if(init.method==="DELETE"&&url.endsWith("/chat-character-media"))return Response.json([{name:path}]);if(url.includes("/authenticated/"))return Response.json({statusCode:"404",error:"not_found",message:"Object not found",code:"NoSuchKey"},{status:400});return new Response(null,{status:204});};
 await deleteOwnedChatAdminMedia({fetchImpl,config,workspaceIds:[w]});assert.ok(calls.some(call=>call.url.endsWith(`/${path}`)));assert.ok(calls.some(call=>call.body===JSON.stringify({prefixes:[path]})));assert.ok(calls.at(-1).url.includes("deleted=eq.true"));
});

test("the controlled migration adds one Character-bound playbook without replacing sales_rules",async()=>{
 const sql=await readFile(new URL("../supabase/controlled/20261007190000_chat_admin_structured_offers.sql",import.meta.url),"utf8");
 assert.match(sql,/alter table public\.chat_characters[\s\S]*add column sales_playbook jsonb not null/u);
 assert.match(sql,/creator_sales_playbooks\.rules/u);
 assert.doesNotMatch(sql,/create table public\.(?:creator_sales_playbooks|chat_character_prices)/u);
 assert.doesNotMatch(sql,/drop column sales_rules/u);
});

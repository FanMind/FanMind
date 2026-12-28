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
 const exported={},bodies=[],costCalls=[];
 const dependencies={
  '@/lib/supabase/config':{getSupabaseHeaders:()=>({}),getSupabaseRestUrl:()=> 'https://database.invalid/ai_usage_events'},
  './aiCostEngine.mjs':{calculateOpenAiProviderCostMicros:(input)=>{costCalls.push(input);return {costMicros:12345};}},
  '../config/openAiPriceCatalog.mjs':{resolveFanMindAiQualityProfile:()=>({model:'synthetic'})},
  '@/lib/aiUsageProviderMetrics.mjs':{normalizeOpenAiResponseUsage:()=>null},
 };
 runInNewContext(storageCode,{exports:exported,process:{env:{SUPABASE_SERVICE_ROLE_KEY:'synthetic-no-network'}},require(name){assert.ok(Object.hasOwn(dependencies,name),name);return dependencies[name];},fetch:async(url,init)=>{assert.equal(url,'https://database.invalid/ai_usage_events');bodies.push(JSON.parse(init.body));return new Response(null,{status:201});}});
 const input={workspaceId,userId,feature:'chat_admin_reply',model:'synthetic',inputChars:100,status:'ok'};
 const eventId='ce000000-1111-4111-8111-111111111111';
 await exported.recordAiUsageEvent({...input,eventId});assert.equal(bodies[0].id,eventId);
 assert.equal(bodies[0].estimated_cost_cents,1.2345);assert.equal(bodies[0].currency,'USD');assert.equal(costCalls[0].model,'synthetic');
 await exported.recordAiUsageEvent(input);assert.equal(Object.hasOwn(bodies[1],'id'),false);
 await exported.recordAiUsageEvent({...input,eventId:"'; private"});assert.equal(bodies.length,2);
 await exported.recordAiUsageEvent({...input,feature:'reply_suggestions'});assert.equal(bodies[2].estimated_cost_cents,0);assert.equal(costCalls.length,2);
 await exported.recordAiUsageEvent({...input,model:'other'});assert.equal(bodies[3].estimated_cost_cents,0);assert.equal(costCalls.length,2);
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

test("controlled SQL delete rule stays fail-closed", async () => {
  const sql = await readFile("supabase/controlled/20261213000000_chat_admin_orders.sql", "utf8");
  assert.doesNotMatch(sql, /grant[^;]*delete/iu);
  assert.doesNotMatch(sql, /on delete cascade/iu);
  assert.match(sql, /on delete restrict/iu);
  assert.match(sql, /model_minor = \(gross_minor \* 30\) \/ 100/u);
});

test("the controlled migration adds one Character-bound playbook without replacing sales_rules",async()=>{
 const sql=await readFile(new URL("../supabase/controlled/20261007190000_chat_admin_structured_offers.sql",import.meta.url),"utf8");
 assert.match(sql,/alter table public\.chat_characters[\s\S]*add column sales_playbook jsonb not null/u);
 assert.match(sql,/creator_sales_playbooks\.rules/u);
 assert.doesNotMatch(sql,/create table public\.(?:creator_sales_playbooks|chat_character_prices)/u);
 assert.doesNotMatch(sql,/drop column sales_rules/u);
});

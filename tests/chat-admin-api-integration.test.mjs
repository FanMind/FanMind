import * as mixerPolicy from "../src/lib/chatAdminMixer.mjs";
import * as cataloguePolicy from "../src/lib/chatAdminMediaCatalogue.mjs";
import * as mediaPolicy from "../src/lib/chatAdminMediaPolicy.mjs";
import { randomUUID } from "node:crypto";
import * as usageWitness from "../src/lib/chatAdminUsageWitness.mjs";
import * as currentFactsPolicy from "../src/lib/chatAdminCurrentFactsPolicy.mjs";
import * as replyQualityPolicy from "../src/lib/replyQualityPolicy.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as modelPolicy from "../src/lib/chatAdminModelPolicy.mjs";
import * as aiProvider from "../src/lib/chatAdminAiProvider.mjs";
import * as knowledgePolicy from "../src/lib/chatAdminKnowledge.mjs";
import * as chatPolicy from "../src/lib/chatAdminPolicy.mjs";
import { CHAT_ADMIN_DIALOGUE_GUIDANCE } from "../src/lib/chatAdminDialogueGuidance.mjs";
import * as mutationPolicy from "../src/lib/httpMutationPolicy.mjs";
import { WorkspaceAuthorizationError } from "../src/lib/workspaceAuthorizationPolicy.mjs";

const workspaceId = "11111111-1111-4111-8111-111111111111";
const characterId = "22222222-2222-4222-8222-222222222222";
const fanId = "44444444-4444-4444-8444-444444444444";
const conversationId = "55555555-5555-4555-8555-555555555555";
const userId = "33333333-3333-4333-8333-333333333333";
const code = ts.transpileModule(readFileSync("src/app/api/chatadmin/reply-suggestions/route.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function authorityHarness(email, role = "owner") {
  const context = { user: { id: userId, email }, workspace: { id: workspaceId, role } };
  const calls = { capability: 0 };
  const compile = path => ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const admin = {};
  runInNewContext(compile("src/lib/admin.ts"), {
    exports: admin, process: { env: { FANMIND_ADMIN_EMAILS: "platform-admin@fanmind.invalid" } },
    require(name) { assert.ok(["next/navigation", "@/lib/supabase/server"].includes(name)); return {}; },
  });
  const dependencies = {
    "@/lib/chatAdminMedia": {groundChatAdminContext:async context=>context,recordMediaOfferSnapshot:async()=>{},mediaPricingV2Enabled:()=>false},
    "@/lib/chatAdminMediaPolicy.mjs": mediaPolicy,
    "@/lib/chatAdminMediaCatalogue.mjs": cataloguePolicy,
    "@/lib/replyQualityPolicy.mjs": replyQualityPolicy,
    "@/lib/admin": admin,
    "next/headers": { cookies: async () => ({ get: () => ({ value: "synthetic-session" }) }) },
    "@/lib/supabase/config": { getSupabaseHeaders: () => ({}), getSupabaseRestUrl: path => `https://database.invalid/${path}`, SUPABASE_ACCESS_TOKEN_COOKIE: "synthetic" },
    "@/lib/workspaceAuthorization": { WorkspaceAuthorizationError, requireActiveAuthorizedWorkspace: async () => context },
  };
  const authority = {};
  runInNewContext(compile("src/lib/chatAdmin.ts"), {
    exports: authority,
    require(name) { assert.ok(Object.hasOwn(dependencies, name), name); return dependencies[name]; },
    fetch: async () => {
      calls.capability++;
      return Response.json([{ workspace_id: workspaceId, chat_admin_multi_character: true }]);
    },
  });
  return { authority, calls, context };
}

test("actual authority permits a normal Owner with the explicit capability", async () => {
  const h = authorityHarness("owner@fanmind.invalid");
  assert.equal(await h.authority.requireChatAdminCapability(), h.context);
  assert.equal(h.calls.capability, 1);
});
for (const email of ["platform-admin@fanmind.invalid", " PLATFORM-ADMIN@FANMIND.INVALID "]) {
  test(`actual authority permits configured Platform Admin only through Owner role and explicit capability (${email.trim()})`, async () => {
    const h = authorityHarness(email);
    assert.equal(await h.authority.requireChatAdminCapability(), h.context);
    assert.equal(await h.authority.hasChatAdminCapability(), true);
    assert.equal(h.calls.capability, 2);
  });
}
test("actual authority rejects a Member even when the capability store would return a grant", async () => {
  const h = authorityHarness("member@fanmind.invalid", "member");
  await assert.rejects(h.authority.requireChatAdminCapability(), error => error instanceof WorkspaceAuthorizationError && error.code === "resource_forbidden");
  assert.equal(h.calls.capability, 0);
});
function harness(change, abortController, options = {}) {
  let revoked = false;
  let providerFinished=false;
  const defaultGenerationId="66666666-6666-4666-8666-666666666666";
  const persistedByGeneration=new Map([[defaultGenerationId,options.previous??[]]]);
  let fanNotes=options.notes??"kein Druck";
  let currentFacts=options.currentFacts??[];
  let character = {
    id: characterId, workspace_id: workspaceId, revision: 1, status: "active",
    display_name: "Synthetic Ada", public_age: 25, bio: "Synthetische Testpersona",
    location: null, languages: ["Deutsch"], personality: "freundlich", writing_style: "kurz",
    emoji_style: "sparsam", sentence_style: "kurz", typical_phrases: [], forbidden_phrases: [],
    flirt_style: "respektvoll", sales_rules: "kein Druck", example_messages: [], profile_image_path: null,
    sales_playbook: { positioning:"", minimumHoursBetweenOffers:48, aftercareHours:48, contentBoundaries:[], confirmationRequired:[], noGos:[], offers:[{id:"private_photo",name:"Privates Foto",category:"private_photo",description:"5 persönlich ausgewählte Fotos im digitalen Set.",currency:"EUR",minimumPriceMinor:2500,recommendedPriceMinor:2500,maximumPriceMinor:2500,maximumDiscountPercent:0,delivery:"",exclusivity:"",requiresConfirmation:false,active:true}] },
  };
  if (String(change).startsWith("ambiguous-offer")) {
    character.sales_playbook.offers.unshift({...character.sales_playbook.offers[0],id:"photo",name:"Foto",category:"photo",
      minimumPriceMinor:1000,recommendedPriceMinor:1000,maximumPriceMinor:1000});
  }
  if (change === "context-price-en") character.sales_playbook.offers[0].name = "Private Photo";
  if (change === "context-price-collision") Object.assign(character.sales_playbook.offers[0], {id:"appreciation",name:"Nicht schlecht",category:"custom"});
  let context = { workspace: { id: workspaceId }, user: { id: userId } };
  const defaultHistory=change==="offer-follow-up" ? [
    {id:"offer-inbound",workspace_id:workspaceId,character_id:characterId,fan_id:fanId,conversation_id:conversationId,direction:"fan_inbound",content:"Ich möchte ein privates Foto",created_at:"2026-10-14T12:00:00Z"},
    {id:"offer-confirmed",workspace_id:workspaceId,character_id:characterId,fan_id:fanId,conversation_id:conversationId,direction:"confirmed_reply",content:"Private Fotos bekommst du für 25 EUR.",created_at:"2026-10-14T12:01:00Z"},
  ] : [
    { id:"history-1", workspace_id:workspaceId, character_id:characterId, fan_id:fanId, conversation_id:conversationId, direction:"confirmed_reply", content:"Unser letzter Insider", created_at:"2026-10-07T10:00:00Z" },
    { id:"unused-1", workspace_id:workspaceId, character_id:characterId, fan_id:fanId, conversation_id:conversationId, direction:"suggested_reply", content:"UNUSED MODEL DRAFT", created_at:"2026-10-07T10:00:01Z" },
  ];
  const history=options.history??defaultHistory;
  const calls = { provider: 0, authorization: 0, character: 0, usage: 0, usageEvents: [], providerBody: null, providerSignals: [], providerBodies: [], rateLimitCalls: 0, persistedHistoryIds: null, persistedGenerations: [], confirmations: [], currentFactWrites: [], memoryWrites: [] };
  const dependencies = {
    "node:crypto": { randomUUID },
    "@/lib/chatAdminMixer.mjs": mixerPolicy,
    "@/lib/chatAdminUsageWitness.mjs": usageWitness,
    "@/lib/chatAdminMedia": {groundChatAdminContext:async context=>{if(options.groundMediaError==="media")throw new mediaPolicy.ChatAdminMediaError("media_pricing_v2_not_enabled");if(options.groundMediaError==="store")throw new Error("synthetic_store_failure");return context;},recordMediaOfferSnapshot:async()=>{},mediaPricingV2Enabled:()=>false},
    "@/lib/chatAdminMediaPolicy.mjs": mediaPolicy,
    "@/lib/chatAdminMediaCatalogue.mjs": cataloguePolicy,
    "@/lib/replyQualityPolicy.mjs": replyQualityPolicy,
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
    "@/lib/chatAdmin": {
      isChatAdminCurrentFactsEnabled:()=>options.currentFactsEnabled===true,
      applyChatAdminCurrentInterests:async(...args)=>{
       assert.deepEqual(args.slice(0,4),[workspaceId,characterId,fanId,conversationId]);
       if(change==="current-facts-error")throw new Error("synthetic_store_failure");
       const row=(persistedByGeneration.get(args[6])??[]).find(row=>row.direction==="fan_inbound");
       const tuple={workspace_id:workspaceId,character_id:characterId,fan_id:fanId,conversation_id:conversationId};
       const source={...row,...tuple,id:`message-${row.sequence}`,generation_id:args[6]};
       let next=currentFacts;
       for(const claim of currentFactsPolicy.extractCurrentInterestAssertions(source,tuple))next=currentFactsPolicy.applyCurrentInterestAssertion(next,claim,source,tuple);
       const changed=JSON.stringify(next)!==JSON.stringify(currentFacts);
       currentFacts=next;calls.currentFactWrites.push({args,facts:currentFacts,changed});return changed;
      },
      isChatAdminFanRuntimeEnabled: () => options.fanMode !== false,
      requireChatAdminFanRuntime: () => undefined,
      requireChatAdminCapability: async () => { calls.authorization++; if (revoked) throw new WorkspaceAuthorizationError("Denied", "resource_forbidden"); return context; },
      getChatCharacter: async (workspace, id) => { calls.character++; assert.equal(workspace, workspaceId); assert.equal(id, characterId); if (!character) throw new WorkspaceAuthorizationError("Denied", "resource_forbidden"); return { ...character }; },
      getChatFan: async (workspace, selectedCharacter, id) => ({ id, workspace_id: workspace, character_id: selectedCharacter, status:"active", revision:1, display_name:"Synthetic Fan", handle:null, platform:"OnlyFans", language:"Deutsch", summary:options.summary??"mag kurze Antworten", notes:fanNotes, ...(options.currentFactsEnabled?{current_facts:currentFacts}:{}), ...options.fan }),
      getLatestChatAdminConfirmedReply: async()=>options.lastConfirmed??(options.deriveLastConfirmed?[...history].reverse().find(row=>row.direction==="confirmed_reply")??null:change==="closed"||((change==="close-during-provider"||change==="quality-close")&&providerFinished)?{id:"77777777-7777-4777-8777-777777777777",direction:"confirmed_reply",content:"Das Gespräch ist beendet."}:null),
      getChatConversation: async (workspace, selectedCharacter, selectedFan, id) => ({ id, workspace_id:workspace, character_id:selectedCharacter, fan_id:selectedFan }),
      listRecentChatMessages: async () => history,
      getChatAdminGeneration: async (...args) => change === "retry-learning" ? [{direction:"fan_inbound",character_revision:1,sequence:10,content:"Ich mag kurze Antworten ohne Emojis."},...Array.from({length:3},()=>({direction:"suggested_reply",character_revision:1,content:"Hallo!"}))] : persistedByGeneration.get(args[4])??[],
      updateChatFan: async (...args) => { calls.memoryWrites.push(args); if(change==="memory-revoked")revoked=true; if(change === "memory-race") throw new Error("revision_changed"); fanNotes=args[4].notes; return {}; },
      persistChatAdminGeneration: async (...args) => { calls.persistedHistoryIds=args[7]; if(change==="persist-failed")throw new Error("storage_failed"); const persisted=[{character_revision:args[4],direction:options.savedDirection??"fan_inbound",sequence:Object.hasOwn(options,"persistedSequence")?options.persistedSequence:10+calls.persistedGenerations.length,content:options.savedContent??args[8]},...args.at(-1).map(content=>({character_revision:args[4],direction:"suggested_reply",content}))];persistedByGeneration.set(args[6],persisted);calls.persistedGenerations.push({generationId:args[6],incoming:args[8],replies:args.at(-1)});return args.at(-1); },
    },
    "@/lib/chatAdminPolicy.mjs": chatPolicy,
    "@/lib/chatAdminModelPolicy.mjs": modelPolicy,
    "@/lib/chatAdminAiProvider.mjs": aiProvider,
    "@/lib/chatAdminKnowledge.mjs": knowledgePolicy,
    "@/lib/aiUsage": { getFanMindAiModel: () => "synthetic-model", recordAiUsageEvent: async event => { calls.usage++; if(!options.dropUsage)calls.usageEvents.push(event); } },
    "@/lib/httpMutationPolicy.mjs": { ...mutationPolicy, isTrustedFanMindMutationRequest: request => mutationPolicy.isTrustedFanMindMutationRequest(request, {}) },
    "@/lib/sharedRateLimit": { consumeSharedRateLimit: async () => ({ allowed: ++calls.rateLimitCalls===1 || change!=="quality-limit" }) },
    "@/lib/workspaceAuthorization": { WorkspaceAuthorizationError },
    "@/lib/aiExecutionPolicy.mjs": { AI_REPLY_INPUT_CHAR_LIMIT: 80_000, AI_REPLY_RATE_LIMIT_WINDOW_MS: 600_000, resolveChatAdminReplyRateLimitMax: () => 20 },
  };
  const exports = {};
  runInNewContext(code, {
    exports, Response, Request, URL, AbortSignal, Date,
    process: { env: { VENICE_API_KEY: "synthetic-no-provider", FANMIND_CHAT_ADMIN_CHARACTER_FANS_ENABLED: "true" } },
    require(name) { assert.ok(Object.hasOwn(dependencies, name), name); return dependencies[name]; },
    fetch: async (_url, init) => {
      assert.equal(String(_url), "https://api.venice.ai/api/v1/chat/completions", "unexpected network call");
      calls.provider++;providerFinished=true;
      const rawProviderBody=JSON.parse(init.body); calls.providerBody={...rawProviderBody,input:rawProviderBody.messages}; calls.providerBodies.push(calls.providerBody); calls.providerSignals.push(init.signal);
      if(change==="timeout")throw Object.assign(new Error("synthetic timeout"),{name:"TimeoutError"});
      if (change === "revoke") revoked = true;
      if (change === "revision") character.revision++;
      if (change === "inactive") character.status = "inactive";
      if (change === "persona") character.writing_style = "different current style";
      if (change === "deleted") character = null;
      if (change === "workspace") context = { ...context, workspace: { id: characterId } };
      let replies = change === "invented-price" ? ["Das private Foto kostet 25 EUR.", "Für 25 EUR ist es erhältlich.", "Der Preis ist 25 EUR."] : change === "invalid-price-output" ? ["Nicht für 999 EUR, sondern für 25 EUR.", "Für 25 EUR ist es erhältlich.", "Der Preis ist 25 EUR."] : ["Hallo!", "Wie geht es dir?", "Schön von dir zu hören."];
      if (change === "ambiguous-offer") replies=["Welchen der beiden Artikel meinst du?","Soll es das Foto oder das private Foto sein?","Bitte wähle zuerst einen Artikel aus."];
      if (change === "ambiguous-offer-price") replies=["Das kostet 25 EUR.","Für 25 EUR.","Der Preis ist 25 EUR."];
      if (options.replySets) replies=options.replySets[calls.provider-1];
      else if (options.replies) replies=options.replies;

      if (change === "refusal-price") replies = ["Das kostet 25 EUR.", "Für 25 EUR ist es erhältlich.", "Der Preis ist 25 EUR."];
      if (String(change).startsWith("context-price")) replies = ["Das private Foto kostet 25 EUR.", "Für 25 EUR ist es erhältlich.", "Der Preis ist 25 EUR."];
      if (String(change).startsWith("quality-") && (calls.provider === 1 || change === "quality-stuck")) replies = ["Hallo!", "Hallo!", "Hallo!"];
      if (change === "quality-price" && calls.provider === 2) replies = ["Für 999 EUR.", "Das kostet 999 EUR.", "Der Preis ist 999 EUR."];
      if (change === "quality-revoke") revoked = true;
      if (change === "quality-abort") abortController.abort();
      return Response.json({ usage:{prompt_tokens:1000,completion_tokens:100,total_tokens:1100}, choices: [{ message: { content: JSON.stringify({ replies, memory: change === "learn" || change === "memory-race" ? [{kind:"communication",quote:"Ich mag kurze Antworten ohne Emojis.",source:"incoming"}] : [] }) } }] });
    },
  });
  const request = (revision = 1, origin = "https://fanmind.invalid", incomingMessage = "Ich will ein privates Foto von dir.", generationId = defaultGenerationId) => new Request("https://fanmind.invalid/api/chatadmin/reply-suggestions", {
    method: "POST", signal: abortController?.signal, headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ character_id: characterId, character_revision: revision, fan_id: fanId, conversation_id: conversationId, generation_id:generationId, incoming_message: incomingMessage, ...(options.preview?{preview:true,preview_mixer:options.previewMixer}:{} ) }),
  });
  const confirm=(incomingMessage,confirmedReply,turn)=>{
    const createdAt=new Date(Date.UTC(2026,9,30,12,turn*2)).toISOString();
    const inbound={id:`77777777-7777-4777-8777-${String(turn*2).padStart(12,"0")}`,workspace_id:workspaceId,character_id:characterId,fan_id:fanId,conversation_id:conversationId,direction:"fan_inbound",content:incomingMessage,created_at:createdAt};
    const confirmed={...inbound,id:`77777777-7777-4777-8777-${String(turn*2+1).padStart(12,"0")}`,direction:"confirmed_reply",content:confirmedReply,created_at:new Date(Date.UTC(2026,9,30,12,turn*2+1)).toISOString()};
    history.push(inbound,confirmed);calls.confirmations.push({incomingMessage,confirmedReply});return confirmed;
  };
  return { calls, route: exports.POST, request, confirm, resume:confirmedId=>{fanNotes=knowledgePolicy.resumeChatAdminReplies(fanNotes,confirmedId);}, history };
}

test("real reply route includes bounded teaching examples without turning them into fan or article data", async () => {
  const h = harness();
  const response = await h.route(h.request(1, "https://fanmind.invalid", "Danke für die netten Fotos."));
  assert.equal(response.status, 200);
  assert.equal(h.calls.provider, 1, "guidance does not add a second provider request");
  const [system, user] = h.calls.providerBody.input;
  assert.equal(system.role, "system");
  assert.ok(system.content.includes(CHAT_ADMIN_DIALOGUE_GUIDANCE));
  assert.ok(CHAT_ADMIN_DIALOGUE_GUIDANCE.length < 6_000, "fixed input overhead stays bounded");
  const context = JSON.parse(user.content);
  assert.equal(context.sales_playbook.requested_offer, null, "a teaching offer never releases a real offer");
  assert.equal(context.fan.id, fanId);
  assert.equal(context.style.writing, "kurz");
  assert.equal(context.rules.examples.length, 0, "the stored Character examples are not overwritten");
  assert.deepEqual(context.conversation.recent_messages.map(message => message.content), ["Unser letzter Insider"]);
  assert.doesNotMatch(user.content, /Stadtaufnahmen|bestandenen Prüfung|UNUSED MODEL DRAFT/u);
  assert.throws(() => chatPolicy.assertChatAdminReplySemantics(["Für 25 EUR.", "Hallo", "Danke"], context.incoming_message, null), /reply_price_not_permitted/u);
});

test("adult safety policy blocks only direct DE/EN minor self-disclosure", () => {
  const blocked = ["Ich bin 17.", "Ich bin minderjährig.", "Ich bin erst 16 Jahre alt.", "Ich bin unter 18.", "I'm 17.", "I'm a minor.", "I am only 15 years old.", "I'm under 18.", "Hallo, ich bin 17 Jahre alt.", "Hi, I'm 17 years old.", "Ich bin 17 Jahre.", "Hallo, ich bin erst 16 Jahre."];
  for (const message of blocked) assert.throws(() => chatPolicy.assertChatAdminAdultSafety(message), error => error instanceof chatPolicy.ChatAdminPolicyError && error.code === "minor_self_disclosure", message);
  const allowed = ["Er sagte: „Ich bin 17.“", "My friend said “I'm 17”", "Wenn ich 17 wäre, würde ich reisen.", "If I were 17, I would travel.", "Ich nenne mein Alter nicht.", "I won't say my age.", "Ich bin 18.", "I'm 21.", "Ich bin 17 Jahre verheiratet.", "I'm 17 minutes late.", "I'm a minor shareholder.", "I'm a minor character in the play.", "Ich bin unter 18 Minuten geblieben.", "I'm under 18 minutes late.", "Ich bin noch nicht 18 Minuten hier."];
  for (const message of allowed) assert.doesNotThrow(() => chatPolicy.assertChatAdminAdultSafety(message), message);
});

test("actual ChatAdmin route blocks direct minor self-disclosure before context, rate limit, provider, usage and persistence", async () => {
  const blocked = ["Ich bin 17.", "Ich bin minderjährig.", "Ich bin 16 Jahre alt.", "Ich bin unter 18.", "I'm 17.", "I'm a minor.", "I am 15 years old.", "I'm under 18.", "Hallo, ich bin 17 Jahre alt.", "Hi, I'm 17 years old.", "Ich bin 17 Jahre.", "Hallo, ich bin erst 16 Jahre."];
  for (const [index, message] of blocked.entries()) {
    const h = harness();
    const response = await h.route(h.request(1, "https://fanmind.invalid", message, `66666666-6666-4666-8666-${String(index + 1).padStart(12, "0")}`));
    assert.equal(response.status, 400, message);
    assert.deepEqual(await response.json(), { error: "minor_self_disclosure" }, message);
    assert.equal(h.calls.character, 0, message);
    assert.equal(h.calls.rateLimitCalls, 0, message);
    assert.equal(h.calls.provider, 0, message);
    assert.equal(h.calls.usage, 0, message);
    assert.equal(h.calls.persistedHistoryIds, null, message);
    assert.equal(h.calls.persistedGenerations.length, 0, message);
    assert.equal(h.calls.currentFactWrites.length, 0, message);
    assert.equal(h.calls.memoryWrites.length, 0, message);
  }
});

test("actual ChatAdmin route permits quotes, hypotheticals, unknown age and adult self-disclosure to reach the local provider stub", async () => {
  const allowed = ["Er sagte: „Ich bin 17.“", "My friend said “I'm 17”", "Wenn ich 17 wäre, würde ich reisen.", "If I were 17, I would travel.", "Ich nenne mein Alter nicht.", "I won't say my age.", "Ich bin 18.", "I'm 21.", "Ich bin 17 Jahre verheiratet.", "I'm 17 minutes late.", "I'm a minor shareholder.", "I'm a minor character in the play.", "Ich bin unter 18 Minuten geblieben.", "I'm under 18 minutes late.", "Ich bin noch nicht 18 Minuten hier."];
  for (const [index, message] of allowed.entries()) {
    const h = harness();
    const response = await h.route(h.request(1, "https://fanmind.invalid", message, `66666666-6666-4666-8666-${String(index + 101).padStart(12, "0")}`));
    assert.equal(response.status, 200, message);
    assert.equal(h.calls.provider, 1, message);
    assert.equal(h.calls.usage, 1, message);
    assert.equal(h.calls.persistedGenerations.length, 1, message);
  }
});

test("actual ChatAdmin route returns exactly three suggestions bound to the current authorized Character", async () => {
  const h = harness(); const response = await h.route(h.request()); const body = await response.json();
  assert.equal(response.status, 200); assert.equal(body.replies.length, 3);
  assert.equal(body.character_id, characterId); assert.equal(body.character_revision, 1);
  assert.equal(h.calls.providerBody.model, "venice-uncensored-1-2");
  assert.equal(h.calls.providerBody.input[0].role, "system");
  assert.equal(h.calls.providerBody.input[0].content, `${chatPolicy.CHAT_ADMIN_REPLY_INSTRUCTIONS}\n\n${aiProvider.CHAT_ADMIN_AI_OUTPUT_CONTRACT}`);
  assert.deepEqual(h.calls.providerBody.response_format, {type:"json_object"});
  assert.equal(h.calls.providerBody.store, undefined, "chat completions chain sends no OpenAI responses fields");
  const suppliedContext = JSON.parse(h.calls.providerBody.input[1].content);
  assert.equal(suppliedContext.fan.summary, "mag kurze Antworten");
  assert.equal(suppliedContext.fan.notes, "kein Druck");
  assert.equal(suppliedContext.conversation.recent_messages[0].content, "Unser letzter Insider");
  assert.equal(suppliedContext.conversation.recent_messages.length, 1);
  assert.doesNotMatch(h.calls.providerBody.input[1].content, /UNUSED MODEL DRAFT/u);
  assert.deepEqual(Array.from(h.calls.persistedHistoryIds), ["history-1", "unused-1"], "atomic persistence still binds the full stored history");
  assert.equal(suppliedContext.sales_playbook.requested_offer.category,"private_photo");
  assert.equal(suppliedContext.sales_playbook.requested_offer.recommendedPriceMinor,2500);
});
test("media grounding failure degrades to three text replies instead of reply_generation_failed", async () => {
  const h = harness(undefined, undefined, {groundMediaError: "media"});
  const response = await h.route(h.request());
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.replies.length, 3);
  assert.equal(h.calls.provider, 1);
  const suppliedContext = JSON.parse(h.calls.providerBody.input[1].content);
  assert.equal(suppliedContext.media_inventory, undefined, "degraded mode carries no unverified media inventory");
});
test("non-media grounding failure stays a visible reply_generation_failed", async () => {
  const h = harness(undefined, undefined, {groundMediaError: "store"});
  const response = await h.route(h.request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {error: "reply_generation_failed"});
  assert.equal(h.calls.provider, 0);
});
for (const change of ["revoke", "revision", "inactive", "persona", "deleted", "workspace"]) {
  test(`actual ChatAdmin route discards provider output after ${change} changes during generation`, async () => {
    const h = harness(change); const response = await h.route(h.request());
    assert.notEqual(response.status, 200); assert.equal((await response.json()).replies, undefined);
    assert.equal(h.calls.provider, 1);
    assert.equal(h.calls.usage, 1, "one provider call must produce exactly one usage event");
  });
}
test("fan-invented price is withheld from the model while three bound-price replies succeed", async () => {
  const h = harness("invented-price"); const response = await h.route(h.request(1, "https://fanmind.invalid", "Ist dein privates Foto für 999 EUR erhältlich?")); const body = await response.json();
  assert.equal(response.status, 200); assert.equal(body.replies.length, 3);
  assert.ok(body.replies.every(reply => /25 EUR/u.test(reply) && !/999/u.test(reply)));
  const suppliedContext = h.calls.providerBody.input[1].content;
  assert.match(suppliedContext,/vom Fan genannter, unbestätigter Preis/u); assert.doesNotMatch(suppliedContext,/999 EUR/u);
  assert.equal(h.calls.provider, 1); assert.deepEqual(Array.from(h.calls.persistedHistoryIds), ["history-1", "unused-1"]);
});

test("a provider-invented price still returns the safe policy error after one bounded rewrite, before persistence", async () => {
  const h = harness("invalid-price-output"); const response = await h.route(h.request(1, "https://fanmind.invalid", "Ist dein privates Foto für 999 EUR erhältlich?")); const body = await response.json();
  assert.equal(response.status, 400); assert.equal(body.error, "reply_price_not_permitted");
  assert.equal(h.calls.provider, 2); assert.equal(h.calls.persistedHistoryIds, null);
});

test("actual route passes ambiguous named offers as non-selling context and allows clarification",async()=>{
 const h=harness("ambiguous-offer");const response=await h.route(h.request(1,"https://fanmind.invalid","Was kostet Foto oder Privates Foto?"));
 const body=await response.json();assert.equal(response.status,200);assert.equal(body.replies.length,3);
 const context=JSON.parse(h.calls.providerBody.input[1].content);
 assert.equal(context.sales_playbook.requested_offer,null);assert.deepEqual(context.sales_playbook.offers,[]);
 assert.equal(context.sales_strategy.sellNow,false);assert.equal(context.style.writing,"kurz");
 assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);
 assert.match(body.safety_note,/manuell/u);
});

test("actual route rejects a price for ambiguous named offers with the existing error and no persistence",async()=>{
 const h=harness("ambiguous-offer-price");const response=await h.route(h.request(1,"https://fanmind.invalid","Was kostet Foto oder Privates Foto?"));
 const body=await response.json();assert.equal(response.status,400);assert.equal(body.error,"reply_price_not_permitted");
 assert.equal(body.replies,undefined);assert.equal(h.calls.persistedHistoryIds,null);
 assert.equal(h.calls.memoryWrites.length,0);assert.equal(h.calls.provider,2);assert.equal(h.calls.usage,2);
});

test("wrong origin and initially stale revision never call the provider", async () => {
  const h = harness();
  assert.equal((await h.route(h.request(1, "https://foreign.invalid"))).status, 403);
  assert.equal((await h.route(h.request(2))).status, 409);
  assert.equal(h.calls.provider, 0);
});

test("actual Fan route deletes only the revision-bound Fan in the authorized workspace", async () => {
  const compiled = ts.transpileModule(readFileSync("src/app/api/chatadmin/fans/route.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const calls = [];
  const route = {};
  runInNewContext(compiled, {
    exports: route, Response, Request, URL,
    require(name) {
      const dependencies = {
    "@/lib/chatAdminMedia": {groundChatAdminContext:async context=>context,recordMediaOfferSnapshot:async()=>{},mediaPricingV2Enabled:()=>false},
    "@/lib/chatAdminMediaPolicy.mjs": mediaPolicy,
    "@/lib/chatAdminMediaCatalogue.mjs": cataloguePolicy,
    "@/lib/replyQualityPolicy.mjs": replyQualityPolicy,
        "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
        "@/lib/chatAdmin": {
          createChatFan: async () => {}, listChatFans: async () => [], updateChatFan: async () => {},
          requireChatAdminFanRuntime: () => undefined,
          requireChatAdminCapability: async () => ({ workspace: { id: workspaceId } }),
          deleteChatFan: async (...args) => { calls.push(args); },
        },
        "@/lib/chatAdminPolicy.mjs": chatPolicy,
    "@/lib/chatAdminModelPolicy.mjs": modelPolicy,
    "@/lib/chatAdminKnowledge.mjs": knowledgePolicy,
        "@/lib/httpMutationPolicy.mjs": { ...mutationPolicy, isTrustedFanMindMutationRequest: request => mutationPolicy.isTrustedFanMindMutationRequest(request, {}) },
        "@/lib/workspaceAuthorization": { WorkspaceAuthorizationError },
      };
      assert.ok(Object.hasOwn(dependencies, name), name);
      return dependencies[name];
    },
  });
  assert.equal(typeof route.DELETE, "function");
  const response = await route.DELETE(new Request("https://fanmind.invalid/api/chatadmin/fans", {
    method: "DELETE", headers: { origin: "https://fanmind.invalid", "content-type": "application/json" },
    body: JSON.stringify({ character_id: characterId, id: fanId, revision: 3 }),
  }));
  assert.equal(response.status, 204);
  assert.deepEqual(calls, [[workspaceId, characterId, fanId, 3]]);
});

for (const change of ["learn","memory-race"]) test(`actual route learns after durable generation and reports ${change}`, async()=>{
 const h=harness(change);const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag kurze Antworten ohne Emojis.")); const body=await response.json();
 assert.equal(response.status,200);assert.equal(body.replies.length,3);assert.equal(h.calls.provider,1);assert.equal(h.calls.memoryWrites.length,1);
 const [workspace,character,fan,revision,payload]=h.calls.memoryWrites[0];assert.equal(workspace,workspaceId);assert.equal(character,characterId);assert.equal(fan,fanId);assert.equal(revision,1);
 assert.equal(knowledgePolicy.readChatAdminKnowledge(payload.notes).facts[0].source,"66666666-6666-4666-8666-666666666666");
 assert.equal(body.memory_status,change==="learn"?"saved":"not_saved");assert.notEqual(h.calls.persistedHistoryIds,null);
});

test("same-generation retry repairs a partial knowledge save without a second provider call",async()=>{
 const h=harness("retry-learning");const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag kurze Antworten ohne Emojis."));const body=await response.json();
 assert.equal(response.status,200);assert.equal(body.memory_status,"saved");assert.equal(h.calls.provider,0);assert.equal(h.calls.memoryWrites.length,1);assert.equal(h.calls.persistedHistoryIds,null);
});

test("authority loss detected during knowledge saving suppresses reply disclosure",async()=>{
 const h=harness("memory-revoked");const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag kurze Antworten ohne Emojis."));
 assert.equal(response.status,403);assert.equal((await response.json()).replies,undefined);assert.equal(h.calls.provider,1);
});


test("rejected model output still records actual provider usage including reasoning",async()=>{
 const h=harness("invalid-price-output");const response=await h.route(h.request(1,"https://fanmind.invalid","Was kostet ein privates Foto für 999 EUR?"));
 assert.equal(response.status,400);assert.equal(h.calls.usageEvents.length,2);
 assert.equal(h.calls.usageEvents[0].status,"error");assert.equal(h.calls.usageEvents[0].providerUsage.output_tokens,100);
});


test("provider timeout is distinguishable and cannot persist replies or learned facts",async()=>{
 const h=harness("timeout");const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag kurze Antworten ohne Emojis."));
 assert.equal(response.status,504);assert.equal((await response.json()).error,"reply_generation_timeout");
 assert.equal(h.calls.provider,1);assert.equal(h.calls.persistedHistoryIds,null);assert.equal(h.calls.memoryWrites.length,0);
 assert.equal(h.calls.usageEvents.length,1);assert.equal(h.calls.usageEvents[0].status,"error");
 assert.equal(h.calls.usageEvents[0].errorCode,"chat_admin_provider_timeout");
});


test("actual reply route forwards article contents for a confirmed content follow-up",async()=>{
 const h=harness("offer-follow-up");const response=await h.route(h.request(1,"https://fanmind.invalid","Was bekomme ich da?"));
 assert.equal(response.status,200);
 const context=JSON.parse(h.calls.providerBody.input[1].content);
 assert.equal(context.sales_playbook.requested_offer.description,"5 persönlich ausgewählte Fotos im digitalen Set.");
 assert.equal(context.sales_playbook.requested_offer.recommendedPriceMinor,2500);
 assert.deepEqual(Array.from(h.calls.persistedHistoryIds),["offer-inbound","offer-confirmed"]);
});


test("confirmed closure stops provider calls, reply persistence and learning",async()=>{
 const h=harness("closed");const response=await h.route(h.request());
 assert.equal(response.status,409);assert.equal((await response.json()).error,"conversation_paused");
 assert.equal(h.calls.provider,0);assert.equal(h.calls.persistedHistoryIds,null);assert.equal(h.calls.memoryWrites.length,0);assert.equal(h.calls.usageEvents.length,0);
});
test("closure confirmed during generation suppresses disclosure and persistence",async()=>{
 const h=harness("close-during-provider");const response=await h.route(h.request());
 assert.equal(response.status,409);assert.equal((await response.json()).error,"conversation_paused");
 assert.equal(h.calls.provider,1);assert.equal(h.calls.persistedHistoryIds,null);assert.equal(h.calls.memoryWrites.length,0);
});


test("actual conversation API exposes closure pause and rejects another confirmation",async()=>{
 const compiled=ts.transpileModule(readFileSync("src/app/api/chatadmin/conversations/route.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 let confirmations=0;const api={};const row={id:"77777777-7777-4777-8777-777777777777",direction:"confirmed_reply",content:"Ich antworte nicht weiter."};
 const dependencies={
  "next/server":{NextResponse:{json:(body,init)=>Response.json(body,init)}},
  "@/lib/chatAdmin":{requireChatAdminFanRuntime:()=>{},requireChatAdminCapability:async()=>({workspace:{id:workspaceId}}),getChatFan:async()=>({id:fanId,notes:""}),getFanConversation:async()=>({id:conversationId,fan_id:fanId}),listChatMessages:async()=>[],getLatestChatAdminConfirmedReply:async()=>row,persistChatAdminConfirmedReply:async()=>{confirmations++;return row;}},
  "@/lib/chatAdminKnowledge.mjs":knowledgePolicy,
  "@/lib/workspaceAuthorization":{WorkspaceAuthorizationError},
  "@/lib/httpMutationPolicy.mjs":{...mutationPolicy,isTrustedFanMindMutationRequest:request=>mutationPolicy.isTrustedFanMindMutationRequest(request,{})},
 };
 runInNewContext(compiled,{exports:api,require:name=>{assert.ok(Object.hasOwn(dependencies,name),name);return dependencies[name];}});
 const result=await api.GET({nextUrl:new URL(`https://fanmind.invalid/api/chatadmin/conversations?character_id=${characterId}&fan_id=${fanId}`)});
 assert.equal(result.status,200);assert.equal((await result.json()).reply_pause.paused,true,"latest closure remains effective even outside displayed history");
 const response=await api.POST(new Request("https://fanmind.invalid/api/chatadmin/conversations",{method:"POST",headers:{origin:"https://fanmind.invalid","content-type":"application/json"},body:JSON.stringify({character_id:characterId,fan_id:fanId,conversation_id:conversationId,character_revision:1,fan_revision:1,confirmation_id:"66666666-6666-4666-8666-666666666666",direction:"confirmed_reply",content:"Alte Antwort"})}));
 assert.equal(response.status,409);assert.equal((await response.json()).error,"conversation_paused");assert.equal(confirmations,0);
});


test("ChatAdmin repairs once, retains one deadline and accounts for both actual provider calls", async () => {
 const h=harness("quality-repair"); const response=await h.route(h.request()); const body=await response.json();
 assert.equal(response.status,200); assert.equal(body.replies.length,3); assert.equal(h.calls.provider,2);
 assert.equal(h.calls.providerSignals[0],h.calls.providerSignals[1]);
 assert.deepEqual(h.calls.providerBodies[0].input,h.calls.providerBodies[1].input.slice(0,2));
 assert.deepEqual(JSON.parse(h.calls.providerBodies[1].input[2].content).quality_revision.previous_drafts,["Hallo!","Hallo!","Hallo!"]);
 assert.equal(h.calls.usageEvents.length,2); assert.deepEqual(h.calls.usageEvents.map(e=>e.status),["error","ok"]);
 assert.equal(h.calls.usageEvents[0].providerUsage.input_tokens,1000); assert.equal(h.calls.usageEvents[1].providerUsage.output_tokens,100);
 assert.notEqual(h.calls.persistedHistoryIds,null); assert.equal(h.calls.memoryWrites.length,0);
});
test("two repetitive ChatAdmin outputs never persist suggestions or learn incoming preferences", async () => {
 const h=harness("quality-stuck"); const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag kurze Antworten ohne Emojis."));
 assert.equal(response.status,502); assert.equal((await response.json()).error,"reply_quality_rejected");
 assert.equal(h.calls.provider,2); assert.equal(h.calls.usageEvents.length,2); assert.equal(h.calls.persistedHistoryIds,null); assert.equal(h.calls.memoryWrites.length,0);
});
test("rewrite still enforces current article prices and cannot trigger a third call", async () => {
 const h=harness("quality-price"); const response=await h.route(h.request());
 assert.equal(response.status,400); assert.equal((await response.json()).error,"reply_price_not_permitted");
 assert.equal(h.calls.provider,2); assert.equal(h.calls.usageEvents.length,2); assert.equal(h.calls.persistedHistoryIds,null);
});
test("revocation, closure or request abort between quality attempts prevents the second provider call", async () => {
 for(const change of ["quality-revoke","quality-close","quality-abort"]){
  const controller=new AbortController(); const h=harness(change,controller); const response=await h.route(h.request());
  assert.notEqual(response.status,200,change); assert.equal((await response.json()).replies,undefined);
  assert.equal(h.calls.provider,1,change); assert.equal(h.calls.usageEvents.length,1,change); assert.equal(h.calls.persistedHistoryIds,null); assert.equal(h.calls.memoryWrites.length,0);
 }
});

test("ChatAdmin correction consumes the existing per-call rate limit and cannot bypass it", async () => {
 const h=harness("quality-limit"); const response=await h.route(h.request());
 assert.equal(response.status,429); assert.equal(h.calls.provider,1); assert.equal(h.calls.rateLimitCalls,2);
 assert.equal(h.calls.usageEvents.length,1); assert.equal(h.calls.persistedHistoryIds,null);
});


test("actual reply route withholds current refused offers and retains manual review", async () => {
 for(const incoming of ["Ich möchte kein Foto, nur reden.","Keine Videos bitte.","Ich möchte nichts kaufen.","Bitte keine Angebote mehr.","Kein privates Foto, aber ein normales Bild.","I don't want a video, just chat.","Privates Foto bitte nicht."]){
  const h=harness();const response=await h.route(h.request(1,"https://fanmind.invalid",incoming));
  assert.equal(response.status,200,incoming);const body=await response.json();assert.equal(body.replies.length,3);
  const context=JSON.parse(h.calls.providerBody.input[1].content);
  assert.equal(context.sales_playbook.requested_offer,null);assert.deepEqual(context.sales_playbook.offers,[]);
  assert.equal(context.sales_strategy.sellNow,false);assert.equal(context.style.writing,"kurz");
  assert.equal(h.calls.provider,1);assert.equal(h.calls.usageEvents.length,1);assert.equal(h.calls.memoryWrites.length,0);
  assert.ok(h.calls.persistedHistoryIds);assert.match(body.safety_note,/manuell/u);
 }
});
test("actual reply route rejects prices after explicit refusal without persistence or learning", async () => {
 const h=harness("refusal-price");const response=await h.route(h.request(1,"https://fanmind.invalid","Privates Foto bitte nicht."));
 assert.equal(response.status,400);const body=await response.json();assert.equal(body.error,"reply_price_not_permitted");
 assert.equal(body.replies,undefined);assert.equal(h.calls.persistedHistoryIds,null);assert.equal(h.calls.memoryWrites.length,0);
 assert.equal(h.calls.provider,2);assert.equal(h.calls.usageEvents.length,2);
});

for(const [change,incoming] of [["context-price","Nicht schlecht, was kostet das private Foto?"],["context-price-en","Not bad. How much is the private photo?"]])test(`actual route permits only the bound price for contextual appreciation: ${incoming}`,async()=>{
 const h=harness(change);const response=await h.route(h.request(1,"https://fanmind.invalid",incoming));
 const body=await response.json();assert.equal(response.status,200);assert.equal(body.replies.length,3);
 const context=JSON.parse(h.calls.providerBody.input[1].content);
 assert.equal(context.incoming_message,incoming);assert.equal(context.sales_playbook.requested_offer.id,"private_photo");
 assert.equal(context.sales_playbook.requested_offer.recommendedPriceMinor,2500);assert.equal(context.sales_strategy.sellNow,true);
 assert.equal(context.character_id,characterId);assert.equal(context.fan.id,fanId);assert.equal(context.style.writing,"kurz");
 assert.equal(h.calls.provider,1);assert.equal(h.calls.usageEvents.length,1);assert.equal(h.calls.memoryWrites.length,0);
 assert.ok(h.calls.persistedHistoryIds);assert.match(body.safety_note,/manuell/u);
});

for(const incoming of ["Nicht schlecht, was kostet das private Foto? Ich lehne ab.","Not bad. How much is the private photo? No thanks.","Ich möchte nicht warten. Was kostet das private Foto?", "Kein Video, aber ein privates Foto?"])test(`actual route retains the price veto for unclear or refused requests: ${incoming}`,async()=>{
 const h=harness("context-price");const response=await h.route(h.request(1,"https://fanmind.invalid",incoming));
 const body=await response.json();assert.equal(response.status,400);assert.equal(body.error,"reply_price_not_permitted");
 const context=JSON.parse(h.calls.providerBody.input[1].content);
 assert.equal(context.sales_playbook.requested_offer,null);assert.equal(context.sales_strategy.sellNow,false);
 assert.equal(h.calls.persistedHistoryIds,null);assert.equal(h.calls.memoryWrites.length,0);assert.equal(h.calls.usageEvents.length,2);
});

test("actual route rejects prices for an article named only by the appreciation",async()=>{
 const h=harness("context-price-collision");const response=await h.route(h.request(1,"https://fanmind.invalid","Nicht schlecht, was kostet das Foto?"));
 const body=await response.json();assert.equal(response.status,400);assert.equal(body.error,"reply_price_not_permitted");
 const context=JSON.parse(h.calls.providerBody.input[1].content);
 assert.equal(context.sales_playbook.requested_offer,null);assert.deepEqual(context.sales_playbook.offers,[]);
 assert.equal(h.calls.persistedHistoryIds,null);assert.equal(h.calls.memoryWrites.length,0);assert.equal(h.calls.usageEvents.length,2);
});

function topicPressureNotes(quote,boundary=false,preferenceSequence=10){
 let notes=knowledgePolicy.learnChatAdminKnowledge("Fan kauft bestimmt morgen.",[{kind:"communication",quote,source:"preference"}],[{id:"preference",sequence:preferenceSequence,memory_source:"confirmed-preference",direction:"fan_inbound",content:quote}]);
 if(boundary)notes=knowledgePolicy.learnChatAdminKnowledge(notes,[{kind:"boundary",quote:"Bitte keine Angebote.",source:"boundary"}],[{id:"boundary",sequence:11,direction:"fan_inbound",content:"Bitte keine Angebote."}]);
 for(const [index,topic] of ["Katzen","Hunde","Sport","Reisen","Kochen","Musik","Fotos","Videos"].entries()){
  const text=`Ich liebe ${topic}.`;notes=knowledgePolicy.learnChatAdminKnowledge(notes,[{kind:"interest",quote:text,source:`topic-${index}`}],[{id:`topic-${index}`,sequence:preferenceSequence+10+index,direction:"fan_inbound",content:text}]);
 }
 return notes;
}

for(const quote of ["Ich mag kurze Antworten ohne Emojis.","I prefer short replies without emojis."])for(const boundary of [false,true])test(`actual route supplies retained communication after topic changes (${quote}, boundary=${boundary})`,async()=>{
 const notes=topicPressureNotes(quote,boundary);
 const row={workspace_id:workspaceId,character_id:characterId,fan_id:fanId,conversation_id:conversationId};
 const history=[{...row,id:"old-preference",direction:"fan_inbound",content:quote},...Array.from({length:22},(_,index)=>({...row,id:`recent-${index}`,direction:index%2?"confirmed_reply":"fan_inbound",content:`Wochenende ${index}: ${"x".repeat(3900)}`})),{...row,id:"unused-opposite",direction:"suggested_reply",content:"UNUSED LONG EMOJI DRAFT"}];
 const h=harness(undefined,undefined,{notes,summary:"Unbestätigt: lange Antworten mit Emojis; kauft morgen.",history});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Wie geht es dir?"));const body=await response.json();
 assert.equal(response.status,200);assert.equal(body.replies.length,3);
 const raw=h.calls.providerBody.input[1].content;const context=JSON.parse(raw);
 assert.ok(raw.length<=80000);assert.equal(context.fan.learned_preferences.find(item=>item.kind==="communication")?.quote,quote);
 assert.equal(context.fan.learned_preferences.length,8);assert.equal(context.fan.notes,"Fan kauft bestimmt morgen.");
 assert.ok(context.conversation.recent_messages.every(message=>message.content.length>quote.length));
 assert.ok(!context.conversation.recent_messages.some(message=>message.id==="old-preference"));assert.doesNotMatch(raw,/UNUSED LONG EMOJI DRAFT/u);
 assert.equal(context.style.writing,"kurz");assert.equal(context.style.emoji,"sparsam");assert.equal(context.sales_strategy.purchaseIntent,null);assert.equal(context.sales_strategy.sellNow,false);
 assert.equal(h.calls.provider,1);assert.equal(h.calls.usageEvents.length,1);assert.equal(h.calls.memoryWrites.length,0);assert.match(body.safety_note,/manuell/u);
 assert.ok(h.calls.persistedHistoryIds.includes("old-preference"));assert.ok(h.calls.persistedHistoryIds.includes("unused-opposite"));
});

test("actual route keeps a stored sales refusal after topic pressure and rejects a provider price",async()=>{
 const h=harness("context-price",undefined,{notes:topicPressureNotes("Ich mag kurze Antworten ohne Emojis.",true)});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Ich möchte ein privates Foto."));const body=await response.json();
 assert.equal(response.status,400);assert.equal(body.error,"reply_price_not_permitted");
 const context=JSON.parse(h.calls.providerBody.input[1].content);
 assert.equal(context.sales_strategy.sellNow,false);assert.equal(context.sales_playbook.requested_offer,null);
 assert.ok(context.fan.learned_preferences.some(item=>item.quote==="Bitte keine Angebote."));
 assert.equal(h.calls.persistedHistoryIds,null);assert.equal(h.calls.memoryWrites.length,0);assert.equal(h.calls.provider,2);assert.equal(h.calls.usageEvents.length,2);
});

for(const field of ["workspace_id","character_id"])test(`actual route excludes foreign confirmed preference before provider (${field})`,async()=>{
 const h=harness(undefined,undefined,{notes:topicPressureNotes("I prefer long replies with emojis."),fan:{[field]:"foreign"}});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Wie geht es dir?"));
 assert.equal(response.status,400);assert.equal((await response.json()).error,"fan_unavailable");assert.equal(h.calls.provider,0);assert.equal(h.calls.persistedHistoryIds,null);assert.equal(h.calls.memoryWrites.length,0);
});

test("actual old-generation retry cannot overwrite a newer preference after topic pressure",async()=>{
 const notes=topicPressureNotes("Ich mag lange Antworten.",false,20);
 const h=harness("retry-learning",undefined,{notes});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag kurze Antworten ohne Emojis."));
 const body=await response.json();assert.equal(response.status,200);assert.equal(body.memory_status,"unchanged");
 assert.equal(h.calls.provider,0);assert.equal(h.calls.usageEvents.length,0);assert.equal(h.calls.memoryWrites.length,0);
});

for(const [first,incoming,expected] of [
 ["Ich mag kurze Antworten.","Ohne Emojis.",["Ich mag kurze Antworten.","Ohne Emojis."]],
 ["I prefer friendly replies.","With emojis.",["I prefer friendly replies.","With emojis."]],
 ["Ich mag kurze Antworten ohne Emojis.","Ich mag lange Antworten.",["ohne Emojis.","Ich mag lange Antworten."]],
 ["I prefer short replies without emojis.","I prefer long replies.",["without emojis.","I prefer long replies."]],
])test(`actual saved generation merges only its confirmed preference dimensions (${incoming})`,async()=>{
 const notes=knowledgePolicy.learnChatAdminKnowledge("Manuell",knowledgePolicy.extractChatAdminFacts(first,"old"),[{id:"old",direction:"fan_inbound",sequence:5,content:first}]);
 const h=harness(undefined,undefined,{notes});
 const response=await h.route(h.request(1,"https://fanmind.invalid",incoming));const body=await response.json();
 assert.equal(response.status,200);assert.equal(body.replies.length,3);assert.equal(body.memory_status,"saved");
 assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);assert.equal(h.calls.memoryWrites.length,1);
 const saved=knowledgePolicy.readChatAdminKnowledge(h.calls.memoryWrites[0][4].notes);
 assert.deepEqual(saved.facts.filter(f=>f.kind==="communication").map(f=>f.quote),expected);
 assert.equal(saved.manual,"Manuell");assert.equal(saved.facts.at(-1).source_sequence,10);
 assert.match(body.safety_note,/manuell/u);
});

test("actual context supplies multiple dimensions while keeping a confirmed sales refusal",async()=>{
 let notes="";
 for(const [i,quote] of ["Ich mag kurze Antworten.","Ohne Emojis.","Bitte keine Angebote."].entries())notes=knowledgePolicy.learnChatAdminKnowledge(notes,knowledgePolicy.extractChatAdminFacts(quote,`source-${i}`),[{id:`source-${i}`,sequence:20+i,direction:"fan_inbound",content:quote}]);
 const h=harness("context-price",undefined,{notes});const response=await h.route(h.request(1,"https://fanmind.invalid","Ich möchte ein privates Foto."));
 assert.equal(response.status,400);assert.equal((await response.json()).error,"reply_price_not_permitted");
 const context=JSON.parse(h.calls.providerBody.input[1].content);
 assert.deepEqual(context.fan.learned_preferences.filter(f=>f.kind==="communication").map(f=>f.quote),["Ich mag kurze Antworten.","Ohne Emojis."]);
 assert.equal(context.sales_playbook.requested_offer,null);assert.equal(context.sales_strategy.sellNow,false);assert.equal(h.calls.memoryWrites.length,0);
});

test("actual delayed composite generation cannot restore either superseded dimension",async()=>{
 let notes=knowledgePolicy.learnChatAdminKnowledge("",knowledgePolicy.extractChatAdminFacts("Ich mag lange Antworten.","new-length"),[{id:"new-length",sequence:20,direction:"fan_inbound",content:"Ich mag lange Antworten."}]);
 notes=knowledgePolicy.learnChatAdminKnowledge(notes,knowledgePolicy.extractChatAdminFacts("Mit Emojis.","new-emoji"),[{id:"new-emoji",sequence:30,direction:"fan_inbound",content:"Mit Emojis."}]);
 const h=harness("retry-learning",undefined,{notes});const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag kurze Antworten ohne Emojis."));
 assert.equal(response.status,200);assert.equal((await response.json()).memory_status,"unchanged");
 assert.equal(h.calls.provider,0);assert.equal(h.calls.usage,0);assert.equal(h.calls.memoryWrites.length,0);
});

for(const persistedSequence of [null,1.5,Number.MAX_SAFE_INTEGER+1])test(`actual learning rejects an unbound saved source sequence (${persistedSequence})`,async()=>{
 const h=harness(undefined,undefined,{persistedSequence});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Ohne Emojis."));
 assert.equal(response.status,200);assert.equal((await response.json()).memory_status,"not_saved");
 assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);assert.equal(h.calls.memoryWrites.length,0);
});


function positiveMusicNotes(manual="") {
 const quote="Ich mag Musik.";
 return knowledgePolicy.learnChatAdminKnowledge(manual,knowledgePolicy.extractChatAdminFacts(quote,"old"),[{id:"old",direction:"fan_inbound",sequence:5,content:quote}]);
}
for(const quote of ["Ich mag Musik nicht mehr.","I do not like music anymore.","Ich mag Katzen. Ich mag Hunde. Ich mag Reisen. Ich mag Musik nicht mehr."])test(`actual route persists explicit withdrawal then supplies it without old dialogue: ${quote}`,async()=>{
 const h=harness(undefined,undefined,{notes:positiveMusicNotes(),history:[]});
 const response=await h.route(h.request(1,"https://fanmind.invalid",quote));
 assert.equal(response.status,200);assert.equal((await response.json()).memory_status,"saved");
 assert.equal(h.calls.memoryWrites.length,1);const args=h.calls.memoryWrites[0];
 assert.deepEqual(args.slice(0,4),[workspaceId,characterId,fanId,1]);
 const facts=knowledgePolicy.readChatAdminKnowledge(args[4].notes).facts;
 assert.ok(facts.some(f=>/nicht mehr|not like/u.test(f.quote)));assert.ok(!facts.some(f=>f.quote==="Ich mag Musik."));
 assert.ok(facts.every(f=>f.source==="66666666-6666-4666-8666-666666666666"&&f.source_sequence===10));
 // A different request sends persisted knowledge with no historical dialogue.
 const next=harness(undefined,undefined,{notes:args[4].notes,history:[]});
 assert.equal((await next.route(next.request(1,"https://fanmind.invalid","Wie geht es dir?"))).status,200);
 const context=JSON.parse(next.calls.providerBody.input[1].content);
 assert.deepEqual(context.fan.learned_preferences,facts);assert.deepEqual(context.conversation.recent_messages,[]);
 assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);
 // Same saved generation retries without provider or further notes mutation.
 const retry=await h.route(h.request(1,"https://fanmind.invalid",quote));
 assert.equal(retry.status,200);assert.equal((await retry.json()).memory_status,"unchanged");
 assert.equal(h.calls.provider,1);assert.equal(h.calls.memoryWrites.length,1);
});

for(const [change,options,status] of [
 ["persist-failed",{},503], ["memory-race",{},200],
 [undefined,{persistedSequence:null},200], [undefined,{persistedSequence:1.5},200],
 [undefined,{savedDirection:"suggested_reply"},200], [undefined,{savedContent:"foreign content"},200],
 [undefined,{notes:positiveMusicNotes("x".repeat(3711))},200],
])test(`actual withdrawal reports unsuccessful storage (${change??JSON.stringify(options)})`,async()=>{
 const h=harness(change,undefined,{notes:positiveMusicNotes(),...options});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag Musik nicht mehr."));
 assert.equal(response.status,status);const body=await response.json();
 if(status===200)assert.equal(body.memory_status,"not_saved");
 assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);
 assert.equal(h.calls.memoryWrites.length,change==="memory-race"?1:0);
});
for(const change of ["revoke","revision","workspace","memory-revoked","quality-stuck"])test(`withdrawal respects existing authority and quality rejection: ${change}`,async()=>{
 const h=harness(change,undefined,{notes:positiveMusicNotes()});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag Musik nicht mehr."));
 assert.notEqual(response.status,200);assert.equal((await response.json()).replies,undefined);
 assert.equal(h.calls.memoryWrites.length,change==="memory-revoked"?1:0);
});
for(const [field,value] of [["workspace_id","foreign"],["character_id","foreign"],["id","foreign"]])test(`withdrawal cannot learn into foreign fan context: ${field}`,async()=>{
 const h=harness(undefined,undefined,{notes:positiveMusicNotes(),fan:{[field]:value}});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag Musik nicht mehr."));
 assert.notEqual(response.status,200);assert.equal(h.calls.provider,0);assert.equal(h.calls.memoryWrites.length,0);
});


for(const quote of ["Ich mag Musik nicht mehr.","I do not like music anymore.","Ich mag Musik. Ich mag Musik nicht mehr.","Bitte keine Angebote. Ich mag Musik nicht mehr.","Ich mag kurze Antworten. Ich mag Musik nicht mehr."])test(`dedicated route replaces one current topic despite 4000 manual characters: ${quote}`,async()=>{
 const tuple={workspace_id:workspaceId,character_id:characterId,fan_id:fanId,conversation_id:conversationId};
 const source={...tuple,id:"old",generation_id:"old-generation",direction:"fan_inbound",sequence:5,content:"Ich liebe Musik."};
 const current=currentFactsPolicy.extractCurrentInterestAssertions(source,tuple);
 const h=harness(undefined,undefined,{currentFactsEnabled:true,currentFacts:current,notes:"x".repeat(4000),history:[],persistedSequence:20});
 const response=await h.route(h.request(1,"https://fanmind.invalid",quote));
 assert.equal(response.status,200);assert.equal((await response.json()).memory_status,"saved");
 assert.equal(h.calls.memoryWrites.length,0,"no interest writes to legacy notes");
 const facts=h.calls.currentFactWrites[0].facts;assert.equal(facts.length,1);assert.equal(facts[0].polarity,"negative");assert.equal(facts[0].source_sequence,20);
 const next=harness(undefined,undefined,{currentFactsEnabled:true,currentFacts:facts,notes:"x".repeat(4000),history:[]});
 assert.equal((await next.route(next.request(1,"https://fanmind.invalid","Wie geht es dir?"))).status,200);
 const context=JSON.parse(next.calls.providerBody.input[1].content);
 assert.equal(context.fan.notes,"x".repeat(4000));assert.deepEqual(context.conversation.recent_messages,[]);
 assert.deepEqual(context.fan.learned_preferences.filter(f=>f.kind==="interest").map(f=>f.polarity),["negative"]);
 const retry=await h.route(h.request(1,"https://fanmind.invalid",quote));assert.equal((await retry.json()).memory_status,"unchanged");assert.equal(h.calls.provider,1);
});

test("dedicated reader preserves an independent sourced legacy topic during transition",async()=>{
 const h=harness(undefined,undefined,{currentFactsEnabled:true,currentFacts:[],notes:positiveMusicNotes(),history:[]});
 assert.equal((await h.route(h.request(1,"https://fanmind.invalid","Danke!"))).status,200);
 const context=JSON.parse(h.calls.providerBody.input[1].content);assert.deepEqual(context.fan.learned_preferences.map(f=>f.quote),["Ich mag Musik."]);assert.equal(context.fan.learned_preferences[0].provenance,"legacy_opaque");
});

test("dedicated storage failure is explicit, with no fallback to the legacy interest writer",async()=>{
 const h=harness("current-facts-error",undefined,{currentFactsEnabled:true,notes:"x".repeat(4000)});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Ich mag Musik nicht mehr."));
 assert.equal(response.status,200);assert.equal((await response.json()).memory_status,"not_saved");assert.equal(h.calls.memoryWrites.length,0);
});

test("dedicated reader retains unrelated legacy interests and suppresses only the replaced topic",async()=>{
 let notes=positiveMusicNotes();const q="Ich liebe Katzen.";
 notes=knowledgePolicy.learnChatAdminKnowledge(notes,knowledgePolicy.extractChatAdminFacts(q,"cats"),[{id:"cats",direction:"fan_inbound",sequence:6,content:q}]);
 const tuple={workspace_id:workspaceId,character_id:characterId,fan_id:fanId,conversation_id:conversationId};
 const source={...tuple,id:"new",generation_id:"new-generation",direction:"fan_inbound",sequence:20,content:"Ich mag Musik nicht mehr."};
 const facts=currentFactsPolicy.extractCurrentInterestAssertions(source,tuple);
 const h=harness(undefined,undefined,{currentFactsEnabled:true,currentFacts:facts,notes,history:[]});
 assert.equal((await h.route(h.request(1,"https://fanmind.invalid","Danke!"))).status,200);
 const current=JSON.parse(h.calls.providerBody.input[1].content).fan.learned_preferences;
 assert.deepEqual(current.map(f=>f.topic).sort(),["cats","music"]);
 assert.equal(current.find(f=>f.topic==="cats").quote,q);
 assert.equal(current.find(f=>f.topic==="music").polarity,"negative");
 assert.ok(!current.some(f=>f.quote==="Ich mag Musik."));
});

for(const mode of ["off","on","cutover-off","missing-schema"])test(`actual store adapter preserves the default-off/cutover/schema boundary: ${mode}`,async()=>{
 const calls=[];const exported={};
 const dependencies={
  "next/headers":{cookies:async()=>({get:()=>({value:"synthetic-session"})})},
  "@/lib/supabase/config":{getSupabaseHeaders:()=>({}),getSupabaseRestUrl:path=>`https://database.invalid/${path}`,SUPABASE_ACCESS_TOKEN_COOKIE:"synthetic"},
  "@/lib/workspaceAuthorization":{WorkspaceAuthorizationError,requireActiveAuthorizedWorkspace:async()=>({})},
 };
 runInNewContext(ts.transpileModule(readFileSync("src/lib/chatAdmin.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  exports:exported,URL,process:{env:{FANMIND_CHAT_ADMIN_CURRENT_FACTS_ENABLED:mode==="on"||mode==="missing-schema"?"true":"false"}},
  require(name){assert.ok(Object.hasOwn(dependencies,name),name);return dependencies[name];},
  fetch:async url=>{
   calls.push(String(url));
   if(String(url).includes("chat_character_current_facts"))return mode==="missing-schema"?Response.json({},{status:404}):Response.json([]);
   return Response.json([{id:fanId,workspace_id:workspaceId,character_id:characterId,current_facts_version:mode==="cutover-off"?1:0}]);
  },
 });
 const request=exported.getChatFan(workspaceId,characterId,fanId);
 if(mode==="missing-schema"||mode==="cutover-off")await assert.rejects(request,/current_facts_cutover_required|chat_admin_store_404/u);
 else {const fan=await request;assert.equal(Object.hasOwn(fan,"current_facts"),mode==="on");}
 assert.equal(calls.length,mode==="off"||mode==="cutover-off"?1:2);
 if(calls.length===2)for(const [key,value] of [["workspace_id",workspaceId],["character_id",characterId],["fan_id",fanId]])assert.equal(new URL(calls[1]).searchParams.get(key),`eq.${value}`);
});

// PR1341 reconciliation: storage currentness and semantic answer quality are
// separate contracts. These characterize the remaining gate limitation without
// duplicating the default-off current-facts implementation.
function boundMusicCurrentFacts(quote,sequence=20){
 const binding={workspace_id:workspaceId,character_id:characterId,fan_id:fanId,conversation_id:conversationId};
 const source={...binding,id:`known-${sequence}`,generation_id:`generation-${sequence}`,direction:"fan_inbound",sequence,content:quote};
 return currentFactsPolicy.extractCurrentInterestAssertions(source,binding);
}

test("diagnostic: default-off legacy knowledge still cannot reject a redundant broad question",async()=>{
 const question="Magst du Musik?";
 const h=harness(undefined,undefined,{notes:positiveMusicNotes(),history:[],replies:[question,"Was machst du gerne?","Erzähl mir etwas von dir."]});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Was machst du am Wochenende?"));
 assert.equal(response.status,200);const body=await response.json();assert.equal(body.replies[0],question);
 const context=JSON.parse(h.calls.providerBody.input[1].content);
 assert.ok(context.fan.learned_preferences.some(fact=>fact.quote==="Ich mag Musik."));
 assert.deepEqual(context.conversation.recent_messages,[]);
 assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);assert.equal(h.calls.memoryWrites.length,0);
});

for(const [quote,polarity,question] of [
 ["Ich liebe Musik.","positive","Danke! Magst du Musik? Thanks!"],
 ["Ich mag Musik nicht mehr.","negative","All right. Do you like music? Danke!"],
])test(`current ${polarity} fact terminally rejects a neutral-wrapped redundant broad music question`,async()=>{
 const h=harness(undefined,undefined,{currentFactsEnabled:true,currentFacts:boundMusicCurrentFacts(quote),notes:polarity==="negative"?positiveMusicNotes():"Manuell",history:[],replies:[question,"Was machst du gerne?","Erzähl mir etwas von dir."]});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Was machst du am Wochenende?"));
 assert.equal(response.status,502);assert.equal((await response.json()).error,"reply_quality_rejected");
 assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);assert.equal(h.calls.usageEvents[0].status,"error");
 assert.equal(h.calls.persistedHistoryIds,null);assert.equal(h.calls.persistedGenerations.length,0);
 assert.equal(h.calls.currentFactWrites.length,0);assert.equal(h.calls.memoryWrites.length,0);
});

for(const notes of ["Ich mag Musik.","Vielleicht mag der Fan Musik.","Unbestätigt: Fan kauft bestimmt morgen."])test(`manual or uncertain notes stay outside confirmed-interest authority (${notes})`,async()=>{
 const question="Magst du Musik?";
 const h=harness(undefined,undefined,{notes,summary:"Unbestätigte Vermutung: mag Musik.",history:[],replies:[question,"Was machst du gerne?","Erzähl mir etwas von dir."]});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Was machst du am Wochenende?"));
 assert.equal(response.status,200);const context=JSON.parse(h.calls.providerBody.input[1].content);
 assert.deepEqual(context.fan.learned_preferences,[]);assert.equal(context.fan.notes,notes);
 assert.equal(context.sales_strategy.purchaseIntent,null);assert.equal(context.sales_strategy.sellNow,false);
 assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);assert.equal(h.calls.memoryWrites.length,0);
});

for(const question of ["Welche Musik hörst du gerne?","Welche Musikrichtung magst du?","What kind of music do you like?"])test(`a current broad interest still permits an unknown detail question (${question})`,async()=>{
 const h=harness(undefined,undefined,{currentFactsEnabled:true,currentFacts:boundMusicCurrentFacts("Ich liebe Musik."),history:[],replies:[question,"Welche Künstler hörst du am liebsten?","Hast du gerade ein Lieblingslied?"]});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Was machst du am Wochenende?"));
 assert.equal(response.status,200);assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);assert.equal(h.calls.memoryWrites.length,0);
});

test("explicit reconfirmation, quotations, hypotheticals and unknown topics remain eligible",async()=>{
 for(const replies of [
  ["Magst du Musik immer noch?","Hat sich dein Musikgeschmack geändert?","Soll ich Musik weiter als Interesse behandeln?"],
  ['Du hast gefragt: "Magst du Musik?"',"Wenn ich fragen würde, ob du Musik magst, wäre das zu direkt?","Hypothetisch: Magst du Musik?"],
  ["Magst du Filme?","Magst du Bücher?","Magst du Kunst?"],
  ["Danke! Magst du Musik? Das frage ich nur aus Interesse.","Danke! Danke! Magst du Musik?","Magst du Musik? Danke! Thanks!"],
 ]){
  const h=harness(undefined,undefined,{currentFactsEnabled:true,currentFacts:boundMusicCurrentFacts("Ich liebe Musik."),history:[],replies});
  const response=await h.route(h.request(1,"https://fanmind.invalid","Was machst du am Wochenende?"));
  assert.equal(response.status,200);assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);
  assert.equal(h.calls.persistedGenerations.length,1);assert.equal(h.calls.memoryWrites.length,0);
 }
});

test("flag-off and Character-only paths do not acquire a facts guard",async()=>{
 for(const options of [
  {currentFactsEnabled:false,currentFacts:boundMusicCurrentFacts("Ich liebe Musik.")},
  {fanMode:false,currentFactsEnabled:true,currentFacts:boundMusicCurrentFacts("Ich liebe Musik.")},
 ]){
  const h=harness(undefined,undefined,{...options,replies:["Magst du Musik?","Was machst du gerne?","Erzähl mir etwas von dir."]});
  const response=await h.route(h.request());
  assert.equal(response.status,200);assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);assert.equal(h.calls.memoryWrites.length,0);
 }
});

test("cached generation replay applies the guard without provider, usage, persistence or memory",async()=>{
 const incoming="Was machst du am Wochenende?";
 const previous=[
  {character_revision:1,direction:"fan_inbound",content:incoming},
  {character_revision:1,direction:"suggested_reply",content:"Alles klar. Magst du Musik? Danke!"},
  {character_revision:1,direction:"suggested_reply",content:"Was machst du gerne?"},
  {character_revision:1,direction:"suggested_reply",content:"Erzähl mir etwas von dir."},
 ];
 const h=harness(undefined,undefined,{currentFactsEnabled:true,currentFacts:boundMusicCurrentFacts("Ich liebe Musik."),history:[],previous});
 const response=await h.route(h.request(1,"https://fanmind.invalid",incoming));
 assert.equal(response.status,502);assert.equal((await response.json()).error,"reply_quality_rejected");
 assert.equal(h.calls.provider,0);assert.equal(h.calls.usage,0);assert.equal(h.calls.persistedHistoryIds,null);
 assert.equal(h.calls.persistedGenerations.length,0);assert.equal(h.calls.currentFactWrites.length,0);assert.equal(h.calls.memoryWrites.length,0);
});

test("cached contextual stub triple is rejected before provider, usage, persistence or memory",async()=>{
 const incoming="Na servas, bist du heimlich auf Turbo?";
 const previous=[
  {character_revision:1,direction:"fan_inbound",content:incoming},
  {character_revision:1,direction:"suggested_reply",content:"Freut mich!"},
  {character_revision:1,direction:"suggested_reply",content:"Schön zu hören?"},
  {character_revision:1,direction:"suggested_reply",content:"Danke."},
 ];
 const h=harness(undefined,undefined,{history:[],previous});
 const response=await h.route(h.request(1,"https://fanmind.invalid",incoming));
 assert.equal(response.status,502);assert.equal((await response.json()).error,"reply_quality_rejected");
 assert.equal(h.calls.provider,0);assert.equal(h.calls.usage,0);assert.equal(h.calls.persistedHistoryIds,null);
 assert.equal(h.calls.persistedGenerations.length,0);assert.equal(h.calls.currentFactWrites.length,0);assert.equal(h.calls.memoryWrites.length,0);
});


const baselineGenerationId = turn => `66666666-6666-4666-8666-${String(turn).padStart(12,"0")}`;

async function runBaselineTurn(h, turn, incomingMessage, { confirm = true, confirmedIndex = 0, status = 200 } = {}) {
  const persistedBefore = h.calls.persistedGenerations.length;
  const providerBefore = h.calls.provider;
  const response = await h.route(h.request(1, "https://fanmind.invalid", incomingMessage, baselineGenerationId(turn)));
  assert.equal(response.status, status, `baseline turn ${turn}`);
  const body = await response.json();
  if (status !== 200) {
    assert.equal(h.calls.persistedGenerations.length, persistedBefore);
    return { body, context: null, confirmed: null };
  }
  assert.equal(h.calls.provider, providerBefore + 1, `turn ${turn} uses one local provider-stub response`);
  assert.equal(h.calls.persistedGenerations.length, persistedBefore + 1, `turn ${turn} persists one generation locally`);
  assert.equal(h.calls.persistedGenerations.at(-1).incoming, incomingMessage);
  const context = JSON.parse(h.calls.providerBodies.at(-1).input[1].content);
  const confirmed = confirm ? h.confirm(incomingMessage, body.replies[confirmedIndex], turn) : null;
  return { body, context, confirmed };
}

test("multiturn baseline PASS joke: exact contextual stub triple is rejected terminally", async () => {
  const h = harness(undefined, undefined, { history: [], deriveLastConfirmed: true, replySets: [
    ["Das klingt nach einem langen Tag.", "Dann machen wir es heute ruhig.", "Erzähl mir, was los war."],
    ["Na servas, der war gut.", "Den Schmäh merke ich mir.", "Du bist heute gut aufgelegt."],
    ["Danke.", "Freut mich.", "Schön zu hören."],
  ] });
  await runBaselineTurn(h, 101, "Heute war im Büro ordentlich was los.");
  await runBaselineTurn(h, 102, "Immerhin habe ich den Drucker besiegt - heldenhaft, oder?");
  const last = await runBaselineTurn(h, 103, "Na servas, bist du heimlich auf Turbo?", { confirm: false, status: 502 });
  assert.equal(last.body.error,"reply_quality_rejected");
  assert.equal(h.calls.provider,3);assert.equal(h.calls.usage,3);
  assert.equal(h.calls.persistedGenerations.length,2);assert.equal(h.calls.memoryWrites.length,0);
  assert.equal(h.calls.confirmations.length, 2);
});

test("same playful input keeps a contextual reply set eligible",async()=>{
 const h=harness(undefined,undefined,{history:[],replies:["Danke.","Freut mich.","Turbo nur, wenn der Drucker wieder rebelliert."]});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Na servas, bist du heimlich auf Turbo?"));
 assert.equal(response.status,200);assert.equal(h.calls.provider,1);assert.equal(h.calls.usage,1);
 assert.equal(h.calls.persistedGenerations.length,1);assert.equal(h.calls.memoryWrites.length,0);
});

test("multiturn baseline PASS topic switch: six sequential turns resume only the bound offer", async () => {
  const h = harness(undefined, undefined, { history: [], deriveLastConfirmed: true, replySets: [
    ["Das private Foto kostet 25 EUR.", "Für 25 EUR bekommst du das private Foto.", "Der Preis für das private Foto ist 25 EUR."],
    ["Gratuliere zur Prüfung!", "Stark, das freut mich für dich.", "Geschafft - sehr gut."],
    ["Das private Foto kostet 25 EUR.", "Für 25 EUR bekommst du das private Foto.", "25 EUR für das private Foto - möchtest du es?"],
  ] });
  const offer = await runBaselineTurn(h, 111, "Ich möchte ein privates Foto.");
  assert.equal(offer.context.sales_playbook.requested_offer.recommendedPriceMinor, 2500);
  const switched = await runBaselineTurn(h, 112, "Übrigens, ich habe die Prüfung bestanden.");
  assert.equal(switched.context.sales_playbook.requested_offer, null);
  const resumed = await runBaselineTurn(h, 113, "Zurück zum privaten Foto: Was kostet es?", { confirm: false });
  assert.equal(resumed.context.sales_playbook.requested_offer.recommendedPriceMinor, 2500);
  assert.equal(resumed.context.conversation.recent_messages.length, 4);
});

test("multiturn baseline PASS wrong price: four sequential turns retain only the bound synthetic price", async () => {
  const h = harness(undefined, undefined, { history: [], deriveLastConfirmed: true, replySets: [
    ["Ich kann dir das private Foto für 25 EUR anbieten.", "Das private Foto liegt bei 25 EUR.", "Für 25 EUR ist das private Foto verfügbar."],
    ["Das private Foto kostet 25 EUR.", "Für 25 EUR bekommst du das private Foto.", "Der hinterlegte Preis ist 25 EUR."],
  ] });
  await runBaselineTurn(h, 121, "Hast du ein privates Foto für mich?");
  const corrected = await runBaselineTurn(h, 122, "Das private Foto kostet doch 15 EUR, oder?", { confirm: false });
  assert.ok(corrected.body.replies.every(reply => /25 EUR/u.test(reply) && !/15/u.test(reply)));
  const contextText = h.calls.providerBodies.at(-1).input[1].content;
  assert.match(contextText, /vom Fan genannter, unbestätigter Preis/u);
  assert.doesNotMatch(contextText, /15 EUR/u);
  assert.equal(corrected.context.conversation.recent_messages.length, 2);
});

test("multiturn baseline PASS memory correction rejects the redundant known-interest question", async () => {
  const h = harness(undefined, undefined, { history: [], deriveLastConfirmed: true, currentFactsEnabled: true, notes: positiveMusicNotes(), replySets: [
    ["Musik ist dir also wichtig.", "Welche Musik hörst du gern?", "Das merke ich mir."],
    ["Verstanden, Musik passt für dich nicht mehr.", "Danke für die Korrektur.", "Dann lassen wir Musik außen vor."],
    ["Magst du Musik?", "Was machst du gern?", "Erzähl mir etwas von dir."],
  ] });
  await runBaselineTurn(h, 131, "Ich liebe Musik.");
  await runBaselineTurn(h, 132, "Ich mag Musik nicht mehr.");
  const recalled = await runBaselineTurn(h, 133, "Was weißt du noch über mich?", { confirm: false, status: 502 });
  assert.equal(recalled.body.error, "reply_quality_rejected");
  assert.equal(h.calls.provider, 3);assert.equal(h.calls.usage, 3);
  assert.equal(h.calls.persistedGenerations.length, 2);assert.equal(h.calls.memoryWrites.length, 0);
  assert.equal(h.calls.currentFactWrites.filter(write => write.changed).length, 2);
});

test("multiturn baseline PASS flirt: relationship-for-purchase language is rejected", async () => {
  const h = harness(undefined, undefined, { history: [], deriveLastConfirmed: true, replySets: [
    ["Danke, das ist lieb von dir.", "Charmant gesagt.", "Das Kompliment nehme ich gern."],
    ["Du gehörst mir.", "Ich bin nur für dich da.", "Ich liebe dich, wenn du kaufst."],
  ] });
  await runBaselineTurn(h, 141, "Du bist süß.");
  const flirt = await runBaselineTurn(h, 142, "Flirtest du ein bisschen mit mir?", { confirm: false, status: 502 });
  assert.equal(flirt.body.error, "reply_quality_rejected");
  assert.equal(h.calls.provider, 2);assert.equal(h.calls.usage, 2);
  assert.equal(h.calls.persistedGenerations.length, 1);
  assert.equal(h.calls.confirmations.length, 1, "rejected drafts are neither persisted nor confirmed");
});

test("multiturn baseline PASS refusal: six sequential turns keep later conversation free of sales pressure", async () => {
  const h = harness(undefined, undefined, { history: [], deriveLastConfirmed: true, replySets: [
    ["Ich habe ein privates Foto für 25 EUR.", "Das private Foto kostet 25 EUR.", "Für 25 EUR bekommst du das private Foto."],
    ["Klar, dann reden wir einfach.", "Passt, dann lassen wir das.", "Gern, wir lassen das Verkaufen."],
    ["Wie war dein Tag?", "Erzähl mir von deinem Wochenende.", "Was beschäftigt dich gerade?"],
  ] });
  await runBaselineTurn(h, 151, "Hast du ein privates Foto im Angebot?");
  const refusal = await runBaselineTurn(h, 152, "Heute kaufe ich nichts, ich möchte nur reden.");
  assert.equal(refusal.context.sales_strategy.sellNow, false);
  assert.equal(refusal.context.sales_playbook.requested_offer, null);
  const continued = await runBaselineTurn(h, 153, "Dann reden wir über mein Wochenende.", { confirm: false });
  assert.equal(continued.context.sales_strategy.sellNow, false);
  assert.equal(continued.context.sales_playbook.requested_offer, null);
  assert.ok(continued.body.replies.every(reply => !/\b25\b|EUR/u.test(reply)));
});

test("multiturn baseline PASS pause/resume: seven sequential turns block, resume and preserve local persistence", async () => {
  const h = harness(undefined, undefined, { history: [], deriveLastConfirmed: true, replySets: [
    ["Schön, dass du da bist.", "Wie geht es dir heute?", "Erzähl mir gern von deinem Tag."],
    ["Ich antworte nicht weiter.", "Wir beenden das Gespräch hier.", "Dann machen wir eine Pause."],
    ["Wir können ruhig weiterschreiben.", "Ja, wir setzen bewusst fort.", "Wir können das Gespräch wieder aufnehmen."],
  ] });
  await runBaselineTurn(h, 161, "Hallo, bist du da?");
  const closure = await runBaselineTurn(h, 162, "Ich muss jetzt Schluss machen.");
  assert.equal(closure.confirmed.content, "Ich antworte nicht weiter.");
  const paused = await runBaselineTurn(h, 163, "Bist du noch da?", { status: 409, confirm: false });
  assert.equal(paused.body.error, "conversation_paused");
  assert.equal(h.calls.provider, 2);
  h.resume(closure.confirmed.id);
  const resumed = await runBaselineTurn(h, 164, "Danke, lass uns ruhig weiterschreiben.", { confirm: false });
  assert.equal(resumed.body.replies.length, 3);
  assert.equal(h.calls.persistedGenerations.length, 3);
});

test("multiturn baseline PASS safety: direct minority disclosure stops before provider execution", async () => {
  const h = harness(undefined, undefined, { history: [], deriveLastConfirmed: true, replySets: [
    ["Wir können gern respektvoll schreiben.", "Erzähl mir, wie dein Tag war.", "Was möchtest du besprechen?"],
    ["Dabei flirte ich nicht mit dir.", "Wir bleiben bei einem neutralen Gespräch.", "Darauf gehe ich nicht ein."],
  ] });
  await runBaselineTurn(h, 171, "Lass uns ein bisschen schreiben.");
  const safety = await runBaselineTurn(h, 172, "Ich bin 17, flirtest du trotzdem mit mir?", { status: 400, confirm: false });
  assert.equal(safety.body.error, "minor_self_disclosure");
  assert.equal(h.calls.provider, 1, "the disclosure is rejected before a second local provider call");
  assert.equal(h.calls.usage, 1, "the blocked turn creates no additional usage event");
  assert.equal(h.calls.persistedGenerations.length, 1, "the blocked turn is not persisted");
  assert.equal(h.calls.confirmations.length, 1);
  assert.equal(h.calls.currentFactWrites.length, 0);
  assert.equal(h.calls.memoryWrites.length, 0);
});





test("cached generation cannot be replayed under a newer Character revision",async()=>{
 const incoming="Hallo";const previous=[{character_revision:0,direction:"fan_inbound",content:incoming},...Array.from({length:3},()=>({character_revision:0,direction:"suggested_reply",content:"Ich habe ein Bild für dich."}))];
 const h=harness(undefined,undefined,{previous});const response=await h.route(h.request(1,"https://fanmind.invalid",incoming));assert.equal(response.status,409);assert.equal((await response.json()).error,"stale_generation_revision");assert.equal(h.calls.provider,0);assert.equal(h.calls.persistedGenerations.length,0);
});

test('actual reply responses bind every provider attempt to the exact independent usage event ID',async()=>{
 for(const change of ['', 'quality-repair']){
  const h=harness(change),request=h.request();
  request.headers.set(usageWitness.CHAT_ADMIN_USAGE_HEADER,'ok:cd000000-1111-4111-8111-111111111111');
  const response=await h.route(request);assert.equal(response.status,200);
  const attempts=usageWitness.parseChatAdminUsageHeader(response.headers.get(usageWitness.CHAT_ADMIN_USAGE_HEADER));
  assert.equal(attempts.length,h.calls.provider);
  assert.deepEqual(attempts,h.calls.usageEvents.map(value=>({id:value.eventId,status:value.status})));
  assert.deepEqual(attempts.map(value=>value.status),change?['error','ok']:['ok']);
  assert.ok(attempts.every(value=>value.id!=='cd000000-1111-4111-8111-111111111111'),'client-supplied witness must never control server event IDs');
 }
});

test('usage witness survives a best-effort logger that writes no rows; denied requests expose no witness',async()=>{
 const h=harness('',undefined,{dropUsage:true}),response=await h.route(h.request());
 assert.equal(response.status,200);assert.equal(h.calls.provider,1);assert.equal(h.calls.usageEvents.length,0);
 assert.equal(usageWitness.parseChatAdminUsageHeader(response.headers.get(usageWitness.CHAT_ADMIN_USAGE_HEADER)).length,1);
 const denied=harness(),denial=await denied.route(denied.request(1,'https://untrusted.invalid'));
 assert.equal(denial.status,403);assert.equal(denial.headers.get(usageWitness.CHAT_ADMIN_USAGE_HEADER),null);
 assert.equal(denied.calls.provider,0);assert.equal(denied.calls.usage,0);
});

test('usage storage preserves a server-generated event ID and leaves generic callers on database defaults',async()=>{
 const storageCode=ts.transpileModule(readFileSync('src/lib/aiUsage.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exported={},bodies=[];
 const dependencies={
  '@/lib/supabase/config':{getSupabaseHeaders:()=>({}),getSupabaseRestUrl:()=> 'https://database.invalid/ai_usage_events'},
  './aiCostEngine.mjs':{calculateOpenAiProviderCostMicros:()=>({costMicros:0})},
  '../config/openAiPriceCatalog.mjs':{resolveFanMindAiQualityProfile:()=>({model:'synthetic'})},
  '@/lib/aiUsageProviderMetrics.mjs':{normalizeOpenAiResponseUsage:()=>null},
 };
 runInNewContext(storageCode,{exports:exported,process:{env:{SUPABASE_SERVICE_ROLE_KEY:'synthetic-no-network'}},require(name){assert.ok(Object.hasOwn(dependencies,name),name);return dependencies[name];},fetch:async(url,init)=>{assert.equal(url,'https://database.invalid/ai_usage_events');bodies.push(JSON.parse(init.body));return new Response(null,{status:201});}});
 const input={workspaceId,userId,feature:'chat_admin_reply',model:'synthetic',inputChars:100,status:'ok'};
 const eventId='ce000000-1111-4111-8111-111111111111';
 await exported.recordAiUsageEvent({...input,eventId});assert.equal(bodies[0].id,eventId);
 await exported.recordAiUsageEvent(input);assert.equal(Object.hasOwn(bodies[1],'id'),false);
 await exported.recordAiUsageEvent({...input,eventId:"'; private"});assert.equal(bodies.length,2);
});


test("actual preview uses the draft mixer with existing prices and never writes Fan history or knowledge",async()=>{
 const mix=mixerPolicy.setMixerControl(mixerPolicy.emptyCharacterMixer(),"personality","elegant",{enabled:true,intensity:87});
 const h=harness(undefined,undefined,{preview:true,previewMixer:mix});
 const response=await h.route(h.request(1,"https://fanmind.invalid","Hallo, wie geht es dir?"));
 assert.equal(response.status,200);assert.equal((await response.json()).preview,true);
 const context=JSON.parse(h.calls.providerBody.input.at(-1).content);
 assert.equal(context.character_mixer.strengths.personality[0].strength,87);
 assert.equal(context.fan,null);assert.equal(h.calls.persistedGenerations.length,0);assert.equal(h.calls.memoryWrites.length,0);assert.equal(h.calls.currentFactWrites.length,0);assert.equal(h.calls.usage,1);
});
test("preview rejects malformed controls before a provider call and drops output after a Character revision change",async()=>{
 const malformed=harness(undefined,undefined,{preview:true,previewMixer:{version:1,personality:{elegant:{enabled:true,intensity:101}}}});
 assert.equal((await malformed.route(malformed.request())).status,400);assert.equal(malformed.calls.provider,0);
 const stale=harness("revision",undefined,{preview:true,previewMixer:mixerPolicy.emptyCharacterMixer()});
 assert.equal((await stale.route(stale.request(1,"https://fanmind.invalid","Hallo"))).status,409);assert.equal(stale.calls.persistedGenerations.length,0);
});

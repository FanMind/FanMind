import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import * as policy from './publicSupportPolicy.mjs';
import * as capacity from './capacityRegistrationPolicy.mjs';

function load(file,deps={}){const exports={};runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>{if(n in deps)return deps[n];throw Error('unexpected '+n);},process:{env:{}},Headers,Request,URL});return exports;}
const knowledge=load('src/lib/supportKnowledge.ts',{'@/lib/publicSupportPolicy.mjs':policy,'@/lib/capacityRegistrationPolicy.mjs':capacity});
const german=/[äöüß]|\b(?:und|nicht|kannst|deine|findest|unter|Dazu|Dort)\b/iu;

// The real route and the real knowledge; only identity, storage and the AI pipeline are synthetic.
function conversation(){
 let turns=[];const forwarded=[];
 const route=load('src/app/api/support/conversation/route.ts',{
  'next/server':{NextRequest:Request,NextResponse:{json:(body,o={})=>({body,status:o.status??200})}},
  '@/lib/supportAIConsentPolicy':{persistentSupportConsentEnabled:()=>false},
  '@/lib/supportAIConsentServer':{},
  '@/lib/supportContinuityServer':{supportCustomer:async()=>({actor:'a',workspace:'w',scope:'own'}),readSupportConversation:async()=>turns},
  '@/lib/supportCentreServer':{supportCentreEnabled:()=>true,supportCentreDatabase:async(_,b)=>{turns=[...turns,{request_id:b.p_request,question:b.p_question,answer:b.p_answer,unanswered:b.p_unanswered}];}},
  '@/lib/supportCentreRequest':{readSupportRequest:async r=>r.json()},
  '@/lib/supportCentrePolicy':{isSupportUuid:()=>true},
  '@/lib/sharedRateLimit':{consumeSharedRateLimit:async()=>({allowed:true})},
  '@/lib/httpMutationPolicy.mjs':{isTrustedFanMindMutationRequest:()=>true},
  '@/lib/supportHistoryPolicy':{isRetiredCreatorSupportTurn:()=>false},
  '@/lib/supportKnowledge':knowledge,
  '@/lib/publicSupportPolicy.mjs':policy,
  '@/lib/customerHelp':{isAiHelpOn:()=>true,markCustomerHelp:request=>request},
  '../../public-support/route':{POST:async r=>{forwarded.push(await r.json());return new Response(JSON.stringify({reply:'synthetic'}));}},
 });
 let n=0;
 const ask=async(question,extra={})=>{const r=await route.POST(new Request('https://example.test/api/support/conversation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:`r${++n}`,scope:'own',question,context:'support',...extra})}));return {status:r.status,turn:r.body.turns?.at(-1)};};
 return {ask,forwarded};
}

test('English pages receive English answers for every knowledge topic',async()=>{
 const {ask}=conversation();
 for(const [question,expected] of [
  ['What does FanMind cost?',policy.publicSupportPricingReply('en')],
  ['Can I connect my private Facebook profile?',policy.publicSupportFacebookGuidance('en')],
  ['I forgot my password',/\/login.*\/register/u],
  ['How do I sign up?',/\/login.*\/register/u],
  ['How do I connect a channel?',/\/channels/u],
  ['Instagram',/\/channels/u],
  ['Which features are there?',/\/inbox.*\/support/u],
 ]){
  const {status,turn}=await ask(question,{language:'en'});
  assert.equal(status,200,question);assert.equal(turn.unanswered,false,question);
  if(typeof expected==='string')assert.equal(turn.answer,expected);else assert.match(turn.answer,expected);
  assert.doesNotMatch(turn.answer,german,question);
 }
 const unknown=await ask('What is the weather?',{language:'en'});
 assert.equal(unknown.turn.unanswered,true);assert.doesNotMatch(unknown.turn.answer,german);
 // The page language decides, also for a German question.
 assert.equal((await ask('Was kostet das Paket?',{language:'en'})).turn.answer,policy.publicSupportPricingReply('en'));
});

test('German pages keep their exact answers, with and without the language field',async()=>{
 const {ask}=conversation();
 for(const [question,answer,unanswered] of [
  ['Was kostet ein Paket?',capacity.capacityPricingKnowledge(),false],
  ['Facebook',policy.publicSupportFacebookGuidance('de'),false],
  ['Passwort vergessen','Die Anmeldung findest du unter /login, die Registrierung unter /register. Nutze bei einem vergessenen Passwort die Passwort-Wiederherstellung der Anmeldung. Teile hier niemals Passwörter oder Zugangsschlüssel.',false],
  ['Kanal verbinden',`${policy.publicSupportReplyWorkflow('de')} Unter /channels kannst du deine eigenen Verbindungen verwalten. Die Hilfe bietet eine lesende Diagnose und Nachprüfung. Eine neue Provider-Anmeldung oder Rechteänderung erfolgt nur über die vorgesehenen Verbindungseinstellungen. Ungelöste Probleme kannst du ausdrücklich an den Support übergeben.`,false],
  ['Hilfe',`FanMind bündelt Kontakte und Gespräche und unterstützt mit Antwortvorschlägen. ${policy.publicSupportReplyWorkflow('de')} Im Dashboard findest du die Übersicht, unter /inbox die Nachrichten und unter /support weitere Hilfe.`,false],
  ['What is the weather?','Dazu habe ich keine verlässliche Produktinformation. Ich erfinde keine Antwort. Du kannst den gespeicherten Verlauf mit deiner Zustimmung an den Support übergeben.',true],
 ])for(const extra of [{},{language:'de'}]){
  const {turn}=await ask(question,extra);
  assert.equal(turn.answer,answer);assert.equal(turn.unanswered,unanswered);
 }
});

test('the consented AI path forwards the page language and prices follow it',async()=>{
 const {ask,forwarded}=conversation();
 await ask('How do I review an answer?',{aiConsent:true,language:'en'});
 await ask('Wie prüfe ich eine Antwort?',{aiConsent:true});
 assert.deepEqual(forwarded.map(f=>f.language),['en','de']);
 assert.equal((await ask('What is the price?',{aiConsent:true,language:'en'})).turn.answer,policy.publicSupportPricingReply('en'));
 assert.equal((await ask('Was ist der Preis?',{aiConsent:true})).turn.answer,policy.publicSupportPricingReply('de'));
 assert.equal(forwarded.length,2);
});

test('unknown languages are rejected before anything is stored',async()=>{
 const {ask}=conversation();
 for(const language of ['fr','',null,1])assert.equal((await ask('Hilfe',{language})).status,400);
});

test('the chat sends its page language only on English pages, so the German request stays identical',()=>{
 const source=readFileSync('src/components/SupportConversation.tsx','utf8');
 assert.match(source,/scope,aiConsent,\.\.\.\(locale==="en"\?\{language:locale\}:\{\}\)\}/u);
});

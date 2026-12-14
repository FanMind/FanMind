import * as mixerPolicy from "../src/lib/chatAdminMixer.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import * as mediaPolicy from "../src/lib/chatAdminMediaPolicy.mjs";
import * as mediaCatalogue from "../src/lib/chatAdminMediaCatalogue.mjs";
import * as knowledgePolicy from "../src/lib/chatAdminKnowledge.mjs";
import * as templatesPolicy from "../src/lib/chatAdminTemplatesPolicy.mjs";
import * as replyIntentPolicy from "../src/lib/chatAdminReplyIntentPolicy.mjs";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = readFileSync("src/app/chatadmin/ChatAdminClient.tsx", "utf8");
const styles = readFileSync("src/app/chatadmin/chatadmin.module.css", "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
  },
}).outputText;

function loadClient() {
  const clientModule = { exports: {} };
  const localRequire = (name) => {
    if (name === "./CharacterMediaLibrary") {
      const mediaModule={exports:{}};const mediaCode=ts.transpileModule(readFileSync("src/app/chatadmin/CharacterMediaLibrary.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
      new Function("module","exports","require",mediaCode)(mediaModule,mediaModule.exports,localRequire);return mediaModule.exports;
    }
    if(name === "@/lib/chatAdminMixer.mjs")return mixerPolicy;
    if(name === "./CharacterMixer"){const m={exports:{}};const c=ts.transpileModule(readFileSync("src/app/chatadmin/CharacterMixer.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;new Function("module","exports","require",c)(m,m.exports,localRequire);return m.exports;}
    if(name === "@/lib/chatAdminMediaPolicy.mjs") return mediaPolicy;
    if(name === "@/lib/chatAdminMediaCatalogue.mjs") return mediaCatalogue;
    if(name === "./CharacterMediaCatalogueControls"){const controls={exports:{}};const code=ts.transpileModule(readFileSync("src/app/chatadmin/CharacterMediaCatalogueControls.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;new Function("module","exports","require",code)(controls,controls.exports,localRequire);return controls.exports;}
    if (name === "@/lib/chatAdminKnowledge.mjs") return knowledgePolicy;
    if (name === "@/lib/chatAdminTemplatesPolicy.mjs") return templatesPolicy;
    if (name === "@/lib/chatAdminReplyIntentPolicy.mjs") return replyIntentPolicy;
    if (name === "./chatadmin.module.css") return new Proxy({}, { get: (_, key) => String(key) });
    return require(name);
  };
  new Function("module", "exports", "require", compiled)(clientModule, clientModule.exports, localRequire);
  return clientModule.exports;
}

const arela = {
  id: "10000000-0000-4000-8000-000000000001",
  workspace_id: "20000000-0000-4000-8000-000000000001",
  display_name: "Arela Voss",
  profile_image_path: null,
  public_age: 25,
  bio: "Creatorin",
  location: "Wien",
  languages: ["Deutsch"],
  personality: "selbstbewusst",
  writing_style: "natürlich",
  emoji_style: "sparsam",
  sentence_style: "kurz",
  typical_phrases: [],
  forbidden_phrases: [],
  flirt_style: "respektvoll",
  sales_rules: "kein Druck",
  example_messages: [],
  status: "active",
  revision: 7,
  created_at: "2026-09-26T00:00:00Z",
  updated_at: "2026-09-26T00:00:00Z",
};

test("ChatAdmin renders the compact CRM workspace contract", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { ChatAdminClient } = loadClient();
  const html = renderToStaticMarkup(React.createElement(ChatAdminClient, { initialCharacters: [arela] }));

  assert.match(html, /aria-label="Models"/);
  assert.match(html, /aria-label="Fans von Arela Voss"/);
  assert.match(html, /aria-label="Gespräch"/);
  assert.doesNotMatch(html, /Revision 7/);
});

test("Creator-Building keeps the desktop shell fixed with three independent scroll panes", () => {
  assert.match(styles, /\.page\{height:100dvh;min-height:0;overflow:hidden/u);
  assert.match(styles, /\.characterList,\.fanList\{min-height:0;flex:1 1 auto;overflow-y:auto/u);
  assert.match(styles, /\.conversationPane\{min-width:0;min-height:0;overflow:hidden/u);
  assert.match(styles, /\.conversationScroll\{min-height:0;flex:1 1 auto;overflow-y:auto/u);
  assert.match(styles, /\.messageComposer\{flex:0 0 auto/u);
  assert.match(styles, /\.characterEditor\{min-height:0;max-height:calc\(100% - 32px\);overflow-y:auto;overscroll-behavior:contain/u);
  assert.match(styles, /\.characterEditor\{max-height:none;overflow:visible/u);
  assert.match(styles, /@media\(max-width:760px\)\{\.page\{height:auto;min-height:100vh;overflow:visible/u);
  assert.match(source, /ref=\{conversationPaneRef\}/u);
  assert.match(source, /Kommunikation und Verkaufsregeln/u);
  assert.match(source, /Character-Angebote und Preise/u);
  assert.match(source, /Angebotsname/u);
  assert.match(source, /\+ Angebot/u);
  assert.match(source, /Angebot entfernen/u);
});

test("extended learning refreshes the canonical fan analysis before CRM reply generation", () => {
  const suggestions = readFileSync("src/app/fans/[id]/AiReplySuggestions.tsx", "utf8");
  const analysis = suggestions.indexOf('fetch("/api/ai/fan-analysis"');
  const reply = suggestions.indexOf('fetch("/api/ai/reply-suggestions"');
  assert.ok(analysis > 0 && reply > analysis);
  assert.match(suggestions.slice(analysis, reply), /contactId: contact\.contactId/u);
  assert.match(suggestions.slice(analysis, reply), /\.catch\(\(\) => undefined\)/u);
});

test("ChatAdmin groups stored AI suggestions under their inbound fan message", () => {
  const { groupChatMessages } = loadClient();
  assert.equal(typeof groupChatMessages, "function");
  assert.deepEqual(groupChatMessages([
    { id: "confirmed", direction: "confirmed_reply", content: "Hallo", created_at: "2026-09-30T10:00:00Z" },
    { id: "inbound", direction: "fan_inbound", content: "Wie geht es dir?", created_at: "2026-09-30T10:01:00Z" },
    { id: "suggestion-1", direction: "suggested_reply", content: "Gut", created_at: "2026-09-30T10:01:01Z" },
    { id: "suggestion-2", direction: "suggested_reply", content: "Sehr gut", created_at: "2026-09-30T10:01:02Z" },
    { id: "suggestion-3", direction: "suggested_reply", content: "Bestens", created_at: "2026-09-30T10:01:03Z" },
  ]), [
    { message: { id: "confirmed", direction: "confirmed_reply", content: "Hallo", created_at: "2026-09-30T10:00:00Z" }, suggestions: [] },
    { message: { id: "inbound", direction: "fan_inbound", content: "Wie geht es dir?", created_at: "2026-09-30T10:01:00Z" }, suggestions: [
      { id: "suggestion-1", direction: "suggested_reply", content: "Gut", created_at: "2026-09-30T10:01:01Z" },
      { id: "suggestion-2", direction: "suggested_reply", content: "Sehr gut", created_at: "2026-09-30T10:01:02Z" },
      { id: "suggestion-3", direction: "suggested_reply", content: "Bestens", created_at: "2026-09-30T10:01:03Z" },
    ] },
  ]);
});

test("the combined action keeps confirmed suggestions marked as used", () => {
  const { usedSuggestionIds } = loadClient();
  const used = usedSuggestionIds([
    { id: "inbound", direction: "fan_inbound", content: "Fotos?", created_at: "2026-10-07T10:00:00Z" },
    { id: "suggestion-1", direction: "suggested_reply", content: "Antwort A", created_at: "2026-10-07T10:00:01Z" },
    { id: "suggestion-2", direction: "suggested_reply", content: "Antwort B", created_at: "2026-10-07T10:00:02Z" },
    { id: "confirmed", direction: "confirmed_reply", content: "Antwort B", created_at: "2026-10-07T10:01:00Z" },
  ]);
  assert.deepEqual([...used], ["suggestion-2"]);
  assert.match(source, /Kopieren und verwenden/u);
  assert.doesNotMatch(source, /Als manuell gesendet bestätigen/u);
  assert.match(source, /Verwendete Antwortvorlage/u);
  assert.match(source, /3 Antwortvorlagen erzeugen/u);
  assert.doesNotMatch(source, /KI-Vorschlag|KI-Antworten|Die KI |KI-Vorschau/u);
});


test("ChatAdmin maps server validation to actionable field feedback", () => {
  assert.match(source, /invalid_writing_style:\{field:"writing_style",message:"Schreibstil/);
  assert.match(source, /setInvalidField\(validation\.field\)/);
  assert.match(source, /data-invalid-field=\{invalidField\?\?undefined\}/);
  assert.match(source, /role="alert"/);
  assert.match(source, /invalid_bio:\{field:"bio",message:"Bio muss ausgefüllt sein und darf höchstens 4\.000 Zeichen enthalten\."/);
  assert.match(source, /payload_too_large:\{field:null,message:"Die Character-Daten sind insgesamt zu lang\./);
  const characterSave = source.slice(source.indexOf(" async function save("), source.indexOf(" async function deactivate("));
  assert.ok(characterSave.length > 0);
  assert.doesNotMatch(characterSave, /Speichern abgewiesen: \$\{body\.error\}/);
});

test("Character PATCH preserves bounded-body validation reasons", () => {
  const route = readFileSync("src/app/api/chatadmin/characters/route.ts", "utf8");
  const patch = route.slice(route.indexOf("export async function PATCH"), route.indexOf("export async function DELETE"));
  assert.ok(patch.length > 0);
  assert.match(patch, /if\(!body\.ok\)return NextResponse\.json\(\{error:body\.reason\}/);
  assert.doesNotMatch(patch, /!body\.ok\|\|/);
});

test("ChatAdmin validation styles mark every character input in red", () => {
  const layout = readFileSync("src/app/chatadmin/layout.tsx", "utf8");
  const css = readFileSync("src/app/chatadmin/validation.module.css", "utf8");
  assert.match(layout, /validation\.module\.css/);
  for (const field of [
    "display_name","public_age","bio","languages","profile_image_path","personality",
    "writing_style","emoji_style","sentence_style","typical_phrases","forbidden_phrases",
    "example_messages","flirt_style","sales_rules",
  ]) assert.match(css, new RegExp(`data-invalid-field="${field}"`));
  assert.match(css, /#fb7185/);
  assert.match(css, /\[role="alert"\]/);
});

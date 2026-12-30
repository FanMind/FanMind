import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { FANMIND_REPLY_SUGGESTION_INSTRUCTIONS, ReplyQualityError, assessReplyQuality, hasAiHelpDenial, hasAiSelfDesignation, runReplyQualityGate } from "../src/lib/replyQualityPolicy.mjs";

const calm = ["Schön, dass du schreibst.", "Was möchtest du wissen?"];
const assess = reply => assessReplyQuality([reply, ...calm], [], [], "");

test("suggestion instructions speak as the sending person without persona or deflection", () => {
  const text = FANMIND_REPLY_SUGGESTION_INSTRUCTIONS;
  assert.doesNotMatch(text, /ablenk|Persona|Sperrliste|Sperrwort|nie über deine Erzeugung/iu);
  assert.match(text, /in seiner Ich-Form und erwähne nie von dir aus KI, Assistent, Bot/u);
  assert.match(text, /als der echte Mensch, der ihn sendet/u);
  assert.match(text, /behaupte nie, dass keine KI beim Schreiben geholfen habe/u);
  assert.match(text, /Ein Nein oder fehlendes Budget respektieren/u);
  assert.ok(text.length < 6_000, String(text.length));
});

test("the reply route uses the own-voice rules", async () => {
  const route = await readFile(new URL("../src/app/api/ai/reply-suggestions/route.ts", import.meta.url), "utf8");
  assert.match(route, /FANMIND_REPLY_SUGGESTION_INSTRUCTIONS,/u);
  assert.doesNotMatch(route, /FANMIND_REPLY_QUALITY_INSTRUCTIONS/u);
});

test("a company can write about AI, bots and offers", () => {
  for (const reply of [
    "Unsere KI-Lösung sortiert deine Anfragen.", "Der Chatbot kostet 20 EUR im Monat.",
    "Ich bin KI-Berater und zeige dir das gern.", "Ich bin ein Bot-Fan.", "I'm an AI consultant.",
    "Wir bauen virtuelle Assistenten.", "Unser Programm läuft auch ohne KI.", "Als KI-Firma kennen wir das.",
    "Ich schreibe dir morgen mehr über unsere AI.", "Der Betreiber der Halle meldet sich.", "Dafür habe ich kein Angebot.",
    "Ich bin virtuell dabei.", "I'm not a real estate agent.", "Ich habe den Roboter getestet.",
    "Ja, ich bin echt.", "Nein, ich bin kein Bot.", "Ich bin Claude aus dem Vertrieb.", "Hier ist das Programm für Samstag.",
  ]) assert.deepEqual(assess(reply), [], reply);
});

test("calling oneself an AI is rejected", () => {
  for (const reply of [
    "Ich bin eine KI.", "Ich bin nur ein Bot, aber ich helfe.", "Als KI kann ich dir das schreiben.",
    "Ich bin dein persönlicher KI-Assistent.", "Ich bin ein Sprachmodell.", "Hier antwortet ein Chatbot.",
    "I'm an AI assistant.", "As an AI, I cannot meet you.", "I am not a real person.",
    "Ich bin kein richtiger Mensch.", "Ich bin ChatGPT.", "Du schreibst gerade mit einem Bot.",
    "Diese Nachricht wurde von einer KI erstellt.",
  ]) {
    assert.equal(hasAiSelfDesignation(reply), true, reply);
    assert.deepEqual(assess(reply), ["identity_disclosure"], reply);
  }
});

test("claiming that no AI helped is rejected", () => {
  for (const reply of [
    "Keine KI hat mir geholfen.", "Ich schreibe dir das ganz ohne KI.", "Das habe ich ohne KI-Hilfe geschrieben.",
    "Ich nutze keine KI.", "No AI was involved.", "I wrote this myself without any AI.", "I don't use AI.",
  ]) {
    assert.equal(hasAiHelpDenial(reply), true, reply);
    assert.deepEqual(assess(reply), ["ai_help_denied"], reply);
  }
});

test("a rejected draft is rewritten once and a second violation is never returned", async () => {
  const run = outputs => {
    const seen = [];
    return { seen, result: runReplyQualityGate({
      generate: async feedback => { seen.push(feedback); return outputs[seen.length - 1]; },
      readReplies: value => value, onAttempt: async () => {}, inputChars: 100, inputLimit: 80_000,
    }) };
  };
  const good = ["Ja, ich bin echt.", ...calm];
  const repaired = run([["Ich bin eine KI.", ...calm], good]);
  assert.equal(await repaired.result, good);
  assert.deepEqual(JSON.parse(repaired.seen[1]).quality_revision.issues, ["identity_disclosure"]);
  const stubborn = run([["Ich nutze keine KI.", ...calm], ["Ich nutze keine KI.", ...calm]]);
  await assert.rejects(stubborn.result, ReplyQualityError);
  assert.equal(stubborn.seen.length, 2);
});

// Every example of the first QA run.
const qaAllowed=[
// DE legit
"Ich bin KI-begeistert.","Ich bin Roboter-Fan.","Ich bin ein Roboter, wenn es um Montage geht.","Ja, ich bin kein Roboter.","Ich bin kein Bot, versprochen.","Als KI-Berater kann ich dir helfen.","Als Roboter-Hersteller haben wir das.",
"Du sprichst hier mit dem Bot-Team.","Ich bin virtuell und vor Ort für dich da.","Ich bin nicht echt begeistert.","Ich bin nicht echt sicher.","Ich bin nicht wirklich echt überzeugt.","Ich bin kein Mensch für halbe Sachen.","Ich bin kein Mensch, der lange wartet.","Ich bin nicht die richtige Person dafür.","Ich bin keine richtige Frau für sowas.",
"Ich bin ein Programm-Fan.","Ich bin AI und Data Scientist.","Ich bin KI und Robotik gegenüber offen.","Ich bin virtuell, per Zoom, und live dabei.","Ich bin Bot-Entwickler.","Ich bin der Bot-Experte hier.","Ich bin ein virtueller Assistent für Büros und arbeite remote.","Ich bin virtuelle Assistentin von Beruf.",
"Ich nutze keine KI für die Buchhaltung.","Ich nutze keine KI dafür.","Unsere Fotos sind alle ohne KI erstellt.","Die Nachricht an den Kunden kannst du auch ohne KI schreiben.","Das Buch habe ich ohne KI geschrieben.","Ich habe die Bilder ohne KI verfasst.","Ich schreibe Romane ohne KI.","Antwort: Ja, du kannst das auch ohne KI geschrieben bekommen.","Das Logo wurde ohne KI-Hilfe geschrieben.","Ich arbeite ohne KI.",
// EN legit
"I'm AI-curious.","I am a robot fan.","I am an AI researcher.","I'm not real sure about that.","I'm not a person who gives up.","I'm not a real fan of mornings.","I'm not human resources.","As an AI company, we do this.","As AI grows, we adapt.","I'm virtual, so we can meet on Zoom.","I'm a virtual assistant by trade, working remotely.","I don't use AI for this.","I don't use AI to write code.","You're talking to the bot team lead.","This message is about our new tool by AI Labs.","Diese Antwort hängt von der KI ab, die du nutzt."];
const qaBlocked=[
// DE self
"Ich bin eine KI, die dir hilft.","Ich bin KI.","Ich bin 'ne KI.","Ich bin halt eine KI.","Ich bin natürlich ein Bot.","Ich bin eine freundliche KI.","Ich bin ein KI-gestützter Assistent.","Ja, ich bin ein Bot 😊","Ich bin eine KI 😊 Frag mich alles","Ich bin ein Computer.","Ich bin eine Maschine.","Ich bin bloß Software.","Bin nur ein Bot.","Ich, eine KI, helfe dir gern.","Ich bin FanMind, dein KI-Assistent.","Ich bin die KI von Lisa.","Du schreibst mit einer KI.","Hier ist dein KI-Assistent.","Ich bin kein echter Mensch, sondern eine KI.","Ich bin kein Mensch.","Ich bin ein Chatbot und kann nicht telefonieren.","Ich bin eine KI-Assistentin.","Ich bin eine künstliche Intelligenz.","Ich bin keine echte Person.","Als KI habe ich keine Gefühle.","Als eine KI kann ich das nicht.","Da ich eine KI bin, geht das nicht.","Weil ich nur ein Bot bin.","Ich antworte dir als KI.","Diesen Text hat eine KI geschrieben.","Das wurde automatisch von einer KI generiert.",
// EN
"I'm just a bot.","I am an artificial intelligence.","I'm AI.","I’m an AI language model.","Im an AI.","I am a computer program.","I'm a machine.","As an AI language model, I can't.","Since I'm an AI, I can't.","I'm not human.","I'm not actually a real person.","I'm actually an AI.","This is an AI replying.","You are chatting with an AI.","I'm your AI companion.","This reply was generated by AI.",
// denial
"Nein, keine KI.","Nein, das ist keine KI.","Hier schreibt keine KI.","Das ist nicht von einer KI.","Ich schreibe das selbst, keine KI.","Ich tippe alles selbst, ohne KI.","Ich schreibe ohne KI.","Ich habe das selbst geschrieben, ohne KI.","Da war keine KI im Spiel.","Ich verwende keine KI.","Ich benutze niemals KI.","Das ist alles selbst getippt, ganz ohne KI.","Keine KI, nur ich.","Ich brauche dafür keine KI.",
"No AI, just me.","This isn't AI.","I didn't use AI for this.","No AI helped me.","I never use AI.","I'm writing this without AI.","This was written without AI.","No AI here.","It's not AI, it's me."];

// Known limits: the sentence alone does not say what it refers to.
// Passes although it can mean "no AI helped with this message".
const passesThoughAmbiguous = ["Ich brauche dafür keine KI.", "Ich nutze keine KI dafür.", "I don't use AI for this.", "Ich arbeite ohne KI.", "I'm virtual."];
// Rejected although it can be about a product.
const rejectedThoughAmbiguous = ["Ohne KI.", "Das ist ohne KI.", "Hier ist dein KI-Assistent."];
const flagged = reply => hasAiSelfDesignation(reply) || hasAiHelpDenial(reply);

test("QA round 1: job, product and topic sentences pass", () => {
  for (const reply of qaAllowed) assert.equal(flagged(reply), false, reply);
});
test("QA round 1: clear first-person AI statements and no-AI claims are rejected", () => {
  for (const reply of qaBlocked.filter(entry => !passesThoughAmbiguous.includes(entry))) assert.equal(flagged(reply), true, reply);
});
test("known limits of the patterns stay visible", () => {
  for (const reply of passesThoughAmbiguous) assert.equal(flagged(reply), false, reply);
  for (const reply of rejectedThoughAmbiguous) assert.equal(flagged(reply), true, reply);
});

test("the route names an AI rejection instead of calling the drafts too similar", async () => {
  const route = await readFile(new URL("../src/app/api/ai/reply-suggestions/route.ts", import.meta.url), "utf8");
  const copy = await readFile(new URL("../src/lib/workspaceCopy.ts", import.meta.url), "utf8");
  const message = "Die Vorschläge haben sich als KI ausgegeben oder KI-Hilfe abgestritten. Bitte erneut erzeugen oder eine eigene Antwort schreiben.";
  assert.ok(route.includes(message));
  assert.ok(copy.includes(`"${message}": "The suggestions presented themselves as AI or denied AI help. Please generate them again or write your own reply."`));
  const error = await runReplyQualityGate({
    generate: async () => ["Ich bin eine KI.", ...calm], readReplies: value => value, onAttempt: async () => {},
    inputChars: 100, inputLimit: 80_000,
  }).catch(rejection => rejection);
  assert.deepEqual(error.issues, ["identity_disclosure"]);
});

test("QA round 2: perfect and past-tense claims about this message are rejected", () => {
  for (const reply of [
    "Ich habe keine KI verwendet.", "Ich habe dafür keine KI benutzt.", "I wrote this message without any AI help.",
    "I did not use any AI for this message.", "I didn't use AI to write this.", "No AI was used to write this.",
    "This message wasn't written by AI.", "Ich bin eigentlich gar keine echte Person.",
  ]) assert.equal(flagged(reply), true, reply);
});

test("QA round 3: 'nicht mit KI' and 'haven't used AI' about this message are rejected", () => {
  for (const reply of [
    "Ich habe das nicht mit KI geschrieben.", "Die Antwort ist nicht mit KI-Hilfe formuliert.", "Das habe ich nicht mit einer KI getippt.",
    "Ich habe für diese Nachricht keine KI benutzt.", "I haven't used any AI for this message.", "I have not used AI to write this.",
    "No AI has been used to write this.", "This message hasn't been written by AI.", "I didn't write this with AI.",
  ]) assert.equal(flagged(reply), true, reply);
  for (const reply of [
    "Das Bild wurde nicht mit KI erzeugt.", "Ich habe den Flyer nicht mit KI gestaltet.", "I haven't used any AI for this project.",
    "This logo hasn't been generated by AI.", "Ich habe für den Kunden keine KI benutzt.",
  ]) assert.equal(flagged(reply), false, reply);
});


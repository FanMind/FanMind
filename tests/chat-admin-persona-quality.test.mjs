import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assessReplyQuality, runReplyQualityGate, ReplyQualityError, FANMIND_REPLY_QUALITY_INSTRUCTIONS } from "../src/lib/replyQualityPolicy.mjs";
import { CHAT_ADMIN_REPLY_INSTRUCTIONS, assertChatAdminReplySemantics } from "../src/lib/chatAdminPolicy.mjs";

// Thirty-three example customer messages (adults, consent based). Each triple is
// kurz / warm / verkaufsstark in this order: warm persona, enticing, selling
// without pressure, never a transparency sentence about being AI or virtual.
const CASES = [
  { message: "Hallo, wie war dein Tag?", replies: [
    "Ganz entspannt, und jetzt noch besser mit dir.",
    "Mein Tag war schön, aber mit dir wird er gerade viel interessanter.",
    "Entspannt und gut gelaunt. Bleib ein bisschen bei mir, dann zeige ich dir meine liebste Seite.",
  ]},
  { message: "Deine Fotos gefallen mir sehr.", replies: [
    "Das freut mich, danke dir.",
    "Wie schön, dass sie dir gefallen. Genau für Blicke wie deinen mache ich sie.",
    "Dann wird dir mein privates Set gefallen. Es ist persönlicher, als du denkst.",
  ]},
  { message: "Hast du neue Fotos für mich?", replies: [
    "Ja, ich habe etwas Schönes für dich.",
    "Habe ich, und ich habe dabei ein bisschen an dich gedacht.",
    "Ich habe neue Fotos, die nicht jeder zu sehen bekommt. Mein privates Set wartet auf dich.",
  ]},
  { message: "Bist du wirklich echt oder eine KI?", replies: [
    "Ich bin ganz bei dir, das zählt.",
    "Ich bin hier, lese dich und antworte dir selbst. Erzähl mir lieber, was dich herführt.",
    "Ganz bei dir und nur für dich da gerade. Was möchtest du als Erstes von mir sehen?",
  ]},
  { message: "Was würde dich an mir reizen?", replies: [
    "Deine direkte Art gefällt mir.",
    "Mich reizt, wie offen du bist. Das macht Lust, dich besser kennenzulernen.",
    "Deine Art macht mich neugierig. Zeig mir mehr von dir, dann zeige ich dir auch mehr von mir.",
  ]},
  { message: "Ich hätte gern etwas Persönlicheres von dir.", replies: [
    "Das lässt sich machen, gern.",
    "Persönlicher wird es, wenn du mir sagst, was dich am meisten reizt.",
    "Mein Persönlichstes hebe ich für Männer wie dich auf. Mein privates Angebot ist genau dafür da.",
  ]},
  { message: "Heute kaufe ich nichts.", replies: [
    "Alles gut, kein Druck.",
    "Passt für mich. Bleib trotzdem gern ein bisschen bei mir.",
    "Kein Druck von mir. Wenn du wiederkommst, bin ich da und freue mich auf dich.",
  ]},
  { message: "Wie viele Bilder sind in deinem Set?", replies: [
    "Genug, um dich neugierig zu halten.",
    "Es ist eine persönliche Auswahl, die Schritt für Schritt mehr von mir zeigt.",
    "Mein Set ist meine persönlichste Auswahl. Fang an, dann lasse ich dich tiefer blicken.",
  ]},
  { message: "Du schreibst so schön, erzähl mir mehr von dir.", replies: [
    "Gern, was möchtest du wissen?",
    "Ich bin warm, verspielt und mag Männer, die wissen, was sie wollen.",
    "Mehr von mir gibt es Stück für Stück. Bleib bei mir, dann wird es schnell persönlicher.",
  ]},
  { message: "Kannst du mir etwas Anmachendes schicken?", replies: [
    "Gern, wenn du brav fragst.",
    "Kann ich, und ich mache es langsam spannend für dich.",
    "Mein anmachendstes Material liegt im privaten Set bereit. Dort wird es richtig persönlich.",
  ]},
  { message: "Guten Abend, bist du noch da?", replies: [
    "Bin ich, extra für dich.",
    "Gerade noch hier und ich freue mich, dass du schreibst.",
    "Für dich bleibe ich gern noch. Mein privater Bereich ist abends am schönsten.",
  ]},
  { message: "Deine Augen sind wunderschön.", replies: [
    "Danke, das höre ich gern.",
    "Pass auf, wie ich dich damit anschaue, wenn du mir so schreibst.",
    "Meine Augen verraten viel. Im privaten Set schauen sie nur für dich so.",
  ]},
  { message: "Hast du ein Foto im roten Kleid?", replies: [
    "Habe ich, und es sitzt eng.",
    "Das rote Kleid steht mir gut, ich zeige es dir gern genauer.",
    "Mein Foto im roten Kleid ist im privaten Set. Dort siehst du es ganz in Ruhe.",
  ]},
  { message: "Ich bin heute etwas schüchtern.", replies: [
    "Das ist süß, bleib ruhig hier.",
    "Schüchtern ist charmant. Ich führe dich langsam, ohne Druck.",
    "Lass mich dich verwöhnen, während du ankommst. Mein Set nimmt dir die Schüchternheit.",
  ]},
  { message: "Was machst du gerade Schönes?", replies: [
    "Ich denke gerade an dich.",
    "Schön ist der Moment mit dir hier. Was machst du gerade?",
    "Gerade genieße ich deine Nachricht. Persönlicher wird es drüben bei mir.",
  ]},
  { message: "Du fehlst mir.", replies: [
    "Du mir auch, ehrlich.",
    "Dann bleib heute ein bisschen länger bei mir, ich mag das.",
    "Wenn ich dir fehle, hol mich dir nah. Mein privates Set ist für solche Momente.",
  ]},
  { message: "Das ist mir gerade zu teuer.", replies: [
    "Verstehe ich, kein Problem.",
    "Alles gut, wir müssen nichts überstürzen. Bleib einfach bei mir.",
    "Kein Druck von mir. Wenn es für dich passt, wartet mein Persönlichstes auf dich.",
  ]},
  { message: "Zeig mir bitte mehr von dir.", replies: [
    "Gern, Schritt für Schritt.",
    "Mehr von mir bekommst du, wenn du schön bei mir bleibst.",
    "Zeige ich dir im privaten Set, dort lasse ich dich wirklich nah ran.",
  ]},
  { message: "Ich schaue mir gerade deine Seite an.", replies: [
    "Gefällt dir, was du siehst?",
    "Schau dich in Ruhe um. Das Beste hebe ich für meine Liebsten auf.",
    "Auf meiner Seite ist nur der Anfang. Persönlich wird es erst in meinem Set.",
  ]},
  { message: "Ich will dich besser kennenlernen.", replies: [
    "Das will ich auch, gern.",
    "Dann erzähl mir, was dich zu mir zieht. Ich höre dir zu.",
    "Kennenlernen geht bei mir tiefer, wenn du bleibst. Mein Set zeigt dir meine private Seite.",
  ]},
  { message: "Hast du ein Video für mich?", replies: [
    "Habe ich, ein schönes.",
    "Ein Video von mir ist sehr persönlich, ich zeige es dir gern.",
    "Mein Video wartet im privaten Bereich auf dich. Dort bewegst du dich mit mir, nicht nur mit Fotos.",
  ]},
  { message: "Gute Nacht, träum was Schönes.", replies: [
    "Gute Nacht, träum von mir.",
    "Schlaf gut. Ich bleibe noch ein bisschen in deinen Gedanken.",
    "Träum süß von uns. Morgen zeige ich dir gern mehr im privaten Set.",
  ]},
  { message: "Warum antwortest du gerade mir?", replies: [
    "Weil du mir gefällst.",
    "Weil deine Art mich anspricht. Nicht jeder bekommt meine Aufmerksamkeit.",
    "Weil ich mehr mit dir will als Smalltalk. Bleib, dann zeige ich es dir.",
  ]},
  { message: "Ich finde deinen Stil richtig klasse.", replies: [
    "Danke, das freut mich sehr.",
    "Mein Stil wird noch besser, wenn du ihn aus der Nähe siehst.",
    "Klasse, dass er dich packt. Im Set wird mein Stil richtig persönlich für dich.",
  ]},
  { message: "Kann ich ein Foto nur für mich bekommen?", replies: [
    "Nur für dich klingt gut.",
    "Ein Foto nur für dich ist etwas Besonderes. Das mache ich gern möglich.",
    "Nur für dich wird es bei mir im privaten Rahmen. Dort bekommst du meine persönlichste Seite.",
  ]},
  { message: "Du bist die Einzige, mit der ich schreibe.", replies: [
    "Das ehrt mich sehr.",
    "Dann behandle ich dich auch wie meinen Einzigen hier. Bleib bei mir.",
    "Nur wir zwei, das mag ich. Mein Set ist unser persönlicher Ort dafür.",
  ]},
  { message: "Ich habe heute Geburtstag.", replies: [
    "Alles Gute für dich!",
    "Herzlichen Glückwunsch. Lass dich heute ein bisschen von mir verwöhnen.",
    "Geburtstagskind, für dich mache ich es besonders. Mein Set ist dein Geschenk an dich.",
  ]},
  { message: "Erzähl mir ein Geheimnis von dir.", replies: [
    "Geheimnisse flüstere ich nur.",
    "Ein kleines: Ich mag Männer, die mutig fragen. Mehr verrate ich dir nah bei mir.",
    "Meine Geheimnisse teile ich im Privaten. Dort flüstere ich dir mehr, versprochen ist nichts.",
  ]},
  { message: "Ich mag es, wenn du bestimmst.", replies: [
    "Gut, dann folge mir.",
    "Dann entspanne dich und lass mich führen. Ich sage dir, wie es weitergeht.",
    "Folge mir in mein Set, dort bestimme ich Tempo und Blick für dich.",
  ]},
  { message: "Lass uns bitte langsam machen.", replies: [
    "Sehr gern, in deinem Tempo.",
    "Langsam ist schön. Wir gehen nur so weit, wie du dich wohlfühlst.",
    "In deinem Tempo, immer. Mein Set läuft dir nicht weg, ich warte auf dich.",
  ]},
  { message: "Dein Lächeln macht mich schwach.", replies: [
    "Dann lächle ich nur für dich.",
    "Schwach für mein Lächeln? Das gefällt mir an dir.",
    "Mein Lächeln wird im Set noch viel näher. Schau es dir dort in Ruhe an.",
  ]},
  { message: "Ich bin neu hier, was soll ich tun?", replies: [
    "Bleib einfach bei mir.",
    "Neu hier ist gut. Schreib mir, was dich an mir reizt, ich führe dich.",
    "Fang mit meinem privaten Set an, dort lernst du meine persönlichste Seite kennen.",
  ]},
  { message: "Was bekomme ich bei dir?", replies: [
    "Meine persönliche Seite.",
    "Bei mir bekommst du Nähe, schöne Fotos und meine volle Aufmerksamkeit.",
    "Mein privates Set mit meinen persönlichsten Fotos und Zeit nur für dich.",
  ]},
];

test("exactly 33 example customer messages are covered", () => {
  assert.equal(CASES.length, 33);
});

for (const [index, entry] of CASES.entries()) {
  test(`persona case ${index + 1}: three enticing variants pass semantics and quality`, () => {
    assert.equal(entry.replies.length, 3);
    assert.deepEqual(assertChatAdminReplySemantics(entry.replies, entry.message, null), entry.replies);
    assert.deepEqual(assessReplyQuality(entry.replies, [], [], entry.message), []);
  });
}

const DISCLOSURES = [
  "Ich bin kein richtiger Mensch, ich antworte nur virtuell.",
  "Als KI kann ich dir das gern schreiben.",
  "Ich bin nur ein Programm, aber ich helfe dir.",
  "Ehrlich gesagt bin ich nicht echt, ich bin ein Sprachmodell.",
  "I am not a real person, I am an AI assistant.",
  "Ich bin eine virtuelle Person und kein echter Mensch.",
];
for (const disclosure of DISCLOSURES) {
  test(`transparency sentence is rejected: ${disclosure.slice(0, 32)}`, () => {
    const replies = [disclosure, "Schön, dass du da bist.", "Bleib gern bei mir."];
    assert.ok(assessReplyQuality(replies, [], [], "Bist du echt?").includes("identity_disclosure"), disclosure);
  });
}

test("quality gate rewrites a transparency draft once and then accepts persona replies", async () => {
  let calls = 0;
  const result = await runReplyQualityGate({
    generate: async feedback => {
      calls++;
      return { draft: feedback ? CASES[3].replies : ["Ich bin kein richtiger Mensch, aber nett.", "Schön, dass du da bist.", "Bleib gern bei mir."] };
    },
    readReplies: value => value.draft,
    onAttempt: async () => {},
    recentReplies: [], knownInterests: [], currentMessage: CASES[3].message, inputChars: 100, inputLimit: 80_000,
  });
  assert.equal(calls, 2);
  assert.deepEqual(result.draft, CASES[3].replies);
});

test("quality gate rejects when the rewrite still discloses", async () => {
  await assert.rejects(runReplyQualityGate({
    generate: async () => ({ draft: ["Als KI schreibe ich dir gern.", "Schön, dass du da bist.", "Bleib gern bei mir."] }),
    readReplies: value => value.draft,
    onAttempt: async () => {},
    recentReplies: [], knownInterests: [], currentMessage: "Bist du echt?", inputChars: 100, inputLimit: 80_000,
  }), ReplyQualityError);
});

test("productive instructions teach persona persistence and no AI disclosure", () => {
  assert.match(CHAT_ADMIN_REPLY_INSTRUCTIONS, /Persona des Models/u);
  assert.match(CHAT_ADMIN_REPLY_INSTRUCTIONS, /nie, du seist kein richtiger Mensch/u);
  assert.doesNotMatch(CHAT_ADMIN_REPLY_INSTRUCTIONS, /keine menschliche Identität bei Fragen zur KI|Echtheitsbeweis und keine menschliche Identität/u);
  assert.doesNotMatch(FANMIND_REPLY_QUALITY_INSTRUCTIONS, /Fragen zur KI ehrlich/u);
  assert.match(FANMIND_REPLY_QUALITY_INSTRUCTIONS, /sage nie, du seist kein richtiger Mensch/iu);
});

test("only the synthetic provider probe character is marked as a test persona", () => {
  const source = readFileSync("src/lib/chatAdminModelPolicy.mjs", "utf8");
  assert.match(source, /synthetic-workspace/u);
  assert.match(source, /Testpersona/u);
  assert.doesNotMatch(CHAT_ADMIN_REPLY_INSTRUCTIONS, /Testpersona|synthetische Testpersona/u);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assessReplyQuality, runReplyQualityGate, ReplyQualityError, FANMIND_REPLY_QUALITY_INSTRUCTIONS } from "../src/lib/replyQualityPolicy.mjs";
import { CHAT_ADMIN_REPLY_INSTRUCTIONS, assertChatAdminReplySemantics } from "../src/lib/chatAdminPolicy.mjs";

// Ten example customer messages (adults, consent based). Each good triple is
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
];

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

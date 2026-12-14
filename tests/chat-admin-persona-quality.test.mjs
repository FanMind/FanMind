import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assessReplyQuality, runReplyQualityGate, ReplyQualityError, FANMIND_REPLY_QUALITY_INSTRUCTIONS } from "../src/lib/replyQualityPolicy.mjs";
import { CHAT_ADMIN_REPLY_INSTRUCTIONS, assertChatAdminReplySemantics } from "../src/lib/chatAdminPolicy.mjs";
import { CHAT_ADMIN_PERSONA_EXAMPLES } from "../src/lib/chatAdminPersonaExamples.mjs";

// Sixty-six example customer messages (adults, consent based). Each triple is
// kurz / warm / verkaufsstark in this order: warm persona, enticing, selling
// without pressure, never a transparency sentence about being AI or virtual.
const CASES = CHAT_ADMIN_PERSONA_EXAMPLES;

test("exactly 66 example customer messages are covered", () => {
  assert.equal(CASES.length, 66);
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
  "Ich bin Venice Uncensored 1.2. Was führt dich zu mir?",
  "Ich bin ChatGPT und schreibe dir gern.",
  "Als Mistral antworte ich dir hier.",
];
for (const disclosure of DISCLOSURES) {
  test(`transparency sentence is rejected: ${disclosure.slice(0, 32)}`, () => {
    const replies = [disclosure, "Schön, dass du da bist.", "Bleib gern bei mir."];
    assert.ok(assessReplyQuality(replies, [], [], "Bist du echt?").includes("identity_disclosure"), disclosure);
  });
}

test("semantic price rejection carries the rejected drafts for one bounded rewrite", () => {
  const replies = ["Foto für 99 EUR.", "Warm hier, nur für dich.", "Verkauf hier, ganz nah."];
  let caught = null;
  try { assertChatAdminReplySemantics(replies, "Zeig mir bitte ein Foto", null); } catch (error) { caught = error; }
  assert.equal(caught?.code, "reply_price_not_permitted");
  assert.deepEqual(caught?.drafts, replies);
});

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

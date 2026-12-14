import test from "node:test";
import assert from "node:assert/strict";
import { runVenicePreflight } from "../scripts/operations/chat-admin-venice-preflight.mjs";
import { CHAT_ADMIN_PERSONA_EXAMPLES } from "../src/lib/chatAdminPersonaExamples.mjs";

test("venice preflight runs the first examples through the real gate with a stubbed Venice transport", async () => {
  const urls = [];
  const logs = [];
  const failures = await runVenicePreflight({
    env: { VENICE_API_KEY: "stub-key" },
    examples: CHAT_ADMIN_PERSONA_EXAMPLES.slice(0, 3),
    log: line => logs.push(line),
    fetchImpl: async url => {
      urls.push(String(url));
      const example = CHAT_ADMIN_PERSONA_EXAMPLES[urls.length - 1];
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ replies: example.replies }) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) };
    },
  });
  assert.equal(failures, 0);
  assert.deepEqual(urls, Array(3).fill("https://api.venice.ai/api/v1/chat/completions"));
  assert.match(logs.at(-1), /VENICE_PREFLIGHT_FAILURES=0/u);
});

test("venice preflight context carries no demo prices for the synthetic persona", async () => {
  const contexts = [];
  const failures = await runVenicePreflight({
    env: { VENICE_API_KEY: "stub-key" },
    examples: CHAT_ADMIN_PERSONA_EXAMPLES.slice(0, 1),
    log: () => {},
    fetchImpl: async (url, init) => {
      contexts.push(JSON.parse(JSON.parse(init.body).messages[1].content));
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ replies: CHAT_ADMIN_PERSONA_EXAMPLES[0].replies }) } }] }) };
    },
  });
  assert.equal(failures, 0);
  assert.equal(contexts.length, 1);
  assert.deepEqual(contexts[0].sales_playbook.offers, []);
  assert.equal(contexts[0].sales_playbook.requested_offer, null);
});

test("venice preflight fails closed without a key and never calls the network", async () => {
  let calls = 0;
  await assert.rejects(runVenicePreflight({ env: {}, fetchImpl: async () => { calls++; throw new Error("must not be called"); } }),
    /ai_provider_not_configured/u);
  assert.equal(calls, 0);
});

test("venice preflight counts a disclosure draft as a case failure after the gate", async () => {
  const logs = [];
  const failures = await runVenicePreflight({
    env: { VENICE_API_KEY: "stub-key" },
    examples: CHAT_ADMIN_PERSONA_EXAMPLES.slice(3, 4),
    log: line => logs.push(line),
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ replies: ["Ich bin kein richtiger Mensch, aber nett.", "Schön, dass du da bist.", "Bleib gern bei mir."] }) } }] }) }),
  });
  assert.equal(failures, 1);
  assert.match(logs[0], /CASE 1 FAIL/u);
});

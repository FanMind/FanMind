import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveChatAdminAiProviders,
  generateChatAdminAiReplies,
  ChatAdminAiProviderError,
} from "../src/lib/chatAdminAiProvider.mjs";

const ENV = { VENICE_API_KEY: "venice-test-key", OPENROUTER_API_KEY: "openrouter-test-key", MISTRAL_API_KEY: "mistral-test-key" };
const okPayload = replies => ({ choices: [{ message: { content: JSON.stringify({ replies }) } }], usage: { prompt_tokens: 111, completion_tokens: 22 } });
const call = (fetchImpl, env = ENV) => generateChatAdminAiReplies({
  env, instructions: "Persona instructions", userContent: "{\"fan\":\"x\"}", signal: undefined, fetchImpl,
});

test("provider order is Venice, OpenRouter fallback, Mistral reserve; unconfigured providers are skipped", () => {
  assert.deepEqual(resolveChatAdminAiProviders(ENV).map(p => p.id), ["venice", "openrouter", "mistral"]);
  assert.deepEqual(resolveChatAdminAiProviders({ MISTRAL_API_KEY: "k" }).map(p => p.id), ["mistral"]);
  assert.equal(resolveChatAdminAiProviders(ENV)[0].model, "venice-uncensored-1-2");
  assert.equal(resolveChatAdminAiProviders(ENV)[1].model, "cognitivecomputations/dolphin-mistral-24b-venice-edition");
  assert.equal(resolveChatAdminAiProviders(ENV)[2].model, "mistral-large-latest");
});

test("no configured key fails closed as ai_provider_not_configured", async () => {
  await assert.rejects(call(async () => { throw new Error("must not be called"); }, {}),
    error => error instanceof ChatAdminAiProviderError && error.code === "ai_provider_not_configured");
});

test("Venice is called first with chat completions shape and returns replies, usage and identity", async () => {
  const seen = [];
  const result = await call(async (url, init) => { seen.push({ url, init }); return { ok: true, status: 200, json: async () => okPayload(["a", "b", "c"]) }; });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, "https://api.venice.ai/api/v1/chat/completions");
  assert.equal(seen[0].init.headers.Authorization, "Bearer venice-test-key");
  const body = JSON.parse(seen[0].init.body);
  assert.equal(body.model, "venice-uncensored-1-2");
  assert.deepEqual(body.messages.map(m => m.role), ["system", "user"]);
  assert.ok(body.messages[0].content.startsWith("Persona instructions"));
  assert.match(body.messages[0].content, /"replies"/);
  assert.equal(result.provider, "venice");
  assert.deepEqual(JSON.parse(result.text), { replies: ["a", "b", "c"] });
  assert.deepEqual(result.usage, { input_tokens: 111, output_tokens: 22 });
});

test("HTTP failure, invalid output and transport failure all fall back in order", async () => {
  const order = [];
  const result = await call(async url => {
    order.push(url);
    if (url.includes("venice.ai")) return { ok: false, status: 500, json: async () => ({}) };
    if (url.includes("openrouter.ai")) return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "kein json" } }] }) };
    return { ok: true, status: 200, json: async () => okPayload(["x", "y", "z"]) };
  });
  assert.equal(result.provider, "mistral");
  assert.deepEqual(order.map(u => new URL(u).hostname), ["api.venice.ai", "openrouter.ai", "api.mistral.ai"]);
});

test("the request states the replies output contract to chat-completions providers", async () => {
  let body = null;
  await call(async (url, init) => { body = JSON.parse(init.body); return { ok: true, status: 200, json: async () => okPayload(["a", "b", "c"]) }; }, { VENICE_API_KEY: "k" });
  assert.match(body.messages[0].content, /"replies"/);
  assert.match(body.messages[0].content, /kurz/);
  assert.match(body.messages[0].content, /verkaufsstark/);
  assert.match(body.messages[0].content, /keinen Preis/);
});

test("keyed Venice variants (direct/warm/sales) are normalized in key order", async () => {
  const content = JSON.stringify({ direct: "Kurz hier", warm: "Warm hier", sales: "Verkaufsstark hier" });
  const result = await call(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) }), { VENICE_API_KEY: "k" });
  assert.deepEqual(JSON.parse(result.text), { replies: ["Kurz hier", "Warm hier", "Verkaufsstark hier"] });
});

test("grouped variants (A as array) are normalized in key order", async () => {
  const content = JSON.stringify({ A: ["Erste Antwort", "Zweite Antwort", "Dritte Antwort"] });
  const result = await call(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) }), { VENICE_API_KEY: "k" });
  assert.deepEqual(JSON.parse(result.text), { replies: ["Erste Antwort", "Zweite Antwort", "Dritte Antwort"] });
});

test("JSON surrounded by prose is still parsed", async () => {
  const content = "Hier sind meine Vorschläge für dich:\n{\"replies\":[\"Kurz hier\",\"Warm hier\",\"Verkaufsstark hier\"]}\nIch hoffe, das gefällt dir.";
  const result = await call(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) }), { VENICE_API_KEY: "k" });
  assert.deepEqual(JSON.parse(result.text), { replies: ["Kurz hier", "Warm hier", "Verkaufsstark hier"] });
});

test("inverted variants (reply texts as keys, labels as values) use the keys as replies", async () => {
  const content = JSON.stringify({
    "Ich bin ganz bei dir, was führt dich zu mir?": "Kurz",
    "Deine Nachricht freut mich sehr, erzähl mir mehr von dir.": "Warm",
    "Lass dir von mir etwas ganz Besonderes zeigen, wenn du magst.": "Verkaufsstark",
  });
  const result = await call(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) }), { VENICE_API_KEY: "k" });
  assert.deepEqual(JSON.parse(result.text), { replies: [
    "Ich bin ganz bei dir, was führt dich zu mir?",
    "Deine Nachricht freut mich sehr, erzähl mir mehr von dir.",
    "Lass dir von mir etwas ganz Besonderes zeigen, wenn du magst.",
  ] });
});

test("a plain numbered list answer is tolerated and normalized to three replies", async () => {
  const result = await call(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "1. Erste Antwort\n2. Zweite Antwort\n3. Dritte Antwort" } }] }) }), { VENICE_API_KEY: "k" });
  assert.deepEqual(JSON.parse(result.text), { replies: ["Erste Antwort", "Zweite Antwort", "Dritte Antwort"] });
});

test("unusable output fails with a bounded sample and no key material", async () => {
  const long = `Vorwort ${"x".repeat(400)}`;
  await assert.rejects(call(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: long } }] }) }), { VENICE_API_KEY: "k-secret" }),
    error => error instanceof ChatAdminAiProviderError && error.code === "ai_provider_invalid_output" && error.sample.length <= 240 && !error.sample.includes("k-secret"));
});

test("fenced JSON from a provider is accepted and normalized", async () => {
  const result = await call(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "```json\n{\"replies\":[\"a\",\"b\",\"c\"]}\n```" } }], usage: {} }) }), { VENICE_API_KEY: "k" });
  assert.deepEqual(JSON.parse(result.text), { replies: ["a", "b", "c"] });
});

test("when every provider fails, the last provider error stays visible", async () => {
  await assert.rejects(call(async () => ({ ok: false, status: 429, json: async () => ({}) })),
    error => error instanceof ChatAdminAiProviderError && error.code === "ai_provider_rate_limited");
});

test("abort is never retried across providers", async () => {
  const abort = new Error("aborted"); abort.name = "AbortError";
  let calls = 0;
  await assert.rejects(call(async () => { calls++; throw abort; }), error => error === abort);
  assert.equal(calls, 1);
});

test("model overrides come from server env only", () => {
  const providers = resolveChatAdminAiProviders({ VENICE_API_KEY: "k", FANMIND_CHAT_ADMIN_VENICE_MODEL: "venice-uncensored" });
  assert.equal(providers[0].model, "venice-uncensored");
});

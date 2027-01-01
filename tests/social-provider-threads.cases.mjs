import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { isSocialPilotEnabled, openSocialSecret, randomSecret, sealSocialSecret, socialAuthorizeUrl, socialConfig, stateDigest } from "../src/lib/socialProviderPolicy.mjs";
import * as client from "../src/lib/socialProviderClient.mjs";
import { handleSocialRequest } from "../src/lib/socialProviderFlow.mjs";
import { socialProviderStore } from "../src/lib/socialProviderStore.mjs";

const workspace = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const env = { FANMIND_APP_URL: "https://staging.fanmind.ch", NEXT_PUBLIC_SUPABASE_URL: "https://vshyhvgcmrlagvfnvomc.supabase.co",
  FANMIND_PRODUCTION_SUPABASE_PROJECT_REF: "drqkpdvtbbrrdwmtrodz", FANMIND_RUNTIME_ENVIRONMENT: "staging",
  FANMIND_SOCIAL_STAGING_PROJECT_REF: "vshyhvgcmrlagvfnvomc", FANMIND_SOCIAL_PILOT_ENABLED: "true", FANMIND_SOCIAL_PILOT_WORKSPACE_IDS: workspace,
  FANMIND_THREADS_CLIENT_ID: "synthetic-client", FANMIND_THREADS_CLIENT_SECRET: "synthetic-secret", FANMIND_THREADS_PILOT_APPROVED: "true",
  FANMIND_SOCIAL_TOKEN_KEY: "ab".repeat(32) };
const config = socialConfig("threads", workspace, env);
const context = { user: { id: "11111111-1111-4111-8111-111111111111" }, workspace: { id: workspace, role: "owner" }, demo: false };
const days = (count) => new Date(Date.now() + count * 86400000).toISOString();
const token = { accessToken: "synthetic-access", refreshToken: null, scopes: null, openId: null, expiresAt: days(50) };
const binding = `social:${workspace}:threads:123`;
const rowFor = (value) => ({ workspace_id: workspace, provider: "threads", external_account_id: "123", display_name: "creator",
  revision: "33333333-3333-4333-8333-333333333333", encrypted_token: sealSocialSecret(value, binding, config.key), expires_at: value.expiresAt });
const request = (action, query = "") => new Request(`${config.origin}/api/integrations/social/threads/${action}${query}`,
  { method: ["status", "callback"].includes(action) ? "GET" : "POST", headers: { origin: config.origin } });
const run = (action, args) => handleSocialRequest({ request: request(action), provider: "threads", action, authorize: async () => context, env, ...args });

test("Threads stays off without its own switch and can never be enabled on fanmind.ch", () => {
  assert.equal(isSocialPilotEnabled("threads", workspace, env), true);
  assert.equal(isSocialPilotEnabled("threads", workspace, {}), false);
  for (const change of [{ FANMIND_THREADS_PILOT_APPROVED: undefined }, { FANMIND_THREADS_CLIENT_SECRET: "" }, { FANMIND_SOCIAL_PILOT_ENABLED: "false" },
    { FANMIND_SOCIAL_PILOT_WORKSPACE_IDS: "other" }, { FANMIND_RUNTIME_ENVIRONMENT: "production" }, { FANMIND_APP_URL: "https://fanmind.ch" }])
    assert.equal(isSocialPilotEnabled("threads", workspace, { ...env, ...change }), false);
});

test("the login asks for reading only", () => {
  const url = new URL(socialAuthorizeUrl(config, randomSecret(), randomSecret()));
  assert.equal(`${url.origin}${url.pathname}`, "https://threads.com/oauth/authorize");
  assert.equal(url.searchParams.get("client_id"), "synthetic-client");
  assert.equal(url.searchParams.get("scope"), "threads_basic,threads_read_replies,threads_manage_mentions");
  assert.equal(url.searchParams.get("redirect_uri"), "https://staging.fanmind.ch/api/integrations/social/threads/callback");
  assert.doesNotMatch(url.href, /synthetic-secret|publish|manage_replies/u);
});

test("the one-hour token is exchanged for a 60-day token; a half-finished exchange is reported for cleanup", async () => {
  const calls = [];
  const fetcher = (second) => async (url, options) => {
    calls.push(String(url)); assert.equal(options.redirect, "error");
    if (String(url) === "https://graph.threads.com/oauth/access_token") {
      assert.equal(new URLSearchParams(options.body).get("code"), "code");
      return Response.json({ access_token: "short", token_type: "bearer", user_id: 123 });
    }
    return second();
  };
  const issued = await client.exchangeSocialToken(config, "code#_", "verifier", fetcher(() => Response.json({ access_token: "long", token_type: "bearer", expires_in: 5184000 })));
  assert.equal(issued.accessToken, "long"); assert.ok(Date.parse(issued.expiresAt) > Date.parse(days(59)));
  const exchange = new URL(calls[1]);
  assert.equal(`${exchange.origin}${exchange.pathname}`, "https://graph.threads.com/access_token");
  assert.equal(exchange.searchParams.get("grant_type"), "th_exchange_token"); assert.equal(exchange.searchParams.get("access_token"), "short");
  for (const broken of [() => new Response("PRIVATE", { status: 500 }), () => Response.json({ access_token: "long" })])
    await assert.rejects(client.exchangeSocialToken(config, "code", "verifier", fetcher(broken)), (error) => error.code === "provider_cleanup_required" && !/PRIVATE|short|long/u.test(error.message));
  await assert.rejects(client.revokeSocialToken(config, token, async () => assert.fail("no undocumented call")), /provider_cleanup_required/u);
});

test("Meta errors become fixed codes without their text", async () => {
  for (const [status, code, expected] of [[400, 190, "reconnect_required"], [400, 10, "provider_access_required"], [403, 200, "provider_access_required"], [400, 4, "rate_limited"], [500, 1, "provider_failed"]])
    await assert.rejects(client.readSocialProfile(config, token, async () => Response.json({ error: { code, message: "PRIVATE" } }, { status })),
      (error) => error.code === expected && !error.message.includes("PRIVATE"));
  await assert.rejects(client.readSocialProfile(config, token, async () => new Response("<html>", { status: 502 })), /provider_failed/u);
  assert.deepEqual(await client.readSocialProfile(config, token, async () => Response.json({ id: "123", username: "creator" })), { id: "123", name: "creator" });
});

const reply = (id, change = {}) => ({ id, text: `Hallo ${id}`, username: "fan_one", permalink: `https://www.threads.com/@fan_one/post/${id}`,
  timestamp: "2026-12-30T10:00:00+0000", is_reply_owned_by_me: false, hide_status: "NOT_HUSHED", ...change });
function provider({ conversation = [], mentions = [], mentionsStatus = 200, posts = ["11"] } = {}) {
  const calls = [];
  return { calls, fetcher: async (url, options) => {
    calls.push(url); assert.equal(url.origin, "https://graph.threads.com"); assert.equal(options.method, undefined);
    assert.equal(url.searchParams.has("access_token"), false); assert.equal(options.headers.Authorization, "Bearer synthetic-access");
    if (url.pathname === "/v1.0/123/threads") return Response.json({ data: posts.map((id) => ({ id })) });
    if (url.pathname === "/v1.0/123/mentions") return mentionsStatus === 200 ? Response.json({ data: mentions }) : Response.json({ error: { code: 10 } }, { status: mentionsStatus });
    return Response.json({ data: url.pathname === "/v1.0/11/conversation" ? conversation : [] });
  } };
}

test("the preview shows foreign replies and mentions once, newest first, and nothing hidden or own", async () => {
  const { calls, fetcher } = provider({
    conversation: [reply("1"), reply("2", { is_reply_owned_by_me: true }), reply("3", { username: "Creator" }), reply("4", { hide_status: "HIDDEN" }),
      reply("5", { text: "" }), reply("6", { timestamp: "bad" }), reply("7", { permalink: "https://evil.example/x" }), null],
    mentions: [reply("1"), reply("8", { timestamp: "2026-12-31T10:00:00+0000", is_reply_owned_by_me: undefined, hide_status: undefined })],
  });
  const result = await client.readThreadsReplies(token, "123", "creator", fetcher);
  assert.deepEqual(result.messages.map(({ id, kind }) => `${id}:${kind}`), ["8:mention", "1:reply", "7:reply"]);
  assert.equal(result.skipped, 6); assert.equal(result.mentionsAvailable, true); assert.equal(calls.length, 3);
  assert.equal(result.messages[0].receivedAt, "2026-12-31T10:00:00.000Z");
  assert.equal(result.messages[2].openUrl, "https://www.threads.com/");
});

test("replies stay readable without approval for mentions; any other failure stops the preview; the amount is bounded", async () => {
  const many = Array.from({ length: 30 }, (_, index) => reply(String(100 + index)));
  const limited = provider({ conversation: many, mentionsStatus: 403, posts: ["11", "12", "13", "14", "15", "16", "17"] });
  const result = await client.readThreadsReplies(token, "123", "creator", limited.fetcher);
  assert.equal(result.mentionsAvailable, false); assert.equal(result.messages.length, 20); assert.equal(result.hasMore, true); assert.equal(limited.calls.length, 7);
  await assert.rejects(client.readThreadsReplies(token, "123", "creator", provider({ mentionsStatus: 429 }).fetcher), /rate_limited/u);
  await assert.rejects(client.readThreadsReplies(token, "123", "creator", provider({ posts: ["../me"] }).fetcher), /provider_invalid/u);
});

test("the callback stores the encrypted account token and returns to Threads", async () => {
  const state = randomSecret(), hash = stateDigest(state); let stored;
  const response = await run("callback", { request: request("callback", `?state=${state}&code=code`),
    client: { exchangeSocialToken: async () => token, readSocialProfile: async () => ({ id: "123", name: "creator" }) },
    store: { rpc: async (name, params) => {
      if (name === "consume") return sealSocialSecret({ verifier: "verifier" }, `social:${workspace}:threads:${hash}`, config.key);
      stored = params; return true;
    } } });
  assert.match(response.headers.get("location"), /social=threads&social_result=connected$/u);
  assert.equal(openSocialSecret(stored.p_token, binding, config.key).accessToken, token.accessToken);
  const denied = await run("callback", { request: request("callback", "?error=access_denied"), store: {} });
  assert.match(denied.headers.get("location"), /social=threads&social_result=oauth_denied$/u);
});

test("a token is renewed in time and saved before reading; an expired one needs a new login", async () => {
  for (const [left, refreshed] of [[50, false], [20, true]]) {
    const current = rowFor({ ...token, expiresAt: days(left) }); const order = [];
    const response = await run("messages", {
      store: { read: async () => current, rpc: async (name) => { order.push(name); return name === "claim_read" ? [current] : true; } },
      client: { refreshSocialToken: async () => token, readSocialProfile: async () => ({ id: "123", name: "creator" }),
        readThreadsReplies: async (_token, id, name) => { order.push("read"); assert.deepEqual([id, name], ["123", "creator"]); return { messages: [] }; } } });
    assert.equal(response.status, 200);
    assert.deepEqual(order, refreshed ? ["claim_read", "rotate", "read", "finish_read"] : ["claim_read", "read", "finish_read"]);
  }
  await assert.rejects(client.refreshSocialToken(config, { ...token, expiresAt: days(-1) }, async () => assert.fail("no call")), /reconnect_required/u);
  const renewed = await client.refreshSocialToken(config, token, async (url) => {
    assert.equal(`${url.origin}${url.pathname}`, "https://graph.threads.com/refresh_access_token");
    return Response.json({ access_token: "renewed", token_type: "bearer", expires_in: 5184000 });
  });
  assert.equal(renewed.accessToken, "renewed");
});

test("disconnect removes the local token and never claims a revocation at Meta", async () => {
  const response = await run("disconnect", { store: { rpc: async () => [rowFor(token)] } });
  assert.deepEqual(await response.json(), { disconnected: true, providerRevoked: false });
});

const issuedAt = 1798800000;
function signedRequest(payload, secret = "synthetic-secret") {
  const body = Buffer.from(typeof payload === "string" ? payload : JSON.stringify(payload)).toString("base64url");
  return `${createHmac("sha256", secret).update(body).digest("base64url")}.${body}`;
}
const genuine = { algorithm: "HMAC-SHA256", issued_at: issuedAt, user_id: "123" };
const removal = (action, signed, args = {}) => handleSocialRequest({ provider: "threads", action, env,
  request: new Request(`${config.origin}/api/integrations/social/threads/${action}`, { method: "POST", body: new URLSearchParams({ signed_request: signed }) }),
  authorize: async () => assert.fail("Meta has no FanMind login"), store: { removeAccount: async () => assert.fail("no deletion expected") }, ...args });

test("only a request signed by Meta removes a Threads account, and nothing else is accepted", async () => {
  const body = signedRequest(genuine).split(".")[1];
  for (const signed of ["", "a.b", signedRequest(genuine, "other-secret"), `${signedRequest({ ...genuine, user_id: "9" }).split(".")[0]}.${body}`, signedRequest("not json"),
    signedRequest({ ...genuine, algorithm: "none" }), signedRequest({ ...genuine, user_id: "1&provider=eq.x" }), signedRequest({ ...genuine, user_id: undefined }), signedRequest({ ...genuine, issued_at: undefined })])
    for (const action of ["deauthorize", "data-deletion"]) assert.equal((await removal(action, signed)).status, 400, signed);
  assert.equal((await removal("deauthorize", "x".repeat(9000))).status, 400);
  // Other providers and a Production target never reach this path.
  assert.equal((await handleSocialRequest({ request: new Request(config.origin, { method: "POST" }), provider: "x", action: "deauthorize", env })).status, 404);
  for (const change of [{ FANMIND_RUNTIME_ENVIRONMENT: "production" }, { FANMIND_THREADS_CLIENT_SECRET: "" }])
    assert.equal((await removal("deauthorize", signedRequest(genuine), { env: { ...env, ...change } })).status, 503);
});

test("removal works with the pilot switched off and keeps the exact digits of a long account ID", async () => {
  const calls = []; const store = { removeAccount: async (...args) => { calls.push(args); return true; } };
  const off = { ...env, FANMIND_SOCIAL_PILOT_ENABLED: "false", FANMIND_THREADS_PILOT_APPROVED: undefined };
  const response = await removal("deauthorize", signedRequest(`{"algorithm":"HMAC-SHA256","user_id":98765432109876543211,"issued_at":${issuedAt}}`), { env: off, store });
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [["threads", "98765432109876543211", new Date(issuedAt * 1000).toISOString()]]);
});

test("a data deletion is confirmed only after it happened, with a status page that reveals no account", async () => {
  const failed = await removal("data-deletion", signedRequest(genuine), { store: { removeAccount: async () => { throw new Error("PRIVATE"); } } });
  assert.equal(failed.status, 503); assert.doesNotMatch(await failed.text(), /PRIVATE|confirmation/u);
  // Nothing stored any more is a completed deletion too.
  const receipt = await (await removal("data-deletion", signedRequest(genuine), { store: { removeAccount: async () => false } })).json();
  assert.match(receipt.confirmation_code, /^[a-f0-9]{40}$/u);
  assert.equal(receipt.url, `https://staging.fanmind.ch/api/integrations/social/threads/data-deletion?code=${receipt.confirmation_code}`);
  const page = (url) => handleSocialRequest({ request: new Request(url), provider: "threads", action: "data-deletion", env, store: {} });
  const shown = await page(receipt.url);
  assert.equal(shown.status, 200); assert.match(shown.headers.get("content-type"), /^text\/plain/u); assert.match(await shown.text(), /gelöscht[\s\S]*deleted/u);
  assert.equal((await page(receipt.url.replace(/.$/u, (last) => last === "0" ? "1" : "0"))).status, 404);
  assert.equal((await page(receipt.url.split("?")[0])).status, 404);
});

test("the deletion is limited to one provider account and to connections older than the request", async () => {
  const calls = [];
  const store = (rows) => socialProviderStore({ ...env, SUPABASE_SERVICE_ROLE_KEY: "synthetic-key" }, async (url, options) => { calls.push([new URL(url), options]); return Response.json(rows); });
  assert.equal(await store([{ provider: "threads" }]).removeAccount("threads", "123", "2027-01-01T00:00:00.000Z"), true);
  assert.equal(await store([]).removeAccount("threads", "123", "2027-01-01T00:00:00.000Z"), false);
  const [url, options] = calls[0];
  assert.equal(options.method, "DELETE"); assert.equal(options.headers.Prefer, "return=representation");
  assert.deepEqual(Object.fromEntries(url.searchParams), { provider: "eq.threads", external_account_id: "eq.123", connected_at: "lte.2027-01-01T00:00:00.000Z", select: "provider" });
});

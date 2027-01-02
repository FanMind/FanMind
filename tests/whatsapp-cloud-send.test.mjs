import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  evaluateWhatsAppCloudInboundRuntime,
  parseWhatsAppCloudInboundPayload,
} from "../src/lib/whatsappCloudInboundPolicy.mjs";
import {
  connectWhatsAppNumber,
  evaluateWhatsAppReplyWindow,
  isWhatsAppEnabledForWorkspace,
  recipientFromThread,
  sendWhatsAppReply,
} from "../src/lib/whatsappCloudSendPolicy.mjs";

const NOW = Date.parse("2026-12-29T12:00:00.000Z");
const CONNECTION = "11111111-1111-4111-8111-111111111111";
const CONVERSATION = "22222222-2222-4222-8222-222222222222";
const KEY = "33333333-3333-4333-8333-333333333333";
const PHONE = "109876543210987";
const WABA = "123456789012345";
const TOKEN = "synthetic_token_abcdefghijklmnop";

function fakeFetch(...answers) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    const next = answers.shift();
    if (next instanceof Error) throw next;
    assert.ok(next, `unexpected call ${url}`);
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
  };
  return { fetch, calls };
}

function sendDeps(answers, overrides = {}) {
  const { fetch, calls } = fakeFetch(...answers);
  const log = { claims: [], finished: [], saved: [] };
  return {
    calls,
    log,
    deps: {
      fetch,
      now: () => NOW,
      decryptToken: () => TOKEN,
      loadContext: async () => ({
        connection: { id: CONNECTION, page_id: PHONE, page_access_token_encrypted: "v1:x" },
        conversation: {
          id: CONVERSATION,
          contact_id: "c",
          external_thread_id: `${CONNECTION}:${PHONE}:41790000000`,
        },
        lastInboundAt: "2026-12-29T11:00:00.000Z",
      }),
      claimSend: async (input) => {
        log.claims.push(input);
        return { outcome: "claimed", id: "row" };
      },
      finishSend: async (input) => void log.finished.push(input),
      saveOutbound: async (input) => {
        log.saved.push(input);
        return true;
      },
      ...overrides,
    },
  };
}

const request = {
  workspaceId: "w",
  userId: "u",
  conversationId: CONVERSATION,
  requestKey: KEY,
  text: "Hallo",
  confirmed: true,
};
const ok = { body: { messages: [{ id: "wamid.out-1" }] } };

test("switch is off by default and can be limited to one workspace", () => {
  assert.equal(isWhatsAppEnabledForWorkspace({}, "w"), false);
  assert.equal(isWhatsAppEnabledForWorkspace({ FANMIND_WHATSAPP_ENABLED: "1" }, "w"), false);
  const staging = { FANMIND_RUNTIME_ENVIRONMENT: "staging", FANMIND_WHATSAPP_ENABLED: "true" };
  assert.equal(isWhatsAppEnabledForWorkspace(staging, "w"), true);
  const limited = { ...staging, FANMIND_WHATSAPP_WORKSPACE_ID: "w" };
  assert.equal(isWhatsAppEnabledForWorkspace(limited, "w"), true);
  assert.equal(isWhatsAppEnabledForWorkspace(limited, "other"), false);
  // Production, also without a runtime name: no valid ID, nobody.
  const own = "11111111-1111-4111-8111-111111111111";
  assert.equal(isWhatsAppEnabledForWorkspace({ FANMIND_WHATSAPP_ENABLED: "true" }, own), false);
  assert.equal(isWhatsAppEnabledForWorkspace({ FANMIND_WHATSAPP_ENABLED: "true", FANMIND_WHATSAPP_WORKSPACE_ID: "w" }, "w"), false);
  assert.equal(isWhatsAppEnabledForWorkspace({ FANMIND_WHATSAPP_ENABLED: "true", FANMIND_WHATSAPP_WORKSPACE_ID: own }, own), true);
  const production = { FANMIND_RUNTIME_ENVIRONMENT: "production" };
  assert.equal(evaluateWhatsAppCloudInboundRuntime(production).enabled, false);
  assert.equal(
    evaluateWhatsAppCloudInboundRuntime({ ...production, FANMIND_WHATSAPP_ENABLED: "true" }).enabled,
    true,
  );
});

test("24 hour window", () => {
  assert.equal(evaluateWhatsAppReplyWindow("2026-12-28T12:02:00.000Z", NOW).open, true);
  assert.equal(evaluateWhatsAppReplyWindow("2026-12-28T12:00:30.000Z", NOW).open, false);
  assert.equal(evaluateWhatsAppReplyWindow(null, NOW).open, false);
});

test("recipient only from the bound thread", () => {
  assert.equal(recipientFromThread(`${CONNECTION}:${PHONE}:41790000000`, CONNECTION, PHONE), "41790000000");
  assert.equal(recipientFromThread(`other:${PHONE}:41790000000`, CONNECTION, PHONE), null);
});

test("one click sends one message and stores it", async () => {
  const { deps, calls, log } = sendDeps([ok]);
  assert.deepEqual(await sendWhatsAppReply(request, deps), { status: "accepted", errorCode: null });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://graph.facebook.com/v25.0/${PHONE}/messages`);
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(JSON.parse(calls[0].init.body).to, "41790000000");
  assert.equal(log.finished[0].status, "accepted");
  assert.equal(log.saved[0].messageId, "wamid.out-1");
});

test("nothing is sent without confirmation, outside the window or for a used key", async () => {
  for (const [input, overrides, code] of [
    [{ ...request, confirmed: false }, {}, "not_confirmed"],
    [{ ...request, text: "  " }, {}, "invalid_text"],
    [request, { now: () => NOW + 24 * 3600 * 1000 }, "window_closed"],
    [request, { loadContext: async () => null }, "not_available"],
    [request, { claimSend: async () => ({ outcome: "duplicate", status: "accepted" }) }, "already_requested"],
    [request, { claimSend: async () => ({ outcome: "repeat" }) }, "repeat_blocked"],
    [request, { claimSend: async () => ({ outcome: "unavailable" }) }, "storage_unavailable"],
  ]) {
    const { deps, calls } = sendDeps([], overrides);
    assert.equal((await sendWhatsAppReply(input, deps)).errorCode, code);
    assert.equal(calls.length, 0, code);
  }
});

test("errors are never retried; unclear outcomes are marked unknown", async () => {
  for (const [answer, status, code] of [
    [{ status: 400, body: { error: { code: 131047 } } }, "failed", "window_closed"],
    [{ status: 401, body: { error: { code: 190 } } }, "failed", "token_invalid"],
    [{ status: 429, body: { error: { code: 130429 } } }, "failed", "rate_limited"],
    [{ status: 500, body: { error: { code: 1 } } }, "unknown", "outcome_unknown"],
    [{ status: 200, body: {} }, "unknown", "outcome_unknown"],
    [new Error("timeout"), "unknown", "outcome_unknown"],
  ]) {
    const { deps, calls, log } = sendDeps([answer]);
    assert.deepEqual(await sendWhatsAppReply(request, deps), { status, errorCode: code });
    assert.equal(calls.length, 1);
    assert.equal(log.saved.length, 0);
    assert.equal(log.finished[0].status, status);
  }
});

test("a history write failure still reports the message as sent", async () => {
  const { deps } = sendDeps([ok], { saveOutbound: async () => false });
  assert.deepEqual(await sendWhatsAppReply(request, deps), { status: "accepted", errorCode: "history_not_saved" });
});

function connectDeps(answers, overrides = {}) {
  const { fetch, calls } = fakeFetch(...answers);
  const saved = [];
  return {
    calls,
    saved,
    deps: {
      fetch,
      encryptToken: () => "v1:encrypted",
      precheck: async () => "ready",
      saveConnection: async (input) => {
        saved.push(input);
        return true;
      },
      ...overrides,
    },
  };
}
const connect = { workspaceId: "w", userId: "u", phoneNumberId: PHONE, businessAccountId: WABA, accessToken: TOKEN, pin: "" };
const numbers = { body: { data: [{ id: PHONE, display_phone_number: "+41 79 000 00 00", verified_name: "Test" }] } };

test("connect checks the number, subscribes and stores only the encrypted token", async () => {
  const { deps, calls, saved } = connectDeps([numbers, { body: { success: true } }]);
  assert.equal((await connectWhatsAppNumber(connect, deps)).ok, true);
  assert.deepEqual(calls.map((call) => call.init.method), ["GET", "POST"]);
  assert.match(calls[1].url, new RegExp(`/${WABA}/subscribed_apps$`, "u"));
  assert.equal(JSON.stringify(saved[0]).includes(TOKEN), false);
  assert.equal(saved[0].tokenEncrypted, "v1:encrypted");
});

test("connect registers only when a PIN is given", async () => {
  const { deps, calls } = connectDeps([numbers, { body: { success: true } }, { body: { success: true } }]);
  assert.equal((await connectWhatsAppNumber({ ...connect, pin: "123456" }, deps)).ok, true);
  assert.match(calls[1].url, /\/register$/u);
});

test("connect fails closed", async () => {
  for (const [input, answers, overrides, code] of [
    [{ ...connect, phoneNumberId: "../x" }, [], {}, "input"],
    [connect, [], { encryptToken: () => null }, "encryption"],
    [connect, [], { precheck: async () => "schema" }, "schema"],
    [connect, [{ status: 401, body: { error: { code: 190 } } }], {}, "token_invalid"],
    [connect, [{ body: { data: [] } }], {}, "number_not_in_account"],
    [connect, [numbers, { status: 400, body: { error: { code: 100 } } }], {}, "subscribe"],
  ]) {
    const { deps, saved } = connectDeps(answers, overrides);
    assert.equal((await connectWhatsAppNumber(input, deps)).errorCode, code);
    assert.equal(saved.length, 0);
  }
});

test("messages without a phone number do not reject the batch", () => {
  const value = (extra) => ({ messaging_product: "whatsapp", metadata: { phone_number_id: PHONE }, ...extra });
  const parsed = parseWhatsAppCloudInboundPayload(
    {
      object: "whatsapp_business_account",
      entry: [{ id: WABA, changes: [{ field: "messages", value: value({
        contacts: [{ user_id: "CH.123" }],
        messages: [
          { from_user_id: "CH.123", id: "wamid.a", timestamp: "1798545600", type: "text", text: { body: "x" } },
          { from: "41790000000", id: "wamid.b", timestamp: "1798545600", type: "text", text: { body: "y" } },
        ],
      }) }] }],
    },
    { now: NOW },
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.unsupportedCount, 1);
});

test("only the send route triggers sending", async () => {
  const webhook = await readFile("src/app/api/webhooks/whatsapp/route.ts", "utf8");
  assert.doesNotMatch(webhook, /whatsappCloudSendPolicy/u);
  const box = await readFile("src/app/fans/[id]/WhatsAppReplyBox.tsx", "utf8");
  assert.match(box, /type="button" onClick=\{send\}/u);
  assert.doesNotMatch(box, /useEffect|setTimeout|setInterval/u);
});

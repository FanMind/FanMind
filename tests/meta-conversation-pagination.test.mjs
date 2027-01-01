import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import * as channelAvailability from "../src/lib/channelAvailability.mjs";
import ts from "typescript";

import {
  resolveFacebookGraphPagingCursor,
} from "../src/lib/facebookGraphPagingPolicy.mjs";
import {
  resolveInstagramGraphPagingCursor,
  validateInstagramGraphPagingUrl,
} from "../src/lib/instagramGraphPagingPolicy.mjs";
import {
  assertMetaConversationSyncBudget,
  createMetaConversationSyncAbortSignal,
  META_CONVERSATION_SYNC_EXECUTION_BUDGET_MS,
  normalizeMetaPagingCursor,
  resolveMetaConversationSyncCheckpoint,
} from "../src/lib/metaConversationPaginationPolicy.mjs";
import * as paginationPolicy from "../src/lib/metaConversationPaginationPolicy.mjs";
import * as metaDataHandlingPolicy from "../src/lib/metaDataHandlingPolicy.mjs";
import * as metaSyncScopePolicy from "../src/lib/metaSyncScopePolicy.mjs";
import * as metaProviderErrorPolicy from "../src/lib/metaProviderErrorPolicy.mjs";
import * as instagramRateLimitPolicy from "../src/lib/instagramRateLimitPolicy.mjs";

const STARTED_AT = "2026-08-11T20:00:00.000Z";
const SECOND_RUN_AT = "2026-08-11T20:05:00.000Z";

test("26 conversations require continuation before the global watermark advances", () => {
  const firstPageIds = Array.from({ length: 25 }, (_, index) =>
    `conversation-${index + 1}`,
  );
  const secondPageIds = ["conversation-26"];
  assert.equal(new Set([...firstPageIds, ...secondPageIds]).size, 26);

  const firstCheckpoint = resolveMetaConversationSyncCheckpoint({
    runStartedAt: STARTED_AT,
    existingContinuationAfter: null,
    existingContinuationStartedAt: null,
    nextAfter: "cursor-page-2",
  });
  assert.deepEqual(firstCheckpoint, {
    completedSyncAt: null,
    continuationAfter: "cursor-page-2",
    continuationStartedAt: STARTED_AT,
    intervalStartedAt: STARTED_AT,
  });

  const finalCheckpoint = resolveMetaConversationSyncCheckpoint({
    runStartedAt: SECOND_RUN_AT,
    existingContinuationAfter: firstCheckpoint.continuationAfter,
    existingContinuationStartedAt:
      firstCheckpoint.continuationStartedAt,
    nextAfter: null,
  });
  assert.deepEqual(finalCheckpoint, {
    completedSyncAt: STARTED_AT,
    continuationAfter: null,
    continuationStartedAt: null,
    intervalStartedAt: STARTED_AT,
  });
});

test("empty or short pages continue whenever Meta supplies a next cursor", () => {
  for (const rowCount of [0, 1, 10]) {
    const checkpoint = resolveMetaConversationSyncCheckpoint({
      runStartedAt: STARTED_AT,
      existingContinuationAfter: null,
      existingContinuationStartedAt: null,
      nextAfter: `cursor-after-${rowCount}`,
    });
    assert.equal(checkpoint.completedSyncAt, null);
    assert.equal(checkpoint.continuationAfter, `cursor-after-${rowCount}`);
  }
});

test("partial failures retry the persisted page without advancing completion", () => {
  const persisted = resolveMetaConversationSyncCheckpoint({
    runStartedAt: STARTED_AT,
    existingContinuationAfter: null,
    existingContinuationStartedAt: null,
    nextAfter: "cursor-page-2",
  });

  // A failure while processing page two writes no new checkpoint. The retry
  // therefore receives the exact persisted page-two cursor and interval.
  const retry = resolveMetaConversationSyncCheckpoint({
    runStartedAt: SECOND_RUN_AT,
    existingContinuationAfter: persisted.continuationAfter,
    existingContinuationStartedAt: persisted.continuationStartedAt,
    nextAfter: "cursor-page-3",
  });
  assert.deepEqual(retry, {
    completedSyncAt: null,
    continuationAfter: "cursor-page-3",
    continuationStartedAt: STARTED_AT,
    intervalStartedAt: STARTED_AT,
  });
});

test("conversation sync execution budget fails closed at its boundary", () => {
  assert.equal(META_CONVERSATION_SYNC_EXECUTION_BUDGET_MS, 45_000);
  assert.doesNotThrow(() => assertMetaConversationSyncBudget(45_000, 44_999));
  assert.throws(
    () => assertMetaConversationSyncBudget(45_000, 45_000),
    /Zeitbudget/u,
  );
  assert.throws(
    () => assertMetaConversationSyncBudget(Number.NaN, 0),
    /Zeitbudget/u,
  );
  const signal = createMetaConversationSyncAbortSignal(45_000, 44_999);
  assert.equal(signal.aborted, false);
});

test("paging cursors and continuation pairs fail closed", () => {
  assert.equal(normalizeMetaPagingCursor("safe_Cursor-1=/+"), "safe_Cursor-1=/+");
  for (const invalid of [
    "",
    "cursor with spaces",
    "cursor\nnewline",
    "https://graph.facebook.com/v25.0/page",
    "x".repeat(2_049),
  ]) {
    assert.equal(normalizeMetaPagingCursor(invalid), null);
  }

  assert.throws(
    () =>
      resolveMetaConversationSyncCheckpoint({
        runStartedAt: SECOND_RUN_AT,
        existingContinuationAfter: "cursor-page-2",
        existingContinuationStartedAt: null,
        nextAfter: null,
      }),
    /continuation is invalid/u,
  );
  assert.throws(
    () =>
      resolveMetaConversationSyncCheckpoint({
        runStartedAt: SECOND_RUN_AT,
        existingContinuationAfter: "cursor-page-2",
        existingContinuationStartedAt: STARTED_AT,
        nextAfter: "cursor-page-2",
      }),
    /did not advance/u,
  );
});

test("Facebook and Instagram persist only cursors from strict Graph URLs", () => {
  assert.equal(
    resolveFacebookGraphPagingCursor(
      "https://graph.facebook.com/v25.0/page/conversations?after=fb-cursor",
    ),
    "fb-cursor",
  );
  assert.equal(
    resolveInstagramGraphPagingCursor(
      "https://graph.instagram.com/v25.0/account/conversations?after=ig-cursor",
    ),
    "ig-cursor",
  );
  assert.equal(resolveFacebookGraphPagingCursor(null), null);
  assert.equal(resolveInstagramGraphPagingCursor(null), null);

  for (const manipulated of [
    "http://graph.instagram.com/v25.0/account/conversations?after=x",
    "https://graph.instagram.com.evil.example/v25.0/account/conversations?after=x",
    "https://graph.instagram.com/v24.0/account/conversations?after=x",
    "https://user@graph.instagram.com/v25.0/account/conversations?after=x",
    "https://graph.instagram.com:444/v25.0/account/conversations?after=x",
  ]) {
    assert.equal(validateInstagramGraphPagingUrl(manipulated), null);
    assert.throws(
      () => resolveInstagramGraphPagingCursor(manipulated),
      /blockiert/u,
    );
  }
  assert.throws(
    () =>
      resolveFacebookGraphPagingCursor(
        "https://graph.facebook.com/v24.0/page/conversations?after=x",
      ),
    /blockiert/u,
  );
  assert.throws(
    () =>
      resolveFacebookGraphPagingCursor(
        "https://graph.facebook.com/v25.0/page/conversations",
      ),
    /Cursor/u,
  );
});

test("both providers use the same server-only continuation contract", async () => {
  const [facebook, instagram, facebookProvider, instagramProvider, server, migration] = await Promise.all([
    readFile("src/app/channels/facebookWebhookActions.ts", "utf8"),
    readFile("src/app/channels/instagramWebhookActions.ts", "utf8"),
    readFile("src/lib/facebookIntegration.ts", "utf8"),
    readFile("src/lib/instagramIntegration.ts", "utf8"),
    readFile("src/lib/supabase/server.ts", "utf8"),
    readFile(
      "supabase/migrations/20260811220000_meta_conversation_sync_continuation.sql",
      "utf8",
    ),
  ]);

  for (const source of [facebook, instagram]) {
    assert.match(source, /getMetaMessengerSyncContinuation/u);
    assert.match(source, /resolveMetaConversationSyncCheckpoint/u);
    assert.match(
      source,
      /cursorUpdate:\s*(?:preserveCursor \? )?\{ kind: "preserve" \}/u,
    );
    assert.match(source, /kind: "partial"/u);
    assert.match(source, /kind: "complete"/u);
    assert.match(source, /continuationPending/u);
    assert.match(source, /assertMetaConversationSyncBudget/u);
  }
  assert.match(facebook, /fetchFacebookMessengerConversationPage/u);
  assert.match(instagram, /fetchInstagramConversationPage/u);
  for (const source of [facebookProvider, instagramProvider]) {
    assert.match(source, /createMetaConversationSyncAbortSignal/u);
  }
  assert.doesNotMatch(
    facebookProvider,
    /console\.info\("Facebook Messenger message field fallback active", \{\s*conversationId/u,
  );
  assert.match(
    server,
    /else if \(input\.cursorUpdate\.kind === "partial"\)[\s\S]*messenger_sync_continuation_after[\s\S]*else if \(input\.cursorUpdate\.kind === "complete"\)[\s\S]*last_messenger_sync_at/u,
  );
  assert.match(
    migration,
    /messenger_sync_continuation_after[\s\S]*messenger_sync_continuation_started_at/u,
  );
  assert.match(
    migration,
    /revoke select \([\s\S]*messenger_sync_continuation_after[\s\S]*from public, anon, authenticated/u,
  );
  assert.match(
    migration,
    /messenger_sync_continuation_after ~ '\^\[A-Za-z0-9\._~\+\/=-\]\+\$'/u,
  );
});

function loadSyncAction(path, dependencies, logs) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code, {
    exports,
    URL,
    console: { info: (...entry) => logs.push(entry), log() {}, warn() {}, error() {} },
    // A test system, where Instagram is on without a setting.
    process: { env: { FANMIND_RUNTIME_ENVIRONMENT: "test" } },
    require: (name) => dependencies[name] ??
      (name === "@/lib/channelAvailability.mjs" ? channelAvailability : {}),
  });
  return exports;
}

// A limiter with its own clock: the spacing is counted, nothing really waits.
function fakeInstagramLimiter(start = Date.parse("2027-01-01T10:00:00.000Z")) {
  const clock = { now: start, waits: [] };
  const limiter = instagramRateLimitPolicy.createInstagramRateLimiter({
    now: () => clock.now,
    sleep: async (ms) => {
      clock.waits.push(ms);
      clock.now += ms;
    },
  });
  return { clock, limiter };
}

async function runCountedSync(channel, { failMessages = false } = {}) {
  const logs = [];
  const stored = [];
  const Channel = channel === "facebook" ? "Facebook" : "Instagram";
  const participants = [{ id: "page-secret" }, { id: "fan-secret", name: "Name Secret" }];
  const conversations = [
    { id: "thread-old-secret", updatedTime: "2026-08-01T00:00:00.000Z", participants },
    { id: "thread-new-secret", updatedTime: "2026-08-11T21:00:00.000Z", participants },
    // No fan participant, so a message without sender cannot be assigned.
    { id: "thread-anonymous-secret", updatedTime: "2026-08-11T21:00:00.000Z", participants: [] },
  ];
  const message = (id, from) => ({
    id,
    from,
    to: [],
    message: "Text Secret",
    createdTime: "2026-08-11T21:00:00.000Z",
    shares: [],
  });
  const fetchMessages = async (conversationId) => {
    if (failMessages) throw new Error("private provider text");
    return conversationId === "thread-new-secret"
      ? [message("new-1", participants[1]), message("known-2", participants[1])]
      : [message("anonymous-3", null)];
  };
  const actions = loadSyncAction(
    `src/app/channels/${channel}WebhookActions.ts`,
    {
      "@/lib/metaConversationPaginationPolicy.mjs": paginationPolicy,
      "@/lib/metaProviderErrorPolicy.mjs": metaProviderErrorPolicy,
      "@/lib/instagramRateLimitPolicy.mjs": {
        instagramRateLimiter: fakeInstagramLimiter().limiter,
      },
      "@/lib/metaSyncScopePolicy.mjs": metaSyncScopePolicy,
      "@/lib/metaDataHandlingPolicy.mjs": metaDataHandlingPolicy,
      "@/lib/socialSync": { createEmptySocialSyncResult: () => ({ ok: false }) },
      "@/lib/facebookIntegration": {
        decryptToken: () => "token-secret",
        fetchFacebookMessengerConversationPage: async () => ({ conversations, nextAfter: "cursor-secret" }),
        fetchFacebookMessengerConversationMessages: fetchMessages,
      },
      "@/lib/sourceContext": { extractBusinessInboxUrlCandidates: () => [] },
      "@/lib/messageAttachments": { getMessageKindFromAttachments: () => "text" },
      "@/lib/instagramIntegration": {
        unwrapInstagramCredential: (token) => token,
        fetchInstagramConversationPage: async () => ({ conversations, nextAfter: "cursor-secret" }),
        fetchInstagramConversationMessages: fetchMessages,
      },
      "@/lib/supabase/server": {
        getMetaMessengerSyncContinuation: async () => ({
          schemaReady: true,
          continuationAfter: null,
          continuationStartedAt: null,
        }),
        createMetaWebhookConversationMessage: async (input) => {
          stored.push(input.externalMessageId);
          return { conversation: input.externalMessageId === "known-2" ? null : {} };
        },
        [`update${Channel}MessengerSyncStatus`]: async () => ({}),
      },
    },
    logs,
  );
  const result = await actions[`sync${Channel}MessengerConversationForContact`]({
    connection: {
      id: "connection-secret",
      workspace_id: "workspace-secret",
      page_id: "page-secret",
      page_access_token_encrypted: "encrypted-secret",
      last_messenger_sync_at: "2026-08-11T20:00:00.000Z",
    },
    revalidate: false,
  });
  const entries = logs.filter(([title]) => title === "Meta conversation sync counts");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].length, 2);
  assert.doesNotMatch(JSON.stringify(entries), /secret/iu);
  return { result, stored, counts: { ...entries[0][1] } };
}

test("each Meta conversation fetch logs one entry with counts only", async () => {
  for (const channel of ["facebook", "instagram"]) {
    const { result, stored, counts } = await runCountedSync(channel);
    assert.equal(result.ok, true);
    assert.deepEqual(counts, {
      channel,
      conversationsReturned: 3,
      conversationsSkippedByTime: 1,
      conversationsChecked: 2,
      // Facebook keeps storing a message without sender id, Instagram drops it.
      conversationsImported: channel === "facebook" ? 2 : 1,
      messagesImported: channel === "facebook" ? 2 : 1,
      messagesWithoutSenderId: 1,
      nextPagePending: true,
      completed: true,
    });
    assert.deepEqual(
      stored,
      channel === "facebook" ? ["new-1", "known-2", "anonymous-3"] : ["new-1", "known-2"],
    );

    const failed = await runCountedSync(channel, { failMessages: true });
    assert.equal(failed.result.ok, false);
    assert.equal(failed.counts.completed, false);
    assert.equal(failed.counts.conversationsReturned, 3);
    assert.equal(failed.counts.messagesImported, 0);
    // An error without Meta details is marked as FanMind's own, without its text.
    if (channel === "instagram") {
      assert.equal(
        failed.result.error,
        "Instagram-Verlauf konnte nicht abgerufen werden. Prüfe DM-Berechtigung und Professional-Konto. (FanMind)",
      );
    }
  }
});

// One Instagram run with a fake clock and scripted provider results.
function instagramHarness({ ids = ["a", "b", "c"], failures = {} } = {}) {
  const { clock, limiter } = fakeInstagramLimiter(Date.now());
  const calls = [];
  const statuses = [];
  const stored = [];
  const actions = loadSyncAction(
    "src/app/channels/instagramWebhookActions.ts",
    {
      "@/lib/metaConversationPaginationPolicy.mjs": paginationPolicy,
      "@/lib/metaProviderErrorPolicy.mjs": metaProviderErrorPolicy,
      "@/lib/instagramRateLimitPolicy.mjs": { instagramRateLimiter: limiter },
      "@/lib/metaSyncScopePolicy.mjs": metaSyncScopePolicy,
      "@/lib/metaDataHandlingPolicy.mjs": metaDataHandlingPolicy,
      "@/lib/socialSync": { createEmptySocialSyncResult: () => ({ ok: false }) },
      "@/lib/facebookIntegration": { decryptToken: () => "token" },
      "@/lib/instagramIntegration": {
        unwrapInstagramCredential: (token) => token,
        fetchInstagramConversationPage: async () => {
          calls.push(["list", clock.now]);
          return {
            conversations: ids.map((id) => ({ id, updatedTime: null })),
            nextAfter: null,
          };
        },
        fetchInstagramConversationMessages: async (id) => {
          calls.push([id, clock.now]);
          if (failures[id]) {
            throw Object.assign(new Error("provider"), {
              metaFetchFailure: { step: "messages", ...failures[id] },
            });
          }
          return [{ id: `m-${id}`, from: { id: `fan-${id}` }, to: [], message: "x", createdTime: null }];
        },
      },
      "@/lib/supabase/server": {
        getMetaMessengerSyncContinuation: async () => ({ schemaReady: true, continuationAfter: null, continuationStartedAt: null }),
        createMetaWebhookConversationMessage: async (input) => {
          stored.push(input.externalMessageId);
          return { conversation: {} };
        },
        getWorkspaceContacts: async () => ({ contacts: [] }),
        updateInstagramMessengerSyncStatus: async (_id, input) => {
          statuses.push(input);
          return {};
        },
      },
    },
    [],
  );
  const connection = {
    id: "connection",
    workspace_id: "workspace",
    page_id: "account",
    page_access_token_encrypted: "encrypted",
    last_messenger_sync_at: "2026-08-11T20:00:00.000Z",
    last_messenger_sync_error: null,
  };
  const run = (extra = {}) =>
    actions.syncInstagramMessengerConversationForContact({ connection, revalidate: false, ...extra });
  return { run, clock, limiter, calls, statuses, stored, connection };
}

test("Instagram calls of one account keep at least the spacing", async () => {
  const { run, calls, clock } = instagramHarness();
  assert.equal((await run()).ok, true);
  assert.equal(calls.length, 4);
  for (let index = 1; index < calls.length; index += 1) {
    assert.ok(calls[index][1] - calls[index - 1][1] >= 600);
  }
  assert.ok(clock.waits.length >= 3);

  const { limiter, clock: other } = fakeInstagramLimiter(1_000);
  await limiter.waitForCallSlot("account", 5_000);
  await limiter.waitForCallSlot("other", 5_000);
  assert.deepEqual(other.waits, []);
  await assert.rejects(limiter.waitForCallSlot("account", 1_500), /Zeitbudget/u);
});

test("throttling stops the fetch, keeps the cursor and pauses the connection", async () => {
  for (const failure of [
    ...[4, 17, 32, 613, 80002, 80006].map((code) => ({ status: 403, code })),
    { status: 429 },
  ]) {
    const harness = instagramHarness({ failures: { b: failure } });
    const result = await harness.run();
    assert.equal(result.ok, false);
    assert.deepEqual(harness.calls.map(([id]) => id), ["list", "a", "b"]);
    assert.equal(harness.statuses.length, 1);
    assert.equal(harness.statuses[0].cursorUpdate.kind, "preserve");
    assert.match(result.error, /Meta bremst gerade die Abfragen\. Bitte ab (?:\d\d\.\d\d\., )?\d\d:\d\d Uhr erneut versuchen\./u);
    const until = metaProviderErrorPolicy.readMetaThrottleUntil(result.error, harness.clock.now);
    assert.ok(until - harness.clock.now >= 59 * 60_000 && until - harness.clock.now <= 61 * 60_000);

    // No provider call during the pause, also for a single fan and catch-up.
    assert.equal((await harness.run()).ok, false);
    assert.equal((await harness.run({ contactId: "contact", fanSenderId: "fan-a" })).ok, false);
    assert.equal(harness.calls.length, 3);
    assert.equal(harness.limiter.workspacePausedUntil("workspace"), until);

    harness.clock.now = until + 1;
    assert.equal(harness.limiter.pausedUntil(harness.connection), null);
  }
});

test("the stored throttle pause survives a restart of the process", async () => {
  const first = instagramHarness({ failures: { a: { status: 429 } } });
  const { error } = await first.run();
  const restarted = instagramHarness();
  restarted.connection.last_messenger_sync_error = error;
  assert.equal((await restarted.run()).ok, false);
  assert.equal(restarted.calls.length, 0);
  assert.equal(restarted.statuses[0].error, error);
  assert.equal(restarted.statuses[0].cursorUpdate.kind, "preserve");

  // After the pause the stored text no longer blocks the next fetch.
  const later = instagramHarness();
  later.connection.last_messenger_sync_error = `x ${metaProviderErrorPolicy.formatMetaThrottleMarker(Date.now() - 60_000)}`;
  assert.equal((await later.run()).ok, true);
  assert.equal(later.calls.length, 4);
});

test("one refused conversation does not stop the others and holds the watermark", async () => {
  const refused = { status: 400, code: 100, subcode: 33 };
  const { run, calls, statuses, stored, connection } = instagramHarness({ failures: { b: refused } });
  const result = await run();
  assert.equal(result.ok, false);
  assert.deepEqual(stored, ["m-a", "m-c"]);
  assert.equal(calls.length, 4);
  assert.equal(statuses[0].cursorUpdate.kind, "preserve");
  assert.match(statuses[0].error, /\(Nachrichten, Meta-Fehler 100\/33, HTTP 400\)$/u);
  assert.equal(result.lastSyncAt, connection.last_messenger_sync_at);

  const single = instagramHarness({ failures: { b: refused } });
  assert.equal((await single.run({ fanSenderId: "fan-c" })).ok, true);

  // An invalid token or several refusals in a row end the run.
  const expired = instagramHarness({ failures: { a: { status: 400, code: 190 } } });
  assert.equal((await expired.run()).ok, false);
  assert.equal(expired.calls.length, 2);
  const all = instagramHarness({
    ids: ["a", "b", "c", "d"],
    failures: { a: refused, b: refused, c: refused, d: refused },
  });
  assert.equal((await all.run()).ok, false);
  assert.equal(all.calls.length, 4);
});

test("throttle wait hints are short numbers, capped at 24 hours", () => {
  const { readMetaRetryHints, resolveMetaThrottleUntil, readMetaThrottleUntil, formatMetaThrottleNotice, formatMetaThrottleMarker } = metaProviderErrorPolicy;
  const now = Date.parse("2027-01-01T10:00:00.000Z");
  const hints = (headers) => readMetaRetryHints(new Headers(headers));
  const minutes = (headers) => (resolveMetaThrottleUntil(hints(headers), now) - now) / 60_000;
  assert.equal(minutes({}), 60);
  assert.equal(minutes({ "retry-after": "300" }), 5);
  assert.equal(minutes({ "retry-after": "999999" }), 1_440);
  assert.equal(minutes({ "retry-after": "Fri, 01 Jan 2027 11:00:00 GMT" }), 60);
  assert.equal(minutes({ "x-business-use-case-usage": JSON.stringify({ 1: [{ estimated_time_to_regain_access: 90 }] }) }), 90);
  assert.equal(minutes({ "x-business-use-case-usage": "private text" }), 60);
  assert.equal(readMetaThrottleUntil(`x ${formatMetaThrottleMarker(now + 48 * 3_600_000)}`, now), null);
  assert.equal(
    formatMetaThrottleNotice(now, "de", "Europe/Vienna", now),
    "Meta bremst gerade die Abfragen. Bitte ab 11:00 Uhr erneut versuchen.",
  );
  assert.match(formatMetaThrottleNotice(now, "en", "Europe/Vienna", now), /try again from 11:00\sAM\.$/u);
  // 23:30 in Vienna, the pause ends after midnight.
  const late = Date.parse("2027-01-01T22:30:00.000Z");
  assert.match(formatMetaThrottleNotice(late + 3_600_000, "de", "Europe/Vienna", late), /Bitte ab 02\.01\., 00:30 Uhr/u);
  assert.match(formatMetaThrottleNotice(late + 3_600_000, "en", "Europe/Vienna", late), /try again from Jan 2, 12:30\sAM\.$/u);
});

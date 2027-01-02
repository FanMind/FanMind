import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as availability from "../src/lib/channelAvailability.mjs";
import {
  instagramReconnectNotice,
  instagramTokenRefreshRange,
  isInstagramTokenRefreshDue,
  refreshDueInstagramTokens,
  scheduleInstagramTokenRefresh,
} from "../src/lib/instagramTokenRefreshPolicy.mjs";

const DAY = 24 * 60 * 60 * 1_000;
const now = Date.parse("2027-02-10T00:00:00.000Z");
const at = (days) => new Date(now + days * DAY).toISOString();
const connection = {
  id: "c1",
  workspace_id: "w1",
  platform: "instagram",
  status: "connected",
  oauth_login_type: "instagram_login",
  page_id: "17840000000000001",
  page_access_token_encrypted: "enc:old-token",
  token_expires_at: at(18),
  connected_at: at(-42),
};

test("Instagram token renewal is due only inside Meta's rules", () => {
  assert.equal(isInstagramTokenRefreshDue(connection, now), true);
  for (const change of [
    { token_expires_at: at(31) },
    { token_expires_at: at(-1) },
    { token_expires_at: null },
    { connected_at: at(-0.5) },
    { status: "disconnected" },
    { platform: "facebook" },
    { oauth_login_type: "instagram_unified_login" },
    { page_access_token_encrypted: null },
  ]) {
    assert.equal(isInstagramTokenRefreshDue({ ...connection, ...change }, now), false);
  }
  assert.deepEqual(instagramTokenRefreshRange(now), { from: at(0), to: at(30) });
});

test("Instagram token renewal stores the new token and one failure stops nobody else", async () => {
  const saved = [];
  const counts = await refreshDueInstagramTokens({
    now: () => now,
    loadDue: async () => [
      { ...connection, id: "refused", page_access_token_encrypted: "enc:refused" },
      { ...connection, id: "reconnected", page_access_token_encrypted: "enc:raced" },
      connection,
    ],
    mayProcess: async () => true,
    decrypt: (row) => row.page_access_token_encrypted.slice(4),
    refresh: async (token) => {
      if (token === "refused") throw new Error("provider");
      return { accessToken: `${token}-new1`, expiresIn: 60 * 24 * 60 * 60 };
    },
    encrypt: (token) => `enc:${token}`,
    save: async (row, value) => {
      if (row.id === "reconnected") return false;
      saved.push([row.id, value]);
      return true;
    },
  });
  assert.deepEqual(counts, { due: 3, skipped: 0, refreshed: 1, failed: 2, deferred: 0 });
  assert.deepEqual(saved, [
    ["c1", { encrypted: "enc:old-token-new1", lastFour: "new1", expiresAt: at(60) }],
  ]);
});

test("Instagram token renewal needs the entitlement and a longer validity", async () => {
  const touched = [];
  const counts = await refreshDueInstagramTokens({
    now: () => now,
    loadDue: async () => ["archived", "unreadable", "shorter", "same"].map((id) => ({ ...connection, id })),
    mayProcess: async ({ id }) => {
      if (id === "unreadable") throw new Error("lookup");
      return id !== "archived";
    },
    decrypt: ({ id }) => { touched.push(id); return id; },
    refresh: async (id) => ({ accessToken: "new", expiresIn: (id === "same" ? 18 : 1) * 24 * 60 * 60 }),
    encrypt: (token) => token,
    save: async () => assert.fail("must not be saved"),
  });
  assert.deepEqual(touched, ["shorter", "same"]);
  assert.deepEqual(counts, { due: 4, skipped: 1, refreshed: 0, failed: 3, deferred: 0 });
});

test("the reconnect notice comes before and after the expiry", () => {
  for (const [expiresAt, notice] of [[at(15), null], [at(14), "soon"], [at(1), "soon"], [at(0), "expired"], [at(-90), "expired"], [null, null]]) {
    assert.equal(instagramReconnectNotice(expiresAt, now), notice);
  }
});

test("the server process checks the renewal itself, but not while building", async () => {
  const started = [];
  const timer = (run, ms) => ({ unref: () => started.push(ms) });
  scheduleInstagramTokenRefresh(() => {}, { setTimeout: timer, setInterval: timer });
  assert.deepEqual(started, [5 * 60 * 1_000, 12 * 60 * 60 * 1_000]);

  const source = ts.transpileModule(readFileSync("src/instrumentation.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const [env, expected] of [
    [{ NEXT_RUNTIME: "nodejs" }, 1],
    [{ NEXT_RUNTIME: "edge" }, 0],
    [{ NEXT_RUNTIME: "nodejs", NEXT_PHASE: "phase-production-build" }, 0],
  ]) {
    const exports = {};
    let scheduled = 0;
    let runs = 0;
    const modules = {
      "./lib/instagramTokenRefreshPolicy.mjs": { scheduleInstagramTokenRefresh: async (run) => { scheduled += 1; await run(); } },
      "./lib/instagramTokenRefresh": { runInstagramTokenRefresh: async () => { runs += 1; } },
    };
    runInNewContext(source, { exports, require: (name) => modules[name], process: { env } });
    await exports.register();
    await new Promise(setImmediate);
    assert.deepEqual([scheduled, runs], [expected, expected]);
  }
});

test("a failing import in the timer is caught and logged without details", async () => {
  const logs = [];
  const exports = {};
  let run;
  runInNewContext(ts.transpileModule(readFileSync("src/instrumentation.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports,
    require: (name) => {
      if (name.endsWith("Policy.mjs")) return { scheduleInstagramTokenRefresh: (callback) => { run = callback; } };
      throw new Error("synthetic");
    },
    process: { env: { NEXT_RUNTIME: "nodejs" } },
    console: { error: (...args) => logs.push(JSON.stringify(args)) },
  });
  await exports.register();
  await run();
  assert.equal(logs.length, 1);
  assert.doesNotMatch(logs[0], /synthetic/u);
});

test("a long Instagram renewal run stops and continues behind the last account", async () => {
  const state = { resumeAfterId: "" };
  const order = [];
  let clock;
  const pass = () => {
    clock = now;
    return refreshDueInstagramTokens({
      state,
      now: () => clock,
      loadDue: async () => ["a", "b", "c"].map((id) => ({ ...connection, id })),
      mayProcess: async () => true,
      decrypt: ({ id }) => { order.push(id); clock += 15 * 60 * 1_000; return null; },
    });
  };
  assert.equal((await pass()).deferred, 1);
  assert.equal((await pass()).deferred, 1);
  assert.deepEqual(order, ["a", "b", "c", "a"]);
});

/** Runs the real start function with the given settings and stored accounts. */
function loadRun(env, rows, refresh = async () => ({ accessToken: "new", expiresIn: 60 * 24 * 60 * 60 })) {
  const exports = {};
  const limits = [];
  const saved = [];
  const expiry = { token_expires_at: new Date(Date.now() + 10 * DAY).toISOString(), connected_at: new Date(Date.now() - 50 * DAY).toISOString() };
  const modules = {
    "@/lib/channelAvailability.mjs": availability,
    "@/lib/facebookIntegration": { decryptToken: (value) => value, encryptToken: (value) => value },
    "@/lib/instagramIntegration": { refreshInstagramLongLivedToken: refresh },
    "@/lib/instagramTokenRefreshPolicy.mjs": { refreshDueInstagramTokens },
    "@/lib/instagramUnifiedPolicy.mjs": { instagramUnifiedEnabled: () => false },
    "@/lib/supabase/server": {
      getWorkspaceProcessingEntitlement: async () => ({ allowed: true, error: null }),
      listInstagramConnectionsDueForTokenRefresh: async (_, limit) => {
        limits.push(limit);
        return rows.map((workspace_id) => ({ ...connection, ...expiry, id: workspace_id, workspace_id }));
      },
      saveRefreshedInstagramToken: async ({ workspace_id }) => { saved.push(workspace_id); return true; },
    },
  };
  runInNewContext(ts.transpileModule(readFileSync("src/lib/instagramTokenRefresh.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, require: (name) => modules[name] ?? {}, process: { env }, console: { error() {}, info() {} } });
  return { run: exports.runInstagramTokenRefresh, limits, saved };
}

test("the renewal follows the Instagram admission setting", async () => {
  const one = "11111111-1111-4111-8111-111111111111";
  const two = "22222222-2222-4222-8222-222222222222";
  const on = { FANMIND_RUNTIME_ENVIRONMENT: "production", FANMIND_INSTAGRAM_ENABLED: "true" };
  for (const [env, limits, saved] of [
    [{ ...on, FANMIND_INSTAGRAM_WORKSPACE_ID: "all" }, [undefined], [one, two]],
    [{ ...on, FANMIND_INSTAGRAM_WORKSPACE_ID: one }, [one], [one]],
    [{ FANMIND_RUNTIME_ENVIRONMENT: "staging" }, [undefined], [one, two]],
    [on, [], []],
    [{ ...on, FANMIND_INSTAGRAM_WORKSPACE_ID: "" }, [], []],
    [{ ...on, FANMIND_INSTAGRAM_WORKSPACE_ID: "ALL" }, [], []],
    [{ ...on, FANMIND_INSTAGRAM_ENABLED: "false", FANMIND_INSTAGRAM_WORKSPACE_ID: "all" }, [], []],
  ]) {
    const store = loadRun(env, [one, two]);
    await store.run();
    assert.deepEqual([store.limits, store.saved], [limits, saved], JSON.stringify(env));
  }
});

test("a second renewal run does not start while one is running", async () => {
  let release;
  const waiting = new Promise((resolve) => { release = resolve; });
  const store = loadRun({ FANMIND_RUNTIME_ENVIRONMENT: "staging" }, ["w1"], async () => {
    await waiting;
    return { accessToken: "new", expiresIn: 60 * 24 * 60 * 60 };
  });
  const first = store.run();
  await store.run();
  assert.equal(store.limits.length, 1);
  release();
  await first;
  await store.run();
  assert.equal(store.limits.length, 2);
});

/** Runs the three real database functions against recorded requests. */
function loadStore(answer) {
  const server = readFileSync("src/lib/supabase/server.ts", "utf8");
  const code = server.slice(
    server.indexOf("export async function getInstagramTokenExpiry"),
    server.indexOf("export async function enqueueMetaConversationCatchup"),
  );
  const exports = {};
  runInNewContext(
    ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    {
      exports,
      instagramTokenRefreshRange,
      SOCIAL_CONNECTION_SECRET_COLUMNS: "*",
      getServiceAccessToken: () => "service",
      postgrestSelect: async (...args) => answer(args),
      postgrestUpdate: async (...args) => answer(args),
    },
  );
  return exports;
}

test("all due Instagram accounts are loaded, within the allowed workspace only", async () => {
  const ids = Array.from({ length: 101 }, (_, index) => `id-${String(index).padStart(3, "0")}`);
  const calls = [];
  const store = loadStore((args) => {
    calls.push(args);
    const last = /id\.gt\."([^"]+)"/u.exec(args[7])?.[1] ?? "";
    return { data: ids.filter((id) => id > last).slice(0, args[4]).map((id) => ({ id })), error: null };
  });
  const due = await store.listInstagramConnectionsDueForTokenRefresh(now, "w1");
  assert.deepEqual(Array.from(due, ({ id }) => id), ids);
  assert.equal(calls.length, 2);
  for (const args of calls) assert.ok(args[3].some(([column, value]) => column === "workspace_id" && value === "w1"));
  calls.length = 0;
  await store.listInstagramConnectionsDueForTokenRefresh(now);
  assert.ok(!calls[0][3].some(([column]) => column === "workspace_id"));
});

test("a renewed Instagram token never overwrites a newer connection and stays out of the address", async () => {
  let filters;
  const store = loadStore((args) => { filters = args[3]; return { data: { id: "c1" }, error: null }; });
  assert.equal(await store.saveRefreshedInstagramToken(connection, { encrypted: "e", lastFour: "1234", expiresAt: at(60) }), true);
  assert.deepEqual(Object.fromEntries(filters), {
    id: "c1", workspace_id: "w1", platform: "instagram", status: "connected",
    connected_at: connection.connected_at, token_expires_at: connection.token_expires_at,
  });
});

function loadIntegration(fetchImpl, logs) {
  const exports = {};
  const source = ts.transpileModule(
    readFileSync("src/lib/instagramIntegration.ts", "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const deps = {
    "node:crypto": {},
    "@/lib/metaProviderErrorPolicy.mjs": { sanitizeMetaProviderError: () => ({}) },
  };
  runInNewContext(source, {
    exports, require: (name) => deps[name] ?? {}, process: { env: {} }, fetch: fetchImpl,
    URL, URLSearchParams, Response, AbortSignal, Buffer,
    console: { error: (...args) => logs.push(JSON.stringify(args)) },
  });
  return exports;
}

test("Instagram token renewal calls the documented address and refuses anything unclear", async () => {
  const logs = [];
  let called;
  const good = loadIntegration(async (url) => {
    called = new URL(url);
    return Response.json({ access_token: "renewed", token_type: "bearer", expires_in: 5183944 });
  }, logs);
  const renewed = await good.refreshInstagramLongLivedToken("synthetic");
  assert.equal(renewed.accessToken, "renewed");
  assert.equal(renewed.expiresIn, 5183944);
  assert.equal(called.origin + called.pathname, "https://graph.instagram.com/refresh_access_token");
  assert.equal(called.searchParams.get("grant_type"), "ig_refresh_token");
  for (const [body, status] of [
    [{ access_token: "renewed" }, 200],
    [{ expires_in: 100 }, 200],
    [{ error: { code: 190, message: "synthetic" } }, 400],
    [null, 200],
  ]) {
    const bad = loadIntegration(async () => Response.json(body, { status }), logs);
    await assert.rejects(bad.refreshInstagramLongLivedToken("synthetic"));
  }
  assert.doesNotMatch(logs.join(), /synthetic|renewed/u);
});

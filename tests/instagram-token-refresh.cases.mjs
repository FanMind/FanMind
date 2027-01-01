import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  createInstagramTokenRefreshGate,
  INSTAGRAM_TOKEN_REFRESH_INTERVAL_MS,
  instagramTokenRefreshRange,
  isInstagramTokenRefreshDue,
  refreshDueInstagramTokens,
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
  assert.deepEqual(counts, { due: 3, refreshed: 1, failed: 2 });
  assert.deepEqual(saved, [
    ["c1", { encrypted: "enc:old-token-new1", lastFour: "new1", expiresAt: at(60) }],
  ]);
});

test("Instagram token renewal starts once per interval", () => {
  let clock = now;
  const mayStart = createInstagramTokenRefreshGate({ now: () => clock });
  assert.equal(mayStart(), true);
  assert.equal(mayStart(), false);
  clock += INSTAGRAM_TOKEN_REFRESH_INTERVAL_MS;
  assert.equal(mayStart(), true);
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

test("a renewed Instagram token never overwrites a newer connection", () => {
  const server = readFileSync("src/lib/supabase/server.ts", "utf8");
  const save = server.slice(
    server.indexOf("export async function saveRefreshedInstagramToken"),
    server.indexOf("export async function enqueueMetaConversationCatchup"),
  );
  assert.match(save, /\["page_access_token_encrypted", connection\.page_access_token_encrypted\]/u);
  assert.match(save, /\["status", "connected"\]/u);
  const route = readFileSync("src/app/api/webhooks/meta/route.ts", "utf8");
  assert.ok(route.indexOf("after(runInstagramTokenRefresh)") > route.indexOf("if (!signatureValid)"));
});

test("the customer channel indexes equal the foundation migration and change nothing else", () => {
  const plain = (text) => text.replace(/^--.*$/gmu, "").replace(/\s+/gu, " ");
  const foundation = plain(readFileSync("supabase/migrations/20260803120000_meta_content_intelligence_foundation.sql", "utf8"));
  const controlled = plain(readFileSync("supabase/controlled/20270101230000_meta_customer_channel_indexes.sql", "utf8"));
  const indexes = controlled.match(/create unique index [^;]+;/gu);
  assert.equal(indexes.length, 3);
  for (const index of indexes) assert.ok(foundation.includes(index), index);
  assert.doesNotMatch(controlled, /\b(?:insert|update|delete|drop|alter|grant|revoke|policy)\b/iu);
});

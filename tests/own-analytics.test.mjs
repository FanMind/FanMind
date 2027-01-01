import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

import * as own from "../src/lib/ownAnalytics.mjs";

const NOW = new Date("2027-03-30T10:00:00Z");
const contact = (id, extra = {}) => ({
  id, display_name: id, handle: null, source_platform: "facebook", status: "active", internal_notes: null,
  created_at: "2026-01-01T00:00:00Z", ...extra,
});
const message = (contactId, createdAt, extra = {}) => ({
  id: `${contactId}-${createdAt}`, contact_id: contactId, direction: "inbound", message_type: "dm",
  source_platform: "facebook", source_type: null, created_at: createdAt, ...extra,
});
const build = (input) =>
  own.buildOwnAnalytics({
    contacts: [], messages: [], days: 7, now: NOW,
    groupKey: (row) => row.display_name,
    normalizePlatform: (value) => value || "manual",
    ...input,
  });

test("only the three offered periods are accepted", () => {
  assert.deepEqual(["7", "30", "90", "31", ["7", "90"], undefined, "x"].map(own.analyticsPeriod), [7, 30, 90, 30, 30, 30, 30]);
});

test("days are calendar days in Vienna, also across the clock change", () => {
  // 28 March 2027 is the day with 23 hours.
  const { buckets, current, previous } = build({
    contacts: [contact("a")],
    messages: [
      message("a", "2027-03-23T22:59:59Z"), // 23:59 in Vienna: the period before
      message("a", "2027-03-23T23:00:00Z"), // midnight: first day
      message("a", "2027-03-27T23:30:00Z"), // 00:30 on the 28th
      message("a", "2027-03-28T22:30:00Z"), // 00:30 on the 29th, summer time
      message("a", "2027-03-30T09:59:00Z"),
      message("a", "2027-03-31T09:59:00Z"), // tomorrow
    ],
  });
  assert.deepEqual(buckets.map((bucket) => bucket.received), [1, 0, 0, 0, 1, 1, 1]);
  assert.equal(buckets[0].from.toISOString(), "2027-03-24T00:00:00.000Z");
  assert.equal(current.received, 4);
  assert.equal(previous.received, 1);
});

test("ninety days are shown as weeks without a gap or a double day", () => {
  const messages = Array.from({ length: 90 }, (_, index) =>
    message("a", new Date(NOW.getTime() - index * 86_400_000).toISOString()));
  const { buckets, current } = build({ days: 90, contacts: [contact("a")], messages });
  assert.equal(buckets.length, 13);
  assert.deepEqual(buckets.map((bucket) => bucket.received), [6, ...Array(12).fill(7)]);
  for (let index = 1; index < 13; index += 1) assert.equal(buckets[index].from - buckets[index - 1].to, 86_400_000);
  assert.equal(current.received, 90);
});

test("one fan with several channels counts once, per channel separately", () => {
  const { current, channels } = build({
    contacts: [
      contact("a", { display_name: "Anna", created_at: "2026-05-01T00:00:00Z" }),
      contact("b", { display_name: "Anna", source_platform: "instagram", created_at: "2027-03-29T00:00:00Z" }),
      contact("c", { source_platform: "website_widget", created_at: "2027-03-29T00:00:00Z" }),
    ],
    messages: [
      message("a", "2027-03-29T08:00:00Z"),
      message("b", "2027-03-29T09:00:00Z", { source_platform: "instagram", message_type: "comment" }),
      message("b", "2027-03-29T10:00:00Z", { source_platform: "instagram", direction: "outbound" }),
      message("b", "2027-03-29T11:00:00Z", { direction: "internal" }),
      message("c", "2027-03-29T12:00:00Z", { source_platform: null, source_type: "website_chat" }),
    ],
  });
  // Anna is known since May 2026: her new channel makes no new fan.
  assert.deepEqual(current, { received: 3, comments: 1, replies: 1, newFans: 1, writers: 2 });
  assert.deepEqual(channels.map(({ channel, received, newFans }) => [channel, received, newFans]), [
    ["website", 1, 1], ["facebook", 1, 0], ["instagram", 1, 0],
  ]);
});

test("a merged entry belongs to its target, an archived fan still counts", () => {
  const fresh = "2027-03-29T00:00:00Z";
  const target = "11111111-1111-4111-8111-111111111111";
  const merged = (id, created_at, into = target) =>
    contact(id, { created_at, status: "archived", internal_notes: `[Archiviert] Zusammengeführt in Kontakt ${into}.` });
  const newFans = (contacts) => build({ contacts }).current.newFans;
  assert.equal(newFans([contact(target, { created_at: fresh }), merged("m", fresh)]), 1);
  // Known since January under the other entry, so not new.
  assert.equal(newFans([contact(target, { created_at: fresh }), merged("m", "2026-01-01T00:00:00Z")]), 0);
  assert.equal(newFans([merged("m", fresh)]), 0);
  assert.equal(newFans([merged(target, fresh, target)]), 1);
  assert.equal(newFans([contact("archived", { created_at: fresh, status: "archived" })]), 1);
});

async function loadData(fetch) {
  const code = await readFile(new URL("../src/lib/ownAnalyticsData.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  const imports = {
    "next/headers": { cookies: async () => ({ get: () => ({ value: "user-token" }) }) },
    "@/lib/contactPlatform": { normalizePlatform: (value) => value },
    "@/lib/fanIdentity": { getFanGroupKey: (row) => row.id, indexContacts: () => new Map() },
    "@/lib/ownAnalytics.mjs": own,
    "@/lib/supabase/config": {
      getSupabaseHeaders: (token) => ({ Authorization: `Bearer ${token}` }),
      getSupabaseRestUrl: (table) => `https://db.invalid/${table}`,
      SUPABASE_ACCESS_TOKEN_COOKIE: "c",
    },
  };
  new Function("exports", "require", "fetch", outputText)(exports, (name) => imports[name], fetch);
  return exports.getOwnAnalytics;
}

const server = (tables, requests = []) => async (url, init) => {
  const table = url.pathname.slice(1);
  requests.push({ table, url, headers: init.headers });
  const offset = Number(url.searchParams.get("offset"));
  // A server may hand out fewer rows than asked for.
  const page = tables[table].slice(offset, offset + Math.min(600, Number(url.searchParams.get("limit"))));
  return new Response(JSON.stringify(page), { headers: { "content-range": `${offset}-${offset + page.length}/${tables[table].length}` } });
};

test("all pages are read with the session of the user, for one workspace", async () => {
  const requests = [];
  const messages = Array.from({ length: 1500 }, (_, index) => message("a", "2027-03-29T08:00:00Z", { id: String(index) }));
  const load = await loadData(server({ contacts: [contact("a")], conversation_messages: messages }, requests));
  const result = await load("w1", 7, NOW);
  assert.equal(result.analytics.current.received, 1500);
  assert.equal(result.truncated, false);
  for (const { url, headers } of requests) {
    assert.equal(url.searchParams.get("workspace_id"), "eq.w1");
    assert.equal(headers.Authorization, "Bearer user-token");
    assert.doesNotMatch(url.searchParams.get("select"), /content|excerpt|author/u);
  }
  assert.match(requests.find(({ table }) => table !== "contacts").url.searchParams.get("created_at"), /^gte\.2027-03-15/u);
});

test("too many rows are reported and an error never looks like zero", async () => {
  const messages = Array.from({ length: 21_000 }, (_, index) => message("a", "2027-03-29T08:00:00Z", { id: String(index) }));
  const many = await loadData(server({ contacts: [], conversation_messages: messages }));
  assert.equal((await many("w1", 7, NOW)).truncated, true);
  for (const fetch of [async () => new Response("{}", { status: 500 }), async () => { throw new Error("offline"); }, async () => new Response("[]")]) {
    assert.equal(await (await loadData(fetch))("w1", 7, NOW), null);
  }
});

test("the page stays switched off for customers and has no invented figures", async () => {
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const page = await read("src/app/reach/page.tsx");
  assert.match(await read("src/lib/unfinishedFeatures.ts"), /ownAnalytics: false,/u);
  assert.match(await read("src/lib/workspaceNavigation.ts"), /showUnfinished\.ownAnalytics\n\s+\? \[/u);
  const gate = page.indexOf("if (!showUnfinished.ownAnalytics && !isPlatformAdminEmail(data.user.email)) {");
  assert.ok(gate > 0 && gate < page.indexOf("getOwnAnalytics(workspace.id"));
  assert.doesNotMatch(page, /Demo|REACH_/u);
});

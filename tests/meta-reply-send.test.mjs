import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

import {
  commentPostIds,
  loadFacebookPostTexts,
} from "../src/lib/facebookPostTextPolicy.mjs";
import {
  isMetaReplyEnabledForWorkspace,
  isMetaReplyTextAllowed,
  replyTargetFromThread,
  sendMetaReply,
} from "../src/lib/metaReplyPolicy.mjs";
import {
  buildMetaReplyApply,
  buildMetaReplyVerification,
  checkMetaReplyArtifact,
  META_REPLY_STATE_SQL,
  runMetaReplySchemaMode,
} from "../scripts/operations/meta-reply-schema-staging-runner.mjs";

const NOW = Date.parse("2026-12-31T12:00:00.000Z");
const CONNECTION = "11111111-1111-4111-8111-111111111111";
const CONVERSATION = "22222222-2222-4222-8222-222222222222";
const KEY = "33333333-3333-4333-8333-333333333333";
const PAGE = "109876543210987";
const PERSON = "24680135790246";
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

const wrote = (id = PERSON) => ({ body: { from: { id } } });
const accepted = { body: { recipient_id: PERSON, message_id: "m_synthetic" } };
const refused = (code, subcode, status = 400) => ({
  status,
  body: { error: { message: "secret provider text", code, error_subcode: subcode } },
});

function setup(answers, { platform = "facebook", thread = `${PAGE}:${PERSON}`, lastInboundAt = "2026-12-31T11:00:00.000Z", author = PERSON, ...overrides } = {}) {
  // The author lookup is answered first unless a test scripts it itself.
  const { fetch: scripted, calls } = fakeFetch(...answers);
  const lookups = [];
  const fetch = async (url, init) => {
    if (author === null || !url.endsWith("?fields=from")) return scripted(url, init);
    lookups.push(url);
    return new Response(JSON.stringify(wrote(author).body), { status: 200 });
  };
  const log = { claims: [], finished: [], saved: [] };
  const deps = {
    fetch,
    now: () => NOW,
    decryptToken: () => TOKEN,
    isChannelEnabled: () => true,
    loadContext: async () => ({
      platform,
      connection: { id: CONNECTION, page_id: PAGE, page_name: "Testseite", page_access_token_encrypted: "v1:x" },
      conversation: { id: CONVERSATION, contact_id: "c", external_thread_id: thread },
      lastInboundAt,
      lastInboundMessageId: "m_in-1",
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
  };
  return { deps, calls, log, lookups };
}

const input = (extra = {}) => ({
  workspaceId: "ws",
  userId: "user",
  conversationId: CONVERSATION,
  requestKey: KEY,
  text: " Hallo ",
  confirmed: true,
  ...extra,
});

test("the switch is off by default and can be limited to one workspace", () => {
  assert.equal(isMetaReplyEnabledForWorkspace({}, "ws"), false);
  assert.equal(isMetaReplyEnabledForWorkspace({ FANMIND_META_REPLY_ENABLED: "1" }, "ws"), false);
  const staging = { FANMIND_RUNTIME_ENVIRONMENT: "staging", FANMIND_META_REPLY_ENABLED: "true" };
  assert.equal(isMetaReplyEnabledForWorkspace(staging, "ws"), true);
  // Production, also without a runtime name: no valid ID, nobody. There is no "all".
  const own = "11111111-1111-4111-8111-111111111111";
  for (const value of [undefined, "", "all", "ws", `${own},${own}`]) {
    const production = { FANMIND_META_REPLY_ENABLED: "true", FANMIND_META_REPLY_WORKSPACE_ID: value };
    for (const asked of [own, value ?? "ws"]) assert.equal(isMetaReplyEnabledForWorkspace(production, asked), false, String(value));
  }
  assert.equal(isMetaReplyEnabledForWorkspace({ FANMIND_META_REPLY_ENABLED: "true", FANMIND_META_REPLY_WORKSPACE_ID: own }, own), true);
  const limited = { ...staging, FANMIND_META_REPLY_WORKSPACE_ID: "other" };
  assert.equal(isMetaReplyEnabledForWorkspace(limited, "ws"), false);
  assert.equal(isMetaReplyEnabledForWorkspace(limited, "other"), true);
});

test("Facebook: one click sends one RESPONSE message and stores it", async () => {
  const { deps, calls, log } = setup([accepted]);
  assert.deepEqual(await sendMetaReply(input(), deps), { status: "accepted", errorCode: null });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://graph.facebook.com/v25.0/${PAGE}/messages`);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    recipient: { id: PERSON },
    messaging_type: "RESPONSE",
    message: { text: "Hallo" },
  });
  assert.equal(log.saved[0].messageId, "m_synthetic");
  assert.equal(log.claims[0].platform, "facebook");
  assert.match(log.claims[0].contentSha256, /^[0-9a-f]{64}$/u);
});

test("Instagram: sends on graph.instagram.com without a messaging type", async () => {
  const { deps, calls } = setup([accepted], { platform: "instagram" });
  assert.equal((await sendMetaReply(input(), deps)).status, "accepted");
  assert.equal(calls[0].url, `https://graph.instagram.com/v25.0/${PAGE}/messages`);
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    recipient: { id: PERSON },
    message: { text: "Hallo" },
  });
});

test("send log and errors never carry the text or the token", async () => {
  const { deps, log } = setup([refused(190)]);
  const result = await sendMetaReply(input({ text: "very private text" }), deps);
  assert.deepEqual(result, { status: "failed", errorCode: "token_invalid" });
  const stored = JSON.stringify([log.claims, log.finished, result]);
  for (const secret of ["very private text", TOKEN, "secret provider text"]) {
    assert.equal(stored.includes(secret), false);
  }
});

test("nothing reaches Meta without click, window, valid text and own thread", async () => {
  const cases = [
    [input({ confirmed: false }), {}, "not_confirmed"],
    [input({ requestKey: "x" }), {}, "invalid_request"],
    [input({ text: "  " }), {}, "invalid_text"],
    [input({ text: "a".repeat(2000) }), {}, "invalid_text"],
    [input({ text: "ä".repeat(501) }), { platform: "instagram" }, "invalid_text"],
    [input(), { lastInboundAt: "2026-12-30T12:00:00.000Z" }, "window_closed"],
    [input(), { lastInboundAt: "2026-12-30T12:00:30.000Z" }, "window_closed"],
    [input(), { lastInboundAt: null }, "window_closed"],
    [input(), { thread: `999999999999:${PERSON}` }, "not_available"],
    [input(), { platform: "instagram", thread: "t_123456" }, "not_available"],
    [input(), { loadContext: async () => null }, "not_available"],
    [input(), { isChannelEnabled: (platform) => platform !== "facebook" }, "not_available"],
    [input(), { decryptToken: () => null }, "token_invalid"],
  ];
  for (const [request, options, code] of cases) {
    const { deps, calls, log } = setup([], options);
    assert.deepEqual(await sendMetaReply(request, deps), { status: "failed", errorCode: code }, code);
    assert.equal(calls.length, 0);
    assert.equal(log.claims.length, 0);
  }
});

test("a double click, a repeat and a missing send log do not send", async () => {
  for (const [claim, expected] of [
    [{ outcome: "duplicate", status: "sending" }, { status: "sending", errorCode: "already_requested" }],
    [{ outcome: "repeat" }, { status: "failed", errorCode: "repeat_blocked" }],
    [{ outcome: "unavailable" }, { status: "failed", errorCode: "storage_unavailable" }],
  ]) {
    const { deps, calls } = setup([], { claimSend: async () => claim });
    assert.deepEqual(await sendMetaReply(input(), deps), expected);
    assert.equal(calls.length, 0);
  }
});

test("an unclear outcome is recorded as unknown and never retried", async () => {
  for (const answer of [new Error("timeout"), { status: 500, body: {} }, refused(2, undefined), { body: {} }]) {
    const { deps, calls, log } = setup([answer]);
    assert.deepEqual(await sendMetaReply(input(), deps), { status: "unknown", errorCode: "outcome_unknown" });
    assert.equal(calls.length, 1);
    assert.equal(log.finished[0].status, "unknown");
    assert.equal(log.saved.length, 0);
  }
});

test("clear refusals map to fixed codes", async () => {
  for (const [code, subcode, expected] of [
    [10, 2018278, "window_closed"],
    [10, 2534022, "window_closed"],
    [10, undefined, "permission_missing"],
    [200, undefined, "permission_missing"],
    [200, 1545041, "undeliverable"],
    [551, undefined, "undeliverable"],
    [613, undefined, "rate_limited"],
    [100, undefined, "rejected"],
  ]) {
    const { deps } = setup([refused(code, subcode)]);
    assert.deepEqual(await sendMetaReply(input(), deps), { status: "failed", errorCode: expected });
  }
});

test("a lost history entry is reported, not resent", async () => {
  const { deps, calls } = setup([accepted], { saveOutbound: async () => false });
  assert.deepEqual(await sendMetaReply(input(), deps), { status: "accepted", errorCode: "history_not_saved" });
  assert.equal(calls.length, 1);
});

test("imported Facebook threads ask Meta for the one other participant", async () => {
  const participants = (...ids) => ({ body: { participants: { data: ids.map((id) => ({ id })) } } });
  const ok = setup([participants(PAGE, PERSON), accepted], { thread: "t_10157" });
  assert.equal((await sendMetaReply(input(), ok.deps)).status, "accepted");
  assert.deepEqual(ok.lookups, ["https://graph.facebook.com/v25.0/m_in-1?fields=from"]);
  assert.equal(ok.calls[0].url, "https://graph.facebook.com/v25.0/t_10157?fields=participants");
  assert.equal(JSON.parse(ok.calls[1].init.body).recipient.id, PERSON);

  for (const answer of [
    participants(PAGE),
    participants(PERSON, "99999999999999"),
    participants(PAGE, PERSON, "99999999999999"),
    refused(100),
  ]) {
    const { deps, calls, log } = setup([answer], { thread: "t_10157" });
    assert.deepEqual(await sendMetaReply(input(), deps), { status: "failed", errorCode: "recipient_unknown" });
    assert.equal(calls.length, 1);
    assert.equal(log.claims.length, 0);
  }
});

test("after a contact merge the reply never goes to another person", async () => {
  const OTHER = "54680135790246";
  const participants = { body: { participants: { data: [{ id: PAGE }, { id: PERSON }] } } };
  // Person C's message sits in person D's thread, stored or imported (t_).
  for (const [options, answers] of [
    [{ author: OTHER }, []],
    [{ author: OTHER, platform: "instagram" }, []],
    [{ author: OTHER, thread: "t_10157" }, [participants]],
    [{ author: PAGE }, []],
  ]) {
    const { deps, calls, log } = setup(answers, options);
    assert.deepEqual(await sendMetaReply(input(), deps), { status: "failed", errorCode: "recipient_unknown" });
    assert.equal(calls.filter((call) => call.init.method === "POST").length, 0);
    assert.equal(log.claims.length, 0);
  }
  for (const [answer, errorCode] of [
    [refused(100), "recipient_unknown"],
    [refused(190), "token_invalid"],
    [new Error("timeout"), "recipient_unknown"],
    [{ body: {} }, "recipient_unknown"],
  ]) {
    const { deps, calls } = setup([answer], { author: null });
    assert.deepEqual(await sendMetaReply(input(), deps), { status: "failed", errorCode });
    assert.equal(calls.length, 1);
  }
  const ig = setup([wrote(), accepted], { author: null, platform: "instagram" });
  assert.equal((await sendMetaReply(input(), ig.deps)).status, "accepted");
  assert.equal(ig.calls[0].url, "https://graph.instagram.com/v25.0/m_in-1?fields=from");
  // The newest incoming message counts, whatever thread ID it was stored with.
  const loader = (await readFile("src/lib/supabase/server.ts", "utf8")).split("export async function loadMetaReplyContext")[1].split("export async function claimMetaReplySend")[0];
  assert.doesNotMatch(loader, /\["external_thread_id"/u);
});

test("thread targets and text limits", () => {
  assert.equal(replyTargetFromThread("facebook", `${PAGE}:${PAGE}`, PAGE), null);
  assert.equal(replyTargetFromThread("facebook", `${PAGE}_1:${PERSON}`, PAGE), null);
  assert.equal(replyTargetFromThread("facebook", "t_../x", PAGE), null);
  assert.equal(isMetaReplyTextAllowed("facebook", "a".repeat(1999)), true);
  assert.equal(isMetaReplyTextAllowed("instagram", "ä".repeat(500)), true);
  assert.equal(isMetaReplyTextAllowed("whatsapp", "a"), false);
});

test("post texts: only own posts, newest first, at most five, errors ignored", async () => {
  const comment = (id, extra = {}) => ({ source_platform: "facebook", message_type: "comment", external_post_id: id, ...extra });
  const ids = commentPostIds(
    [
      ...Array.from({ length: 7 }, (_, index) => comment(`${PAGE}_${index}`)),
      comment("555555_1"),
      comment(`${PAGE}_9`, { message_type: "dm" }),
      comment(`${PAGE}_8/../me`),
    ],
    PAGE,
  );
  assert.deepEqual(ids, [6, 5, 4, 3, 2].map((index) => `${PAGE}_${index}`));

  const own = { id: PAGE };
  const { fetch, calls } = fakeFetch({ body: { message: " Neuer Beitrag ", from: own } }, refused(200), new Error("timeout"));
  const texts = await loadFacebookPostTexts({ pageId: PAGE, postIds: ids.slice(0, 3), token: TOKEN, fetch });
  assert.deepEqual(texts, { [ids[0]]: "Neuer Beitrag" });
  assert.equal(calls[0].url, `https://graph.facebook.com/v25.0/${ids[0]}?fields=message,from`);
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(await loadFacebookPostTexts({ pageId: PAGE, postIds: ids, token: null, fetch }), {});

  // A visitor's post on the Page, or an unknown author, is never shown.
  const visitor = fakeFetch(
    { body: { message: "Fremder Beitrag", from: { id: PERSON } } },
    { body: { message: "Ohne Verfasser" } },
  );
  assert.deepEqual(await loadFacebookPostTexts({ pageId: PAGE, postIds: ids.slice(0, 2), token: TOKEN, fetch: visitor.fetch }), {});
  const page = await readFile("src/app/fans/[id]/page.tsx", "utf8");
  assert.match(page, /workspaceProcessingAllowed &&\s+facebookConnection\?\.scopes/u);
});

test("only the click route sends", async () => {
  const files = [];
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = `${directory}/${entry.name}`;
      if (entry.isDirectory()) await walk(file);
      else if (/\.(?:ts|tsx|mjs)$/u.test(entry.name)) files.push(file);
    }
  }
  await walk("src");
  await walk("scripts");
  const callers = [];
  const posters = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    if (/sendMetaReply\(/u.test(source) && !file.includes("metaReplyPolicy")) callers.push(file);
    if (source.includes("/api/integrations/meta/send")) posters.push(file);
  }
  assert.deepEqual(callers, ["src/app/api/integrations/meta/send/route.ts"]);
  assert.deepEqual(posters, ["src/app/fans/[id]/MetaReplyBox.tsx"]);
  const box = await readFile(posters[0], "utf8");
  assert.match(box, /type="button" onClick=\{send\}/u);
  assert.doesNotMatch(box, /useEffect|setTimeout|setInterval/u);
  const route = await readFile(callers[0], "utf8");
  for (const guard of [
    /isTrustedFanMindMutationRequest/u,
    /requireActiveAuthorizedWorkspaceMember/u,
    /isMetaReplyEnabledForWorkspace/u,
    /areDemoConnectionsDisabled/u,
  ]) assert.match(route, guard);
});

test("the send log SQL is closed to browsers and has a rollback", async () => {
  const base = "supabase/controlled/20261231130000_meta_reply_send_requests";
  const sql = await readFile(`${base}.sql`, "utf8");
  assert.match(sql, /force row level security/u);
  assert.match(sql, /revoke all on table public\.meta_reply_send_requests from public, anon, authenticated, service_role/u);
  assert.match(sql, /grant select, insert, update on table public\.meta_reply_send_requests to service_role;/u);
  assert.doesNotMatch(sql, /message_text|access_token|\bcontent text/u);
  assert.match(await readFile(`${base}_rollback.sql`, "utf8"), /drop table if exists public\.meta_reply_send_requests/u);
});

const schemaArtifact = await readFile("supabase/controlled/20261231130000_meta_reply_send_requests.sql", "utf8");
function schemaEnvironment(mode) {
  const write = mode === "apply";
  const commit = "a".repeat(40);
  const host = "aws-0-eu-central-1.pooler.supabase.com";
  return {
    FANMIND_RUNTIME_ENVIRONMENT: "staging", NEXT_PUBLIC_APP_URL: "https://staging.fanmind.ch",
    NEXT_PUBLIC_SUPABASE_URL: "https://vshyhvgcmrlagvfnvomc.supabase.co",
    FANMIND_TARGET_API_ORIGIN: "https://staging.fanmind.ch", FANMIND_PRODUCTION_API_ORIGIN: "https://fanmind.ch",
    FANMIND_TARGET_SUPABASE_PROJECT_REF: "vshyhvgcmrlagvfnvomc",
    FANMIND_PRODUCTION_SUPABASE_PROJECT_REF: "drqkpdvtbbrrdwmtrodz",
    FANMIND_ENABLE_NON_PRODUCTION_WRITES: write ? "true" : "false",
    FANMIND_NON_PRODUCTION_WRITE_ACK: write ? "I_UNDERSTAND_NON_PRODUCTION_ONLY" : "",
    GITHUB_REF: "refs/heads/main", GITHUB_SHA: commit, FANMIND_META_REPLY_SCHEMA_REVIEWED_COMMIT: commit,
    FANMIND_META_REPLY_SCHEMA_CONFIRM: `${mode}-meta-reply-schema`,
    PGHOST: host, FANMIND_TARGET_DB_HOST: host, PGPORT: "5432", PGDATABASE: "postgres",
    PGUSER: "postgres.vshyhvgcmrlagvfnvomc", PGSSLMODE: "verify-full", PGSSLROOTCERT: "/tmp/ca.crt",
  };
}
function schemaRun(mode, outputs, environment = schemaEnvironment(mode)) {
  const calls = [];
  const run = () => runMetaReplySchemaMode(mode, schemaArtifact, environment, (query) => {
    calls.push(query);
    const next = outputs[calls.length - 1];
    return next === undefined ? { status: 1, stdout: "" } : { status: 0, stdout: next };
  });
  return { calls, run };
}

test("the send log reaches only the bound Staging database", () => {
  for (const change of [
    { FANMIND_TARGET_SUPABASE_PROJECT_REF: "drqkpdvtbbrrdwmtrodz" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://drqkpdvtbbrrdwmtrodz.supabase.co" },
    { PGUSER: "postgres.drqkpdvtbbrrdwmtrodz" }, { NEXT_PUBLIC_APP_URL: "https://fanmind.ch" },
    { PGHOST: "elsewhere.pooler.supabase.com" }, { PGPORT: "6543" }, { PGSSLMODE: "require" },
    { PGSERVICE: "alias" }, { GITHUB_REF: "refs/heads/feature" }, { GITHUB_SHA: "b".repeat(40) },
    { FANMIND_META_REPLY_SCHEMA_CONFIRM: "verify-meta-reply-schema" }, { FANMIND_NON_PRODUCTION_WRITE_ACK: "" },
  ]) {
    const { calls, run } = schemaRun("apply", [], { ...schemaEnvironment("apply"), ...change });
    assert.throws(run, /META_REPLY_SCHEMA_ERROR=/u, JSON.stringify(change));
    assert.equal(calls.length, 0);
  }
  assert.throws(() => checkMetaReplyArtifact(`${schemaArtifact}\n`), /artifact_checksum/u);
});

test("verify never writes, apply checks afterwards and an unclear result is not repeated", () => {
  const absent = "META_REPLY_SCHEMA_STATE=absent";
  const verify = schemaRun("verify", [absent]);
  assert.ok(verify.run().includes("META_REPLY_SCHEMA_NEXT=apply"));
  assert.equal(verify.calls.length, 1);
  assert.doesNotMatch(verify.calls[0], /create |alter |grant |insert /iu);

  const apply = schemaRun("apply", [absent, "META_REPLY_SCHEMA_APPLY=COMMITTED", "META_REPLY_SCHEMA_POSTFLIGHT=PASS"]);
  assert.ok(apply.run().includes("META_REPLY_SCHEMA_APPLY=committed"));
  assert.equal(apply.calls.length, 3);

  const present = schemaRun("apply", ["META_REPLY_SCHEMA_STATE=present", "META_REPLY_SCHEMA_POSTFLIGHT=PASS"]);
  assert.ok(present.run().includes("META_REPLY_SCHEMA_APPLY=not_requested"));
  assert.doesNotMatch(present.calls[1], /create table public\./u);

  const unclear = schemaRun("apply", [absent]);
  assert.throws(unclear.run, /apply_indeterminate_verify_before_retry/u);
  assert.equal(unclear.calls.length, 2);
  assert.throws(schemaRun("verify", [""]).run, /preflight_failed/u);
});

const pg17Container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
test("PG17 proves the send log apply, drift rejection and rollback",
  { skip: process.env.FANMIND_CREATOR_PG17_REQUIRED !== "true" }, async () => {
    const database = `fanmind_meta_reply_ci_${process.pid}`;
    const sql = (query, db = database) => execFileSync("docker",
      ["exec", "-i", pg17Container, "psql", "-X", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-At"],
      { input: query, encoding: "utf8", timeout: 60000, stdio: ["pipe", "pipe", "pipe"] });
    assert.match(pg17Container, /^[0-9a-f]{12,64}$/u);
    sql(`create database ${database};`, "postgres");
    try {
      sql(`do $$ begin
        if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
        if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
        if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
      end $$;
      create schema auth;
      create table auth.users(id uuid primary key);
      create table public.workspaces(id uuid primary key);
      create table public.social_connections(id uuid primary key, workspace_id uuid);
      create table public.conversations(id uuid primary key, workspace_id uuid);
      alter default privileges for role postgres in schema public grant all on tables to anon,authenticated,service_role;`);
      const apply = buildMetaReplyApply(schemaArtifact);
      const { verify } = buildMetaReplyVerification(schemaArtifact);
      assert.throws(() => sql(apply), (error) => String(error.stderr).includes("meta_reply_foundation_missing"));
      sql(`create unique index social_connections_id_workspace_unique_idx on public.social_connections(id, workspace_id);
        create unique index conversations_id_workspace_unique_idx on public.conversations(id, workspace_id);`);
      assert.match(sql(META_REPLY_STATE_SQL), /STATE=absent/u);
      const forced = apply.replace("end $verify$;", "raise exception 'forced_postflight_failure'; end $verify$;");
      assert.throws(() => sql(forced), (error) => String(error.stderr).includes("forced_postflight_failure"));
      assert.match(sql(META_REPLY_STATE_SQL), /STATE=absent/u);
      assert.match(sql(apply), /APPLY=COMMITTED/u);
      assert.match(sql(verify), /POSTFLIGHT=PASS/u);
      const table = "public.meta_reply_send_requests";
      for (const mutation of [
        `alter table ${table} add column unexpected text;`,
        `alter table ${table} no force row level security;`,
        `grant select on ${table} to authenticated;`,
        `grant delete on ${table} to service_role;`,
        `grant select(content_sha256) on ${table} to anon;`,
        `drop index public.meta_reply_send_requests_in_flight_idx;`,
        `alter table ${table} drop constraint meta_reply_send_conversation_fk;`,
        `create policy unexpected on ${table} using (true);`,
        `alter table ${table} alter column status set default 'accepted';`,
      ]) {
        sql(mutation);
        assert.throws(() => sql(verify), (error) => /meta_reply_\w+_drift/u.test(String(error.stderr)), mutation);
        sql(await readFile("supabase/controlled/20261231130000_meta_reply_send_requests_rollback.sql", "utf8"));
        assert.match(sql(META_REPLY_STATE_SQL), /STATE=absent/u);
        sql(apply);
        assert.match(sql(verify), /POSTFLIGHT=PASS/u);
      }
    } finally {
      sql(`drop database ${database} with (force);`, "postgres");
    }
  });

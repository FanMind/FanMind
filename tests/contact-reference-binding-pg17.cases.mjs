// Native PG17 proofs for the Workspace binding of contact and conversation
// references. Disposable databases only.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync, spawn} from "node:child_process";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";

import {monthlySqlQueries} from "../scripts/operations/monthly-release-sql-verify.mjs";

const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
const enabled = process.env.FANMIND_CREATOR_PG17_REQUIRED === "true";
const FILE = "supabase/controlled/20261230140000_contact_reference_workspace_binding";
const migration = () => readFileSync(`${FILE}.sql`, "utf8");
const rollback = () => readFileSync(`${FILE}_rollback.sql`, "utf8");
const controlled = (name) => readFileSync(`supabase/controlled/${name}.sql`, "utf8");

const args = (db) => ["exec", "-i", container, "psql", "-X", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-qAt"];
function run(db, query) {
  assert.match(container, /^[0-9a-f]{12,64}$/u);
  return execFileSync("docker", args(db), {input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"]}).trim();
}
function fails(db, query, pattern) {
  assert.throws(() => run(db, query), (error) => pattern.test(String(error.stderr)), `expected ${pattern} for ${query.slice(0, 160)}`);
}

const [USER_A, USER_B] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const [WS_A, WS_B] = ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"];
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [CONTACT_A, CONTACT_A2, CONTACT_B] = [id(1), id(2), id(3)];
const [CONV_A, CONV_A2, CONV_B] = [id(11), id(12), id(13)];

const BASE = `do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb, raw_app_meta_data jsonb, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.role',true),''), current_user::text)$$;
grant usage on schema auth, public to anon, authenticated, service_role;
create schema extensions;
create extension pgcrypto with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`;

// Repository schema in order; the Creator foundation and later controlled
// scripts are optional because not every target has them.
function build(db, {withControlled}) {
  run("postgres", `create database ${db};`);
  run(db, BASE);
  run(db, readFileSync("docs/database/fanmind_mvp_schema.sql", "utf8"));
  for (const file of readdirSync("supabase/migrations").filter((name) => name.endsWith(".sql")).sort()) {
    run(db, readFileSync(`supabase/migrations/${file}`, "utf8"));
    if (file.startsWith("20260609120000")) run(db, readFileSync("docs/database/fanmind_memory_followups_schema.sql", "utf8"));
  }
  if (!withControlled) return;
  run(db, `create schema supabase_migrations;
    create table supabase_migrations.schema_migrations(version text primary key, name text, statements text[]);
    revoke create on schema public from public;`);
  run(db, controlled("20260726121000_workspace_server_owned_columns"));
  run(db, "insert into supabase_migrations.schema_migrations values('20260809141141','workspace_server_owned_columns_controlled');");
  for (const name of ["20260816120000_workspace_member_data_boundary", "creator_intelligence_foundation",
    "20260817230000_whatsapp_cloud_inbound_foundation", "20260923023000_creator_confirmed_chat_learning",
    "20260904120000_website_chat_handoff", "20260811230000_meta_conversation_catchup_queue", "20260920200000_contact_delete_with_meta_queue"]) run(db, controlled(name));
}

const message = (ws, conversation, contact, extra = "") =>
  `insert into public.conversation_messages(workspace_id,conversation_id,contact_id,direction,content) values('${ws}','${conversation}','${contact}','inbound','x')${extra};`;
const memory = (ws, contact) => `insert into public.memories(workspace_id,contact_id,content) values('${ws}','${contact}','x');`;
const followup = (ws, contact) => `insert into public.followups(workspace_id,contact_id,reason) values('${ws}','${contact}','x');`;
const conversation = (ws, contact, cid) => `insert into public.conversations(id,workspace_id,contact_id,source_platform,source_type) values(${cid ? `'${cid}'` : "gen_random_uuid()"},'${ws}','${contact}','manual','dm');`;
const asMember = (user, query) => `begin; set local role authenticated; set local request.jwt.claim.sub='${user}'; set local request.jwt.claim.role='authenticated'; ${query} commit;`;
const asService = (query) => `begin; set local role service_role; set local request.jwt.claim.role='service_role'; ${query} commit;`;

const SEED = `insert into auth.users(id) values('${USER_A}'),('${USER_B}');
insert into public.workspaces(id,name,owner_user_id) values('${WS_A}','A','${USER_A}'),('${WS_B}','B','${USER_B}');
insert into public.workspace_members(workspace_id,user_id,role) values('${WS_A}','${USER_A}','owner'),('${WS_B}','${USER_B}','owner') on conflict do nothing;
insert into public.contacts(id,workspace_id,display_name) values('${CONTACT_A}','${WS_A}','a'),('${CONTACT_A2}','${WS_A}','a2'),('${CONTACT_B}','${WS_B}','b');
${conversation(WS_A, CONTACT_A, CONV_A)}${conversation(WS_A, CONTACT_A2, CONV_A2)}${conversation(WS_B, CONTACT_B, CONV_B)}`;

// Writes that must be refused once the migration is in place.
const FOREIGN = {
  memories: memory(WS_A, CONTACT_B),
  followups: followup(WS_A, CONTACT_B),
  conversations: conversation(WS_A, CONTACT_B),
  "messages: foreign contact": message(WS_A, CONV_A, CONTACT_B),
  "messages: conversation of another contact": message(WS_A, CONV_A2, CONTACT_A),
  "messages: conversation of another Workspace": message(WS_A, CONV_B, CONTACT_A),
};

const FOREIGN_KEYS = `select conrelid::regclass::text||'|'||conname||'|'||pg_get_constraintdef(oid) from pg_constraint
 where contype='f' and confrelid in ('public.contacts'::regclass,'public.conversations'::regclass) order by 1;`;

// The monthly release evidence query, run as the collector runs it.
function monthlyProof(db) {
  const [check] = monthlySqlQueries("contact_reference_binding");
  return check.accept(run(db, `begin isolation level repeatable read read only; set local row_security=off; set local search_path=pg_catalog,public; ${check.query} rollback;`));
}

// The same sequence and order as mergeWorkspaceContacts() (one request each).
function merge(db, source, target) {
  for (const table of ["conversations", "conversation_messages", "memories", "followups", "contact_reply_targets", "conversation_summaries", "contact_ai_profiles", "fan_analysis_reports"]) {
    run(db, asService(`update public.${table} set contact_id='${target}' where workspace_id='${WS_A}' and contact_id='${source}';`));
  }
}

const INSTALLATION = id(90);
const ORIGIN = "https://shop.example";
const HASH = "a".repeat(64);
const WEBSITE_SEED = `insert into public.website_chat_installations(id,workspace_id,public_installation_id,label,enabled,consent_version)
 values('${INSTALLATION}','${WS_A}','${INSTALLATION}','w',true,'v1');
insert into public.website_chat_allowed_origins(installation_id,workspace_id,origin,verified_at) values('${INSTALLATION}','${WS_A}','${ORIGIN}',now());
insert into public.website_chat_visitor_sessions(id,installation_id,workspace_id,origin,visitor_subject_hash,consent_version,consent_granted_at,expires_at,last_seen_at)
 values('${id(91)}','${INSTALLATION}','${WS_A}','${ORIGIN}','${HASH}','v1',now(),now()+interval '1 hour',now());`;
const handoff = (client) => asService(`select accepted::text from public.request_website_chat_handoff('${INSTALLATION}','${ORIGIN}','${HASH}','${client}','v@example.org','v1');`);
const websiteMessage = (fn, client) => asService(`select accepted::text from public.${fn}('${INSTALLATION}','${ORIGIN}','${HASH}','${client}','hallo');`);

test("native PG17 contact references: before, preflight, after, allowed paths, rollback", {skip: !enabled}, async (t) => {
  for (const withControlled of [true, false]) {
    const db = `fanmind_contact_binding_${withControlled ? "full" : "base"}_ci`;
    await t.test(withControlled ? "with controlled foundations" : "repository migrations only", () => {
      try {
        build(db, {withControlled});
        run(db, SEED + WEBSITE_SEED);
        // Member writes need an active entitlement once the data boundary exists.
        if (withControlled) run(db, "update public.workspaces set billing_status='active', billing_manual_override=true;");
        const before = run(db, FOREIGN_KEYS);
        // The handoff script retires v1 in favour of v2.
        const ingest = withControlled ? "ingest_website_chat_message_v2" : "ingest_website_chat_message";

        // Today: after a merge the next website message stays on the archived
        // visitor contact although its conversation now belongs to the target.
        assert.equal(run(db, websiteMessage(ingest, id(80))), "true");
        const earlier = run(db, "select contact_id from public.website_chat_message_receipts limit 1;");
        merge(db, earlier, CONTACT_A);
        assert.equal(run(db, websiteMessage(ingest, id(81))), "true");
        assert.equal(run(db, `select count(*) from public.conversation_messages m join public.conversations c on c.id=m.conversation_id where m.contact_id='${earlier}' and c.contact_id='${CONTACT_A}';`), "1");
        if (withControlled) fails(db, handoff(id(82)), /website_chat_handoff_conversation_update_failed/u);

        // Before: a member of Workspace A can reference Workspace B today.
        for (const query of Object.values(FOREIGN)) run(db, asMember(USER_A, query));
        fails(db, migration(), /contact_reference_binding_preflight_mismatch: conversations\.contact=1 conversation_messages\.contact=1 memories\.contact=1 followups\.contact=1 conversation_messages\.conversation=4 website_chat_message_receipts\.conversation=2/u);
        assert.equal(run(db, FOREIGN_KEYS), before, "preflight abort must change nothing");
        run(db, `delete from public.memories; delete from public.followups; delete from public.conversation_messages;
          delete from public.conversations where id not in ('${CONV_A}','${CONV_A2}','${CONV_B}');`);

        // Applied twice; the second run changes nothing.
        assert.equal(monthlyProof(db), false, "monthly evidence must block before the migration");
        run(db, migration());
        const applied = run(db, FOREIGN_KEYS);
        run(db, migration());
        assert.equal(run(db, FOREIGN_KEYS), applied);
        assert.equal(monthlyProof(db), true, "monthly evidence must accept the installed state");
        // Drift blocks the monthly evidence; every probe is rolled back.
        const [check] = monthlySqlQueries("contact_reference_binding");
        for (const drift of [
          "alter table public.memories drop constraint memories_contact_id_fkey;",
          "alter table public.memories add constraint memories_extra_fkey foreign key (contact_id) references public.contacts(id);",
          "alter table public.memories drop constraint memories_contact_id_fkey, add constraint memories_contact_id_fkey foreign key (workspace_id, contact_id) references public.contacts(workspace_id, id) on delete cascade not valid;",
          "alter table public.followups alter column contact_id drop not null;",
          "alter table public.followups disable trigger all;",
        ]) assert.equal(check.accept(run(db, `begin; ${drift} set local search_path=pg_catalog,public; ${check.query} rollback;`)), false, drift);

        // After: refused for members (RLS session) and for the service key.
        for (const [name, query] of Object.entries(FOREIGN)) {
          fails(db, asMember(USER_A, query), /23503/u);
          fails(db, asService(query), /23503/u);
          t.diagnostic(`refused: ${name}`);
        }
        fails(db, asMember(USER_A, `update public.conversations set contact_id='${CONTACT_B}' where id='${CONV_A}';`), /23503/u);
        fails(db, asService(`update public.contacts set workspace_id='${WS_B}' where id='${CONTACT_A}';`), /23503/u);
        // Row-level security stays as before.
        fails(db, asMember(USER_A, memory(WS_B, CONTACT_B)), /42501/u);

        // Allowed: member writes and the existing PostgREST relationships (one per pair).
        run(db, asMember(USER_A, memory(WS_A, CONTACT_A) + followup(WS_A, CONTACT_A) + conversation(WS_A, CONTACT_A) + message(WS_A, CONV_A, CONTACT_A)));
        run(db, asMember(USER_A, `update public.conversation_messages set seen_at=now() where conversation_id='${CONV_A}';`));
        assert.equal(run(db, `select count(*) from pg_constraint where contype='f' and conrelid='public.followups'::regclass and confrelid='public.contacts'::regclass;`), "1");

        // Website chat, merge, then the next website message of the same session.
        assert.equal(run(db, websiteMessage(ingest, id(92))), "true");
        const visitor = run(db, "select contact_id from public.website_chat_message_receipts limit 1;");
        merge(db, visitor, CONTACT_A);
        assert.equal(run(db, websiteMessage(ingest, id(93))), "true");
        assert.equal(run(db, `select count(*) from public.conversation_messages where contact_id='${visitor}';`), "0");
        assert.equal(run(db, `select count(*)||','||count(distinct contact_id)||','||min(contact_id::text) from public.website_chat_message_receipts;`), `2,1,${CONTACT_A}`);
        if (withControlled) {
          // Unchanged limit of the handoff function: it only marks website-chat contacts.
          fails(db, handoff(id(96)), /website_chat_handoff_contact_update_failed/u);
          run(db, `update public.contacts set source_platform='website-chat' where id='${CONTACT_A}';`);
          assert.equal(run(db, handoff(id(96))), "true");
        }
        // Manual merge of two contacts that own rows in all four tables.
        run(db, asService(memory(WS_A, CONTACT_A2) + followup(WS_A, CONTACT_A2) + message(WS_A, CONV_A2, CONTACT_A2)));
        merge(db, CONTACT_A2, CONTACT_A);
        assert.equal(run(db, `select (select count(*) from public.conversations where contact_id='${CONTACT_A2}')+(select count(*) from public.conversation_messages where contact_id='${CONTACT_A2}')+(select count(*) from public.memories where contact_id='${CONTACT_A2}')+(select count(*) from public.followups where contact_id='${CONTACT_A2}');`), "0");

        // Meta receive path (service key): contact, conversation, message.
        run(db, asService(`insert into public.contacts(id,workspace_id,display_name,source_platform) values('${id(5)}','${WS_A}','m','facebook');
          ${conversation(WS_A, id(5), id(15))}${message(WS_A, id(15), id(5))}`));
        if (withControlled) {
          run(db, `insert into public.social_connections(id,workspace_id,platform,provider,status,webhook_subscribed,page_id)
            values('${id(70)}','${WS_A}','whatsapp','meta_whatsapp_cloud','connected',true,'100000000001');`);
          // Two messages of one sender: the second reuses contact and conversation.
          for (const [index, wamid] of ["wamid.first", "wamid.second"].entries()) {
            const at = `2026-12-30T10:0${index}:00.000Z`;
            const parts = ["whatsapp", "whatsapp_messages", "dm", "text", "inbound", "hallo", wamid, "100000000001:200000000002", "Name", "100000000001", "200000000002", at];
            const fingerprint = createHash("sha256").update(parts.map((part) => `${Buffer.byteLength(part)}:${part}`).join("")).digest("hex");
            assert.equal(run(db, asService(`select s.outcome from public.claim_whatsapp_cloud_inbound_message('${WS_A}','${id(70)}','100000000001','${wamid}','${fingerprint}') c
              cross join lateral public.store_whatsapp_cloud_inbound_message('${WS_A}','${id(70)}',c.receipt_id,c.lease_token,'100000000001','200000000002','${wamid}','100000000001:200000000002','Name','hallo','${at}','${fingerprint}') s;`)), "stored");
          }
          assert.equal(run(db, "select count(*)||','||count(distinct conversation_id)||','||count(distinct contact_id) from public.conversation_messages where source_platform='whatsapp';"), "2,1,1");
        }

        // Contact (app: service-role RPC) and Workspace deletion still cascade.
        run(db, withControlled
          ? asService(`select * from public.delete_contact_with_meta_catchup('${WS_A}','${CONTACT_A}');`)
          : asService(`delete from public.contacts where id='${CONTACT_A}';`));
        assert.equal(run(db, `select (select count(*) from public.conversations where workspace_id='${WS_A}' and contact_id='${CONTACT_A}')+(select count(*) from public.conversation_messages where contact_id='${CONTACT_A}')+(select count(*) from public.memories)+(select count(*) from public.followups)+(select count(*) from public.website_chat_message_receipts);`), "0");
        run(db, asService(message(WS_B, CONV_B, CONTACT_B) + memory(WS_B, CONTACT_B) + followup(WS_B, CONTACT_B)));
        run(db, `begin; delete from public.workspaces where id='${WS_B}'; do $$ begin
          if exists(select 1 from public.conversation_messages where workspace_id='${WS_B}') or exists(select 1 from public.memories where workspace_id='${WS_B}') then raise exception 'cascade_incomplete'; end if; end $$; rollback;`);

        // Creator foundation installed after this migration must still apply.
        if (!withControlled) run(db, controlled("creator_intelligence_foundation"));

        // Rollback restores the previous definitions, twice.
        run(db, rollback());
        assert.equal(monthlyProof(db), false, "monthly evidence must block after the rollback");
        run(db, rollback());
        const restored = run(db, FOREIGN_KEYS).split("\n").filter((line) => !line.startsWith("creator_"));
        assert.deepEqual(restored, before.split("\n").filter((line) => !line.startsWith("creator_")));
        run(db, asMember(USER_A, conversation(WS_A, CONTACT_B)));
        run(db, "delete from public.conversations where workspace_id='" + WS_A + "' and contact_id='" + CONTACT_B + "';");
        run(db, migration());
      } finally {
        run("postgres", `drop database if exists ${db} with (force);`);
      }
    });
  }

  await t.test("lock_timeout aborts instead of queueing behind a writer", async () => {
    const db = "fanmind_contact_binding_lock_ci";
    let holder;
    try {
      build(db, {withControlled: false});
      const before = run(db, FOREIGN_KEYS);
      holder = spawn("docker", args(db), {stdio: ["pipe", "ignore", "ignore"]});
      holder.stdin.end("begin; lock table public.memories in row exclusive mode; select pg_sleep(12); rollback;");
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (run(db, "select count(*) from pg_locks where relation='public.memories'::regclass and mode='RowExclusiveLock';") === "1") break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      fails(db, migration(), /55P03/u);
      assert.equal(run(db, FOREIGN_KEYS), before);
    } finally {
      if (holder && holder.exitCode === null) await new Promise((resolve) => holder.once("exit", resolve));
      run("postgres", `drop database if exists ${db} with (force);`);
    }
  });
});

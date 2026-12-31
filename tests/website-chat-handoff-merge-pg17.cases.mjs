// Native PG17 proof: a website-chat handoff still works after its contact was
// merged into a contact from another channel. Disposable databases only.
import assert from "node:assert/strict";
import {execFileSync, spawn} from "node:child_process";
import {existsSync, readFileSync, readdirSync} from "node:fs";
import test from "node:test";

import {monthlySqlQueries} from "../scripts/operations/monthly-release-sql-verify.mjs";
import {buildBoundedFanAnalysisPayload} from "../src/lib/aiExecutionPolicy.mjs";

const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
const enabled = process.env.FANMIND_CREATOR_PG17_REQUIRED === "true";
const controlled = (name) => readFileSync(`supabase/controlled/${name}.sql`, "utf8");
const FIX = "20261230160000_website_chat_handoff_after_merge";
// Optional sibling migration: the handoff must work with and without it.
const BINDING = "20261230140000_contact_reference_workspace_binding";
const bindingAvailable = existsSync(`supabase/controlled/${BINDING}.sql`);

const args = (db) => ["exec", "-i", container, "psql", "-X", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-qAt"];
function run(db, query) {
  assert.match(container, /^[0-9a-f]{12,64}$/u);
  return execFileSync("docker", args(db), {input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"]}).trim();
}
function fails(db, query, pattern) {
  assert.throws(() => run(db, query), (error) => pattern.test(String(error.stderr)), `expected ${pattern}`);
}

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [WS_A, WS_B, USER_A, USER_B] = [id(1), id(2), id(3), id(4)];
const [TARGET, FOREIGN] = [id(11), id(12)];
const ORIGIN = "https://shop.example";
const WEB = {[WS_A]: id(21), [WS_B]: id(22)};
const hash = (letter) => letter.repeat(64);
const EMAIL = "besucher@example.org";
const NOTE = `Alias aus zusammengeführtem Kontakt: ${EMAIL} (E-Mail für persönliche Antwort, Website-Chat)`;

const BASE = `do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb, raw_app_meta_data jsonb, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.role',true),''), current_user::text)$$;
create schema extensions;
create extension pgcrypto with schema extensions;
grant usage on schema auth, public, extensions to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`;

const session = (n, ws, letter) => `insert into public.website_chat_visitor_sessions(id,installation_id,workspace_id,origin,visitor_subject_hash,consent_version,consent_granted_at,expires_at,last_seen_at)
 values('${id(n)}','${WEB[ws]}','${ws}','${ORIGIN}','${hash(letter)}','v1',now(),now()+interval '1 hour',now());`;
const installation = (ws) => `insert into public.website_chat_installations(id,workspace_id,public_installation_id,label,enabled,consent_version) values('${WEB[ws]}','${ws}','${WEB[ws]}','w',true,'v1');
 insert into public.website_chat_allowed_origins(installation_id,workspace_id,origin,verified_at) values('${WEB[ws]}','${ws}','${ORIGIN}',now());`;

function build(db, {binding}) {
  run("postgres", `create database ${db};`);
  run(db, BASE);
  run(db, readFileSync("docs/database/fanmind_mvp_schema.sql", "utf8"));
  for (const file of readdirSync("supabase/migrations").filter((name) => name.endsWith(".sql")).sort()) {
    run(db, readFileSync(`supabase/migrations/${file}`, "utf8"));
    if (file.startsWith("20260609120000")) run(db, readFileSync("docs/database/fanmind_memory_followups_schema.sql", "utf8"));
  }
  run(db, `create schema supabase_migrations;
    create table supabase_migrations.schema_migrations(version text primary key, name text, statements text[]);
    revoke create on schema public from public;`);
  run(db, controlled("20260726121000_workspace_server_owned_columns"));
  run(db, "insert into supabase_migrations.schema_migrations values('20260809141141','workspace_server_owned_columns_controlled');");
  run(db, controlled("20260816120000_workspace_member_data_boundary"));
  run(db, controlled("20260904120000_website_chat_handoff"));
  if (binding) run(db, controlled(BINDING));
  run(db, `insert into auth.users(id) values('${USER_A}'),('${USER_B}');
    insert into public.workspaces(id,name,owner_user_id) values('${WS_A}','A','${USER_A}'),('${WS_B}','B','${USER_B}');
    update public.workspaces set billing_status='active', billing_manual_override=true;
    insert into public.contacts(id,workspace_id,display_name,handle,source_platform,internal_notes,tags) values
      ('${TARGET}','${WS_A}','Ziel','@ziel','instagram','Eigene Notiz.',array['vip']),
      ('${FOREIGN}','${WS_B}','Fremd','@fremd','instagram','Fremde Notiz.',array['b']);
    ${installation(WS_A)}${installation(WS_B)}
    ${session(31, WS_A, "a")}${session(32, WS_A, "b")}${session(33, WS_A, "c")}${session(34, WS_B, "d")}${session(35, WS_A, "e")}${session(36, WS_A, "f")}${session(37, WS_A, "0")}`);
}

const asService = (query) => `begin; set local role service_role; set local request.jwt.claim.role='service_role'; ${query} commit;`;
const message = (ws, letter, client) => asService(`select accepted::text from public.ingest_website_chat_message_v2('${WEB[ws]}','${ORIGIN}','${hash(letter)}','${id(client)}','hallo');`);
const handoff = (ws, letter, client, email = EMAIL) => asService(`select accepted||','||duplicate from public.request_website_chat_handoff('${WEB[ws]}','${ORIGIN}','${hash(letter)}','${id(client)}','${email}','v1');`);
const visitorOf = (db, n) => run(db, `select contact_id from public.website_chat_message_receipts where session_id='${id(n)}' order by created_at limit 1;`);
const contact = (db, contactId) => run(db, `select coalesce(handle,'-')||'|'||source_platform||'|'||coalesce(internal_notes,'-')||'|'||(select string_agg(t,',' order by t) from unnest(tags) t) from public.contacts where id='${contactId}';`);
// Everything a handoff writes, across all Workspaces.
const footprint = (db, where = "true") => run(db, `select md5(coalesce(string_agg(r, '|' order by r), '')) from (
  select to_jsonb(t)::text from public.contacts t where ${where} union all
  select to_jsonb(t)::text from public.conversations t where ${where} union all
  select to_jsonb(t)::text from public.conversation_messages t where ${where} union all
  select to_jsonb(t)::text from public.website_chat_handoffs t where ${where}) x(r);`);
const definition = (db) => run(db, `select pg_get_functiondef(p.oid)||proowner||proacl::text||obj_description(p.oid) from pg_proc p where proname='request_website_chat_handoff';`);

// The monthly release evidence query, run as the collector runs it.
function monthlyProof(db) {
  const [check] = monthlySqlQueries("website_chat_handoff_merge");
  return check.accept(run(db, `begin isolation level repeatable read read only; set local row_security=off; set local search_path=pg_catalog,public; ${check.query} rollback;`));
}

// Same tables and order as mergeWorkspaceContacts() (one request each).
function merge(db, source, target) {
  for (const table of ["conversations", "conversation_messages", "memories", "followups", "contact_reply_targets", "conversation_summaries", "contact_ai_profiles", "fan_analysis_reports"]) {
    run(db, asService(`update public.${table} set contact_id='${target}' where workspace_id='${WS_A}' and contact_id='${source}';`));
  }
  run(db, asService(`update public.contacts set status='archived' where workspace_id='${WS_A}' and id='${source}';`));
}

test("native PG17 website-chat handoff after a contact merge", {skip: !enabled}, async (t) => {
  for (const binding of [false, true]) {
    const db = `fanmind_handoff_merge_${binding ? "bound" : "plain"}_ci`;
    await t.test(binding ? "with contact reference binding" : "without contact reference binding",
      {skip: binding && !bindingAvailable ? `${BINDING} is not in this checkout` : false}, async () => {
        try {
          build(db, {binding});
          for (const [ws, letter, client] of [[WS_A, "a", 41], [WS_A, "b", 42], [WS_A, "c", 43], [WS_B, "d", 44]]) assert.equal(run(db, message(ws, letter, client)), "true");
          const visitor = visitorOf(db, 31);
          merge(db, visitor, TARGET);
          const foreignRows = footprint(db, `workspace_id='${WS_B}'`);

          // Before: the reported failure; nothing is written.
          const failure = binding ? /website_chat_handoff_contact_update_failed/u : /website_chat_handoff_conversation_update_failed/u;
          const untouched = footprint(db);
          fails(db, handoff(WS_A, "a", 51), failure);
          assert.equal(footprint(db), untouched);
          const original = definition(db);

          // Applied twice. No rows change.
          assert.equal(monthlyProof(db), false, "monthly evidence must block before the fix");
          run(db, controlled(FIX));
          const fixed = definition(db);
          run(db, controlled(FIX));
          assert.equal(definition(db), fixed);
          assert.equal(monthlyProof(db), true, "monthly evidence must accept the installed state");
          // Drift blocks the monthly evidence; every probe is rolled back.
          const [check] = monthlySqlQueries("website_chat_handoff_merge");
          const signature = "public.request_website_chat_handoff(uuid,text,text,uuid,text,text)";
          for (const drift of [
            `grant execute on function ${signature} to anon;`,
            `revoke execute on function ${signature} from service_role;`,
            `alter function ${signature} security definer;`,
            `alter function ${signature} set search_path = public;`,
            `alter function ${signature} stable;`,
            `alter function ${signature} strict;`,
            `alter function ${signature} leakproof;`,
            `alter function ${signature} parallel safe;`,
            `alter function ${signature} reset search_path;`,
            `create role monthly_probe_owner nologin; grant create on schema public to monthly_probe_owner; alter function ${signature} owner to monthly_probe_owner;`,
            `create role monthly_probe_extra nologin; grant execute on function ${signature} to monthly_probe_extra;`,
            `grant execute on function ${signature} to service_role with grant option;`,
          ]) assert.equal(check.accept(run(db, `begin; ${drift} set local search_path=pg_catalog,public; ${check.query} rollback;`)), false, drift);
          assert.notEqual(fixed, original);
          assert.equal(footprint(db), untouched);

          // After: the same request succeeds, a repeat is a duplicate.
          assert.equal(run(db, handoff(WS_A, "a", 51)), "true,false");
          assert.equal(run(db, handoff(WS_A, "a", 51)), "true,true");
          assert.equal(contact(db, TARGET), `@ziel|instagram|Eigene Notiz.\n\n${NOTE}|vip,website-chat,website-chat-handoff`);
          assert.equal(run(db, `select c.priority||'|'||c.next_step||'|'||(c.contact_id='${TARGET}')||'|'||(h.contact_id=c.contact_id)||'|'||(m.contact_id=c.contact_id)||'|'||m.direction||'|'||(m.workspace_id=h.workspace_id)
            from public.website_chat_handoffs h join public.conversations c on c.id=h.conversation_id join public.conversation_messages m on m.id=h.note_message_id;`),
          "high|Persönlich per E-Mail antworten|true|true|true|note|true");
          // The address stays out of the message text and out of the AI payload.
          assert.equal(run(db, `select count(*) from public.conversation_messages where content like '%${EMAIL}%';`), "0");
          const notes = run(db, `select internal_notes from public.contacts where id='${TARGET}';`);
          const sent = JSON.stringify(buildBoundedFanAnalysisPayload({contact: {internalNotes: notes}}).payload);
          assert.ok(sent.includes("Eigene Notiz.") && !sent.includes(EMAIL));

          // Unchanged: a visitor contact that was never merged gets the handle.
          assert.equal(run(db, handoff(WS_A, "b", 52, "zwei@example.org")), "true,false");
          assert.equal(contact(db, visitorOf(db, 32)), "zwei@example.org|website-chat|-|website-chat,website-chat-handoff");

          // Website contact merged into a website contact that already has an
          // address: both open handoffs keep theirs. The same address again
          // adds nothing.
          for (const [letter, client] of [["e", 45], ["f", 46], ["0", 47]]) assert.equal(run(db, message(WS_A, letter, client)), "true");
          const websiteTarget = visitorOf(db, 36);
          assert.equal(run(db, handoff(WS_A, "f", 56, "erste@example.org")), "true,false");
          for (const n of [35, 37]) merge(db, visitorOf(db, n), websiteTarget);
          assert.equal(run(db, handoff(WS_A, "0", 57, "erste@example.org")), "true,false");
          assert.equal(contact(db, websiteTarget), "erste@example.org|website-chat|-|website-chat,website-chat-handoff");
          assert.equal(run(db, handoff(WS_A, "e", 58, "zweite@example.org")), "true,false");
          assert.equal(contact(db, websiteTarget), `erste@example.org|website-chat|${NOTE.replace(EMAIL, "zweite@example.org")}|website-chat,website-chat-handoff`);
          assert.equal(run(db, `select count(*) from public.website_chat_handoffs h join public.conversations c on c.id=h.conversation_id and c.contact_id=h.contact_id where c.contact_id='${websiteTarget}' and h.status='requested';`), "3");

          // Workspaces stay separate.
          assert.equal(run(db, handoff(WS_B, "a", 53)), "false,false");
          assert.equal(run(db, handoff(WS_A, "d", 53)), "false,false");
          const conversationC = run(db, `select conversation_id from public.website_chat_message_receipts where session_id='${id(33)}';`);
          const strayed = `update public.conversations set contact_id='${FOREIGN}'`;
          if (binding) {
            fails(db, `${strayed} where id='${conversationC}';`, /23503/u);
          } else {
            // Possible without the binding: the conversation points into Workspace B.
            const home = visitorOf(db, 33);
            run(db, `${strayed} where id='${conversationC}';`);
            fails(db, handoff(WS_A, "c", 54), /website_chat_handoff_contact_update_failed/u);
            run(db, `${strayed}, workspace_id='${WS_B}' where id='${conversationC}';`);
            fails(db, handoff(WS_A, "c", 54), /website_chat_handoff_conversation_update_failed/u);
            run(db, `update public.conversations set contact_id='${home}', workspace_id='${WS_A}' where id='${conversationC}';`);
          }
          assert.equal(footprint(db, `workspace_id='${WS_B}'`), foreignRows, "Workspace B must be unchanged");
          for (const role of ["anon", "authenticated"]) {
            fails(db, handoff(WS_A, "c", 54).replace("role service_role", `role ${role}`), /42501/u);
          }

          // A merge that is still open: the handoff waits and follows it.
          const visitorC = visitorOf(db, 33);
          const holder = spawn("docker", args(db), {stdio: ["pipe", "ignore", "ignore"]});
          const closed = new Promise((resolve) => holder.once("exit", resolve));
          holder.stdin.end(`begin; update public.conversations set contact_id='${TARGET}' where id='${conversationC}'; select pg_sleep(4); commit;`);
          let open = false;
          for (let attempt = 0; attempt < 100 && !open; attempt += 1) {
            await new Promise((resolve) => setTimeout(resolve, 50));
            open = run(db, "select count(*) from pg_stat_activity where datname=current_database() and wait_event='PgSleep';") === "1";
          }
          assert.ok(open);
          assert.equal(run(db, handoff(WS_A, "c", 55, "drei@example.org")), "true,false");
          await closed;
          assert.equal(run(db, `select contact_id from public.website_chat_handoffs where session_id='${id(33)}';`), TARGET);
          assert.equal(run(db, `select coalesce(handle,'-') from public.contacts where id='${visitorC}';`), "-");
          assert.match(contact(db, TARGET), /^@ziel\|instagram\|/u);

          // Rollback restores the previous definition, twice; rows stay.
          const kept = footprint(db);
          run(db, controlled(`${FIX}_rollback`));
          assert.equal(monthlyProof(db), false, "monthly evidence must block after the rollback");
          run(db, controlled(`${FIX}_rollback`));
          assert.equal(definition(db), original);
          assert.equal(footprint(db), kept);

          // An unknown function body is never overwritten.
          run(db, original.slice(0, original.lastIndexOf("$function$") + 10).replace("v_now timestamptz", "v_drift text; v_now timestamptz"));
          const drifted = definition(db);
          for (const name of [FIX, `${FIX}_rollback`]) fails(db, controlled(name), /website_chat_handoff_merge_unexpected_function/u);
          assert.equal(definition(db), drifted);
        } finally {
          run("postgres", `drop database if exists ${db} with (force);`);
        }
      });
  }
});

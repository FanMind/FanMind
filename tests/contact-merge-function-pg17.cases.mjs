// Native PG17 proof for merge_workspace_contacts(): atomic, repeatable, safe
// against opposite and parallel merges. Disposable databases only.
import assert from "node:assert/strict";
import {execFileSync, spawn} from "node:child_process";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";

import {monthlySqlQueries} from "../scripts/operations/monthly-release-sql-verify.mjs";

const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
const enabled = process.env.FANMIND_CREATOR_PG17_REQUIRED === "true";
const controlled = (name) => readFileSync(`supabase/controlled/${name}.sql`, "utf8");
const FIX = "20261231160000_merge_workspace_contacts";
const BINDING = "20261230140000_contact_reference_workspace_binding";
// Byte copy of the previously published script, installed on the test database.
const PREVIOUS = readFileSync("tests/fixtures/merge_workspace_contacts_6d193583.sql", "utf8");

const args = (db) => ["exec", "-i", container, "psql", "-X", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-qAt"];
function run(db, query) {
  assert.match(container, /^[0-9a-f]{12,64}$/u);
  return execFileSync("docker", args(db), {input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout: 60_000}).trim();
}
function fails(db, query, pattern) {
  assert.throws(() => run(db, query), (error) => pattern.test(String(error.stderr)), `expected ${pattern}`);
}
function parallel(db, query) {
  const child = spawn("docker", args(db), {stdio: ["pipe", "pipe", "pipe"]});
  let out = "";
  let err = "";
  child.stdout.on("data", (chunk) => (out += chunk));
  child.stderr.on("data", (chunk) => (err += chunk));
  const done = new Promise((resolve) => child.once("close", (code) => resolve({code, out: out.trim(), err})));
  // psql runs a last line without newline only at end of input, and the end is
  // delivered by the event loop.
  child.stdin.end(`${query}\n`);
  return done;
}
// A merge against a transaction that holds a row: it must give up at once,
// change nothing and let the other one finish. The repeat then succeeds.
async function mergeWhileBusy(db, target, sources, holder) {
  const writer = parallel(db, holder);
  await sleeping(db);
  const started = Date.now();
  const busy = await parallel(db, asService(call(target, sources)));
  assert.notEqual(busy.code, 0, busy.out);
  assert.match(busy.err, /55P03: contact_merge_busy/u);
  assert.ok(Date.now() - started < 1900, "the merge must not wait for the writer");
  const written = await writer;
  assert.equal(written.code, 0, written.err);
  assert.equal(field(db, sources[0], "status<>'archived'"), "t");
  return merge(db, target, sources);
}
async function sleeping(db) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (run(db, "select count(*) from pg_stat_activity where datname=current_database() and wait_event='PgSleep';") === "1") return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail("first transaction did not start");
}

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [WS_A, WS_B, USER_A, USER_B] = [id(1), id(2), id(3), id(4)];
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


// chat=false: a target without the website-chat migrations, so without
// website_chat_message_receipts.
function build(db, {binding, chat}) {
  run("postgres", `create database ${db};`);
  run(db, BASE);
  run(db, readFileSync("docs/database/fanmind_mvp_schema.sql", "utf8"));
  for (const file of readdirSync("supabase/migrations").filter((name) => name.endsWith(".sql") && (chat || !name.includes("website_chat"))).sort()) {
    run(db, readFileSync(`supabase/migrations/${file}`, "utf8"));
    if (file.startsWith("20260609120000")) run(db, readFileSync("docs/database/fanmind_memory_followups_schema.sql", "utf8"));
  }
  if (binding) run(db, controlled(BINDING));
  run(db, `insert into auth.users(id) values('${USER_A}'),('${USER_B}');
    insert into public.workspaces(id,name,owner_user_id) values('${WS_A}','A','${USER_A}'),('${WS_B}','B','${USER_B}');`);
}

// A contact with one row in every table that a merge moves.
function seed(db, n, {ws = WS_A, name = `Fan ${n}`, platform = "instagram", rich = true} = {}) {
  const contact = id(n * 100);
  const conversation = id(n * 100 + 1);
  run(db, `insert into public.contacts(id,workspace_id,display_name,handle,source_platform,summary,internal_notes,tags)
      values('${contact}','${ws}','${name}','@h${n}','${platform}','Summe ${n}.','Notiz ${n}.',array['tag${n}','VIP']);
    insert into public.conversations(id,workspace_id,contact_id,status,next_step) values('${conversation}','${ws}','${contact}','open','Schritt ${n}');
    insert into public.conversation_messages(workspace_id,conversation_id,contact_id,direction,content) values('${ws}','${conversation}','${contact}','inbound','Hallo ${n}');
    insert into public.memories(workspace_id,contact_id,content) values('${ws}','${contact}','Merke ${n}');
    insert into public.followups(workspace_id,contact_id,reason,status) values('${ws}','${contact}','Wieder ${n}','open');
    insert into public.conversation_summaries(workspace_id,conversation_id,contact_id,summary) values('${ws}','${conversation}','${contact}','Verlauf ${n}');
    ${rich ? `insert into public.contact_ai_profiles(workspace_id,contact_id,tone) values('${ws}','${contact}','Ton ${n}');
    insert into public.fan_analysis_reports(workspace_id,contact_id,summary) values('${ws}','${contact}','Bericht ${n}');
    insert into public.contact_reply_targets(workspace_id,contact_id,source_platform,source_type,url) values('${ws}','${contact}','instagram','dm','https://example.org/${n}');` : ""}`);
  return contact;
}

const asService = (query) => `begin; set local role service_role; set local request.jwt.claim.role='service_role'; ${query} commit;`;
const call = (target, sources, {ws = WS_A, creator = false, whatsapp = false} = {}) =>
  `select public.merge_workspace_contacts('${ws}','${target}',array[${sources.map((s) => `'${s}'`).join(",")}]::uuid[],${creator},${whatsapp});`;
const merge = (db, target, sources, options) => JSON.parse(run(db, asService(call(target, sources, options)))).result;
const refused = (db, target, sources, code, options) => {
  const before = footprint(db);
  fails(db, asService(call(target, sources, options)), new RegExp(code, "u"));
  assert.equal(footprint(db), before, `${code} must not change any row`);
};
const TABLES = ["contacts", "conversations", "conversation_messages", "memories", "followups", "contact_reply_targets", "conversation_summaries", "contact_ai_profiles", "fan_analysis_reports"];
const footprint = (db, where = "true") => run(db, `select md5(coalesce(string_agg(r, '|' order by r), '')) from (
  ${TABLES.map((t) => `select to_jsonb(t)::text from public.${t} t where ${where}`).join(" union all ")}) x(r);`);
const rows = (db, contact) => run(db, TABLES.slice(1).map((t) => `select '${t}='||count(*) from public.${t} where contact_id='${contact}'`).join(" union all ") + ";").split("\n").join(" ");
const field = (db, contact, column) => run(db, `select ${column} from public.contacts where id='${contact}';`);
const occurrences = (text, part) => text.split(part).length - 1;
const total = (db) => run(db, `select ${TABLES.slice(1).map((t) => `(select count(*) from public.${t})`).join("+")};`);

function monthlyProof(db) {
  const [check] = monthlySqlQueries("contact_merge_function");
  return check.accept(run(db, `begin isolation level repeatable read read only; set local row_security=off; set local search_path=pg_catalog,public; ${check.query} rollback;`));
}

// One merge and one repeat after a late row, as rows without ids and times.
// Runs inside a rolled-back transaction, so two function versions see the same rows.
const outcome = (db, definition, target, source) => run(db, `begin;
  ${definition}
  set local role service_role; set local request.jwt.claim.role='service_role';
  ${call(target, [source])}
  insert into public.followups(workspace_id,contact_id,reason,status) values('${WS_A}','${source}','spaet','open');
  ${call(target, [source])}
  ${call(target, [source])}
  ${[...TABLES, "website_chat_message_receipts"].map((t) => `select '${t}', x from (select (to_jsonb(t)-'id'-'created_at'-'updated_at')::text as x from public.${t} t) y order by x collate "C";`).join("\n")}
  rollback;`);
const definitionOf = (script) => /create or replace function [\s\S]*?\n\$function\$;/u.exec(script)[0];

test("native PG17 contact merge upgrade from the previous version", {skip: !enabled}, async () => {
  const db = "fanmind_contact_merge_upgrade_ci";
  try {
    build(db, {binding: false, chat: true});
    const [source, target] = [seed(db, 1, {platform: "facebook"}), seed(db, 2)];
    run(db, `insert into public.website_chat_installations(id,workspace_id,public_installation_id,label,consent_version,enabled) values('${id(700)}','${WS_A}','${id(700)}','w','v1',true);
      insert into public.website_chat_allowed_origins(installation_id,workspace_id,origin,verified_at) values('${id(700)}','${WS_A}','https://shop.example',now());
      insert into public.website_chat_visitor_sessions(id,installation_id,workspace_id,origin,visitor_subject_hash,consent_version,consent_granted_at,expires_at) values('${id(702)}','${id(700)}','${WS_A}','https://shop.example','${"a".repeat(64)}','v1',now(),now()+interval '1 hour');
      insert into public.website_chat_message_receipts(session_id,installation_id,workspace_id,client_message_id,contact_id,conversation_id,message_id)
        select '${id(702)}','${id(700)}',workspace_id,'${id(711)}',contact_id,conversation_id,id from public.conversation_messages where contact_id='${source}';`);
    run(db, PREVIOUS);
    assert.equal(monthlyProof(db), false, "the previous version is not admissible evidence");
    const before = outcome(db, "", target, source);
    assert.match(before, /already_merged/u);
    assert.match(before, /website_chat_message_receipts\|/u);
    assert.equal(outcome(db, definitionOf(controlled(FIX)), target, source), before, "same result with the table");
    run(db, controlled(FIX));
    run(db, controlled(FIX));
    assert.equal(monthlyProof(db), true);
    assert.equal(outcome(db, "", target, source), before);
    // The new rollback also removes the previous version.
    run(db, controlled(`${FIX}_rollback`));
    run(db, PREVIOUS);
    run(db, controlled(`${FIX}_rollback`));
    assert.equal(run(db, "select count(*) from pg_proc where proname='merge_workspace_contacts';"), "0");
  } finally {
    run("postgres", `drop database if exists ${db} with (force);`);
  }
});

test("native PG17 atomic contact merge", {skip: !enabled}, async (t) => {
  for (const {binding, chat} of [false, true].flatMap((binding) => [true, false].map((chat) => ({binding, chat})))) {
    const db = `fanmind_contact_merge_${binding ? "bound" : "plain"}_${chat ? "chat" : "nochat"}_ci`;
    await t.test(`${binding ? "with" : "without"} contact reference binding, ${chat ? "with" : "without"} website chat`, async () => {
      try {
        build(db, {binding, chat});
        assert.equal(run(db, "select to_regclass('public.website_chat_message_receipts') is not null;"), chat ? "t" : "f");
        assert.equal(monthlyProof(db), false);
        run(db, controlled(FIX));
        run(db, controlled(FIX));
        assert.equal(monthlyProof(db), true);

        // Full merge across channels, both sides with profile, report and reply target.
        const source = seed(db, 1, {platform: "facebook"});
        const target = seed(db, 2);
        const foreign = seed(db, 9, {ws: WS_B});
        const foreignRows = footprint(db, `workspace_id='${WS_B}'`);
        const rowsBefore = total(db);
        for (const role of ["anon", "authenticated"]) {
          fails(db, asService(call(target, [source])).replace("role service_role", `role ${role}`), /42501/u);
        }
        assert.equal(merge(db, target, [source]), "merged");
        assert.equal(total(db), rowsBefore, "no row is lost");
        assert.equal(rows(db, target), "conversations=2 conversation_messages=2 memories=2 followups=2 contact_reply_targets=1 conversation_summaries=2 contact_ai_profiles=1 fan_analysis_reports=1");
        assert.equal(rows(db, source), "conversations=0 conversation_messages=0 memories=0 followups=0 contact_reply_targets=1 conversation_summaries=0 contact_ai_profiles=1 fan_analysis_reports=1");
        assert.equal(run(db, `select string_agg(status||':'||next_step,',' order by next_step) from public.conversations where contact_id='${target}';`), "open:Schritt 1,open:Schritt 2");
        assert.equal(run(db, `select count(*) from public.followups where contact_id='${target}' and status='open';`), "2");
        assert.equal(field(db, target, "array_to_string(tags,',')"), "tag2,VIP,tag1");
        assert.equal(field(db, target, "summary"), `Summe 2.\n\nAus zusammengeführtem Kontakt ${source}: Summe 1.`);
        const notes = field(db, target, "internal_notes");
        for (const part of ["Notiz 2.", "Notizen aus Quelle: Notiz 1.", "Alias aus zusammengeführtem Kontakt: @h1", "Zusätzlicher Quellkanal aus Merge: facebook", "KI-Profil, Analysebericht, Antwortziel"]) assert.equal(occurrences(notes, part), 1, part);
        assert.equal(field(db, source, "status"), "archived");
        const channel = run(db, `select id from public.contacts where workspace_id='${WS_A}' and source_platform='facebook' and status<>'archived';`);
        assert.equal(field(db, channel, "display_name||'|'||handle||'|'||coalesce(summary,'-')"), "Fan 2|@h2|-");

        // A repeat writes nothing, also with other entries of the same fan.
        const merged = footprint(db);
        assert.equal(merge(db, target, [source]), "already_merged");
        assert.equal(merge(db, target, [source, channel]), "already_merged");
        assert.equal(footprint(db), merged);
        // Opposite direction, merged-away target or source: refused, unchanged.
        refused(db, source, [target], "contact_merge_target_archived");
        const third = seed(db, 3, {platform: "facebook", rich: false});
        refused(db, source, [third], "contact_merge_target_archived");
        refused(db, third, [source], "contact_merge_source_merged_elsewhere");
        // Own Workspace only.
        refused(db, target, [foreign], "contact_merge_not_found");
        refused(db, foreign, [third], "contact_merge_not_found");
        refused(db, target, [third], "contact_merge_not_found", {ws: WS_B});
        refused(db, target, [target], "contact_merge_same_contact");
        refused(db, target, [third], "contact_merge_whatsapp_unavailable", {whatsapp: true});
        assert.equal(footprint(db, `workspace_id='${WS_B}'`), foreignRows);

        // The channel entry is not swept in as "same fan"; a second source on the
        // same channel adds no second channel entry.
        assert.equal(merge(db, target, [third, channel]), "merged");
        assert.equal(field(db, channel, "status<>'archived'"), "t");
        assert.equal(run(db, `select count(*) from public.contacts where workspace_id='${WS_A}' and source_platform='facebook' and status<>'archived';`), "1");

        // All or nothing: a failure at the last step leaves every row untouched.
        const a = seed(db, 4, {platform: "facebook"});
        const b = seed(db, 5);
        run(db, `create function public.merge_probe_fail() returns trigger language plpgsql as $$begin if new.status='archived' then raise exception 'merge_probe'; end if; return new; end$$;
          create trigger merge_probe before update on public.contacts for each row execute function public.merge_probe_fail();`);
        refused(db, b, [a], "merge_probe");
        run(db, "drop trigger merge_probe on public.contacts; drop function public.merge_probe_fail();");

        // Opposite merges at the same time: one finishes, the other changes nothing.
        const first = parallel(db, `begin; set local role service_role; ${call(b, [a])} select pg_sleep(2); commit;`);
        await sleeping(db);
        const second = parallel(db, asService(call(a, [b])));
        const [one, two] = await Promise.all([first, second]);
        assert.equal(one.code, 0, one.err);
        assert.notEqual(two.code, 0);
        assert.match(two.err, /contact_merge_target_archived/u);
        assert.equal(rows(db, b).startsWith("conversations=2 conversation_messages=2 memories=2 followups=2"), true);
        assert.equal(field(db, b, "status<>'archived'"), "t");
        assert.equal(occurrences(field(db, b, "summary"), "Summe 4."), 1);
        assert.equal(run(db, `select count(*) from public.followups where contact_id='${b}' and status='open';`), "2");

        // Chain C->D and D->E at the same time: nothing stays on an archived contact.
        const [c, d, e] = [seed(db, 6), seed(db, 7), seed(db, 8)];
        const early = parallel(db, `begin; set local role service_role; ${call(d, [c])} select pg_sleep(2); commit;`);
        await sleeping(db);
        const late = parallel(db, asService(call(e, [d])));
        for (const result of await Promise.all([early, late])) assert.equal(result.code, 0, result.err);
        assert.equal(rows(db, e).startsWith("conversations=3 conversation_messages=3 memories=3 followups=3"), true);
        for (const text of ["Notiz 6.", "Notiz 7.", "Notiz 8."]) assert.equal(occurrences(field(db, e, "internal_notes"), text), 1, text);

        // A note that is being saved: busy, then the repeat keeps the note.
        const [f, g] = [seed(db, 10, {rich: false}), seed(db, 11, {rich: false})];
        assert.equal(await mergeWhileBusy(db, g, [f], `begin; update public.contacts set internal_notes='Gerade gespeichert.' where id='${g}'; select pg_sleep(2); commit;`), "merged");
        assert.match(field(db, g, "internal_notes"), /^Gerade gespeichert\.\n\nKontakt /u);

        // Merged again after the source was taken out of the archive: the texts
        // are not doubled and no marker line travels into the target.
        run(db, `update public.contacts set status='new' where id='${f}';`);
        assert.equal(merge(db, g, [f]), "merged");
        for (const [column, text] of [["summary", "Summe 10."], ["internal_notes", "Notiz 10."]]) assert.equal(occurrences(field(db, g, column), text), 1, text);
        assert.equal(occurrences(field(db, g, "internal_notes"), "[Archiviert]"), 0);
        // A short text that is only part of a longer one is still carried over.
        const [n, o] = [seed(db, 18, {rich: false}), seed(db, 19, {rich: false})];
        run(db, `update public.contacts set summary='VIP' where id='${n}'; update public.contacts set summary='Kein VIP' where id='${o}';`);
        assert.equal(merge(db, o, [n]), "merged");
        assert.equal(field(db, o, "summary"), `Kein VIP\n\nAus zusammengeführtem Kontakt ${n}: VIP`);

        // Website-chat handoff (holds the conversation, then writes).
        const [h, i] = [seed(db, 12, {rich: false}), seed(db, 13, {rich: false})];
        assert.equal(await mergeWhileBusy(db, i, [h], `begin; select 1 from public.conversations where id='${id(1201)}' for update; select pg_sleep(2);
          insert into public.conversation_messages(workspace_id,conversation_id,contact_id,direction,content) values('${WS_A}','${id(1201)}','${h}','note','x');
          update public.contacts set tags=tags||'website-chat'::text where id='${h}'; commit;`), "merged");
        assert.equal(rows(db, i).startsWith("conversations=2 conversation_messages=3"), true, rows(db, i));
        // Inbound order (message first, then its conversation): no deadlock.
        const [d1, d2] = [seed(db, 31, {rich: false}), seed(db, 32, {rich: false})];
        assert.equal(await mergeWhileBusy(db, d2, [d1], `begin; insert into public.conversation_messages(workspace_id,conversation_id,contact_id,direction,content) values('${WS_A}','${id(3101)}','${d1}','inbound','x'); select pg_sleep(2);
          update public.conversations set next_step='Antwort' where id='${id(3101)}'; commit;`), "merged");
        assert.equal(run(db, `select next_step||'|'||(contact_id='${d2}') from public.conversations where id='${id(3101)}';`), "Antwort|true");

        // Creator accounts stay blocked while that feature is switched on.
        const [j, k] = [seed(db, 14), seed(db, 15)];
        run(db, "create table if not exists public.creators(id uuid primary key default gen_random_uuid(), workspace_id uuid);");
        run(db, `grant select, insert on public.creators to service_role; insert into public.creators(workspace_id) select '${WS_A}' where not exists(select 1 from public.creators where workspace_id='${WS_A}');`);
        refused(db, k, [j], "contact_merge_creator_blocked", {creator: true});

        // With the WhatsApp number column the number moves to the contact that stays.
        run(db, `alter table public.contacts add column whatsapp_phone text;
          create unique index contacts_whatsapp_phone_unique_idx on public.contacts(workspace_id,whatsapp_phone) where whatsapp_phone is not null and lower(coalesce(status,''))<>'archived';
          update public.contacts set whatsapp_phone='+41000000001' where id='${j}';`);
        assert.equal(merge(db, k, [j], {whatsapp: true}), "merged");
        assert.equal(field(db, k, "whatsapp_phone"), "+41000000001");
        assert.equal(field(db, j, "whatsapp_phone is null"), "t");
        const [l, m] = [seed(db, 16, {rich: false}), seed(db, 17, {platform: "whatsapp", rich: false})];
        run(db, `update public.contacts set handle='${id(5)}:41000000002' where id='${m}'; update public.contacts set whatsapp_phone='+41000000003' where id='${l}';`);
        assert.equal(merge(db, l, [m], {whatsapp: true}), "merged");
        assert.equal(field(db, l, "whatsapp_phone"), "+41000000003");
        assert.match(field(db, l, "internal_notes"), /Weitere WhatsApp-Nummer aus der Quelle: \+41000000002/u);

        // Merging back and forth, each time after the source was taken out of
        // the archive: texts stop growing and hold every line once.
        const [p, q] = [seed(db, 20, {rich: false}), seed(db, 21, {rich: false})];
        run(db, `update public.contacts set summary=E'Summe 20.\r\n\r\nZweite Zeile 20.' where id='${p}';`);
        const texts = () => run(db, `select string_agg(coalesce(summary,'')||'|'||coalesce(internal_notes,''),'#' order by id) from public.contacts where id in('${p}','${q}');`);
        const turn = (into, from) => {
          run(db, `update public.contacts set status='new' where id in('${from}','${into}');`);
          assert.equal(merge(db, into, [from]), "merged");
        };
        turn(q, p); turn(p, q); turn(q, p); turn(p, q);
        // Archive markers of the source are the only lines that are added again.
        const grown = () => texts().replace(/\n*\[Archiviert\][^\n#|]*/gu, "");
        const settled = grown();
        turn(q, p); turn(p, q); turn(q, p); turn(p, q);
        assert.equal(grown(), settled);
        for (const contact of [p, q]) {
          for (const [column, text] of [["summary", "Summe 20."], ["summary", "Zweite Zeile 20."], ["summary", "Summe 21."], ["internal_notes", "Notiz 20."], ["internal_notes", "Notiz 21."]]) {
            assert.equal(occurrences(field(db, contact, column), text), 1, `${contact} ${text}`);
          }
        }

        // Writers busy with new rows: busy, then the repeat takes their rows.
        const [r, s] = [seed(db, 22, {rich: false}), seed(db, 23, {rich: false})];
        assert.equal(await mergeWhileBusy(db, s, [r], `begin; insert into public.followups(workspace_id,contact_id,reason,status) values('${WS_A}','${r}','frueh','open');
          insert into public.conversations(workspace_id,contact_id,status) values('${WS_A}','${r}','open');
          insert into public.contact_ai_profiles(workspace_id,contact_id,tone) values('${WS_A}','${r}','frueh');
          insert into public.contact_ai_profiles(workspace_id,contact_id,tone) values('${WS_A}','${s}','Ziel'); select pg_sleep(2); commit;`), "merged");
        assert.equal(rows(db, r), "conversations=0 conversation_messages=0 memories=0 followups=0 contact_reply_targets=0 conversation_summaries=0 contact_ai_profiles=1 fan_analysis_reports=0");

        // A writer that starts while the merge runs keeps its old contact id:
        // the row stays on the archived contact until the merge is repeated.
        const [u, v] = [seed(db, 24, {rich: false}), seed(db, 25, {rich: false})];
        const running = parallel(db, `begin; set local role service_role; ${call(v, [u])} select pg_sleep(2); commit;`);
        await sleeping(db);
        const straggler = await parallel(db, `insert into public.followups(workspace_id,contact_id,reason,status) values('${WS_A}','${u}','spaet','open');`);
        assert.equal(straggler.code, 0, straggler.err);
        assert.equal((await running).code, 0);
        assert.equal(run(db, `select count(*) from public.followups where contact_id='${u}';`), "1");
        const textsOfTarget = field(db, v, "coalesce(summary,'')||internal_notes");
        assert.equal(merge(db, v, [u]), "merged");
        assert.equal(run(db, `select count(*) from public.followups where contact_id='${u}';`), "0");
        assert.equal(field(db, v, "coalesce(summary,'')||internal_notes"), textsOfTarget);
        const repeated = footprint(db);
        assert.equal(merge(db, v, [u]), "already_merged");
        assert.equal(footprint(db), repeated);

        // Taken back and archived by hand: the old request moves nothing.
        run(db, `update public.contacts set status='new' where id='${u}';
          insert into public.conversations(workspace_id,contact_id,status) values('${WS_A}','${u}','open');
          update public.contacts set status='archived', internal_notes=internal_notes||E'\\n\\n[Archiviert] Kontakt wurde über FanMind archiviert.' where id='${u}';`);
        refused(db, v, [u], "contact_merge_source_archived");
        // Merged again somewhere else: the older merge is no longer repeatable.
        const w = seed(db, 26, {rich: false});
        run(db, `update public.contacts set status='new' where id='${r}';`);
        assert.equal(merge(db, w, [r]), "merged");
        refused(db, s, [r], "contact_merge_source_merged_elsewhere");
        // No trigger, no definer function.
        assert.equal(run(db, "select count(*) from pg_proc where pronamespace='public'::regnamespace and prosecdef and proname ~ 'merge';"), "0");
        assert.equal(run(db, "select count(*) from pg_trigger t join pg_proc p on p.oid=t.tgfoid where p.proname ~ 'merge' and not t.tgisinternal;"), "0");

        // Website-chat receipts move with the history, with and without binding.
        if (chat) {
          const [installation, visitor] = [id(700), id(702)];
          const origin = "https://shop.example";
          run(db, `insert into public.website_chat_installations(id,workspace_id,public_installation_id,label,consent_version,enabled) values('${installation}','${WS_A}','${installation}','w','v1',true);
            insert into public.website_chat_allowed_origins(installation_id,workspace_id,origin,verified_at) values('${installation}','${WS_A}','${origin}',now());
            insert into public.website_chat_visitor_sessions(id,installation_id,workspace_id,origin,visitor_subject_hash,consent_version,consent_granted_at,expires_at) values('${visitor}','${installation}','${WS_A}','${origin}','${"a".repeat(64)}','v1',now(),now()+interval '1 hour');`);
          const chat = (n) => run(db, asService(`select accepted from public.ingest_website_chat_message('${installation}','${origin}','${"a".repeat(64)}','${id(n)}','Text ${n}');`));
          chat(711);
          const webContact = run(db, "select contact_id from public.website_chat_message_receipts limit 1;");
          const x = seed(db, 27, {rich: false});
          assert.equal(merge(db, x, [webContact]), "merged");
          assert.equal(run(db, `select count(*) from public.website_chat_message_receipts where contact_id='${x}';`), "1");
          chat(712);
          assert.equal(run(db, `select count(*) from public.website_chat_message_receipts where contact_id='${x}';`), "2");
          assert.equal(run(db, `select count(*) from public.conversation_messages where content like 'Text 7%' and contact_id='${x}';`), "2");
        }

        // The Top-Fan mark of the source is taken over and noted, never removed.
        const [y, z] = [seed(db, 28, {rich: false}), seed(db, 29, {rich: false})];
        run(db, `update public.contacts set is_top_fan=true where id='${y}';`);
        assert.equal(merge(db, z, [y]), "merged");
        assert.equal(field(db, z, "is_top_fan"), "t");
        assert.equal(occurrences(field(db, z, "internal_notes"), "Top-Fan-Markierung aus zusammengeführtem Kontakt übernommen."), 1);
        const plain = seed(db, 30, {rich: false});
        assert.equal(merge(db, z, [plain]), "merged");
        assert.equal(field(db, z, "is_top_fan"), "t");

        // Drift blocks the monthly evidence.
        const signature = "public.merge_workspace_contacts(uuid,uuid,uuid[],boolean,boolean)";
        const [check] = monthlySqlQueries("contact_merge_function");
        for (const drift of [
          `grant execute on function ${signature} to anon;`,
          `revoke execute on function ${signature} from service_role;`,
          `alter function ${signature} security definer;`,
          `alter function ${signature} set search_path = public;`,
          `alter function ${signature} stable;`,
          `alter function ${signature} strict;`,
          `grant execute on function ${signature} to service_role with grant option;`,
        ]) assert.equal(check.accept(run(db, `begin; ${drift} set local search_path=pg_catalog,public; ${check.query} rollback;`)), false, drift);

        // Rollback twice: function gone, rows stay. It can be applied again.
        const kept = footprint(db);
        run(db, controlled(`${FIX}_rollback`));
        run(db, controlled(`${FIX}_rollback`));
        assert.equal(monthlyProof(db), false);
        fails(db, asService(call(k, [j])), /42883/u);
        assert.equal(footprint(db), kept);
        run(db, controlled(FIX));
        assert.equal(monthlyProof(db), true);
        // An unknown body is neither overwritten nor dropped.
        run(db, `create or replace function public.merge_workspace_contacts(p_workspace_id uuid,p_target_contact_id uuid,p_source_contact_ids uuid[],p_block_creator boolean,p_require_whatsapp boolean) returns jsonb language plpgsql as $$begin return null; end$$;`);
        for (const name of [FIX, `${FIX}_rollback`]) fails(db, controlled(name), /contact_merge_function_unexpected_function/u);
      } finally {
        run("postgres", `drop database if exists ${db} with (force);`);
      }
    });
  }
});

// Native PG17 proof for 20270101120000_production_instagram_receive.sql on a
// rebuild of the older Production schema. Disposable databases only.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";

const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
const enabled = process.env.FANMIND_CREATOR_PG17_REQUIRED === "true";
const NAME = "20270101120000_production_instagram_receive";
const REPLY = "20261231130000_meta_reply_send_requests";
const controlled = (name) => readFileSync(`supabase/controlled/${name}.sql`, "utf8");
const TARGET = "set fanmind.target_project_ref = 'drqkpdvtbbrrdwmtrodz';\n";

function run(db, query) {
  assert.match(container, /^[0-9a-f]{12,64}$/u);
  return execFileSync("docker", ["exec", "-i", container, "psql", "-X", "-U", "postgres", "-d", db,
    "-v", "ON_ERROR_STOP=1", "-qAt"], {input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout: 60_000}).trim();
}
function fails(db, query, pattern) {
  assert.throws(() => run(db, query), (error) => pattern.test(String(error.stderr)), `expected ${pattern}`);
}
const apply = (db) => run(db, TARGET + controlled(NAME));
const rollback = (db) => run(db, TARGET + controlled(`${NAME}_rollback`));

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

// Not in Production: website chat, the continuation columns, assignment and
// the incremental-history change (Production still trims to 50).
const ABSENT = ["website_chat", "20260726120000", "20260813210000", "20260811220000",
  "20260808140000", "20260803210000"];
const OLDER = `drop trigger contacts_set_updated_at on public.contacts;
drop index public.social_connections_active_external_account_unique_idx;
drop index public.social_connections_id_workspace_unique_idx cascade;
drop index public.conversations_id_workspace_unique_idx cascade;`;

function build(db) {
  run("postgres", `create database ${db};`);
  run(db, BASE);
  run(db, readFileSync("docs/database/fanmind_mvp_schema.sql", "utf8"));
  for (const file of readdirSync("supabase/migrations").filter((name) =>
    name.endsWith(".sql") && !ABSENT.some((part) => name.includes(part))).sort()) {
    run(db, readFileSync(`supabase/migrations/${file}`, "utf8"));
    if (file.startsWith("20260609120000")) run(db, readFileSync("docs/database/fanmind_memory_followups_schema.sql", "utf8"));
  }
  run(db, controlled("20261230140000_contact_reference_workspace_binding"));
  run(db, OLDER);
  run(db, `insert into auth.users(id) values('${USER_A}'),('${USER_B}');
    insert into public.workspaces(id,name,owner_user_id) values('${WS_A}','A','${USER_A}'),('${WS_B}','B','${USER_B}');`);
}

// Columns, indexes, constraints, column rights and row counts of the touched tables.
const footprint = (db) => run(db, `
  select 'c:' || attrelid::regclass::text || '.' || attname || ':' || coalesce(attacl::text,'') from pg_attribute
   where attrelid in ('public.social_connections'::regclass,'public.conversations'::regclass,'public.conversation_messages'::regclass)
     and attnum>0 and not attisdropped
  union all select 'i:' || pg_get_indexdef(indexrelid) from pg_index
   where indrelid in ('public.social_connections'::regclass,'public.conversations'::regclass,'public.conversation_messages'::regclass)
  union all select 'k:' || conname from pg_constraint where conrelid='public.social_connections'::regclass
  union all select 'n:' || (select count(*) from public.social_connections) || ' ' || (select count(*) from public.conversations)
    || ' ' || (select count(*) from public.conversation_messages) || ' ' || (select count(*) from public.contacts)
  order by 1;`);

const connection = (ws, account) => `insert into public.social_connections(workspace_id,platform,page_id,external_account_id)
  values('${ws}','instagram','${account}','${account}');`;
const message = (n, column, value) => `insert into public.contacts(id,workspace_id,display_name) values('${id(n)}','${WS_A}','F') on conflict do nothing;
  insert into public.conversations(id,workspace_id,contact_id) values('${id(n + 1)}','${WS_A}','${id(n)}') on conflict do nothing;
  insert into public.conversation_messages(workspace_id,conversation_id,contact_id,direction,content,source_platform,${column})
  values('${WS_A}','${id(n + 1)}','${id(n)}','inbound','Hallo','instagram','${value}');`;

test("older Production schema: Instagram receipt addition", {skip: !enabled}, async (t) => {
  const db = `igprod_${process.pid}`;
  build(db);
  run(db, message(5, "external_message_id", "kept"));
  const before = footprint(db);

  await t.test("before: columns and duplicate protection are missing", () => {
    assert.doesNotMatch(before, /continuation|meta_external|active_external_account|id_workspace_unique_idx ON public\.(social_connections|conversations) /u);
    run(db, `begin; ${message(10, "external_message_id", "m1")} ${message(10, "external_message_id", "m1")} rollback;`);
    run(db, `begin; ${connection(WS_A, "acc")} ${connection(WS_B, "acc")} rollback;`);
    fails(db, controlled(REPLY), /meta_reply_foundation_missing/u);
  });

  await t.test("the target must be confirmed", () => {
    fails(db, controlled(NAME), /instagram_receive_target_not_confirmed/u);
    fails(db, "set fanmind.target_project_ref = 'vshyhvgcmrlagvfnvomc';\n" + controlled(NAME), /target_not_confirmed/u);
    assert.equal(footprint(db), before);
  });

  await t.test("duplicates and open client rights abort without a change", () => {
    const empty = "delete from public.contacts where id <> '" + id(5) + "';";
    for (const [seed, pattern, undo] of [
      [connection(WS_A, "acc") + connection(WS_B, "acc"), /duplicate_active_account: 1/u, "delete from public.social_connections;"],
      [message(10, "external_message_id", "m1") + message(10, "external_message_id", "m1"), /duplicate_message_id: 1/u, empty],
      [message(10, "external_comment_id", "c1") + message(10, "external_comment_id", "c1"), /duplicate_comment_id: 1/u, empty],
      ["grant insert on public.social_connections to authenticated; create policy x on public.social_connections for insert with check (true);",
        /client_can_write_connections: authenticated/u, "drop policy x on public.social_connections; revoke insert on public.social_connections from authenticated;"],
      ["grant select (page_access_token_encrypted) on public.social_connections to authenticated;",
        /client_can_read_token: authenticated/u,
        "revoke select (page_access_token_encrypted) on public.social_connections from authenticated;"],
    ]) {
      run(db, seed);
      const seeded = footprint(db);
      fails(db, TARGET + controlled(NAME), pattern);
      assert.equal(footprint(db), seeded);
      run(db, undo);
    }
  });

  await t.test("apply, then apply again", () => {
    apply(db);
    const after = footprint(db);
    assert.equal((after.match(/continuation_(after|started_at):/gu) ?? []).length, 2);
    apply(db);
    assert.equal(footprint(db), after);
    assert.equal(after.split("\n").find((line) => line.startsWith("n:")),
      before.split("\n").find((line) => line.startsWith("n:")), "no row added or removed");
    assert.equal(run(db, `select count(*) from pg_index where obj_description(indexrelid,'pg_class')
      = 'fanmind:${NAME}';`), "5");
    for (const role of ["anon", "authenticated"]) {
      assert.equal(run(db, `select has_column_privilege('${role}','public.social_connections','messenger_sync_continuation_after','SELECT');`), "f");
    }
    fails(db, message(20, "external_message_id", "m2") + message(20, "external_message_id", "m2"), /meta_external_message_unique_idx/u);
    fails(db, message(20, "external_comment_id", "c2") + message(20, "external_comment_id", "c2"), /meta_external_comment_unique_idx/u);
    fails(db, connection(WS_A, "one") + connection(WS_B, "one"), /active_external_account_unique_idx/u);
    run(db, connection(WS_A, "check"));
    fails(db, "update public.social_connections set messenger_sync_continuation_after='x';", /continuation_check/u);
    run(db, "delete from public.social_connections; delete from public.contacts where id <> '" + id(5) + "';");
  });

  await t.test("the reply send log applies unchanged afterwards and guards the rollback", () => {
    const after = footprint(db);
    run(db, controlled(REPLY));
    assert.equal(run(db, "select to_regclass('public.meta_reply_send_requests') is not null;"), "t");
    apply(db);
    fails(db, TARGET + controlled(`${NAME}_rollback`), /rollback_reply_log_first/u);
    run(db, controlled(`${REPLY}_rollback`));
    assert.equal(footprint(db), after);
  });

  await t.test("rollback restores the previous schema, twice", () => {
    rollback(db);
    assert.equal(footprint(db), before);
    rollback(db);
    assert.equal(footprint(db), before);
    apply(db);
    rollback(db);
    assert.equal(footprint(db), before);
  });

  await t.test("rollback keeps objects that existed before", () => {
    const other = `${db}_kept`;
    build(other);
    run(other, `create unique index social_connections_active_external_account_unique_idx
      on public.social_connections (platform, external_account_id)
      where status = 'connected' and external_account_id is not null;`);
    const kept = footprint(other);
    apply(other);
    rollback(other);
    assert.equal(footprint(other), kept);
  });

  await t.test("a wrong index under an expected name aborts", () => {
    const other = `${db}_wrong`;
    build(other);
    run(other, "create index conversation_messages_meta_external_message_unique_idx on public.conversation_messages (id);");
    const wrong = footprint(other);
    fails(other, TARGET + controlled(NAME), /instagram_receive_index_contract/u);
    assert.equal(footprint(other), wrong);
  });
});

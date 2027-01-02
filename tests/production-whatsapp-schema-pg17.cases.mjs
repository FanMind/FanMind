// Native PG17 proof for the Production chain 20261231130000_meta_reply_send_requests.sql
// then 20270102120000_production_whatsapp.sql, on a rebuild of the Production
// schema as read on 2027-01-02, and for the way back. Disposable databases only.
import assert from "node:assert/strict";
import childProcess, {execFileSync, spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {readFileSync, readdirSync} from "node:fs";
import {syncBuiltinESMExports} from "node:module";
import test from "node:test";

import {
  DATABASE_AUTHORIZATION_CONTRACT_SQL,
  captureDatabaseAuthorizationContract,
} from "../scripts/operations/database-authorization-contract.mjs";

const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
const enabled = process.env.FANMIND_CREATOR_PG17_REQUIRED === "true";
const WHATSAPP = "20270102120000_production_whatsapp";
const INSTAGRAM = "20270101120000_production_instagram_receive";
const REPLY = "20261231130000_meta_reply_send_requests";
const MERGE = "20261231160000_merge_workspace_contacts";
const ALIGN = "20270102130000_whatsapp_receipt_id_hash";
const STAGING = "set fanmind.target_project_ref = 'vshyhvgcmrlagvfnvomc';\n";
const FORCED = "set fanmind.whatsapp_rollback_discard_phones = 'yes';\n";
const controlled = (name) => readFileSync(`supabase/controlled/${name}.sql`, "utf8");
const TARGET = "set fanmind.target_project_ref = 'drqkpdvtbbrrdwmtrodz';\n";

const args = (db) => ["exec", "-i", container, "psql", "-X", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-qAt"];
function run(db, query) {
  assert.match(container, /^[0-9a-f]{12,64}$/u);
  return execFileSync("docker", args(db),
    {input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout: 90_000}).trim();
}
function fails(db, query, pattern) {
  assert.throws(() => run(db, query), (error) => {
    assert.match(String(error.stderr), pattern);
    return true;
  });
}
const apply = (db) => run(db, TARGET + controlled(WHATSAPP));
const rollback = (db) => run(db, TARGET + controlled(`${WHATSAPP}_rollback`));

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [WS_A, WS_B, USER_A, USER_B, CONN] = [id(1), id(2), id(3), id(4), id(9)];
const PHONE = "436601234567";
const BASE = `do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
-- Named by the backup contract query.
do $$ declare name text; begin
 foreach name in array array['dashboard_user','supabase_etl_admin','supabase_storage_admin'] loop
  if to_regrole(name) is null then execute format('create role %I nologin', name); end if;
 end loop;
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
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create schema supabase_migrations;
create table supabase_migrations.schema_migrations(version text primary key, name text);`;

// The same older schema as in production-instagram-schema-pg17.cases.mjs.
const ABSENT = ["website_chat", "20260726120000", "20260813210000", "20260811220000",
  "20260808140000", "20260803210000"];
const OLDER = `drop trigger contacts_set_updated_at on public.contacts;
drop index public.social_connections_active_external_account_unique_idx;
drop index public.social_connections_id_workspace_unique_idx cascade;
drop index public.conversations_id_workspace_unique_idx cascade;
drop function public.create_default_workspace_analysis_settings() cascade;
drop table public.workspace_analysis_settings cascade;
alter table public.social_connections add column last_comment_fetch_imported_count integer;`;
// P1 is applied in Production: clients cannot read the token column.
const TOKEN_LOCKED = `do $$ declare columns text; begin
  select string_agg(quote_ident(attname), ',') into columns from pg_attribute
   where attrelid='public.social_connections'::regclass and attnum>0 and not attisdropped
     and attname <> 'page_access_token_encrypted';
  revoke all on public.social_connections from anon, authenticated;
  execute format('grant select (%s) on public.social_connections to authenticated', columns);
end $$;`;

// Production as of 2027-01-02: Instagram addition applied, token column locked,
// Workspace columns locked (116 core grants), merge function installed, no connection, no conversation, three contacts.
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
  run(db, TARGET + controlled(INSTAGRAM));
  run(db, TOKEN_LOCKED);
  run(db, `alter table public.workspaces add column if not exists payment_terms_version text,
    add column if not exists payment_terms_accepted_at timestamptz,
    add column if not exists payment_terms_accepted_by_user_id uuid;`);
  run(db, controlled("20260726121000_workspace_server_owned_columns"));
  run(db, controlled(MERGE));
  for (const file of ["20261230120000_account_deletion_restrict_release", "20260922213000_account_deletion_workspace_inventory",
    "20261231120000_analysis_disabled_notice", "20261231140000_account_deletion_serialize"]) {
    run(db, controlled(file));
  }
  run(db, `insert into auth.users(id) values('${USER_A}'),('${USER_B}');
    insert into public.workspaces(id,name,owner_user_id,workspace_access_mode,billing_status,billing_manual_override)
      values('${WS_A}','A','${USER_A}','active','active',true),('${WS_B}','B','${USER_B}','active','active',true);
    insert into public.workspace_members(workspace_id,user_id,role) values('${WS_A}','${USER_A}','owner'),('${WS_B}','${USER_B}','owner')
      on conflict do nothing;
    insert into public.contacts(workspace_id,display_name) values('${WS_A}','eins'),('${WS_A}','zwei'),('${WS_B}','drei');`);
}

// Every relation, column, right, index, constraint, policy, trigger and function
// of the public schema, plus the row counts of the four data tables.
const footprint = (db) => run(db, `
  select 't:' || c.relname || ':' || c.relkind::text || ':' || c.relrowsecurity::text || c.relforcerowsecurity::text
      || ':' || coalesce(c.relacl::text,'') from pg_class c where c.relnamespace='public'::regnamespace and c.relkind <> 'i'
  union all select 'c:' || c.relname || '.' || a.attname || ':' || format_type(a.atttypid,a.atttypmod) || ':' || coalesce(a.attacl::text,'')
    from pg_attribute a join pg_class c on c.oid=a.attrelid
   where c.relnamespace='public'::regnamespace and c.relkind='r' and a.attnum>0 and not a.attisdropped
  union all select 'i:' || pg_get_indexdef(i.indexrelid) from pg_index i join pg_class c on c.oid=i.indrelid
   where c.relnamespace='public'::regnamespace
  union all select 'k:' || conrelid::regclass::text || '.' || conname || ':' || pg_get_constraintdef(oid)
    from pg_constraint where connamespace='public'::regnamespace
  union all select 'p:' || tablename || '.' || policyname || ':' || permissive || cmd || roles::text || coalesce(qual,'') || coalesce(with_check,'')
    from pg_policies where schemaname='public'
  union all select 'g:' || t.tgrelid::regclass::text || '.' || t.tgname from pg_trigger t join pg_class c on c.oid=t.tgrelid
   where c.relnamespace='public'::regnamespace and not t.tgisinternal
  union all select 'f:' || p.oid::regprocedure::text || ':' || p.prosecdef::text || md5(p.prosrc) || coalesce(p.proacl::text,'')
    from pg_proc p where p.pronamespace='public'::regnamespace
  union all select 'n:' || (select count(*) from public.social_connections) || ' ' || (select count(*) from public.conversations)
    || ' ' || (select count(*) from public.conversation_messages) || ' ' || (select count(*) from public.contacts)
  order by 1;`);
const added = (before, after) => {
  const old = new Set(before.split("\n"));
  return after.split("\n").filter((line) => !old.has(line));
};
const removed = (before, after) => added(after, before);

const claims = (role, user = "") => `select set_config('request.jwt.claim.role','${role}',false),
  set_config('request.jwt.claim.sub','${user}',false) \\g /dev/null
set role ${role};
`;
const asService = (query) => claims("service_role") + query;
const asUser = (user, query) => claims("authenticated", user) + query;

const receiptOf = (messageId) => `wamid.${createHash("sha256").update(messageId).digest("hex")}`;
const connect = `insert into public.social_connections(id,workspace_id,platform,provider,status,page_id,webhook_subscribed,page_access_token_encrypted)
  values('${CONN}','${WS_A}','whatsapp','meta_whatsapp_cloud','connected','${PHONE}0',true,'verschluesselt');`;
const NUMBER = `${PHONE}0`;

// The same material as in store_whatsapp_cloud_inbound_message.
function inbound(messageId, sender, content = "Hallo", author = "Anna") {
  const received = new Date(Math.floor(Date.now() / 1000) * 1000 - 60_000).toISOString();
  const thread = `${NUMBER}:${sender}`;
  const material = ["whatsapp", "whatsapp_messages", "dm", "text", "inbound", content, messageId, thread,
    author, NUMBER, sender, received].map((value) => `${Buffer.byteLength(value)}:${value}`).join("");
  return {messageId, sender, content, author, received, thread,
    fingerprint: createHash("sha256").update(material).digest("hex")};
}
const claim = (db, m) => run(db, asService(`select receipt_id || '|' || coalesce(lease_token::text,'') || '|' || outcome
  from public.claim_whatsapp_cloud_inbound_message('${WS_A}','${CONN}','${NUMBER}','${m.messageId}','${m.fingerprint}');`)).split("|");
const store = (db, m, receipt, lease) => run(db, asService(`select outcome from public.store_whatsapp_cloud_inbound_message(
  '${WS_A}','${CONN}','${receipt}','${lease}','${NUMBER}','${m.sender}','${m.messageId}','${m.thread}',
  '${m.author}','${m.content}','${m.received}','${m.fingerprint}');`));
function receive(db, m) {
  const [receipt, lease, outcome] = claim(db, m);
  assert.equal(outcome, "claimed");
  assert.equal(store(db, m, receipt, lease), "stored");
}
const sendLog = (table, conversation, key, extra = ["", ""]) => `insert into public.${table}
  (workspace_id,social_connection_id,conversation_id${extra[0]},request_key,content_sha256,created_by)
  values('${WS_A}','${CONN}',${conversation}${extra[1]},'${id(key)}','${"a".repeat(64)}','${USER_A}');`;
const threadOf = (sender) => `(select id from public.conversations where external_thread_id='${CONN}:${NUMBER}:${sender}')`;

// --- backup contract -------------------------------------------------------

const payload = (db) => {
  const line = run(db, `set search_path=pg_catalog,pg_temp;\n${DATABASE_AUTHORIZATION_CONTRACT_SQL}`);
  return JSON.parse(Buffer.from(line.slice(line.indexOf("|") + 1), "hex").toString("utf8"));
};
// What these files may change. Every other field of the contract must stay.
const EXPECTED_TO_CHANGE = /^(?:fingerprint_sha256|record_count|grant_tuple_count|whatsapp_|public_security_definer_function_count$|restricted_security_definer_function_count$)/u;
const unchangedPart = (value) => Object.fromEntries(
  Object.entries(value).filter(([key]) => !EXPECTED_TO_CHANGE.test(key)));
const delta = (before, after) => ({
  whatsapp: [after.whatsapp_function_count, after.whatsapp_foundation_match_count, after.whatsapp_link_match_count,
    after.whatsapp_trigger_count, after.whatsapp_trigger_match_count],
  definer: after.public_security_definer_function_count - before.public_security_definer_function_count,
  restricted: after.restricted_security_definer_function_count - before.restricted_security_definer_function_count,
});

// The 39 reviewed definer functions (29 server only) and 116 core grants are
// taken as read in Production; the rebuild does not carry them. Account deletion,
// account workspace and WhatsApp cohorts are what this database measured. The
// result is judged by the backup worker's own function; only psql is replaced.
const REVIEWED = {definer: 39, restricted: 29};
const serverOnly = (value) => REVIEWED.restricted + (value.account_deletion_function_count ? 1 : 0)
  + (value.account_workspace_function_count ? 1 : 0)
  + (value.whatsapp_function_count ? value.whatsapp_function_count - 1 : 0);
const total = (value) => REVIEWED.definer + value.account_deletion_function_count
  + value.account_workspace_function_count + value.whatsapp_function_count;
async function accepts(before, after) {
  const required = JSON.parse(readFileSync("tests/database-authorization-contract.test.mjs", "utf8")
    .match(/^const REQUIRED_ROLES = (\[.*\]);/mu)[1]);
  const value = {
    ...after,
    server_version_num: 170006,
    required_roles: required,
    unsupported_default_acl_type_count: 0,
    unresolved_role_oid_count: 0,
    extension_contract_invariant_violation_count: 0,
    extension_contract_unsupported_class_count: 0,
    container_recovery_invariant_violation_count: 0,
    extension_recovery_invariant_violation_count: 0,
    required_extensions: before.required_extensions,
    core_table_app_grant_tuple_count: 116,
    core_table_app_grant_row_count: 116,
    core_table_app_grant_option_count: 0,
    core_workspace_hardened_valid: true,
    reviewed_recovery_cohort_count: 19,
    reviewed_security_definer_function_count: 39,
    reviewed_security_definer_contract_violation_count: 0,
    approved_additional_security_definer_function_count: 7,
    additional_security_definer_contract_violation_count: 0,
    exposed_security_definer_exception_count: 0,
    hardened_security_definer_exception_count: 1,
    public_security_definer_function_count: total(after),
    restricted_security_definer_function_count: serverOnly(after),
  };
  const original = childProcess.spawn;
  const frame = `FANMIND_AUTHORIZATION|${Buffer.from(JSON.stringify(value)).toString("hex")}`;
  childProcess.spawn = () => original(process.execPath,
    ["-e", `process.stdin.resume();process.stdin.on("end",()=>console.log(${JSON.stringify(frame)}))`],
    {stdio: ["pipe", "pipe", "pipe"]});
  syncBuiltinESMExports();
  try {
    return await captureDatabaseAuthorizationContract({psqlBin: process.execPath, host: "localhost",
      port: "5432", username: "postgres", database: "postgres"});
  } finally {
    childProcess.spawn = original;
    syncBuiltinESMExports();
  }
}

test("the files repeat the reviewed statements byte for byte", () => {
  const file = controlled(WHATSAPP);
  assert.doesNotMatch(file, /\r/u);
  const part = (source, from, to) => source.replace(/\r\n/gu, "\n").slice(
    source.replace(/\r\n/gu, "\n").indexOf(from), source.replace(/\r\n/gu, "\n").indexOf(to));
  const foundation = controlled("20260817230000_whatsapp_cloud_inbound_foundation");
  // The only difference: the receipt keeps a hash of the message id.
  const plain = file
    .replace(/  receipt_message_id text := 'wamid\.' \|\| pg_catalog\.encode\(\n[^\n]*\n/gu, "")
    .replace("    receipt_message_id,\n", "    normalized_message_id,\n")
    .replaceAll("receipt.external_message_id = receipt_message_id", "receipt.external_message_id = normalized_message_id");
  assert.equal(file.match(/receipt_message_id(?! text)/gu).length, 3);
  assert.ok(plain.includes(part(foundation, "create unique index social_connections_active_whatsapp_phone_unique_idx", "\ncommit;")));
  assert.ok(file.includes(part(controlled("20261231170000_whatsapp_cloud_contact_phone"),
    "alter table public.contacts", "notify pgrst")));
});

test("Production schema: reply log and WhatsApp package", {skip: !enabled, timeout: 900_000}, async (t) => {
  const db = `waprod_${process.pid}`;
  build(db);
  const start = footprint(db);
  const guide = readFileSync("docs/operations/PRODUCTION_WHATSAPP_SCHEMA.md", "utf8");
  const query = guide.match(/```sql\r?\n([\s\S]*?)```/u)[1];
  const counts = () => Object.fromEntries(run(db, query).split("\n").map((line) => line.split("|")));
  let initialCounts;
  let initialContract;
  let replyState;

  await t.test("before: the counting query shows the expected values", async () => {
    initialCounts = counts();
    for (const [check, value] of Object.entries({reply_log: "absent", whatsapp_tables: "0", whatsapp_functions: "0",
      check_function: "0", whatsapp_columns: "0", instagram_indexes: "5", foreign_team_members: "0",
      member_write_policies: "0", billing_override_client_write: "0", "token_readable anon": "false",
      "token_readable authenticated": "false", new_objects_client_access: "0"})) {
      assert.equal(initialCounts[check], value, check);
    }
    initialContract = payload(db);
    assert.deepEqual(delta(initialContract, initialContract).whatsapp, [0, 0, 0, 0, 0]);
    assert.deepEqual([initialContract.account_deletion_function_count, initialContract.account_deletion_match_count,
      initialContract.account_deletion_trigger_count, initialContract.account_workspace_function_count], [4, 4, 3, 2]);
    assert.deepEqual([total(initialContract), serverOnly(initialContract)], [45, 31]);
    await accepts(initialContract, initialContract);
  });

  await t.test("wrong or missing target changes nothing", () => {
    for (const file of [WHATSAPP, `${WHATSAPP}_rollback`]) {
      fails(db, controlled(file), /whatsapp_target_not_confirmed/u);
      fails(db, "set fanmind.target_project_ref = 'vshyhvgcmrlagvfnvomc';\n" + controlled(file), /target_not_confirmed/u);
    }
    assert.equal(footprint(db), start);
  });

  await t.test("every failed precondition aborts without a change", () => {
    const other = `${db}_abort`;
    build(other);
    fails(other, TARGET + controlled(WHATSAPP), /whatsapp_reply_log_missing/u);
    run(other, controlled(REPLY));
    const clean = footprint(other);
    const conversation = `insert into public.contacts(id,workspace_id,display_name) values('${id(50)}','${WS_A}','F');
      insert into public.conversations(id,workspace_id,contact_id) values('${id(51)}','${WS_A}','${id(50)}');
      insert into public.conversation_messages(workspace_id,conversation_id,contact_id,direction,content,source_platform)
        values('${WS_A}','${id(51)}','${id(50)}','inbound','alt','whatsapp');`;
    for (const [seed, pattern, undo] of [
      [`insert into public.workspace_members(workspace_id,user_id,role) values('${WS_A}','${USER_B}','member');`,
        /whatsapp_foreign_team_member/u, `delete from public.workspace_members where user_id='${USER_B}' and workspace_id='${WS_A}';`],
      ["create policy x on public.workspace_members for update using (true);",
        /whatsapp_member_write_policy/u, "drop policy x on public.workspace_members;"],
      ["grant update (billing_manual_override) on public.workspaces to authenticated;",
        /client_can_write_billing_override: authenticated/u,
        "revoke update (billing_manual_override) on public.workspaces from authenticated;"],
      ["grant select (page_access_token_encrypted) on public.social_connections to authenticated;",
        /client_can_read_token: authenticated/u,
        "revoke select (page_access_token_encrypted) on public.social_connections from authenticated;"],
      ["alter table public.contacts disable row level security;", /whatsapp_rls_disabled: contacts/u,
        "alter table public.contacts enable row level security;"],
      ["alter table public.contacts add column whatsapp_phone text;", /whatsapp_partial_state/u,
        "alter table public.contacts drop column whatsapp_phone;"],
      ["alter table public.contacts rename column handle to handle_x;", /whatsapp_column_missing: contacts\.handle/u,
        "alter table public.contacts rename column handle_x to handle;"],
      ["insert into supabase_migrations.schema_migrations values('20260817230000','x');",
        /whatsapp_controlled_step_in_ledger/u, "delete from supabase_migrations.schema_migrations;"],
      ["alter index public.conversations_id_workspace_unique_idx rename to x_idx;",
        /whatsapp_composite_index_missing: conversations_id_workspace_unique_idx/u,
        "alter index public.x_idx rename to conversations_id_workspace_unique_idx;"],
      // Found only by the later checks inside the receive part, after part 1 ran.
      [conversation, /whatsapp_cloud_existing_message_requires_identity_review/u,
        `delete from public.contacts where id='${id(50)}';`],
    ]) {
      run(other, seed);
      const seeded = footprint(other);
      fails(other, TARGET + controlled(WHATSAPP), pattern);
      assert.equal(footprint(other), seeded, String(pattern));
      run(other, undo);
    }
    // An abort after everything was created still leaves nothing behind.
    const late = controlled(WHATSAPP).replace("do $postcheck$", "grant select on public.whatsapp_cloud_send_requests to anon;\ndo $postcheck$");
    assert.notEqual(late, controlled(WHATSAPP));
    fails(other, TARGET + late, /whatsapp_client_table_access: anon/u);
    assert.equal(footprint(other), clean);
  });

  await t.test("a held lock makes it give up without a change", async () => {
    const other = `${db}_locked`;
    build(other);
    run(other, controlled(REPLY));
    const untouched = footprint(other);
    const holder = spawn("docker", args(other), {stdio: ["pipe", "ignore", "pipe"]});
    const done = new Promise((resolve) => holder.once("close", resolve));
    holder.stdin.end("begin; update public.contacts set display_name=display_name; select pg_sleep(9); rollback;\n");
    for (let attempt = 0; run(other, "select count(*) from pg_stat_activity where datname=current_database() and wait_event='PgSleep';") !== "1"; attempt += 1) {
      assert.ok(attempt < 100, "second session did not start");
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    fails(other, TARGET + controlled(WHATSAPP), /lock timeout/u);
    assert.equal(await done, 0);
    assert.equal(footprint(other), untouched);
  });

  await t.test("step 1, the reply log, then again", async () => {
    run(db, controlled(REPLY));
    replyState = footprint(db);
    assert.deepEqual(removed(start, replyState), []);
    assert.ok(added(start, replyState).every((line) => /meta_reply_send/u.test(line)));
    fails(db, controlled(REPLY), /meta_reply_table_exists/u);
    assert.equal(footprint(db), replyState);
    const contract = payload(db);
    assert.deepEqual(unchangedPart(contract), unchangedPart(initialContract));
    assert.deepEqual(delta(initialContract, contract), {whatsapp: [0, 0, 0, 0, 0], definer: 0, restricted: 0});
    await accepts(initialContract, contract);
  });

  await t.test("step 2, WhatsApp, only adds, then again", async () => {
    apply(db);
    const after = footprint(db);
    assert.deepEqual(removed(replyState, after), [], "nothing existing, Instagram included, is changed");
    fails(db, TARGET + controlled(WHATSAPP), /whatsapp_already_applied/u);
    assert.equal(footprint(db), after);
    const now = counts();
    for (const [check, value] of Object.entries({reply_log: "meta_reply_send_requests", whatsapp_tables: "2",
      whatsapp_functions: "6", check_function: "1", whatsapp_columns: "4", instagram_indexes: "5",
      new_objects_client_access: "0", rows: initialCounts.rows, ids_md5: initialCounts.ids_md5,
      security_definer: String(Number(initialCounts.security_definer) + 6)})) {
      assert.equal(now[check], value, check);
    }
    const contract = payload(db);
    assert.deepEqual(unchangedPart(contract), unchangedPart(initialContract));
    assert.deepEqual(delta(initialContract, contract), {whatsapp: [6, 5, 1, 1, 1], definer: 6, restricted: 5});
    await accepts(initialContract, contract);
    // The same check does refuse a function that a client may call.
    run(db, "grant execute on function public.link_whatsapp_cloud_contact_thread(uuid,uuid,text,text) to authenticated;");
    await assert.rejects(accepts(initialContract, payload(db)), /authorization_security_definer_boundary_invalid/u);
    run(db, "revoke execute on function public.link_whatsapp_cloud_contact_thread(uuid,uuid,text,text) from authenticated;");
  });

  await t.test("a message is received once, a second delivery is recognised", () => {
    run(db, connect);
    const message = inbound("wamid.eins", "436609999999");
    const [receipt, lease, outcome] = claim(db, message);
    assert.equal(outcome, "claimed");
    assert.equal(claim(db, message)[2], "in_progress");
    assert.equal(store(db, message, receipt, lease), "stored");
    assert.equal(claim(db, message)[2], "duplicate");
    assert.equal(claim(db, {...message, fingerprint: "0".repeat(64)})[2], "conflict");
    assert.equal(store(db, message, receipt, lease), "stale_lease");
    assert.equal(run(db, "select count(*) from public.conversation_messages where external_message_id='wamid.eins';"), "1");
    // The receipt keeps no message id that names the fan.
    assert.equal(run(db, "select external_message_id from public.whatsapp_cloud_webhook_receipts;"), receiptOf("wamid.eins"));
    receive(db, inbound("wamid.zwei", "436609999999", "Nochmal"));
    assert.equal(run(db, `select count(*) from public.conversations where external_thread_id='${CONN}:${message.thread}';`), "1");
  });

  await t.test("send log: one request per key and per text in flight", () => {
    run(db, `insert into public.contacts(id,workspace_id,display_name) values('${id(80)}','${WS_B}','B');
      insert into public.conversations(id,workspace_id,contact_id) values('${id(81)}','${WS_B}','${id(80)}');`);
    const row = sendLog("whatsapp_cloud_send_requests", threadOf("436609999999"), 60);
    run(db, asService(row));
    fails(db, asService(row), /whatsapp_cloud_send_(request_key_unique|requests_in_flight_idx)/u);
    fails(db, asService(sendLog("whatsapp_cloud_send_requests", threadOf("436609999999"), 61)), /in_flight_idx/u);
    run(db, asService("update public.whatsapp_cloud_send_requests set status='accepted';"));
    run(db, asService(sendLog("whatsapp_cloud_send_requests", threadOf("436609999999"), 61)));
    fails(db, asService("delete from public.whatsapp_cloud_send_requests;"), /permission denied/u);
    // A conversation cannot be logged for another Workspace.
    fails(db, asService(`insert into public.whatsapp_cloud_send_requests(workspace_id,social_connection_id,conversation_id,request_key,content_sha256)
      values('${WS_A}','${CONN}','${id(81)}','${id(64)}','${"c".repeat(64)}');`), /violates foreign key constraint/u);
    run(db, asService(sendLog("meta_reply_send_requests", threadOf("436609999999"), 62, [",platform", ",'instagram'"])));
  });

  await t.test("anon and authenticated get nothing new", () => {
    for (const table of ["whatsapp_cloud_webhook_receipts", "whatsapp_cloud_send_requests", "meta_reply_send_requests"]) {
      fails(db, asUser(USER_A, `select * from public.${table};`), /permission denied for table/u);
      fails(db, claims("anon") + `select * from public.${table};`, /permission denied for table/u);
    }
    for (const call of ["whatsapp_cloud_inbound_schema_state()",
      `disconnect_whatsapp_cloud_inbound_connection('${WS_A}','${CONN}')`,
      `claim_whatsapp_cloud_inbound_message('${WS_A}','${CONN}','${NUMBER}','wamid.x','${"a".repeat(64)}')`,
      `link_whatsapp_cloud_contact_thread('${WS_A}','${CONN}','${NUMBER}','436601111111')`]) {
      fails(db, asUser(USER_A, `select * from public.${call};`), /permission denied for function/u);
      fails(db, claims("anon") + `select * from public.${call};`, /permission denied for function/u);
    }
    fails(db, asUser(USER_A, "select page_access_token_encrypted from public.social_connections;"), /permission denied/u);
    // The identity of a stored message belongs to the server.
    fails(db, asUser(USER_A, "update public.conversation_messages set whatsapp_payload_fingerprint=repeat('b',64) where external_message_id='wamid.eins';"),
      /whatsapp_cloud_message_identity_immutable/u);
    fails(db, asUser(USER_A, `insert into public.conversation_messages(workspace_id,conversation_id,contact_id,direction,content,source_platform,source_type,external_message_id,whatsapp_social_connection_id,whatsapp_phone_number_id,whatsapp_payload_fingerprint)
      select workspace_id,conversation_id,contact_id,'inbound','gefaelscht','whatsapp','whatsapp_messages','wamid.falsch','${CONN}','${NUMBER}',repeat('b',64) from public.conversation_messages limit 1;`),
      /row-level security/u);
    assert.notEqual(run(db, asUser(USER_A, `select count(*) from public.conversation_messages where workspace_id='${WS_A}';`)), "0");
    // The other owner sees nothing of this Workspace.
    assert.equal(run(db, asUser(USER_B, `select count(*) from public.conversation_messages where workspace_id='${WS_A}';`)), "0");
  });

  await t.test("Instagram receipt and ordinary messages work as before", () => {
    const row = `insert into public.conversation_messages(workspace_id,conversation_id,contact_id,direction,content,source_platform,external_message_id)
      select workspace_id,conversation_id,contact_id,'inbound','ig','instagram','ig-1' from public.conversation_messages
       where external_message_id='wamid.eins';`;
    run(db, asUser(USER_A, row));
    fails(db, asService(row), /meta_external_message_unique_idx/u);
    run(db, asUser(USER_A, "update public.conversation_messages set content='ig neu' where external_message_id='ig-1';"));
  });

  await t.test("phone on the contact: new chat, then merge", () => {
    const phone = "+436601111111";
    const [anna, doppelt, ziel] = [id(70), id(71), id(72)];
    run(db, `insert into public.contacts(id,workspace_id,display_name,source_platform,whatsapp_phone)
      values('${anna}','${WS_A}','Anna Nummer','manual','${phone}');
      insert into public.contacts(id,workspace_id,display_name,source_platform) values('${ziel}','${WS_A}','Ziel','manual');`);
    fails(db, asUser(USER_A, `update public.contacts set whatsapp_phone='0660' where id='${anna}';`), /contacts_whatsapp_phone_format/u);
    fails(db, `insert into public.contacts(id,workspace_id,display_name,whatsapp_phone) values('${doppelt}','${WS_A}','D','${phone}');`,
      /contacts_whatsapp_phone_unique_idx/u);
    assert.equal(run(db, asService(`select linked from public.link_whatsapp_cloud_contact_thread('${WS_A}','${CONN}','${NUMBER}','436601111111');`)), "t");
    receive(db, inbound("wamid.anna", "436601111111"));
    assert.equal(run(db, `select contact_id from public.conversation_messages where external_message_id='wamid.anna';`), anna);

    // Merge moves the stored number and the history.
    run(db, asService(`select public.merge_workspace_contacts('${WS_A}','${ziel}',array['${anna}']::uuid[],false,true);`));
    assert.equal(run(db, `select whatsapp_phone from public.contacts where id='${ziel}';`), phone);
    assert.equal(run(db, `select coalesce(whatsapp_phone,'leer') from public.contacts where id='${anna}';`), "leer");
    assert.equal(run(db, `select contact_id from public.conversation_messages where external_message_id='wamid.anna';`), ziel);
    receive(db, inbound("wamid.anna2", "436601111111"));
    assert.equal(run(db, `select contact_id from public.conversation_messages where external_message_id='wamid.anna2';`), ziel);

    // A contact known only from WhatsApp: its number comes from the handle.
    const source = run(db, `select contact_id from public.conversation_messages where external_message_id='wamid.eins';`);
    const target = id(73);
    run(db, `insert into public.contacts(id,workspace_id,display_name,source_platform) values('${target}','${WS_A}','Z2','manual');`);
    run(db, asService(`select public.merge_workspace_contacts('${WS_A}','${target}',array['${source}']::uuid[],false,true);`));
    assert.equal(run(db, `select whatsapp_phone from public.contacts where id='${target}';`), "+436609999999");

    // A different number at the target stays; the other one goes into the notes.
    const second = id(74);
    run(db, `insert into public.contacts(id,workspace_id,display_name,source_platform,whatsapp_phone) values('${second}','${WS_A}','Z3','manual','+436602222222');`);
    run(db, asService(`select public.merge_workspace_contacts('${WS_A}','${second}',array['${target}']::uuid[],false,true);`));
    assert.equal(run(db, `select whatsapp_phone || ' ' || (internal_notes like '%Weitere WhatsApp-Nummer aus der Quelle: +436609999999%')
      from public.contacts where id='${second}';`), "+436602222222 true");
  });

  await t.test("a contact with WhatsApp history can be deleted, as the app does it", () => {
    const gone = inbound("wamid.weg", "436603333333");
    receive(db, gone);
    const contact = run(db, "select contact_id from public.conversation_messages where external_message_id='wamid.weg';");
    run(db, asService(sendLog("whatsapp_cloud_send_requests", threadOf("436603333333"), 63)));
    run(db, asService(`delete from public.contacts where id='${contact}' and workspace_id='${WS_A}';`));
    assert.equal(run(db, "select count(*) from public.conversation_messages where external_message_id='wamid.weg';"), "0");
    assert.equal(run(db, `select status || ' ' || (conversation_message_id is null)::text from public.whatsapp_cloud_webhook_receipts where external_message_id='${receiptOf("wamid.weg")}';`),
      "stored true");
    assert.equal(run(db, `select count(*) from public.whatsapp_cloud_send_requests where request_key='${id(63)}';`), "0");
    // A late second delivery does not bring the message back.
    assert.equal(claim(db, gone)[2], "duplicate");
    assert.equal(claim(db, {...gone, fingerprint: "0".repeat(64)})[2], "conflict");
  });

  await t.test("the 50-message limit of Production also works with receipts", () => {
    run(db, `do $$ begin for n in 1..51 loop insert into public.conversation_messages(workspace_id,conversation_id,contact_id,direction,content,source_platform,created_at)
      select workspace_id,conversation_id,contact_id,'inbound','f'||n,'whatsapp',now()+make_interval(secs=>n) from public.conversation_messages
       where external_message_id='wamid.anna' or content='f1' limit 1; end loop; end $$;`);
    assert.equal(run(db, "select count(*) from public.conversation_messages where external_message_id='wamid.anna';"), "0");
    assert.equal(run(db, `select status || ' ' || (conversation_message_id is null)::text from public.whatsapp_cloud_webhook_receipts where external_message_id='${receiptOf("wamid.anna")}';`),
      "stored true");
    // Known limit: a late delivery that is older than the 50 newest messages is
    // removed by that trigger at once, so the store call fails and keeps nothing.
    const late = inbound("wamid.verspaetet", "436601111111");
    const [receipt, lease] = claim(db, late);
    assert.throws(() => store(db, late, receipt, lease),
      (error) => /whatsapp_cloud_receipt_message_workspace_fk/u.test(String(error.stderr)));
    assert.equal(run(db, "select count(*) from public.conversation_messages where external_message_id='wamid.verspaetet';"), "0");
    // A message that belongs to the newest 50 is received as usual.
    run(db, "update public.conversation_messages set created_at = created_at - interval '1 day' where content ~ '^f[0-9]+$';");
    receive(db, inbound("wamid.nachher", "436601111111"));
  });

  await t.test("a connection with history cannot be deleted, an account can", () => {
    fails(db, `delete from public.social_connections where id='${CONN}';`,
      /conversation_messages_whatsapp_connection_workspace_fk/u);
    const other = `${db}_account`;
    run("postgres", `create database ${other} template ${db};`);
    // The author also wrote into a Workspace that meanwhile belongs to B.
    run(other, `update public.workspaces set owner_user_id='${USER_B}' where id='${WS_A}';
      delete from auth.users where id='${USER_A}';`);
    assert.equal(run(other, "select count(*) from public.whatsapp_cloud_send_requests where created_by is not null;"), "0");
    run(other, `delete from auth.users where id='${USER_B}';`);
    for (const table of ["workspaces", "contacts", "conversations", "conversation_messages", "social_connections",
      "whatsapp_cloud_webhook_receipts", "whatsapp_cloud_send_requests", "meta_reply_send_requests"]) {
      assert.equal(run(other, `select count(*) from public.${table};`), "0", table);
    }
  });

  await t.test("way back, in reverse order", async () => {
    const applied = footprint(db);
    // The Instagram way back depends on both later files.
    fails(db, TARGET + controlled(`${INSTAGRAM}_rollback`), /rollback_reply_log_first/u);
    const dependent = `${db}_dependency`;
    run("postgres", `create database ${dependent} template ${db};`);
    run(dependent, controlled(`${REPLY}_rollback`));
    const withoutReply = footprint(dependent);
    fails(dependent, TARGET + controlled(`${INSTAGRAM}_rollback`), /cannot drop index.*because other objects depend on it/su);
    assert.equal(footprint(dependent), withoutReply);

    fails(db, TARGET + controlled(`${WHATSAPP}_rollback`), /whatsapp_disconnect_first/u);
    assert.equal(footprint(db), applied);
    assert.equal(run(db, asService(`select disconnected from public.disconnect_whatsapp_cloud_inbound_connection('${WS_A}','${CONN}');`)), "t");
    const texts = run(db, "select count(*) || ' ' || md5(string_agg(content, ',' order by id)) from public.conversation_messages;");
    fails(db, TARGET + controlled(`${WHATSAPP}_rollback`), /whatsapp_phone_numbers_present: [1-9]/u);
    run(db, TARGET + FORCED + controlled(`${WHATSAPP}_rollback`));
    assert.equal(run(db, "select count(*) || ' ' || md5(string_agg(content, ',' order by id)) from public.conversation_messages;"), texts);
    const schema = (value) => value.split("\n").filter((line) => !line.startsWith("n:")).join("\n");
    assert.equal(schema(footprint(db)), schema(replyState));
    rollback(db);
    assert.equal(schema(footprint(db)), schema(replyState));
    let contract = payload(db);
    assert.deepEqual(delta(initialContract, contract), {whatsapp: [0, 0, 0, 0, 0], definer: 0, restricted: 0});
    await accepts(initialContract, contract);
    // With stored WhatsApp messages the forward file refuses on purpose.
    fails(db, TARGET + controlled(WHATSAPP), /existing_message_requires_identity_review/u);
    assert.equal(schema(footprint(db)), schema(replyState));

    run(db, controlled(`${REPLY}_rollback`));
    assert.equal(schema(footprint(db)), schema(start));
    contract = payload(db);
    assert.deepEqual(unchangedPart(contract), unchangedPart(initialContract));
    await accepts(initialContract, contract);
    run(db, TARGET + controlled(`${INSTAGRAM}_rollback`));
  });

  await t.test("without WhatsApp messages: back and in again", () => {
    const other = `${db}_again`;
    build(other);
    run(other, controlled(REPLY));
    const before = footprint(other);
    apply(other);
    const applied = footprint(other);
    rollback(other);
    assert.equal(footprint(other), before);
    apply(other);
    assert.equal(footprint(other), applied);
  });

  await t.test("a database with the earlier receive functions is aligned", async () => {
    const other = `${db}_align`;
    build(other);
    run(other, controlled(REPLY));
    // The state of a database that runs 20260817230000: the rollback file of the
    // alignment restores exactly these two functions.
    apply(other);
    run(other, STAGING + controlled(`${ALIGN}_rollback`));
    run(other, connect);
    const message = inbound("wamid.alt", "436604444444");
    receive(other, message);
    const stored = "select external_message_id from public.whatsapp_cloud_webhook_receipts order by 1;";
    assert.equal(run(other, stored), "wamid.alt");
    await accepts(initialContract, payload(other));
    assert.equal(payload(other).whatsapp_foundation_match_count, 5);
    const old = footprint(other);
    fails(other, TARGET + controlled(ALIGN), /whatsapp_receipt_hash_target_not_confirmed/u);
    assert.equal(footprint(other), old);

    run(other, STAGING + controlled(ALIGN));
    run(other, STAGING + controlled(ALIGN));
    assert.equal(run(other, stored), receiptOf("wamid.alt"));
    assert.equal(claim(other, message)[2], "duplicate");
    assert.equal(run(other, asService("select ready from public.whatsapp_cloud_inbound_schema_state();")), "t");
    await accepts(initialContract, payload(other));
    assert.equal(payload(other).whatsapp_foundation_match_count, 5);

    run(other, STAGING + controlled(`${ALIGN}_rollback`));
    assert.equal(footprint(other), old);
    assert.equal(run(other, stored), receiptOf("wamid.alt"));
    // The old function claims a redelivery again and finds the stored message.
    const [receipt, lease, outcome] = claim(other, message);
    assert.equal(outcome, "claimed");
    assert.equal(store(other, message, receipt, lease), "duplicate");
  });
});

// Native PG17 proof for the analysis-disabled notice: the real account deletion
// cascade, owner-only rights and the rollback. Disposable database only.
import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { promisify } from "node:util";

const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
const enabled = process.env.FANMIND_CREATOR_PG17_REQUIRED === "true";
const database = "fanmind_analysis_notice_ci";
function run(query, db = database) {
  assert.match(container, /^[0-9a-f]{12,64}$/u);
  return execFileSync("docker", ["exec", "-i", container, "psql", "-X", "-q", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-At"], { input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}
const runAsync = (query) => promisify(execFile)("docker", ["exec", container, "psql", "-X", "-q", "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1", "-At", "-c", query], { encoding: "utf8", timeout: 30_000 });
// A second session that keeps its transaction, and so its locks, open.
const sessions = new Set();
async function hold(query) {
  const child = spawn("docker", ["exec", "-i", container, "psql", "-X", "-q", "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1", "-At"], { stdio: ["pipe", "pipe", "pipe"] });
  sessions.add(child);
  let output = "";
  let errors = "";
  child.stderr.on("data", (chunk) => { errors += chunk; });
  const closed = new Promise((resolve) => child.on("close", (code) => resolve(code)));
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (chunk) => { output += chunk; if (output.includes("HELD")) resolve(); });
    child.on("close", () => reject(new Error(`lock session ended early: ${errors}`)));
    child.stdin.write(`set statement_timeout = '30s';\nbegin;\n${query};\n\\echo HELD\n`);
  });
  return async (rest = "") => {
    child.stdin.end(`${rest}\ncommit;\n`);
    assert.equal(await closed, 0, errors);
  };
}
const file = (name) => readFileSync(`supabase/controlled/${name}.sql`, "utf8");

const HELPER = "00000000-0000-4000-8000-000000000001"; // confirmed analyses elsewhere, gets deleted
const OWNER = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";
const MEMBER = "00000000-0000-4000-8000-000000000004";
const AFFECTED = "aaaaaaaa-0000-4000-8000-000000000002"; // OWNER, analyses on
const UNTOUCHED = "aaaaaaaa-0000-4000-8000-000000000003"; // OTHER, analyses off
const OWN = "aaaaaaaa-0000-4000-8000-000000000001"; // HELPER's own

// The settings table is taken verbatim from the repository migration.
const settings = readFileSync("supabase/migrations/20260803120000_meta_content_intelligence_foundation.sql", "utf8")
  .match(/create table if not exists public\.workspace_analysis_settings \([\s\S]*?\r?\n\);/u)[0];

const BASE = `do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth,public to authenticated,anon,service_role;
grant execute on function auth.uid() to authenticated,anon;
create table public.workspaces(id uuid primary key,owner_user_id uuid not null references auth.users(id) on delete cascade);
create table public.workspace_members(workspace_id uuid references public.workspaces(id) on delete cascade,user_id uuid references auth.users(id) on delete cascade);
grant select on public.workspaces,public.workspace_members to authenticated;
alter table public.workspaces enable row level security;
create policy member_read on public.workspaces for select to authenticated using(owner_user_id=auth.uid() or exists(select 1 from public.workspace_members m where m.workspace_id=id and m.user_id=auth.uid()));
${settings}
insert into auth.users values('${HELPER}'),('${OWNER}'),('${OTHER}'),('${MEMBER}');
insert into public.workspaces values('${OWN}','${HELPER}'),('${AFFECTED}','${OWNER}'),('${UNTOUCHED}','${OTHER}');
insert into public.workspace_members values('${AFFECTED}','${MEMBER}');
insert into public.workspace_analysis_settings(workspace_id) values('${UNTOUCHED}');
update public.workspace_analysis_settings set confirmed_by='${HELPER}', confirmed_at=now() where workspace_id='${UNTOUCHED}';`;

const CONFIRMED = "legal_basis_status='confirmed',transparency_status='confirmed',data_processing_agreement_status='confirmed',retention_status='confirmed',data_subject_rights_status='confirmed'";
const enable = (workspace, user) => `insert into public.workspace_analysis_settings(workspace_id) values('${workspace}') on conflict do nothing;
update public.workspace_analysis_settings set ${CONFIRMED}, confirmed_by='${user}', confirmed_at=now(), fan_analysis_enabled=true where workspace_id='${workspace}';`;
// As in Supabase: the tables belong to a role without superuser rights, and the
// Auth role that deletes accounts has no rights in public at all. Superuser
// deletions would hide a missing right of a SECURITY INVOKER trigger.
const ROLES = `do $$ begin
 if not exists(select 1 from pg_roles where rolname='notice_table_owner') then create role notice_table_owner nologin nosuperuser bypassrls; end if;
 if not exists(select 1 from pg_roles where rolname='notice_auth_admin') then create role notice_auth_admin nologin nosuperuser; end if;
end $$;
grant usage on schema auth to notice_table_owner,notice_auth_admin;
grant references,select on auth.users to notice_table_owner;
grant execute on function auth.uid() to notice_table_owner;
grant select,delete on auth.users to notice_auth_admin;
do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='public' loop
  execute format('alter table public.%I owner to notice_table_owner', t.tablename);
 end loop;
end $$;
grant select,insert,update,delete on public.workspaces,public.workspace_analysis_settings to service_role;`;
const AUTH = "set role notice_auth_admin;";
const notices = () => run("select coalesce(string_agg(workspace_id::text, ',' order by workspace_id::text), '') from public.workspace_analysis_disabled_notices;");
const as = (user, query) => run(`set role authenticated; set request.jwt.claim.sub = '${user}'; ${query}`);
const countAs = (user) => as(user, "select count(*) from public.workspace_analysis_disabled_notices;");

test("native PG17 analysis-disabled notice: cascade, owner-only rights, re-enable and rollback", { skip: !enabled }, () => {
  run(`drop database if exists ${database} with (force);`, "postgres");
  run(`create database ${database};`, "postgres");
  try {
    run(BASE);
    run(file("20261230120000_account_deletion_restrict_release"));
    run(file("20261231120000_analysis_disabled_notice"));
    run(file("20261231120000_analysis_disabled_notice")); // idempotent
    run(ROLES);
    // The database backup accepts no further SECURITY DEFINER function in public.
    assert.equal(run("select count(*) from pg_proc where pronamespace='public'::regnamespace and prosecdef;"), "0");

    run(enable(AFFECTED, HELPER) + enable(OWN, HELPER));
    // A direct update is still rejected by the CHECK and records nothing.
    assert.throws(() => run(`update public.workspace_analysis_settings set confirmed_by=null where workspace_id='${AFFECTED}';`));
    assert.equal(notices(), "");

    run(`${AUTH} delete from auth.users where id='${HELPER}';`);
    // Only the foreign workspace that lost an enabled analysis.
    assert.equal(notices(), AFFECTED);
    assert.equal(run(`select fan_analysis_enabled from public.workspace_analysis_settings where workspace_id='${AFFECTED}';`), "f");
    assert.equal(run("select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_name='workspace_analysis_disabled_notices';"), "id,workspace_id,disabled_at");

    // Owner only.
    assert.equal(countAs(OWNER), "1");
    assert.equal(countAs(OTHER), "0");
    assert.equal(countAs(MEMBER), "0");
    for (const user of [OTHER, MEMBER]) {
      as(user, "delete from public.workspace_analysis_disabled_notices;");
      assert.equal(notices(), AFFECTED);
    }
    assert.throws(() => run("set role anon; select * from public.workspace_analysis_disabled_notices;"), /permission denied/u);
    assert.throws(() => as(OWNER, `insert into public.workspace_analysis_disabled_notices values('${UNTOUCHED}');`), /permission denied/u);
    assert.throws(() => as(OWNER, "update public.workspace_analysis_disabled_notices set disabled_at=now();"), /permission denied/u);

    // Dismissed by the owner.
    as(OWNER, "delete from public.workspace_analysis_disabled_notices;");
    assert.equal(notices(), "");

    // Disappears when the server switches the analyses on again.
    const confirmerLeaves = () => run(`insert into auth.users values('${HELPER}') on conflict do nothing;` + enable(AFFECTED, HELPER) + `${AUTH} delete from auth.users where id='${HELPER}';`);
    run(enable(AFFECTED, OTHER));
    confirmerLeaves();
    assert.equal(notices(), AFFECTED);
    run("set role service_role;" + enable(AFFECTED, OWNER));
    assert.equal(notices(), "");

    // The notice goes with its workspace, whoever deletes it.
    for (const role of ["service_role", "notice_table_owner"]) {
      run(`insert into public.workspaces values('${AFFECTED}','${OWNER}') on conflict do nothing;`);
      confirmerLeaves();
      assert.equal(notices(), AFFECTED);
      run(`set role ${role}; delete from public.workspaces where id='${AFFECTED}';`);
      assert.equal(notices(), "");
    }
    // Also with its owner's account.
    run(`insert into public.workspaces values('${AFFECTED}','${OWNER}');`);
    confirmerLeaves();
    run(`${AUTH} delete from auth.users where id='${OWNER}';`);
    assert.equal(notices(), "");

    run(file("20261231120000_analysis_disabled_notice_rollback"));
    run(file("20261231120000_analysis_disabled_notice_rollback"));
    assert.equal(run("select to_regclass('public.workspace_analysis_disabled_notices') is null;"), "t");
    // Account deletion keeps working without the notice.
    run(`insert into auth.users values('${HELPER}');` + enable(UNTOUCHED, HELPER) + `delete from auth.users where id='${HELPER}';`);
    assert.equal(run(`select fan_analysis_enabled from public.workspace_analysis_settings where workspace_id='${UNTOUCHED}';`), "f");
  } finally {
    run(`drop database if exists ${database} with (force);`, "postgres");
  }
});

// An earlier draft removed the notices by a definer trigger on workspaces.
const EARLIER_DRAFT = `create or replace function public.remove_analysis_disabled_notices()
returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  delete from public.workspace_analysis_disabled_notices where workspace_id = old.id;
  return null;
end $f$;
create trigger workspaces_remove_analysis_disabled_notices after delete on public.workspaces
  for each row execute function public.remove_analysis_disabled_notices();`;

test("native PG17 analysis-disabled notice: the trigger of an earlier draft is replaced and rolled back", { skip: !enabled }, () => {
  run(`drop database if exists ${database} with (force);`, "postgres");
  run(`create database ${database};`, "postgres");
  const earlierTriggers = () => run("select count(*) from pg_trigger where tgname='workspaces_remove_analysis_disabled_notices';");
  try {
    run(BASE);
    run(file("20261230120000_account_deletion_restrict_release"));
    run(file("20261231120000_analysis_disabled_notice"));
    run(EARLIER_DRAFT);
    run(file("20261231120000_analysis_disabled_notice"));
    assert.equal(earlierTriggers(), "0");
    assert.equal(run("select count(*) from pg_proc where pronamespace='public'::regnamespace and prosecdef;"), "0");
    run(`delete from public.workspaces where id='${AFFECTED}';`);

    run(EARLIER_DRAFT);
    run(file("20261231120000_analysis_disabled_notice_rollback"));
    assert.equal(earlierTriggers(), "0");
    assert.equal(run("select to_regprocedure('public.remove_analysis_disabled_notices()') is null;"), "t");
    run(`delete from public.workspaces where id='${UNTOUCHED}';`);
  } finally {
    run(`drop database if exists ${database} with (force);`, "postgres");
  }
});

// The notice must never make an account deletion fail or wait.
test("native PG17 analysis-disabled notice: account deletion neither waits nor deadlocks", { skip: !enabled, timeout: 300_000 }, async () => {
  run(`drop database if exists ${database} with (force);`, "postgres");
  run(`create database ${database};`, "postgres");
  try {
    run(BASE);
    run(file("20261230120000_account_deletion_restrict_release"));
    run(file("20261231120000_analysis_disabled_notice"));
    run(ROLES);
    const seed = () => run(`insert into auth.users values('${HELPER}'),('${OWNER}') on conflict do nothing;
insert into public.workspaces values('${AFFECTED}','${OWNER}') on conflict do nothing;
delete from public.workspace_analysis_disabled_notices;` + enable(AFFECTED, HELPER));
    // Any wait for a lock fails the deletion instead of passing late.
    const remove = (user) => run(`${AUTH} set lock_timeout = '500ms'; delete from auth.users where id='${user}';`);
    const rows = () => run(`select count(*) from public.workspace_analysis_disabled_notices where workspace_id='${AFFECTED}';`);

    // Workspace row locked, and its holder then writes the settings row: with a
    // lock on the Workspace this waited or deadlocked.
    seed();
    let release = await hold(`select 1 from public.workspaces where id='${AFFECTED}' for update`);
    remove(HELPER);
    await release(`update public.workspace_analysis_settings set updated_at=now() where workspace_id='${AFFECTED}';`);
    assert.equal(rows(), "1");

    // The owner is dismissing an older notice and has not committed yet.
    seed();
    run(`insert into public.workspace_analysis_disabled_notices(workspace_id) values('${AFFECTED}');`);
    release = await hold("delete from public.workspace_analysis_disabled_notices");
    remove(HELPER);
    await release();
    assert.equal(rows(), "1");

    // The same while the Workspace goes with its owner's account.
    release = await hold("delete from public.workspace_analysis_disabled_notices");
    remove(OWNER);
    await release();
    assert.equal(rows(), "0");

    // Owner and confirmer deleted at the same time.
    for (let round = 0; round < 30; round += 1) {
      seed();
      await Promise.all([OWNER, HELPER].map((user) => runAsync(`${AUTH} delete from auth.users where id='${user}'`)));
      assert.equal(run(`select count(*) from auth.users where id in ('${OWNER}','${HELPER}');`), "0");
      assert.equal(rows(), "0");
    }
  } finally {
    // After a failed assertion a session may still be open; psql ends with its input.
    for (const child of sessions) child.stdin.end();
    run(`drop database if exists ${database} with (force);`, "postgres");
  }
});

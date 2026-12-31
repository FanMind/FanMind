// Native PG17 proof: two concurrent Auth user deletions no longer deadlock,
// the rollback works and the monthly evidence accepts only the exact state.
// Disposable database only.
import assert from "node:assert/strict";
import {execFile, execFileSync, spawn} from "node:child_process";
import {readFileSync} from "node:fs";
import test from "node:test";
import {promisify} from "node:util";

import {sha256} from "../scripts/operations/monthly-release-control.mjs";
import {monthlySqlQueries} from "../scripts/operations/monthly-release-sql-verify.mjs";

const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
const enabled = process.env.FANMIND_CREATOR_PG17_REQUIRED === "true";
const DB = "fanmind_deletion_serialize_ci";
const FIX = "20261231140000_account_deletion_serialize";
const controlled = (name) => readFileSync(`supabase/controlled/${name}.sql`, "utf8");
const args = (db) => ["exec", "-i", container, "psql", "-X", "-q", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose", "-At"];

function run(query, db = DB) {
  assert.match(container, /^[0-9a-f]{12,64}$/u);
  return execFileSync("docker", args(db), {input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout: 60_000}).trim();
}
function fails(query, pattern) {
  assert.throws(() => run(query), (error) => pattern.test(String(error.stderr)), `expected ${pattern}`);
}
// Resolves with the error text of a session, or "" when it succeeded.
function session(query) {
  const pending = promisify(execFile)("docker", args(DB), {encoding: "utf8", timeout: 60_000});
  pending.child.stdin.end(query);
  return pending.then(() => "", (error) => String(error.stderr));
}

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [USER_A, USER_B, WS_A, WS_B] = [id(1), id(2), id(11), id(12)];

// The settings table is taken verbatim from the repository migration.
const settings = readFileSync("supabase/migrations/20260803120000_meta_content_intelligence_foundation.sql", "utf8")
  .match(/create table if not exists public\.workspace_analysis_settings \([\s\S]*?\r?\n\);/u)[0];

// deletion_admin deletes like the Auth service: no rights in schema public.
// The pause holds each deletion right after ON DELETE SET NULL has locked the
// other's settings row, so both cascades overlap and the deadlock is deterministic.
const BASE = `do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
 if not exists(select 1 from pg_roles where rolname='deletion_admin') then create role deletion_admin nologin; end if;
end $$;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
create table public.workspaces(id uuid primary key, owner_user_id uuid not null references auth.users(id) on delete cascade);
${settings}
grant usage on schema auth to deletion_admin;
grant select, delete on auth.users to deletion_admin;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create function public.pause() returns trigger language plpgsql as 'begin perform pg_sleep(0.7); return new; end';
create trigger pause before update on public.workspace_analysis_settings for each row execute function public.pause();`;

const seed = () => run(`delete from auth.users;
 insert into auth.users(id) values('${USER_A}'),('${USER_B}');
 insert into public.workspaces(id,owner_user_id) values('${WS_A}','${USER_A}'),('${WS_B}','${USER_B}');
 insert into public.workspace_analysis_settings(workspace_id,confirmed_by) values('${WS_A}','${USER_B}'),('${WS_B}','${USER_A}');`);
const remove = (user) => `set role deletion_admin; delete from auth.users where id='${user}';`;
const removeBoth = () => Promise.all([session(remove(USER_A)), session(remove(USER_B))]);
const left = () => Number(run("select count(*) from auth.users;"));
const objects = () => run(`select (select count(*) from pg_trigger where tgname='fanmind_serialize_account_deletion')
 ||','||(select count(*) from pg_proc where proname='serialize_account_deletion');`);

// The monthly release evidence query, run as the collector runs it.
const proofSql = (drift = "") => {
  const [check] = monthlySqlQueries("account_deletion_serialize");
  return [check, `begin; ${drift} set local row_security=off; set local search_path=pg_catalog,public; ${check.query} rollback;`];
};
function monthlyProof(drift) {
  const [check, query] = proofSql(drift);
  return check.accept(run(query));
}

test("native PG17 serialization of concurrent Auth user deletions", {skip: !enabled}, async (t) => {
  t.after(() => {
    run(`drop database if exists ${DB} with (force);`, "postgres");
    run("drop role if exists deletion_admin; drop role if exists deletion_non_owner;", "postgres");
  });
  run(`create database ${DB};`, "postgres");
  run(BASE);

  await t.test("without the script one of two deletions deadlocks", async () => {
    seed();
    const results = await removeBoth();
    assert.equal(results.filter((error) => error === "").length, 1, results.join("\n"));
    assert.equal(results.filter((error) => /40P01/u.test(error)).length, 1, results.join("\n"));
    assert.equal(left(), 1);
    assert.equal(monthlyProof(), false, "monthly evidence must block before the script");
  });

  await t.test("applied twice, both deletions succeed", async () => {
    run(controlled(FIX));
    run(controlled(FIX));
    assert.equal(objects(), "1,1");
    for (let round = 0; round < 3; round += 1) {
      seed();
      assert.deepEqual(await removeBoth(), ["", ""]);
      assert.equal(left(), 0);
      assert.equal(run("select count(*) from public.workspaces;"), "0");
    }
  });

  await t.test("monthly evidence accepts only the exact installed state", () => {
    const body = controlled(FIX).match(/as \$function\$([^]*?)\$function\$;/u)[1].replaceAll("\r\n", "\n");
    assert.ok(proofSql()[1].includes(sha256(body)));
    assert.equal(monthlyProof(), true);
    const fn = "public.serialize_account_deletion()";
    const trigger = "fanmind_serialize_account_deletion";
    const recreate = (timing, level, when = "") => `create or replace trigger ${trigger} ${timing} delete on auth.users for each ${level} ${when} execute function ${fn};`;
    for (const drift of [
      `grant execute on function ${fn} to anon;`,
      `grant execute on function ${fn} to authenticated;`,
      `grant execute on function ${fn} to service_role;`,
      `grant execute on function ${fn} to public;`,
      `alter function ${fn} security definer;`,
      `alter function ${fn} set search_path = public;`,
      `alter function ${fn} set lock_timeout = '9s';`,
      `alter function ${fn} reset lock_timeout;`,
      `alter function ${fn} strict;`,
      `create role monthly_probe_owner nologin; grant create on schema public to monthly_probe_owner; alter function ${fn} owner to monthly_probe_owner;`,
      "create or replace function public.serialize_account_deletion() returns trigger language plpgsql security invoker set search_path = '' set lock_timeout = '8s' as $f$ begin return null; end $f$;",
      `alter table auth.users disable trigger ${trigger};`,
      `alter table auth.users enable replica trigger ${trigger};`,
      recreate("after", "statement"),
      recreate("before", "row"),
      recreate("before", "statement", "when (current_user <> 'x')"),
      `drop trigger ${trigger} on auth.users;`,
    ]) assert.equal(monthlyProof(drift), false, drift);
    assert.equal(monthlyProof(), true, "every probe is rolled back");
  });

  await t.test("a deletion waiting too long aborts completely", async () => {
    seed();
    const holder = spawn("docker", args(DB), {stdio: ["pipe", "ignore", "ignore"]});
    const closed = new Promise((resolve) => holder.once("exit", resolve));
    holder.stdin.end(`begin; delete from auth.users where id='${USER_B}'; select pg_sleep(12); commit;`);
    let held = false;
    for (let attempt = 0; attempt < 100 && !held; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      held = run("select count(*) from pg_stat_activity where datname=current_database() and wait_event='PgSleep' and query like '%pg_sleep(12)%' and pid<>pg_backend_pid();") === "1";
    }
    assert.ok(held);
    assert.match(await session(remove(USER_A)), /55P03/u);
    assert.equal(run(`select count(*) from public.workspaces where id='${WS_A}';`), "1");
    await closed;
    assert.equal(await session(remove(USER_A)), "");
    assert.equal(left(), 0);
  });

  await t.test("rollback removes both objects, twice, and keeps the rows", async () => {
    seed();
    run(controlled(`${FIX}_rollback`));
    assert.equal(monthlyProof(), false, "monthly evidence must block after the rollback");
    run(controlled(`${FIX}_rollback`));
    assert.equal(objects(), "0,0");
    assert.equal(left(), 2);
  });

  await t.test("without ownership of auth.users: apply works, rollback changes nothing", () => {
    run(`create role deletion_non_owner nologin;
      grant usage on schema auth to deletion_non_owner;
      grant trigger on auth.users to deletion_non_owner;
      grant usage, create on schema public to deletion_non_owner;`);
    const as = "set role deletion_non_owner;\n";
    run(as + controlled(FIX));
    assert.equal(objects(), "1,1");
    fails(as + controlled(`${FIX}_rollback`), /must be owner of relation users/u);
    assert.equal(objects(), "1,1");
    // The emergency statement from the rollback header.
    const emergency = controlled(`${FIX}_rollback`).replaceAll("\r\n", "\n")
      .match(/^--   create or replace function[^]*?return null; end \$function\$;$/mu)[0].replace(/^-- {3}/gmu, "");
    run(as + emergency);
    assert.equal(run("select prosrc not like '%advisory%' from pg_proc where proname='serialize_account_deletion';"), "t");
    run(`drop owned by deletion_non_owner cascade;`);
    assert.equal(objects(), "0,0");
  });
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertApplySource, assertProductionRequest, installProductionSchema } from "../scripts/operations/capacity-production-schema.mjs";
import { DEFINITION, WORKFLOW, catalogueSql, freeAccessCodesQueries, packageSha256 } from "../scripts/operations/free-access-codes-production-schema.mjs";
import { REQUIRED_MAIN_CHECKS, REQUIRED_PR_CHECKS } from "../scripts/operations/production-release-preflight.mjs";

const sha = "a".repeat(40);
const request = {
  CAPACITY_ACTION: "verify", CONFIRMATION: "free-access-codes-production-verify", PACKAGE_SHA256: packageSha256(),
  REVIEWED_COMMIT: sha, EXPECTED_LIVE: "b".repeat(40), GITHUB_SHA: sha, GITHUB_RUN_ID: "10", GITHUB_RUN_ATTEMPT: "1",
  GITHUB_REPOSITORY: "FanMind/FanMind", GITHUB_REF: "refs/heads/main", GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_ACTOR_ID: "270165082",
  FANMIND_RUNTIME_ENVIRONMENT: "production", NEXT_PUBLIC_APP_URL: "https://fanmind.ch",
  NEXT_PUBLIC_SUPABASE_URL: "https://drqkpdvtbbrrdwmtrodz.supabase.co", FANMIND_ADMIN_EMAILS: "owner@example.invalid",
  FANMIND_BACKUP_DB_HOST: "aws-0-eu-west-3.pooler.supabase.com", FANMIND_BACKUP_DB_USER: "postgres.drqkpdvtbbrrdwmtrodz",
  FANMIND_BACKUP_DB_NAME: "postgres", FANMIND_BACKUP_PGPASSFILE: "/etc/fanmind-backup/pgpass",
};

test("the voucher table accepts only its own confirmed production request while vouchers are off", () => {
  const ask = (patch = {}) => assertProductionRequest({ ...request, ...patch }, DEFINITION);
  assert.doesNotThrow(() => ask());
  const apply = { CAPACITY_ACTION: "apply", CONFIRMATION: "free-access-codes-production-apply" };
  assert.doesNotThrow(() => ask(apply));
  for (const patch of [
    { CAPACITY_ACTION: "apply" }, { ...apply, CONFIRMATION: "capacity-schema-production-apply" }, { ...apply, GITHUB_RUN_ATTEMPT: "2" },
    { PACKAGE_SHA256: "c".repeat(64) }, { REVIEWED_COMMIT: "c".repeat(40) }, { GITHUB_ACTOR_ID: "1" }, { GITHUB_REF: "refs/heads/feature" },
    { FANMIND_RUNTIME_ENVIRONMENT: "staging" }, { NEXT_PUBLIC_SUPABASE_URL: "https://vshyhvgcmrlagvfnvomc.supabase.co" },
    { FANMIND_FREE_ACCESS_CODES_ENABLED: "true" },
  ]) assert.throws(() => ask(patch), JSON.stringify(patch));
  assert.throws(() => assertProductionRequest(request), "the credit installer refuses a voucher request");
});

test("an apply needs the merged source and green checks from its own workflow", async () => {
  const head = "d".repeat(40);
  const repository = { full_name: "FanMind/FanMind" };
  const check = (run = {}, conclusion = "success") => assertApplySource(request, async path => {
    if (path.includes("/check-runs")) {
      const names = path.includes(head) ? REQUIRED_PR_CHECKS : REQUIRED_MAIN_CHECKS;
      return { total_count: names.length, check_runs: names.map((name, index) => ({ id: index + 1, name, status: "completed", conclusion,
        app: { slug: "github-actions" }, check_suite: { id: 1 } })) };
    }
    if (path === "branches/main") return { protected: true, commit: { sha } };
    if (path === "actions/runs/10") return { head_sha: sha, path: WORKFLOW, event: "workflow_dispatch", run_attempt: 1, actor: { id: 270165082 }, check_suite_id: 99, ...run };
    assert.equal(path, `commits/${sha}/pulls?per_page=100`);
    return [{ merge_commit_sha: sha, merged_at: "2027-01-01T00:00:00Z", base: { ref: "main" }, head: { sha: head, repo: repository } }];
  }, Date.now(), DEFINITION);
  await assert.doesNotReject(check());
  await assert.rejects(check({}, "failure"));
  await assert.rejects(check({ path: ".github/workflows/capacity-schema-production.yml" }));
});

test("the voucher workflow is manual, owner-only and starts with a read-only check", () => {
  const source = readFileSync(WORKFLOW, "utf8");
  assert.match(source, /^on:\n {2}workflow_dispatch:/mu);
  assert.doesNotMatch(source, /pull_request|schedule:|\n {2}push:|capacity-schema|restore_run/u);
  assert.match(source, /default: verify/u);
  for (const binding of ["environment: production", "group: fanmind-production-deploy", "github.actor_id == '270165082'", "github.ref == 'refs/heads/main'",
    "needs.source-checks.result == 'success'"]) assert.ok(source.includes(binding), binding);
  assert.doesNotMatch(source.split("\n  schema:")[1], /actions\/checkout|secrets\.|GITHUB_TOKEN/u);
});

const required = process.env.FANMIND_CAPACITY_PG17_REQUIRED === "true";
test("the voucher table installs in one transaction on a Supabase-like PostgreSQL 17", { skip: !required }, async context => {
  const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID;
  assert.match(container ?? "", /^[a-f0-9]{12,64}$/u);
  const database = "fanmind_voucher_production_ci";
  const sql = (input, db = database) => execFileSync("docker", ["--host=unix:///var/run/docker.sock", "exec", "-i", container,
    "psql", "-X", "-qAt", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1"], { input, encoding: "utf8", timeout: 60_000, maxBuffer: 4 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim();
  const last = output => output.split("\n").at(-1);
  sql(`do $$declare r text; begin foreach r in array array['anon','authenticated'] loop
    if not exists(select from pg_roles where rolname=r) then execute format('create role %I nologin',r); end if; end loop;
    if not exists(select from pg_roles where rolname='service_role') then create role service_role nologin; end if; end$$;`, "postgres");
  const bypass = sql("select rolbypassrls from pg_roles where rolname='service_role';", "postgres") === "t";
  sql(`alter role service_role bypassrls; create database ${database};`, "postgres");
  try {
    // Same default privileges as the real project: every new object starts open.
    sql(`alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.role() returns text language sql stable as $$select current_setting('request.jwt.claim.role',true)$$;
      grant usage on schema auth,public to anon,authenticated,service_role;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,raw_user_meta_data jsonb);
      create table public.profiles(id uuid primary key references auth.users,email text,display_name text);
      create table public.workspaces(id uuid primary key default gen_random_uuid(),name text not null,owner_user_id uuid references auth.users,
        created_at timestamptz not null default now(),plan_id text,commercial_option text,setup_fee_cents integer,monthly_fee_cents integer,
        commitment_months integer,billing_status text,billing_provider text,payment_collection_method text,billing_manual_override boolean,
        billing_suspended_at timestamptz,billing_suspended_reason text,billing_retry_count integer,billing_admin_note text,
        billing_last_payment_failed_at timestamptz,billing_next_retry_at timestamptz,billing_grace_until timestamptz,
        subscription_effective_end_at timestamptz,workspace_access_mode text,test_access_flags jsonb not null default '{}',
        payment_terms_version text,stripe_customer_id text,stripe_subscription_id text,stripe_checkout_session_id text,
        stripe_payment_intent_id text,stripe_mandate_id text,last_invoice_id text,billing_updated_at timestamptz,billing_updated_by_user_id uuid);
      create table public.workspace_members(workspace_id uuid references public.workspaces,user_id uuid references auth.users,role text,
        constraint workspace_members_workspace_id_user_id_key unique(workspace_id,user_id));
      create table public.operations_audit_log(id uuid primary key default gen_random_uuid(),created_at timestamptz default now(),
        actor_user_id uuid,actor_email text,action text,target_table text,target_id uuid,severity text,outcome text,metadata jsonb);
      alter table public.workspaces enable row level security; alter table public.workspace_members enable row level security;
      create table public.admin_operation_jobs(status text);
      create table public.backup_runs(backup_type text,environment text,status text,validation_status text,offsite_status text,finished_at timestamptz);`);
    const queries = freeAccessCodesQueries();
    const state = () => last(sql(queries.verify));
    const backup = (age, validation = "passed", offsite = "uploaded") => sql(`truncate public.backup_runs;
      insert into public.backup_runs values('database','production','succeeded','${validation}','${offsite}',now()-interval '${age}');`);
    const migration = name => sql(readFileSync(`supabase/migrations/${name}.sql`, "utf8"));
    backup("5 minutes");
    assert.equal(state(), "BLOCK", "without the two earlier functions");
    migration("20260915221500_admin_crm_access");
    assert.equal(state(), "BLOCK", "without the second earlier function");
    assert.throws(() => sql(queries.apply));
    migration("20261228220000_account_workspace_provisioning");
    assert.equal(state(), "ABSENT");

    await context.test("an unusable backup or a leftover object leaves nothing behind", () => {
      for (const unusable of [["61 minutes"], ["5 minutes", "failed"], ["5 minutes", "passed", "failed"], ["5 minutes", "passed", "pending"]]) {
        backup(...unusable);
        assert.throws(() => sql(queries.apply), /division by zero/u, unusable.join(" "));
        assert.equal(state(), "ABSENT", unusable.join(" "));
      }
      backup("5 minutes");
      for (const busy of ["claimed", "running"]) {
        sql(`insert into public.admin_operation_jobs values('${busy}');`);
        assert.throws(() => sql(queries.apply), /division by zero/u, `a backup is ${busy}`);
        assert.equal(state(), "ABSENT", busy);
        sql("truncate public.admin_operation_jobs; insert into public.admin_operation_jobs values('succeeded'),('failed'),('queued');");
      }
      for (const [leftover, undo] of [["create table public.free_access_codes(id int)", "drop table public.free_access_codes"],
        ["create function public.set_free_access_ai_limit() returns int language sql as 'select 1'", "drop function public.set_free_access_ai_limit()"]]) {
        sql(`${leftover};`);
        assert.equal(state(), "BLOCK", leftover);
        assert.throws(() => sql(queries.apply), leftover);
        sql(`${undo};`);
      }
      assert.equal(state(), "ABSENT");
    });

    await context.test("the check cannot write, even by mistake", () => {
      assert.match(queries.verify, /^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;/u);
      assert.match(queries.verify, /ROLLBACK;$/u);
      assert.throws(() => sql(queries.verify.replace(/ROLLBACK;$/u, "truncate public.backup_runs; ROLLBACK;")), /read-only transaction/u);
    });

    await context.test("the install matches the reviewed state, repeats safely and detects any later change", () => {
      const installer = action => installProductionSchema(action, { assertUnchanged: () => {}, query: input => last(sql(input)) }, DEFINITION);
      assert.equal(installer("verify"), "ABSENT");
      sql(queries.apply);
      assert.equal(state(), "EXACT", `catalogue ${sql(`begin; set local search_path=pg_catalog,public; select encode(sha256(convert_to((${catalogueSql()})::text,'UTF8')),'hex'); rollback;`)}`);
      assert.equal(installer("apply"), "EXACT", "a second run changes nothing");
      assert.throws(() => sql(queries.apply));
      for (const drift of ["grant select on public.free_access_codes to anon", "grant select(code) on public.free_access_codes to authenticated",
        "alter table public.free_access_codes disable row level security", "create policy p on public.free_access_codes using (true)",
        "alter table public.free_access_codes add column note text", "grant execute on function public.redeem_free_access_code(uuid,text) to anon",
        "alter function public.redeem_free_access_code(uuid,text) security definer", "drop function public.prepare_account_workspace_for_admin_crm(uuid)"]) {
        assert.equal(last(sql(queries.verify.replace(/^BEGIN[^;]*;/u, `BEGIN; ${drift};`))), "BLOCK", drift);
      }
      assert.equal(state(), "EXACT");
      sql("insert into public.free_access_codes(code) values('FM-AAAA-AAAA-AAAA-AAAA');");
      assert.equal(state(), "EXACT", "vouchers themselves do not count as a change");
    });
  } finally {
    sql(`drop database ${database} with(force); ${bypass ? "" : "alter role service_role nobypassrls;"}`, "postgres");
  }
});

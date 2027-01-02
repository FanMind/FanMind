import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertApplySource, assertProductionRequest, installProductionSchema, packageSha256, productionSchemaQueries, WORKFLOW } from "../scripts/operations/capacity-production-schema.mjs";
import { purchaseSchemaQueries } from "../scripts/operations/capacity-purchase-production-schema.mjs";
import { REQUIRED_MAIN_CHECKS, REQUIRED_PR_CHECKS } from "../scripts/operations/production-release-preflight.mjs";

const sha = "a".repeat(40);
const request = {
  CAPACITY_ACTION: "verify", CONFIRMATION: "capacity-schema-production-verify", PACKAGE_SHA256: packageSha256(),
  REVIEWED_COMMIT: sha, EXPECTED_LIVE: "b".repeat(40), GITHUB_SHA: sha, GITHUB_RUN_ID: "10", GITHUB_RUN_ATTEMPT: "1",
  GITHUB_REPOSITORY: "FanMind/FanMind", GITHUB_REF: "refs/heads/main", GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_ACTOR_ID: "270165082",
  FANMIND_RUNTIME_ENVIRONMENT: "production", NEXT_PUBLIC_APP_URL: "https://fanmind.ch",
  NEXT_PUBLIC_SUPABASE_URL: "https://drqkpdvtbbrrdwmtrodz.supabase.co", FANMIND_ADMIN_EMAILS: "owner@example.invalid",
  FANMIND_BACKUP_DB_HOST: "aws-0-eu-west-3.pooler.supabase.com", FANMIND_BACKUP_DB_USER: "postgres.drqkpdvtbbrrdwmtrodz",
  FANMIND_BACKUP_DB_NAME: "postgres", FANMIND_BACKUP_PGPASSFILE: "/etc/fanmind-backup/pgpass",
};

test("production credit schema accepts only the exact confirmed production request with every switch off", () => {
  assert.doesNotThrow(() => assertProductionRequest(request));
  const apply = { ...request, CAPACITY_ACTION: "apply", CONFIRMATION: "capacity-schema-production-apply" };
  assert.doesNotThrow(() => assertProductionRequest(apply));
  assert.throws(() => assertProductionRequest({ ...apply, GITHUB_RUN_ATTEMPT: "2" }));
  for (const patch of [
    { CAPACITY_ACTION: "apply" }, { CAPACITY_ACTION: "rollback" }, { PACKAGE_SHA256: "c".repeat(64) }, { REVIEWED_COMMIT: "c".repeat(40) },
    { GITHUB_ACTOR_ID: "1" }, { GITHUB_REF: "refs/heads/feature" }, { EXPECTED_LIVE: "main" }, { FANMIND_RUNTIME_ENVIRONMENT: "staging" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://vshyhvgcmrlagvfnvomc.supabase.co" }, { FANMIND_BACKUP_DB_USER: "postgres.vshyhvgcmrlagvfnvomc" },
    { FANMIND_PRODUCTION_CAPACITY_CHECKOUT_READY: "true" }, { FANMIND_STRIPE_BILLING_EVENT_LEDGER_ENABLED: "true" },
  ]) assert.throws(() => assertProductionRequest({ ...request, ...patch }), JSON.stringify(patch));
});

test("a production apply needs green checks on the merged source and a restore drill from the last 30 days", async () => {
  const now = Date.parse("2027-01-02T12:00:00Z");
  const checks = names => ({ total_count: names.length, check_runs: names.map((name, index) => ({ id: index + 1, name, status: "completed",
    conclusion: "success", app: { slug: "github-actions" }, check_suite: { id: 1 } })) });
  const repository = { full_name: "FanMind/FanMind" };
  const head = "d".repeat(40);
  const answers = {
    "branches/main": { protected: true, commit: { sha } },
    "actions/runs/10": { head_sha: sha, path: WORKFLOW, event: "workflow_dispatch", run_attempt: 1, actor: { id: 270165082 }, check_suite_id: 99 },
    "actions/runs/20": { id: 20, repository, path: ".github/workflows/restore-drill-database.yml", event: "workflow_dispatch", head_branch: "main",
      status: "completed", conclusion: "success", run_attempt: 1, run_started_at: "2026-12-20T12:00:00Z", updated_at: "2026-12-20T12:10:00Z" },
    [`commits/${sha}/pulls?per_page=100`]: [{ merge_commit_sha: sha, merged_at: "2027-01-01T00:00:00Z", base: { ref: "main" }, head: { sha: head, repo: repository } }],
  };
  const check = (patch = {}, failed) => assertApplySource({ ...request, RESTORE_RUN_ID: "20" }, async path => {
    if (path.includes("/check-runs")) {
      const result = checks(path.includes(head) ? REQUIRED_PR_CHECKS : REQUIRED_MAIN_CHECKS);
      if (failed) result.check_runs[0].conclusion = "failure";
      return result;
    }
    assert.ok(Object.hasOwn(answers, path), path);
    return path in patch ? { ...answers[path], ...patch[path] } : answers[path];
  }, now);
  await assert.doesNotReject(check());
  await assert.rejects(check({}, true));
  await assert.rejects(assertApplySource(request, async () => assert.fail("no read without a restore run"), now));
  for (const patch of [{ conclusion: "failure" }, { run_started_at: "2026-11-20T12:00:00Z", updated_at: "2027-01-02T11:00:00Z" }, { run_started_at: undefined }, { run_started_at: "2027-01-03T12:00:00Z" }, { run_attempt: 2 }, { path: WORKFLOW }, { head_branch: "feature" }])
    await assert.rejects(check({ "actions/runs/20": patch }));
  for (const patch of [{ path: "other.yml" }, { run_attempt: 2 }]) await assert.rejects(check({ "actions/runs/10": patch }));
});

test("the production installer stops on partial objects, repeats safely and rechecks the host around the write", () => {
  const run = (action, states) => {
    const writes = [];
    let guards = 0;
    const result = installProductionSchema(action, { assertUnchanged: () => { guards++; }, query: (sql, write) => write ? writes.push(sql) : states.shift() });
    return { result, writes: writes.length, guards };
  };
  assert.deepEqual(run("verify", ["ABSENT"]), { result: "ABSENT", writes: 0, guards: 1 });
  assert.deepEqual(run("apply", ["EXACT"]), { result: "EXACT", writes: 0, guards: 1 });
  assert.deepEqual(run("apply", ["ABSENT", "EXACT"]), { result: "INSTALLED_SWITCHED_OFF", writes: 1, guards: 3 });
  for (const states of [["BLOCK"], [""], ["ABSENT", "BLOCK"]]) assert.throws(() => run("apply", states));
});

test("the production workflow is manual, owner-only and separates the source check from the database", () => {
  const source = readFileSync(WORKFLOW, "utf8");
  assert.match(source, /^on:\n {2}workflow_dispatch:/mu);
  assert.doesNotMatch(source, /pull_request|schedule:|\n {2}push:/u);
  assert.match(source, /default: verify/u);
  for (const binding of ["environment: production", "group: fanmind-production-deploy", "github.actor_id == '270165082'", "github.ref == 'refs/heads/main'",
    "needs.source-checks.result == 'success'"]) assert.ok(source.includes(binding), binding);
  assert.doesNotMatch(source.split("\n  schema:")[1], /actions\/checkout|secrets\.|GITHUB_TOKEN/u);
});

const required = process.env.FANMIND_CAPACITY_PG17_REQUIRED === "true";
test("the production install runs in one transaction on an empty Supabase-like PostgreSQL 17", { skip: !required }, async context => {
  const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID;
  assert.match(container ?? "", /^[a-f0-9]{12,64}$/u);
  const database = "fanmind_capacity_production_ci";
  const sql = (input, db = database) => execFileSync("docker", ["--host=unix:///var/run/docker.sock", "exec", "-i", container,
    "psql", "-X", "-qAt", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1"], { input, encoding: "utf8", timeout: 90_000, maxBuffer: 8 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim();
  sql(`do $$declare r text; begin foreach r in array array['anon','authenticated'] loop
    if not exists(select from pg_roles where rolname=r) then execute format('create role %I nologin',r); end if; end loop;
    if not exists(select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if; end$$;`, "postgres");
  sql(`create database ${database};`, "postgres");
  const workspace = "10000000-0000-4000-8000-000000000001";
  const last = output => output.split("\n").at(-1);
  try {
    // Same default privileges as the real project: every new object starts open.
    sql(`create schema auth; grant usage on schema auth,public to anon,authenticated,service_role;
      create function auth.role() returns text language sql stable as $$select current_setting('request.jwt.claim.role',true)$$;
      alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
      alter default privileges in schema public grant all on sequences to anon,authenticated,service_role;
      create table public.demo_start_sessions(id uuid, workspace_id uuid);
      create table public.admin_operation_jobs(status text);
      create table public.backup_runs(backup_type text,environment text,status text,validation_status text,offsite_status text,finished_at timestamptz);
      create table public.workspaces(id uuid primary key, owner_user_id uuid, plan_id text, commercial_option text, billing_status text, billing_provider text,
        workspace_access_mode text, billing_suspended_at timestamptz, billing_suspended_reason text, billing_last_payment_at timestamptz,
        billing_last_payment_failed_at timestamptz, billing_retry_count integer, billing_next_retry_at timestamptz, billing_grace_until timestamptz,
        billing_contract_started_at timestamptz, billing_current_period_end_at timestamptz, billing_next_invoice_at timestamptz,
        subscription_cancel_at_period_end boolean, subscription_effective_end_at timestamptz, subscription_cancel_requested_at timestamptz,
        stripe_customer_id text, stripe_subscription_id text, stripe_checkout_session_id text, stripe_payment_intent_id text, stripe_mandate_id text,
        billing_note text, last_invoice_id text, last_invoice_status text, last_invoice_amount_due_cents integer, last_invoice_amount_paid_cents integer,
        last_invoice_hosted_url text, last_invoice_pdf_url text, billing_updated_at timestamptz, test_access_flags jsonb,
        payment_collection_method text constraint workspaces_payment_collection_method_check check (
          payment_collection_method is null or payment_collection_method in ('none','manual_invoice','sepa_direct_debit')));
      alter table public.workspaces enable row level security;
      insert into public.workspaces(id,plan_id,billing_status,stripe_customer_id,stripe_subscription_id) values('${workspace}','starter','demo_free','cus_Old','sub_Old');`);
    const release = readFileSync("supabase/controlled/20261230120000_account_deletion_restrict_release.sql", "utf8");
    sql(release.match(/create or replace function public\.release_capacity_entitlement_on_workspace_delete[^]*?execute function public\.release_capacity_entitlement_on_workspace_delete\(\);/u)[0]);
    const queries = productionSchemaQueries();
    const state = () => last(sql(queries.verify));
    const backup = age => sql(`truncate public.backup_runs; insert into public.backup_runs values('database','production','succeeded','passed','uploaded',now()-interval '${age}');`);
    assert.equal(state(), "ABSENT");

    await context.test("no fresh backup, a leftover object or a changed result leaves nothing behind", () => {
      assert.throws(() => sql(queries.apply));
      backup("61 minutes");
      assert.throws(() => sql(queries.apply));
      backup("5 minutes");
      for (const busy of ["claimed", "running"]) {
        sql(`insert into public.admin_operation_jobs values('${busy}');`);
        assert.throws(() => sql(queries.apply), `a backup is ${busy}`);
        assert.equal(state(), "ABSENT", busy);
        sql("truncate public.admin_operation_jobs; insert into public.admin_operation_jobs values('succeeded'),('failed'),('queued');");
      }
      for (const leftover of ["create table public.workspace_stripe_billing_events(id int)", "create table public.workspace_capacity_checkout_sessions(id int)",
        "create table public.ai_capacity_grants(id int)", "create schema fanmind_capacity_private"]) {
        sql(`${leftover};`);
        assert.equal(state(), "BLOCK", leftover);
        assert.throws(() => sql(queries.apply), leftover);
        sql(`drop ${leftover.split(" ").slice(1, 3).join(" ").replace(/\(.*/u, "")};`);
      }
      // An unknown, second, missing or unvalidated payment rule stops before anything is written.
      const rule = "workspaces_payment_collection_method_check";
      const drop = `alter table public.workspaces drop constraint ${rule}`;
      const add = (values, extra = "") => `alter table public.workspaces add constraint ${rule} check (payment_collection_method is null or payment_collection_method in (${values})) ${extra}`;
      const original = "'none','manual_invoice','sepa_direct_debit'";
      for (const [change, undo] of [
        [drop, add(original)], [`${drop}; ${add("'none','manual_invoice'")}`, `${drop}; ${add(original)}`],
        [`${drop}; ${add(original, "not valid")}`, `${drop}; ${add(original)}`],
        ["alter table public.workspaces add constraint second_rule check (payment_collection_method <> 'card')", "alter table public.workspaces drop constraint second_rule"],
      ]) {
        sql(`${change};`);
        assert.equal(state(), "BLOCK", change);
        assert.throws(() => sql(queries.apply), change);
        sql(`${undo};`);
        assert.equal(state(), "ABSENT");
      }
      const marker = "SELECT 1/(CASE WHEN ((SELECT count(*)=1 AND bool_and(emergency_spend_freeze";
      const at = queries.apply.lastIndexOf(marker);
      assert.ok(at > 0);
      assert.throws(() => sql(`${queries.apply.slice(0, at)} UPDATE public.ai_capacity_admin_policy SET emergency_spend_freeze=false; ${queries.apply.slice(at)}`));
      assert.equal(state(), "ABSENT");
    });

    await context.test("the install matches the reviewed state, stays off and keeps existing rows", () => {
      const pay = method => sql(`begin; update public.workspaces set payment_collection_method='${method}'; rollback;`);
      assert.throws(() => pay("card"), /workspaces_payment_collection_method_check/u, "the rule Production has today stops the first purchase");
      const before = sql("select to_jsonb(w) from public.workspaces w;");
      sql(queries.apply);
      assert.equal(state(), "EXACT");
      assert.equal(sql("select to_jsonb(w) from public.workspaces w;"), before);
      assert.equal(sql("select count(*) from public.ai_capacity_grants;"), "0");
      assert.throws(() => sql(queries.apply));
      for (const method of ["none", "manual_invoice", "sepa_direct_debit", "card"]) assert.doesNotThrow(() => pay(method));
      assert.throws(() => pay("cash"), /workspaces_payment_collection_method_check/u);
      for (const drift of ["alter table public.workspaces drop constraint workspaces_payment_collection_method_check","grant select on public.ai_capacity_grants to anon", "alter table public.workspace_stripe_billing_events disable row level security",
        "grant execute on function public.mark_workspace_stripe_billing_reconciliation(uuid) to anon"]) {
        assert.equal(last(sql(queries.verify.replace(/^BEGIN[^;]*;/u, `BEGIN; ${drift};`))), "BLOCK", drift);
      }
    });

    await context.test("rights left empty by a restore count as the same rights", () => {
      const restored = `set local allow_system_table_mods=on;
        update pg_class set relacl=null where oid='fanmind_capacity_private.package_prices'::regclass;
        update pg_proc set proacl=null where proname='ai_capacity_ledger_immutable';
        update pg_namespace set nspacl=null where nspname='fanmind_capacity_private';`;
      const after = (change) => last(sql(queries.verify.replace(/^BEGIN[^;]*;/u, `BEGIN; ${change}`)));
      assert.equal(after(restored), "EXACT");
      // An empty value is not accepted where the reviewed rights differ from the default.
      assert.equal(after("set local allow_system_table_mods=on; update pg_proc set proacl=null where proname='mark_workspace_stripe_billing_reconciliation';"), "BLOCK");
      assert.equal(after(`${restored} grant usage on schema fanmind_capacity_private to anon;`), "BLOCK");
    });

    await context.test("a backup job that starts during an apply waits until the apply has ended", async () => {
      const args = ["--host=unix:///var/run/docker.sock", "exec", "-i", container, "psql", "-X", "-qAt", "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1"];
      const children = [];
      const start = (input) => {
        const child = spawn("docker", args, { stdio: ["pipe", "ignore", "pipe"] });
        children.push(child);
        child.stdin.write(`${input}\n`);
        const closed = new Promise((done) => child.on("close", done));
        return () => { child.stdin.end(); return closed; };
      };
      const wait = async (condition) => {
        for (let i = 0; i < 100; i += 1) {
          if (sql(`select (${condition})::text;`) === "true") return;
          await new Promise((done) => setTimeout(done, 100));
        }
        assert.fail(condition);
      };
      const jobs = "relation='public.admin_operation_jobs'::regclass";
      const purchase = purchaseSchemaQueries();
      // Hold the real apply open right after its backup check.
      const at = purchase.apply.indexOf('SET LOCAL search_path="$user"');
      assert.ok(at > 0);
      backup("5 minutes");
      try {
        const holder = start("select pg_advisory_lock(4242);");
        await wait("exists(select from pg_locks where locktype='advisory' and objid=4242 and granted)");
        const apply = start(`${purchase.apply.slice(0, at)} set local lock_timeout='60s'; select pg_advisory_xact_lock(4242); ROLLBACK;`);
        await wait(`exists(select from pg_locks where ${jobs} and mode='ShareLock' and granted)`);
        const worker = start("insert into public.admin_operation_jobs values('claimed');");
        await wait(`exists(select from pg_locks where ${jobs} and mode='RowExclusiveLock' and not granted)`);
        assert.equal(sql("select count(*) from public.admin_operation_jobs where status='claimed';"), "0");
        assert.deepEqual([await holder(), await apply(), await worker()], [0, 0, 0]);
        assert.equal(sql("select count(*) from public.admin_operation_jobs where status='claimed';"), "1");
        sql("delete from public.admin_operation_jobs where status='claimed';");
      } finally {
        // A failed check must not leave the open sessions and the test hanging.
        for (const child of children) child.kill();
      }
    });

    await context.test("the purchase stage installs empty and switched off on top, or leaves nothing behind", () => {
      const purchase = purchaseSchemaQueries();
      const stage = () => last(sql(purchase.verify));
      // Everything before the first change, without the install itself.
      const guards = `${purchase.apply.slice(0, purchase.apply.indexOf('SET LOCAL search_path="$user"'))} ROLLBACK;`;
      assert.equal(stage(), "ABSENT");
      backup("61 minutes");
      assert.throws(() => sql(purchase.apply), "no fresh backup");
      backup("5 minutes");
      for (const busy of ["claimed", "running"]) {
        sql(`insert into public.admin_operation_jobs values('${busy}');`);
        assert.throws(() => sql(purchase.apply), `a backup is ${busy}`);
        assert.equal(stage(), "ABSENT", busy);
        sql("truncate public.admin_operation_jobs; insert into public.admin_operation_jobs values('succeeded'),('failed'),('queued');");
      }
      for (const [change, undo] of [
        ["create table public.capacity_public_checkout(id int)", "drop table public.capacity_public_checkout"],
        ["create function public.finish_capacity_sandbox_billing(text,text) returns bigint language sql as 'select 1::bigint'", "drop function public.finish_capacity_sandbox_billing(text,text)"],
        ["grant select on public.ai_capacity_grants to anon", "revoke select on public.ai_capacity_grants from anon"],
      ]) {
        sql(`${change};`);
        assert.equal(stage(), "BLOCK", change);
        assert.throws(() => sql(purchase.apply), change);
        sql(`${undo};`);
        assert.equal(stage(), "ABSENT", undo);
      }
      const before = sql("select to_jsonb(w) from public.workspaces w;");
      assert.doesNotThrow(() => sql(guards));
      for (const change of ["update public.ai_capacity_admin_policy set emergency_spend_freeze=false", "create table public.capacity_public_checkout(id int)"])
        assert.throws(() => sql(guards.replace(/^BEGIN;/u, `BEGIN; ${change};`)), /division by zero/u, change);
      // A switched-on credit system, an opened sale or a changed trigger at the end undoes everything.
      for (const change of ["insert into public.capacity_public_checkout(terms_version,enabled) values('2027-02-v1',true)",
        "alter table public.workspaces disable trigger guard_capacity_sandbox_billing", "update public.ai_capacity_admin_policy set emergency_spend_freeze=false"]) {
        const at = purchase.apply.lastIndexOf("SET LOCAL lock_timeout");
        assert.ok(at > 0);
        assert.throws(() => sql(`${purchase.apply.slice(0, at)} ${change}; ${purchase.apply.slice(at)}`), change);
        assert.equal(stage(), "ABSENT", change);
      }
      sql(purchase.apply);
      assert.equal(stage(), "EXACT");
      assert.throws(() => sql(guards), /division by zero/u, "a second apply");
      assert.throws(() => sql(purchase.apply), "a second apply");
      const rollback = readFileSync("supabase/controlled/ai_capacity_sandbox_customer_chain_rollback.sql", "utf8");
      const repurchase = readFileSync("supabase/controlled/20270102120000_capacity_repurchase.sql", "utf8");
      sql(repurchase);
      assert.throws(() => sql(rollback), /capacity_purchase_rollback_repurchase_installed/u);
      sql(readFileSync("supabase/controlled/20270102120000_capacity_repurchase_rollback.sql", "utf8"));
      // One row in any of the tables, or the marker on a Workspace, keeps everything.
      const price = "insert into fanmind_capacity_private.package_prices(price_id,package_id,mapping_revision,active) values('price_A','capacity_99',1,true),('price_B','capacity_199',1,true) on conflict do nothing;";
      const contract = `${price} insert into public.workspace_capacity_checkout_contracts(workspace_id,owner_user_id,billing_contract_version,package_id,price_id,admitted_until)
        select id,id,'capacity_v2','capacity_99','price_A',now()+interval '1 hour' from public.workspaces limit 1;`;
      const tables = { workspace_capacity_checkout_contracts: contract,
        workspace_capacity_checkout_sessions: `${contract} insert into public.workspace_capacity_checkout_sessions select workspace_id,'cs_test_A' from public.workspace_capacity_checkout_contracts;`,
        workspace_capacity_package_changes: `${contract} insert into public.workspace_capacity_package_changes(workspace_id,owner_user_id,from_price_id,to_price_id,period_start,effective_at,status)
          select workspace_id,owner_user_id,'price_A','price_B',1,2,'preparing' from public.workspace_capacity_checkout_contracts;`,
        workspace_capacity_cancellation_requests: `${contract} insert into public.workspace_capacity_cancellation_requests(workspace_id,desired,period_start,effective_at)
          select workspace_id,true,1,2 from public.workspace_capacity_checkout_contracts;`,
        capacity_public_checkout: "insert into public.capacity_public_checkout(terms_version) values('2027-02-v1');",
        workspaces: "update public.workspaces set test_access_flags=coalesce(test_access_flags,'{}')||'{\"capacity_checkout\":\"public\"}';" };
      for (const [table, insert] of Object.entries(tables)) {
        // Only this one table keeps its row, so each condition is proven alone.
        const only = Object.keys(tables).filter(name => name !== table && !["workspaces", "workspace_capacity_checkout_contracts"].includes(name)).map(name => `delete from public.${name};`).join(" ");
        const alone = `${insert} ${only} ${table.endsWith("contracts") || ["workspaces", "capacity_public_checkout"].includes(table) ? "" : "set local session_replication_role=replica; delete from public.workspace_capacity_checkout_contracts; set local session_replication_role=origin;"}`;
        assert.throws(() => sql(rollback.replace(/^begin;/mu, `begin; ${alone}`)), /capacity_purchase_rollback_in_use/u, table);
        assert.equal(stage(), "EXACT", table);
      }
      sql(rollback);
      assert.equal(stage(), "ABSENT", "the rollback restores exactly the credit stage");
      assert.equal(state(), "EXACT");
      sql(purchase.apply);
      assert.equal(stage(), "EXACT");
      assert.equal(sql("select to_jsonb(w) from public.workspaces w;"), before);
      assert.equal(state(), "BLOCK", "the credit installer no longer acts once the purchase stage is there");
      for (const drift of ["alter table public.workspaces disable trigger guard_capacity_sandbox_billing", "grant select on public.capacity_public_checkout to anon",
        "grant execute on function public.finish_capacity_sandbox_billing(text,text) to anon"])
        assert.equal(last(sql(purchase.verify.replace(/^BEGIN[^;]*;/u, `BEGIN; ${drift};`))), "BLOCK", drift);
    });

    await context.test("existing workspaces can still be changed and deleted", () => {
      sql(`set role service_role; update public.workspaces set billing_status='active' where id='${workspace}';`);
      sql(`insert into public.ai_capacity_workspace_entitlements(workspace_id,billing_contract_version,package_id,billing_period_key,period_start,period_end,revision,active,source_fingerprint)
        values('${workspace}','capacity_v2','capacity_99','p',now(),now()+interval '1 day',1,true,repeat('a',64)); delete from public.workspaces;`);
      assert.equal(sql("select count(*) from public.ai_capacity_workspace_entitlements;"), "0");
    });
  } finally {
    sql(`drop database ${database} with(force);`, "postgres");
  }
});

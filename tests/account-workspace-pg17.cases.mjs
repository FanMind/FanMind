import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const required = process.env.FANMIND_WORKSPACE_ACL_PG17_REQUIRED === "true";
const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
const database = "fanmind_account_workspace_ci";
const id = (digit) => `${String(digit).repeat(8)}-0000-4000-8000-000000000001`;
const [fresh, unconfirmed, demo, member, paid, admin, second] = [1, 2, 3, 4, 5, 6, 7].map(id);
const migration = (name) => readFileSync(`supabase/migrations/${name}.sql`, "utf8");

function sql(input, db = database) {
  assert.match(container, /^[a-f0-9]{12,64}$/u);
  return execFileSync("docker", ["--host=unix:///var/run/docker.sock", "exec", "-i", container,
    "psql", "-X", "-q", "-A", "-t", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1"],
  { input, encoding: "utf8", timeout: 30000, maxBuffer: 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim();
}
const as = (role, user, statement) => sql(`begin; set local role ${role}; set local "request.jwt.claim.sub"='${user}';
  set local "request.jwt.claim.role"='${role}'; ${statement}; commit;`);
const denied = (run, code) => assert.throws(run, (error) => String(error.stderr).includes(code), code);
const ensure = (user, name = "'Studio'") =>
  JSON.parse(as("authenticated", user, `select row_to_json(r) from public.ensure_current_user_account_workspace(${name}) r`));
const convert = (user) => as("service_role", admin, `select public.prepare_account_workspace_for_admin_crm('${user}')`);
const grant = (user) => as("service_role", admin,
  `select workspace_id from public.admin_set_registered_user_crm_access('${user}','${admin}','admin@example.invalid','permanent')`);

test("a confirmed account gets one closed unpaid Workspace and can still receive the Admin CRM grant", { skip: !required }, () => {
  sql(`create database ${database};`, "postgres");
  try {
    sql(`create schema auth;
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
      insert into auth.users values ('${fresh}','fresh@example.invalid',now(),null,'{}'),('${unconfirmed}','open@example.invalid',null,null,'{}'),
        ('${demo}','demo@example.invalid',now(),null,'{"fanmind_demo":true}'),('${member}','member@example.invalid',now(),null,'{}'),
        ('${second}','second@example.invalid',now(),null,'{}'),
        ('${paid}','paid@example.invalid',now(),null,'{}'),('${admin}','admin@example.invalid',now(),null,'{}');
      insert into public.workspaces(id,name,owner_user_id,plan_id,commercial_option,billing_status,stripe_customer_id)
        values('${paid}','Paid','${paid}','starter','starter_paid_setup','active','cus_Synthetic');
      insert into public.workspace_members values('${paid}','${paid}','owner'),('${paid}','${member}','member');`);
    sql(migration("20260915221500_admin_crm_access"));
    sql(migration("20261228220000_account_workspace_provisioning"));

    for (const role of ["anon", "service_role"]) {
      denied(() => as(role, fresh, "select public.ensure_current_user_account_workspace('X')"), "permission denied");
    }
    for (const role of ["anon", "authenticated"]) {
      denied(() => as(role, fresh, `select public.prepare_account_workspace_for_admin_crm('${fresh}')`), "permission denied");
    }
    denied(() => ensure(unconfirmed), "account_workspace_not_eligible");
    denied(() => ensure(demo), "account_workspace_not_eligible");
    denied(() => ensure(member), "account_workspace_existing_membership");
    assert.deepEqual(ensure(paid), { workspace_id: paid, created: false });
    assert.equal(sql(`select billing_status||':'||name from public.workspaces where id='${paid}'`), "active:Paid");

    const first = ensure(fresh, "'  Studio  '");
    assert.equal(first.created, true);
    assert.deepEqual(ensure(fresh, "null"), { workspace_id: first.workspace_id, created: false });
    assert.equal(sql(`select concat_ws(':',w.name,w.plan_id,w.commercial_option,w.billing_status,w.payment_collection_method,w.monthly_fee_cents,
        w.payment_terms_version,m.role) from public.workspaces w join public.workspace_members m on m.workspace_id=w.id
        where w.owner_user_id='${fresh}' and m.user_id=w.owner_user_id`), "Studio:pilot:pilot_only:pending_payment_setup:none:0:owner");

    // A Workspace with a package or payment is never handed to the free grant.
    denied(() => grant(fresh), "admin_crm_access_commercial_workspace");
    assert.equal(convert(paid), "f");
    for (const [change, undo] of [["stripe_customer_id='cus_Synthetic'", "stripe_customer_id=null"],
      [`test_access_flags=test_access_flags||'{"capacity_checkout":"public"}'`, "test_access_flags=test_access_flags-'capacity_checkout'"]]) {
      sql(`update public.workspaces set ${change} where owner_user_id='${fresh}'`);
      assert.equal(convert(fresh), "f", change);
      sql(`update public.workspaces set ${undo} where owner_user_id='${fresh}'`);
    }
    assert.equal(convert(fresh), "t");
    assert.equal(sql(`select public.admin_crm_read_allowed('${first.workspace_id}')`), "f", "closed until the grant itself succeeds");
    assert.equal(grant(fresh), first.workspace_id);
    assert.equal(sql(`select public.admin_crm_read_allowed('${first.workspace_id}')`), "t");
    assert.equal(convert(fresh), "f");

    // Free access codes reuse exactly this grant, once per code.
    const controlled = (name) => readFileSync(`supabase/controlled/${name}.sql`, "utf8");
    // Supabase lets the service role read past RLS; this fixture needs it spelled out.
    sql(`grant select, update on public.workspaces to service_role; grant insert on public.operations_audit_log to service_role;
      create policy fixture_service_read on public.workspaces to service_role using (true);`);
    const codes = controlled("20270102090000_free_access_codes");
    for (const earlier of ["prepare_account_workspace_for_admin_crm(uuid)", "admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamptz)"]) {
      denied(() => sql(codes.replace(/^begin;/mu, `begin; drop function public.${earlier};`)), "free_access_codes_predecessor_missing");
    }
    sql(codes);
    sql(`grant usage on schema public to service_role;
      create policy fixture_service_codes on public.free_access_codes to service_role using (true) with check (true);`);
    const code = (letter) => `FM${`-${letter.repeat(4)}`.repeat(4)}`;
    const create = (letter, days) => as("service_role", admin,
      `insert into public.free_access_codes(code,access_days,created_by) values('${code(letter)}',${days},'${admin}')`);
    const redeem = (user, letter) => as("service_role", admin, `select public.redeem_free_access_code('${user}','${code(letter)}')`);
    for (const [letter, days] of [["A", 14], ["B", "null"], ["C", 7]]) create(letter, days);
    denied(() => create("D", 0), "violates check constraint");
    for (const role of ["anon", "authenticated"]) {
      denied(() => as(role, second, "select code from public.free_access_codes"), "permission denied");
      denied(() => as(role, second, `select public.redeem_free_access_code('${second}','${code("A")}')`), "permission denied");
    }
    denied(() => as("service_role", admin, "update public.free_access_codes set access_days=null"), "permission denied");
    denied(() => as("service_role", admin, "delete from public.free_access_codes"), "permission denied");
    as("service_role", admin, `update public.free_access_codes set revoked_at=now() where code='${code("C")}'`);
    denied(() => redeem(second, "C"), "free_access_code_invalid");
    denied(() => redeem(second, "E"), "free_access_code_invalid");
    // Paid, already free and foreign accounts are refused and the code stays open.
    for (const user of [paid, fresh]) denied(() => redeem(user, "A"), "free_access_code_account_not_eligible");
    denied(() => redeem(member, "A"), "admin_crm_access_existing_membership");
    denied(() => redeem(unconfirmed, "A"), "admin_crm_access_email_unconfirmed");
    const own = ensure(second);
    assert.equal(redeem(second, "A"), own.workspace_id);
    assert.equal(sql(`select public.admin_crm_read_allowed('${own.workspace_id}')`), "t");
    assert.equal(sql(`select (test_access_flags->>'temporary_processing_access_expires_at')::timestamptz between now()+interval '13 days 23 hours' and now()+interval '14 days'
        from public.workspaces where id='${own.workspace_id}'`), "t");
    assert.equal(sql(`select redeemed_by from public.free_access_codes where code='${code("A")}'`), second);
    denied(() => redeem(second, "A"), "free_access_code_invalid");
    denied(() => redeem(second, "B"), "free_access_code_account_not_eligible");
    // After the free time the customer may choose a package; never before.
    const release = (user) => as("service_role", admin, `select public.release_expired_free_workspace('${user}')`);
    denied(() => as("authenticated", second, `select public.release_expired_free_workspace('${second}')`), "permission denied");
    for (const user of [second, fresh, paid]) assert.equal(release(user), "f");
    const limit = (role, user, usd) => as(role, admin, `select public.set_free_access_ai_limit('${admin}',(select id from public.workspaces where owner_user_id='${user}'),${usd})`);
    assert.equal(limit("service_role", second, 15), "t");
    assert.equal(sql(`select test_access_flags->>'free_ai_monthly_usd' from public.workspaces where owner_user_id='${second}'`), "15");
    denied(() => limit("service_role", second, 101), "free_access_ai_limit_invalid");
    denied(() => limit("authenticated", second, 20), "permission denied");
    assert.equal(limit("service_role", paid, 15), "f", "only Workspaces with free access");
    sql(`begin; update public.workspaces set test_access_flags='{"billing_disabled":true}' where owner_user_id='${paid}'; commit;`);
    assert.equal(limit("service_role", paid, 15), "t", "an internal test access is free as well");
    sql(`begin; update public.workspaces set test_access_flags='{}' where owner_user_id='${paid}'; commit;`);
    const shape = (user) => sql(`select to_jsonb(w)-'id'-'name'-'owner_user_id'-'created_at'-'billing_updated_at'-'billing_updated_by_user_id'-'billing_retry_count'
      from public.workspaces w where owner_user_id='${user}'`);
    sql(`begin; update public.workspaces set test_access_flags=test_access_flags||jsonb_build_object('temporary_processing_access_expires_at',now()-interval '1 minute') where owner_user_id='${second}'; commit;`);
    const reference = id(8);
    sql(`insert into auth.users values ('${reference}','reference@example.invalid',now(),null,'{}')`);
    ensure(reference);
    assert.equal(release(second), "t");
    assert.equal(shape(second), shape(reference), "exactly an ordinary unpaid account again, ready for Checkout");
    assert.equal(release(second), "f");
    assert.equal(sql("select count(*) from public.operations_audit_log where action='free_access_ended_for_package'"), "1");
    assert.equal(convert(second), "t");
    // A blocked customer cannot use a code to get back in.
    as("service_role", admin, `select public.admin_set_registered_user_crm_access('${second}','${admin}',null,'blocked')`);
    denied(() => redeem(second, "B"), "free_access_code_account_not_eligible");
    // Without a Workspace the grant creates one; permanent codes never expire.
    sql(`delete from public.workspace_members where user_id='${member}'`);
    redeem(member, "B");
    assert.equal(sql(`select billing_manual_override||':'||(test_access_flags->>'no_expiry') from public.workspaces where owner_user_id='${member}'`), "true:true");
    sql(controlled("20270102090000_free_access_codes_rollback"));
    assert.equal(sql("select to_regclass('public.free_access_codes') is null and to_regproc('public.redeem_free_access_code') is null"), "t");
    assert.equal(sql(`select public.admin_crm_read_allowed(id) from public.workspaces where owner_user_id='${member}'`), "t");
  } finally {
    sql(`drop database if exists ${database} with(force);`, "postgres");
  }
});

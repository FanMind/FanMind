import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const required = process.env.FANMIND_WORKSPACE_ACL_PG17_REQUIRED === "true";
const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID ?? "";
const database = "fanmind_admin_crm_staging_ci";
const id = (digit) => `${String(digit).repeat(8)}-0000-4000-8000-000000000001`;
const [free, alice, bob, admin] = [1, 2, 3, 4].map(id);
const original = readFileSync("supabase/migrations/20260915221500_admin_crm_access.sql", "utf8");
const variant = readFileSync("supabase/controlled/20261230220000_admin_crm_access_staging.sql", "utf8");
const rollback = readFileSync("supabase/controlled/20261230220000_admin_crm_access_staging_rollback.sql", "utf8");
const readOnly = ["communication_analysis_reports", "contact_ai_profiles", "content_metric_snapshots", "content_sources",
  "fan_analysis_reports", "social_connections", "workspace_ai_prompt_settings", "workspace_analysis_settings", "workspace_voice_profiles"];
const writable = ["ai_usage_events", "contact_reply_targets", "contacts", "conversation_messages", "conversation_summaries",
  "conversations", "followups", "memories", "meta_webhook_events", "workspace_members"];
const untouched = ["account_deletion_requests", "chat_characters", "creators", "social_provider_connections",
  "whatsapp_cloud_webhook_receipts", "workspace_stripe_billing_events"];

function sql(input, db = database) {
  assert.match(container, /^[a-f0-9]{12,64}$/u);
  return execFileSync("docker", ["--host=unix:///var/run/docker.sock", "exec", "-i", container,
    "psql", "-X", "-q", "-A", "-t", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1"],
  { input, encoding: "utf8", timeout: 30000, maxBuffer: 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim();
}
const as = (role, user, statement) => sql(`begin; set local role ${role}; set local "request.jwt.claim.sub"='${user}';
  set local "request.jwt.claim.role"='${role}'; ${statement}; commit;`);
const denied = (run, code) => assert.throws(run, (error) => String(error.stderr).includes(code), code);
const functionBodies = (source) => source.match(/create or replace function[\s\S]*?\$function\$;/gu);

test("the Staging variant keeps the original functions and privileges unchanged", () => {
  assert.equal(functionBodies(original).length, 3);
  assert.deepEqual(functionBodies(variant), functionBodies(original));
  const privileges = (source) => source.match(/(?:revoke all|grant execute) on function[\s\S]*?;/gu);
  assert.deepEqual(privileges(variant), privileges(original));
});

test("free access opens, expires and blocks one account without opening any other Workspace", { skip: !required }, () => {
  sql(`create database ${database};`, "postgres");
  try {
    const member = "exists(select 1 from public.workspace_members m where m.workspace_id=%s and m.user_id=auth.uid())";
    const table = (name, write) => `create table public.${name}(id uuid primary key default gen_random_uuid(),workspace_id uuid references public.workspaces);
      alter table public.${name} enable row level security;
      grant ${write ? "select,insert,update,delete" : "select"} on public.${name} to authenticated;
      create policy member_all on public.${name} for all to authenticated using(${member.replace("%s", `${name}.workspace_id`)});`;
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
        subscription_effective_end_at timestamptz,workspace_access_mode text default 'active',test_access_flags jsonb not null default '{}',
        payment_terms_version text,stripe_customer_id text,stripe_subscription_id text,stripe_checkout_session_id text,
        stripe_payment_intent_id text,stripe_mandate_id text,last_invoice_id text,billing_updated_at timestamptz,billing_updated_by_user_id uuid);
      create table public.workspace_members(workspace_id uuid references public.workspaces,user_id uuid references auth.users,role text,
        constraint workspace_members_workspace_id_user_id_key unique(workspace_id,user_id));
      create table public.operations_audit_log(id uuid primary key default gen_random_uuid(),created_at timestamptz default now(),
        actor_user_id uuid,actor_email text,action text,target_table text,target_id uuid,severity text,outcome text,metadata jsonb);
      alter table public.workspaces enable row level security; alter table public.workspace_members enable row level security;
      grant select on public.workspaces,public.workspace_members to authenticated;
      create policy owner_read on public.workspaces for select to authenticated using(owner_user_id=auth.uid());
      create policy own_membership on public.workspace_members for select to authenticated using(user_id=auth.uid());
      ${writable.filter((name) => name !== "workspace_members").map((name) => table(name, true)).join("\n")}
      ${[...readOnly, ...untouched].map((name) => table(name, false)).join("\n")}
      insert into auth.users values ${[free, alice, bob, admin].map((user, n) => `('${user}','u${n}@example.invalid',now(),null,'{}')`).join(",")};
      insert into public.workspaces(id,name,owner_user_id,plan_id,commercial_option,billing_status)
        values('${alice}','Alice','${alice}','starter','starter_paid_setup','active'),('${bob}','Bob','${bob}','pilot','pilot_only','pending_payment_setup');
      insert into public.workspace_members values('${alice}','${alice}','owner'),('${bob}','${bob}','owner');`);
    const tables = [...writable, ...readOnly];
    const fill = (workspace) => sql(tables.filter((name) => name !== "workspace_members")
      .map((name) => `insert into public.${name}(workspace_id) values('${workspace}');`).join("\n"));
    fill(alice); fill(bob);
    // Every visible row of every covered table, reduced to its Workspaces.
    const visible = (user) => as("authenticated", user, `select coalesce(string_agg(distinct w::text||':'||n,',' order by w::text||':'||n),'') from (
      select id w,count(*) over(partition by id) n from public.workspaces ${tables.map((name) => `union all select workspace_id,count(*) from public.${name} group by 1`).join(" ")}) rows`);
    const before = [alice, bob].map(visible);
    assert.deepEqual(before, [`${alice}:1`, `${bob}:1`]);

    denied(() => sql(variant), "admin_crm_staging_account_workspace_missing");
    sql(readFileSync("supabase/migrations/20261228220000_account_workspace_provisioning.sql", "utf8"));
    sql("grant update on public.content_sources to authenticated");
    denied(() => sql(variant), "admin_crm_staging_read_only_table_writable");
    sql("revoke update on public.content_sources from authenticated");
    sql(variant);
    denied(() => sql(variant), "admin_crm_staging_already_or_partially_installed");

    assert.equal(sql(`select string_agg(polrelid::regclass::text||':'||polcmd::text,',' order by polrelid::regclass::text collate "C") from pg_policy
      where polname='admin_crm_entitlement_boundary' and not polpermissive and polroles=array['authenticated'::regrole::oid]`),
    [...readOnly.map((name) => `${name}:r`), ...writable.map((name) => `${name}:*`), "workspaces:*"].sort().join(","));
    for (const name of untouched) {
      assert.equal(sql(`select count(*) from pg_policy where polrelid='public.${name}'::regclass`), "1", name);
    }
    assert.deepEqual([alice, bob].map(visible), before, "ordinary accounts see exactly their own Workspace as before");

    const grant = (mode, expiry = "null") => as("service_role", admin, `select workspace_id from public.admin_set_registered_user_crm_access(
      '${free}','${admin}','admin@example.invalid','${mode}',${expiry})`);
    for (const role of ["anon", "authenticated"]) {
      denied(() => as(role, free, `select public.admin_set_registered_user_crm_access('${free}','${free}','x','permanent')`), "permission denied");
    }
    const workspace = as("authenticated", free, "select workspace_id from public.ensure_current_user_account_workspace('Free')");
    fill(workspace);
    denied(() => grant("permanent"), "admin_crm_access_commercial_workspace");
    assert.equal(as("service_role", admin, `select public.prepare_account_workspace_for_admin_crm('${free}')`), "t");
    const state = () => as("authenticated", free, "select coalesce(string_agg(access_state,','),'open') from public.current_admin_crm_access_state()");
    const expectAccess = (open, label) => {
      assert.equal(visible(free), open ? `${workspace}:1` : "", label);
      assert.equal(state(), open ? "open" : "inactive", label);
      assert.deepEqual([alice, bob].map(visible), before, `${label}: other accounts unchanged`);
    };
    expectAccess(false, "closed before the grant");
    assert.equal(grant("permanent"), workspace);
    expectAccess(true, "permanent");
    grant("temporary", "now()+interval '1 day'");
    expectAccess(true, "temporary");
    denied(() => grant("temporary", "now()-interval '1 day'"), "admin_crm_access_expiry_invalid");
    sql(`update public.workspaces set test_access_flags=test_access_flags||
      jsonb_build_object('temporary_processing_access_expires_at',now()-interval '1 minute') where id='${workspace}'`);
    expectAccess(false, "expired");
    denied(() => as("authenticated", free, `insert into public.contacts(workspace_id) values('${workspace}')`), "row-level security");
    grant("permanent");
    expectAccess(true, "permanent again");
    grant("blocked");
    expectAccess(false, "blocked");
    assert.equal(sql("select string_agg(metadata->>'next_access',',' order by created_at) from public.operations_audit_log where action='admin_crm_access_change'"),
      "Dauerhaft kostenlos,Befristet kostenlos,Dauerhaft kostenlos,Gesperrt");

    denied(() => sql(rollback), "admin_crm_staging_rollback_grant_exists");
    sql(`${tables.map((name) => `delete from public.${name} where workspace_id='${workspace}';`).join("")} delete from public.workspaces where id='${workspace}'`);
    sql(rollback);
    assert.equal(sql("select (select count(*) from pg_policy where polname='admin_crm_entitlement_boundary')||':'||(select count(*) from pg_proc where proname like '%admin_crm%' or proname='admin_set_registered_user_crm_access')"),
      "0:1", "only the account Workspace handover remains");
    assert.deepEqual([alice, bob].map(visible), before);
    sql(variant);
  } finally {
    sql(`drop database if exists ${database} with(force);`, "postgres");
  }
});

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { processCapacitySandboxBilling } from '../src/lib/capacitySandboxBilling.mjs';
import { syncStripeBillingEvent } from '../src/lib/stripeBillingEventSync.mjs';
import { evaluateWorkspaceProcessingEntitlement } from '../src/lib/workspaceProcessingPolicy.mjs';
import { markerSql, reconcileSql } from '../scripts/operations/ai-capacity-install-contract.mjs';
import { assertSandboxSchemaRequest, sandboxSchemaPackage, sandboxSchemaQueries } from '../scripts/operations/capacity-sandbox-schema-staging.mjs';

const owner = '11111111-1111-4111-8111-111111111111';
const confirmedUser = '22222222-2222-4222-8222-222222222222';
const file = name => readFileSync(new URL(`../supabase/controlled/${name}`, import.meta.url), 'utf8');
const quote = value => value == null ? 'null' : `'${String(value).replaceAll("'", "''")}'`;
const sqlValue = value => typeof value === 'boolean' || typeof value === 'number' ? String(value)
  : value !== null && typeof value === 'object' ? `${quote(JSON.stringify(value))}::jsonb` : quote(value);
const args = values => Object.entries(values).map(([key, value]) => `${key}=>${sqlValue(value)}`).join(',');
const service = query => `begin; set local role service_role; set local "request.jwt.claim.role"='service_role'; ${query}; commit;`;
const bootstrap = `
create schema auth;
create function auth.role() returns text language sql stable as $$ select current_setting('request.jwt.claim.role',true) $$;
grant usage on schema auth,public to anon,authenticated,service_role;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, deleted_at timestamptz, raw_app_meta_data jsonb);
create table public.profiles(id uuid primary key references auth.users, email text);
create table public.workspaces (
  id uuid primary key default gen_random_uuid(), owner_user_id uuid unique references auth.users, name text,
  plan_id text, commercial_option text, setup_fee_cents integer, monthly_fee_cents integer, commitment_months integer,
  billing_provider text, payment_collection_method text, billing_status text, workspace_access_mode text,
  billing_manual_override boolean, payment_terms_version text, payment_terms_accepted_at timestamptz,
  payment_terms_accepted_by_user_id uuid, test_access_flags jsonb, billing_updated_by_user_id uuid,
  billing_suspended_at timestamptz, billing_suspended_reason text, billing_last_payment_at timestamptz,
  billing_last_payment_failed_at timestamptz, billing_retry_count integer, billing_next_retry_at timestamptz,
  billing_grace_until timestamptz, billing_contract_started_at timestamptz, billing_current_period_end_at timestamptz,
  billing_next_invoice_at timestamptz, subscription_cancel_at_period_end boolean, subscription_effective_end_at timestamptz,
  subscription_cancel_requested_at timestamptz, stripe_customer_id text, stripe_subscription_id text,
  stripe_checkout_session_id text, stripe_payment_intent_id text, stripe_mandate_id text, billing_note text,
  last_invoice_id text, last_invoice_status text, last_invoice_amount_due_cents integer,
  last_invoice_amount_paid_cents integer, last_invoice_hosted_url text, last_invoice_pdf_url text, billing_updated_at timestamptz
);
create table public.workspace_members (workspace_id uuid references public.workspaces, user_id uuid references auth.users, role text, unique (workspace_id,user_id));
create table public.demo_start_sessions (workspace_id uuid references public.workspaces);
create schema supabase_migrations;
create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
insert into auth.users values ('${owner}','sandbox-owner@example.invalid',now(),null,'{"capacity_checkout_synthetic":true}'),
  ('${confirmedUser}','normal@example.invalid',now(),null,'{}');
`;

const ledgerEnv = {
  FANMIND_STRIPE_BILLING_EVENT_LEDGER_ENABLED: 'true',
  FANMIND_STRIPE_BILLING_EVENT_LEDGER_CONTROL_CONFIRMED: '20260816210000',
  FANMIND_STRIPE_BILLING_CANONICAL_RECONCILIATION_CONFIRMED: 'true',
  NEXT_PUBLIC_SUPABASE_URL: 'http://localhost', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-only',
};

test('Sandbox SQL installation pins the Owner, exact source and Staging target', () => {
  const packageSha = sandboxSchemaPackage();
  const commit = 'a'.repeat(40);
  const host = 'aws-0-eu-west-3.pooler.supabase.com';
  const env = {
    GITHUB_REPOSITORY:'FanMind/FanMind',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTOR_ID:'270165082',
    GITHUB_REF:'refs/heads/main',GITHUB_SHA:commit,REVIEWED_COMMIT:commit,EXPECTED_LIVE:commit,
    CAPACITY_ACTION:'verify',CONFIRMATION:'capacity-sandbox-schema-verify',PACKAGE_SHA256:packageSha,
    REVIEWED_MARKER_SHA256:'b'.repeat(64),FANMIND_RUNTIME_ENVIRONMENT:'staging',
    FANMIND_TARGET_API_ORIGIN:'https://staging.fanmind.ch',NEXT_PUBLIC_SUPABASE_URL:'https://vshyhvgcmrlagvfnvomc.supabase.co',
    FANMIND_TARGET_SUPABASE_PROJECT_REF:'vshyhvgcmrlagvfnvomc',FANMIND_PRODUCTION_SUPABASE_PROJECT_REF:'drqkpdvtbbrrdwmtrodz',
    PGHOST:host,FANMIND_TARGET_DB_HOST:host,PGPORT:'5432',PGDATABASE:'postgres',PGUSER:'postgres.vshyhvgcmrlagvfnvomc',
    PGSSLMODE:'verify-full',PGSSLROOTCERT:new URL('../config/certificates/supabase-root-2021-ca.crt',import.meta.url).pathname,
    FANMIND_ENABLE_NON_PRODUCTION_WRITES:'false',FANMIND_NON_PRODUCTION_WRITE_ACK:'',
  };
  assert.doesNotThrow(() => assertSandboxSchemaRequest(env,packageSha));
  const apply = { ...env, CAPACITY_ACTION:'apply', CONFIRMATION:'capacity-sandbox-schema-apply',
    GITHUB_RUN_ATTEMPT:'1', REVIEWED_RESTORE_RUN_ID:'1234567890',
    FANMIND_ENABLE_NON_PRODUCTION_WRITES:'true', FANMIND_NON_PRODUCTION_WRITE_ACK:'I_UNDERSTAND_NON_PRODUCTION_ONLY' };
  assert.doesNotThrow(() => assertSandboxSchemaRequest(apply,packageSha));
  for (const REVIEWED_RESTORE_RUN_ID of [undefined, '0', '01', '9007199254740992', '../../branches/main']) {
    assert.throws(() => assertSandboxSchemaRequest({ ...apply, REVIEWED_RESTORE_RUN_ID },packageSha));
  }
  for (const patch of [
    {GITHUB_ACTOR_ID:'1'}, {REVIEWED_COMMIT:'c'.repeat(40)}, {PACKAGE_SHA256:'c'.repeat(64)},
    {FANMIND_TARGET_SUPABASE_PROJECT_REF:'drqkpdvtbbrrdwmtrodz'}, {PGUSER:'postgres.drqkpdvtbbrrdwmtrodz'},
    {PGSSLMODE:'require'}, {CAPACITY_ACTION:'apply'}, {FANMIND_ENABLE_NON_PRODUCTION_WRITES:'true'},
    {FANMIND_NON_PRODUCTION_WRITE_ACK:'I_UNDERSTAND_NON_PRODUCTION_ONLY'},
  ]) assert.throws(() => assertSandboxSchemaRequest({...env,...patch},packageSha));
  assert.throws(() => assertSandboxSchemaRequest({...apply,GITHUB_RUN_ATTEMPT:'2'},packageSha));
});

test('Capacity Sandbox provisions, reconciles payment and cancellation, and grants once through the real PG17 controllers',
  { skip: process.env.FANMIND_CAPACITY_PG17_REQUIRED !== 'true' }, async (t) => {
    const container = process.env.FANMIND_CREATOR_PG17_CONTAINER_ID;
    assert.match(container ?? '', /^[a-f0-9]{12,64}$/u);
    const database = 'fanmind_capacity_sandbox_chain_ci';
    const sql = (statement, db = database) => execFileSync('docker', [
      '--host=unix:///var/run/docker.sock','exec','-i',container,'psql','-X','-qAt','-U','postgres','-d',db,'-v','ON_ERROR_STOP=1',
    ], { input: statement, encoding: 'utf8', timeout: 90000, maxBuffer: 8 * 1024 * 1024, stdio: ['pipe','pipe','pipe'] }).trim();
    sql(`do $$begin
      if not exists(select from pg_roles where rolname='anon') then create role anon nologin;end if;
      if not exists(select from pg_roles where rolname='authenticated') then create role authenticated nologin;end if;
      if not exists(select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls;end if;
      end$$;`, 'postgres');
    sql(`create database ${database}`, 'postgres');
    t.after(() => sql(`drop database ${database} with (force)`, 'postgres'));
    sql(bootstrap);
    const schema = sandboxSchemaQueries(sql(markerSql()));
    assert.throws(() => sql(schema.verify));
    for (const name of ['20260816210000_workspace_stripe_billing_event_ledger.sql','ai_capacity_billing_v2.sql',
      'ai_capacity_billing_v2_activation_gates.sql','ai_capacity_reserve_settle.sql','ai_capacity_entitlement_writer.sql']) {
      try { sql(file(name)); } catch (error) { throw Error(`${name}: ${error.stderr}`); }
    }
    sql(reconcileSql);
    const state = () => sql(schema.verify).split('\n').at(-1);
    assert.equal(state(),'ABSENT');
    assert.throws(() => sql(schema.apply('CHECKOUT_ONLY')));
    const install = schema.apply('ABSENT');
    const finalGrant = 'grant execute on function public.finish_capacity_sandbox_billing(text,text) to service_role;';
    assert.ok(install.includes(finalGrant));
    assert.throws(() => sql(install.replace(finalGrant, `${finalGrant}
      GRANT EXECUTE ON FUNCTION public.finish_capacity_sandbox_billing(text,text) TO authenticated;`)),
      error => error.stderr.includes('division by zero'));
    assert.equal(state(),'ABSENT');
    sql(install);
    assert.equal(state(),'EXACT');
    assert.throws(() => sql(install));
    sql('DROP FUNCTION public.finish_capacity_sandbox_billing(text,text);');
    assert.equal(state(),'BLOCK');
    assert.throws(() => sql(schema.apply('CHECKOUT_ONLY')));
    sql(`DROP TRIGGER guard_capacity_sandbox_billing ON public.workspaces;
      DROP FUNCTION public.guard_capacity_sandbox_billing(),public.prepare_capacity_sandbox_workspace(uuid,text,text,text,text),
        public.read_capacity_sandbox_billing_context(uuid,text,text,jsonb);`);
    assert.equal(state(),'CHECKOUT_ONLY');
    sql(schema.apply('CHECKOUT_ONLY'));
    assert.equal(state(),'EXACT');
    sql(`insert into fanmind_capacity_private.package_prices values ('price_Sandbox99','capacity_99',1,true),('price_Sandbox199','capacity_199',1,true);
      update public.ai_capacity_admin_policy set runtime_activation_ready=true, package_sales_activation_ready=true,
        global_capacity_enabled=true, emergency_spend_freeze=false, fast_enabled=true, package_99_sales_enabled=true;`);
    const prepare = user => `select public.prepare_capacity_sandbox_workspace('${user}','Sandbox','capacity_99','price_Sandbox99','2026-06-v1')`;
    assert.throws(() => sql(service(prepare(confirmedUser))));
    assert.throws(() => sql(`begin;set local role authenticated;${prepare(owner)};rollback;`));
    const w = sql(service(prepare(owner)));
    assert.equal(sql(service(prepare(owner))), w);
    assert.equal(sql(`select count(*) from public.workspace_members where workspace_id='${w}' and role='owner'`),'1');
    assert.equal(sql(`select billing_status from public.workspaces where id='${w}'`),'pending_payment_setup');
    assert.equal(sql('select count(*) from public.ai_capacity_workspace_entitlements'), '0');
    assert.throws(() => sql(`update public.workspaces set billing_status='active' where id='${w}'`),
      error => error.stderr.includes('capacity_sandbox_requires_atomic_finish'));
    assert.throws(() => sql(`update public.workspaces set stripe_customer_id='cus_Unpaid' where id='${w}'`),
      error => error.stderr.includes('capacity_sandbox_requires_atomic_finish'));
    const currentWorkspace = () => JSON.parse(sql(`select row_to_json(w) from public.workspaces w where id='${w}'`));
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace()).allowed,false);
    const now = Date.now() - 20_000;
    const seconds = Math.floor(now / 1000);
    const event = { id:'evt_SandboxCheckout', type:'checkout.session.completed', livemode:false, created:seconds-10,
      data:{object:{id:'cs_test_Sandbox',customer:'cus_Sandbox',subscription:'sub_Sandbox',metadata:{workspace_id:w},client_reference_id:w}} };
    const input = {event, projection:{billing_status:'active',workspace_access_mode:'active',stripe_customer_id:'cus_Sandbox',stripe_subscription_id:'sub_Sandbox',stripe_checkout_session_id:'cs_test_Sandbox'},signedEventVerified:true};
    const subscription = {object:'subscription', id:'sub_Sandbox', customer:'cus_Sandbox', created:seconds-10, livemode:false, status:'active',
      metadata:{workspace_id:w}, pending_update:null,pause_collection:null, cancel_at_period_end:false,cancel_at:null,canceled_at:null,ended_at:null,
      items:{object:'list',has_more:false,data:[{id:'si_Sandbox',subscription:'sub_Sandbox',quantity:1,price:{object:'price',id:'price_Sandbox99',livemode:false},current_period_start:seconds-60,current_period_end:seconds+86400}]},
      latest_invoice:{object:'invoice',id:'in_Sandbox',livemode:false,customer:'cus_Sandbox',parent:{subscription_details:{subscription:'sub_Sandbox'}},
        status:'paid',amount_remaining:0,amount_due:9900,amount_paid:9900,created:seconds-10,attempt_count:1,next_payment_attempt:null,
        status_transitions:{paid_at:seconds-9},hosted_invoice_url:'https://invoice.example.invalid/test',invoice_pdf:null},lastResponse:{requestId:'req_Sandbox'}};
    let finishes=0;
    let forceGrantRollback=true;
    let capturedInput=input;
    const stripe = {subscriptions:{retrieve:async()=>structuredClone(subscription),list:async()=>({object:'list',has_more:false,data:[{id:'sub_Sandbox',customer:'cus_Sandbox',livemode:false}]})}};
    const adapters = {
      stripe, testSecretKey:'sk_test_synthetic', clock:()=>now, finishAllowed:()=>true,
      rpc: async (name, values) => {
        if (name==='finish_capacity_sandbox_billing') {
          finishes++;
          if (forceGrantRollback) {
            // Fail the last write after the canonical projection and entitlement.
            sql(`create function public.reject_test_grant() returns trigger language plpgsql as
              $$begin raise exception 'test_grant_failure'; end$$;
              create trigger reject_test_grant before insert on public.ai_capacity_grants
              for each row execute function public.reject_test_grant();`);
            try {
              return JSON.parse(sql(service(`select public.${name}(${args(values)})`)));
            } finally {
              sql('drop trigger reject_test_grant on public.ai_capacity_grants; drop function public.reject_test_grant()');
              forceGrantRollback=false;
            }
          }
        }
        return JSON.parse(sql(service(`select public.${name}(${args(values)})`)));
      },
      capture: ()=>syncStripeBillingEvent({...capturedInput,captureOnly:true,environment:ledgerEnv,fetchImplementation:async (_url,options)=>{
        const body=JSON.parse(options.body);
        assert.equal(body.p_projection_enabled,false);
        const rows=sql(service(`select coalesce(json_agg(e),'[]') from public.apply_workspace_stripe_billing_event(${args(body)}) e`));
        return new Response(rows,{status:200});
      }}),
    };
    assert.deepEqual(await processCapacitySandboxBilling({...input,event:{...event,livemode:true}},adapters),{status:'unhandled'});
    assert.deepEqual(await processCapacitySandboxBilling(input,{...adapters,finishAllowed:()=>false}),{status:'retry'});
    assert.equal(sql('select count(*) from public.ai_capacity_grants'), '0');
    assert.equal(sql(`select billing_status='active' from public.workspaces where id='${w}'`),'f');
    assert.deepEqual(await processCapacitySandboxBilling(input,adapters),{status:'retry'});
    assert.equal(sql(`select billing_status='active' from public.workspaces where id='${w}'`),'f');
    assert.equal(sql('select count(*) from public.ai_capacity_workspace_entitlements'), '0');
    assert.equal(sql('select count(*) from public.workspace_stripe_billing_reconciliations'), '0');
    assert.deepEqual(await processCapacitySandboxBilling(input,adapters),{status:'handled'});
    assert.deepEqual(await processCapacitySandboxBilling(input,adapters),{status:'handled'});
    assert.equal(finishes,2);
    assert.equal(sql(`select billing_status||':'||last_invoice_id from public.workspaces where id='${w}'`),'active:in_Sandbox');
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace()).allowed,true);
    assert.equal(sql(`select package_id||':'||active from public.ai_capacity_workspace_entitlements where workspace_id='${w}'`),'capacity_99:true');
    const originalBudget=sql('select granted_eur_microcents from public.ai_capacity_grants');
    assert.match(originalBudget,/^[1-9][0-9]*$/u);
    sql('update public.ai_capacity_admin_policy set package_99_budget_eur_microcents=package_99_budget_eur_microcents+1');
    subscription.lastResponse.requestId='req_SandboxNext';
    capturedInput={...input,event:{id:'evt_SandboxInvoice',type:'invoice.paid',livemode:false,created:seconds-9,
      data:{object:subscription.latest_invoice}},projection:{billing_status:'active',last_invoice_id:'in_Sandbox'}};
    assert.deepEqual(await processCapacitySandboxBilling(capturedInput,{...adapters,clock:()=>now+1000}),{status:'handled'});
    assert.equal(finishes,3);
    assert.equal(sql('select granted_eur_microcents from public.ai_capacity_grants'),originalBudget);

    async function deliver(id, type, created, object, projection) {
      subscription.lastResponse.requestId = `req_${id}`;
      capturedInput = {...input, event:{id:`evt_${id}`,type,livemode:false,created,data:{object}},projection};
      return processCapacitySandboxBilling(capturedInput,{...adapters,clock:()=>1000*(created+1)});
    }

    const price = subscription.items.data[0].price;
    subscription.items.data[0].price = {...price,id:'price_Sandbox199'};
    assert.deepEqual(await deliver('SandboxOtherPackage','customer.subscription.updated',seconds,subscription,
      {billing_status:'active'}),{status:'retry'});
    assert.equal(currentWorkspace().billing_suspended_reason,'stripe_reconciliation_required');
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace()).allowed,false);
    assert.equal(sql(`select package_id||':'||active from public.ai_capacity_workspace_entitlements where workspace_id='${w}'`),'capacity_99:false');
    assert.equal(sql('select granted_eur_microcents from public.ai_capacity_grants'),originalBudget);
    subscription.items.data[0].price = price;

    const paidInvoice = subscription.latest_invoice;
    subscription.status = 'past_due';
    subscription.latest_invoice = {...paidInvoice,id:'in_SandboxRenewal',status:'open',
      amount_remaining:9900,amount_paid:0,created:seconds,attempt_count:2,
      status_transitions:{paid_at:null}};
    assert.deepEqual(await deliver('SandboxFailed','invoice.payment_failed',seconds+1,subscription.latest_invoice,
      {billing_status:'payment_failed',last_invoice_id:'in_SandboxRenewal'}),{status:'handled'});
    assert.equal(currentWorkspace().billing_status,'payment_failed');
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace()).reason,'billing_grace');
    assert.equal(sql(`select active from public.ai_capacity_workspace_entitlements where workspace_id='${w}'`),'f');

    subscription.status = 'active';
    subscription.latest_invoice = {...subscription.latest_invoice,status:'paid',amount_remaining:0,
      amount_paid:9900,status_transitions:{paid_at:seconds+2}};
    assert.deepEqual(await deliver('SandboxRecovered','invoice.paid',seconds+2,subscription.latest_invoice,
      {billing_status:'active',last_invoice_id:'in_SandboxRenewal'}),{status:'handled'});
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace()).allowed,true);
    assert.equal(sql(`select active from public.ai_capacity_workspace_entitlements where workspace_id='${w}'`),'t');

    const periodEnd = subscription.items.data[0].current_period_end;
    subscription.cancel_at_period_end = true;
    subscription.canceled_at = seconds+3;
    assert.deepEqual(await deliver('SandboxCancelScheduled','customer.subscription.updated',seconds+3,subscription,
      {billing_status:'active',subscription_cancel_at_period_end:true}),{status:'handled'});
    assert.equal(currentWorkspace().subscription_cancel_at_period_end,true);
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace()).allowed,true);
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace(),new Date(periodEnd*1000)).allowed,false);

    subscription.status = 'canceled';
    subscription.cancel_at_period_end = false;
    subscription.ended_at = seconds+4;
    assert.deepEqual(await deliver('SandboxCancelled','customer.subscription.deleted',seconds+4,subscription,
      {billing_status:'cancelled',workspace_access_mode:'archived_readonly'}),{status:'handled'});
    assert.equal(currentWorkspace().billing_status,'cancelled');
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace()).reason,'workspace_archived');
    assert.equal(sql(`select active from public.ai_capacity_workspace_entitlements where workspace_id='${w}'`),'f');
    assert.equal(sql('select granted_eur_microcents from public.ai_capacity_grants'),originalBudget);
});

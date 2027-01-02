import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { activateForeignDiscountPurchase, processCapacitySandboxBilling, resolveReversedPurchase } from '../src/lib/capacitySandboxBilling.mjs';
import { withReversalCustomer } from '../src/lib/stripeReversalCustomer.mjs';
import { allowCapacityRepurchase } from '../src/lib/capacityRepurchase.mjs';
import { syncStripeBillingEvent } from '../src/lib/stripeBillingEventSync.mjs';
import { evaluateWorkspaceProcessingEntitlement } from '../src/lib/workspaceProcessingPolicy.mjs';
import { markerSql, reconcileSql } from '../scripts/operations/ai-capacity-install-contract.mjs';
import { assertSandboxSchemaRequest, sandboxSchemaPackage, sandboxSchemaQueries } from '../scripts/operations/capacity-sandbox-schema-staging.mjs';
import { purchasesSql } from '../scripts/operations/capacity-purchase-staging-proof.mjs';
import { scheduleCapacityPackageChange, setCapacityCancellation, withdrawCapacityPackageChange } from '../src/lib/capacityPackageChange.mjs';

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
-- The value rules Production has on this table, read there on 2027-01-02, so
-- that the purchase chain cannot store a value they refuse.
alter table public.workspaces
  add constraint workspaces_billing_provider_check check (billing_provider is null or billing_provider in ('manual','stripe')),
  add constraint workspaces_billing_status_check check (billing_status is null or billing_status in ('demo_free','pending_payment_setup',
    'pending_sepa_mandate','active','past_due','payment_failed','suspended','manual_suspended','cancelled','expired')),
  add constraint workspaces_commercial_option_check check (commercial_option in ('pilot_only','starter_paid_setup','starter_12m_setup_waived')),
  add constraint workspaces_commitment_months_check check (commitment_months in (0,12)),
  add constraint workspaces_monthly_fee_cents_check check (monthly_fee_cents >= 0),
  add constraint workspaces_payment_collection_method_check check (payment_collection_method is null
    or payment_collection_method in ('none','manual_invoice','sepa_direct_debit')),
  add constraint workspaces_plan_id_check check (plan_id in ('pilot','starter','growth','agency')),
  add constraint workspaces_setup_fee_cents_check check (setup_fee_cents >= 0),
  add constraint workspaces_test_access_flags_object_check check (jsonb_typeof(test_access_flags) = 'object'),
  add constraint workspaces_workspace_access_mode_check check (workspace_access_mode in ('active','archived_readonly'));
create table public.workspace_members (workspace_id uuid references public.workspaces, user_id uuid references auth.users, role text, unique (workspace_id,user_id));
create table public.demo_start_sessions (workspace_id uuid references public.workspaces);
create table public.admin_notifications (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), source text, metadata jsonb not null default '{}');
create table public.operations_audit_log (id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), action text not null, target_id uuid, technical_reference text);
create schema supabase_migrations;
create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
insert into auth.users values ('${owner}','sandbox-owner@example.invalid',now(),null,'{"capacity_checkout_synthetic":true}'),
  ('${confirmedUser}','normal@example.invalid',now(),null,'{}');
`;

const ledgerEnv = {
  FANMIND_STRIPE_BILLING_EVENT_LEDGER_ENABLED: 'true',
  FANMIND_STRIPE_BILLING_EVENT_LEDGER_CONTROL_CONFIRMED: '20260816210000',
  FANMIND_STRIPE_BILLING_CANONICAL_RECONCILIATION_CONFIRMED: 'false',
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
    GITHUB_RUN_ATTEMPT:'1',
    FANMIND_ENABLE_NON_PRODUCTION_WRITES:'true', FANMIND_NON_PRODUCTION_WRITE_ACK:'I_UNDERSTAND_NON_PRODUCTION_ONLY' };
  assert.doesNotThrow(() => assertSandboxSchemaRequest(apply,packageSha));
  for (const patch of [
    {GITHUB_ACTOR_ID:'1'}, {REVIEWED_COMMIT:'c'.repeat(40)}, {PACKAGE_SHA256:'c'.repeat(64)},
    {FANMIND_TARGET_SUPABASE_PROJECT_REF:'drqkpdvtbbrrdwmtrodz'}, {PGUSER:'postgres.drqkpdvtbbrrdwmtrodz'},
    {PGSSLMODE:'require'}, {CAPACITY_ACTION:'apply'}, {FANMIND_ENABLE_NON_PRODUCTION_WRITES:'true'},
    {FANMIND_NON_PRODUCTION_WRITE_ACK:'I_UNDERSTAND_NON_PRODUCTION_ONLY'},
  ]) assert.throws(() => assertSandboxSchemaRequest({...env,...patch},packageSha));
  assert.throws(() => assertSandboxSchemaRequest({...apply,GITHUB_RUN_ATTEMPT:'2'},packageSha));
});

test('Sandbox schedules next-period price, recovers ambiguous requests, and releases only its own pending switch', async () => {
  const now=100000;
  const target={workspaceId:owner,subscriptionId:'sub_Synthetic',customerId:'cus_Synthetic',currentPrice:'price_Sandbox99',
    change:{id:confirmedUser,fromPrice:'price_Sandbox99',toPrice:'price_Sandbox312',status:'preparing',
      startsAt:95000,effectiveAt:105000,createdAt:now,scheduleId:null}};
  const subscription={object:'subscription',livemode:false,id:target.subscriptionId,customer:target.customerId,
    metadata:{workspace_id:owner},status:'active',cancel_at_period_end:false,cancel_at:null,collection_method:'charge_automatically',
    automatic_tax:{enabled:true,liability:null},currency:'eur',schedule:null,items:{has_more:false,data:[
      {quantity:1,price:{id:target.currentPrice,livemode:false},current_period_start:95000,current_period_end:105000},
    ]}};
  const schedule={object:'subscription_schedule',livemode:false,id:'sub_sched_Synthetic',customer:target.customerId,
    subscription:target.subscriptionId,end_behavior:'release',status:'active',metadata:{},current_phase:{start_date:95000,end_date:105000},
    phases:[{start_date:95000,end_date:105000,items:[{price:target.currentPrice,quantity:1}]}]};
  let allowed=true;
  const keys=[];
  const actions=[];
  let loseUpdate=true;
  let loseRelease=true;
  const stripe={subscriptions:{retrieve:async()=>structuredClone(subscription)},subscriptionSchedules:{
    create:async (params,{idempotencyKey})=>{
      assert.deepEqual(params,{from_subscription:target.subscriptionId});
      keys.push(idempotencyKey);
      if(!subscription.schedule){subscription.schedule=schedule.id;throw Error('response_lost');}
      return structuredClone(schedule);
    },
    retrieve:async objectId=>{assert.equal(objectId,schedule.id);return structuredClone(schedule);},
    update:async (objectId,params,{idempotencyKey})=>{
      assert.equal(objectId,schedule.id);
      assert.equal(params.proration_behavior,'none');
      assert.equal(params.end_behavior,'release');
      assert.equal(params.phases[0].end_date,105000);
      assert.equal(params.phases[1].start_date,105000);
      assert.equal(params.phases[1].items[0].price,target.change.toPrice);
      assert.ok(params.phases.every(phase=>phase.proration_behavior==='none'&&phase.automatic_tax.enabled));
      keys.push(idempotencyKey);
      Object.assign(schedule,params);
      schedule.phases[1].end_date=110000;
      if(loseUpdate){loseUpdate=false;throw Error('response_lost');}
      return structuredClone(schedule);
    },
    release:async (objectId,params,{idempotencyKey})=>{
      assert.equal(objectId,schedule.id);
      assert.deepEqual(params,{preserve_cancel_date:true});
      keys.push(idempotencyKey);
      subscription.schedule=null;
      Object.assign(schedule,{status:'released',subscription:null,released_subscription:target.subscriptionId,released_at:now+5});
      if(loseRelease){loseRelease=false;throw Error('response_lost');}
      return structuredClone(schedule);
    },
  }};
  const persist=async (action,request,scheduleId)=>{
    assert.equal(request,target.change.id);
    assert.equal(scheduleId,schedule.id);
    actions.push(action);
    if(action==='bind') target.change.scheduleId=scheduleId;
    if(action==='schedule') target.change.status='scheduled';
  };
  const input={stripe,target,persist,allowed:()=>allowed,clock:()=>now*1000};
  allowed=false;
  await assert.rejects(scheduleCapacityPackageChange(input),/unavailable/u);
  assert.deepEqual(keys,[]);
  allowed=true;
  await assert.rejects(scheduleCapacityPackageChange(input),/response_lost/u);
  await assert.rejects(scheduleCapacityPackageChange(input),/response_lost/u);
  assert.equal(keys[0],keys[1]);
  assert.deepEqual(actions,['bind']);
  assert.equal(await scheduleCapacityPackageChange(input),'scheduled');
  assert.equal(await scheduleCapacityPackageChange(input),'scheduled');
  assert.deepEqual(actions,['bind','schedule']);
  assert.equal(keys.length,3);
  target.change.status='withdrawing';
  schedule.metadata.fanmind_capacity_change=owner;
  await assert.rejects(withdrawCapacityPackageChange(input),/unavailable/u);
  assert.equal(keys.length,3);
  schedule.metadata.fanmind_capacity_change=target.change.id;
  await assert.rejects(withdrawCapacityPackageChange(input),/response_lost/u);
  assert.equal(await withdrawCapacityPackageChange(input),'withdrawn');
  assert.equal(keys.length,4);
  assert.deepEqual(actions,['bind','schedule','withdrawn']);
});

test('Capacity cancellation and continuation mutate only the verified Stripe test period and replay a lost response', async () => {
  const now=100000;
  const target={workspaceId:owner,subscriptionId:'sub_Synthetic',customerId:'cus_Synthetic',currentPrice:'price_Sandbox99',
    cancellationPending:false,cancellationIntent:{id:confirmedUser,desired:true,startsAt:95000,effectiveAt:105000},change:{},
    previousScheduleId:'sub_sched_Applied',previousRequestId:owner};
  const subscription={object:'subscription',livemode:false,id:target.subscriptionId,customer:target.customerId,
    metadata:{workspace_id:owner},status:'active',cancel_at_period_end:false,cancel_at:null,collection_method:'charge_automatically',
    automatic_tax:{enabled:true,liability:null},currency:'eur',schedule:'sub_sched_Foreign',items:{has_more:false,data:[
      {quantity:1,price:{id:target.currentPrice,livemode:false},current_period_start:95000,current_period_end:105000},
    ]}};
  const applied={object:'subscription_schedule',livemode:false,id:target.previousScheduleId,customer:target.customerId,
    subscription:target.subscriptionId,end_behavior:'release',status:'active',metadata:{fanmind_capacity_change:owner},
    current_phase:{start_date:95000,end_date:105000},phases:[{start_date:95000,end_date:105000,items:[{price:target.currentPrice,quantity:1}]}]};
  let allowed=true;
  let reads=0;
  let loseUpdate=true;
  const writes=[];
  const stripe={subscriptions:{retrieve:async()=>{reads++;return structuredClone(subscription);},update:async(id,params,options)=>{
    assert.equal(id,target.subscriptionId);
    assert.deepEqual(params,{cancel_at_period_end:target.cancellationIntent.desired,proration_behavior:'none'});
    assert.equal(options.idempotencyKey,`fanmind:capacity-cancellation:${target.cancellationIntent.id}`);
    writes.push(params.cancel_at_period_end?'cancel':'continue');
    subscription.cancel_at_period_end=params.cancel_at_period_end;
    subscription.cancel_at=params.cancel_at_period_end?105000:null;
    if(loseUpdate){loseUpdate=false;throw Error('response_lost');}
  }},subscriptionSchedules:{
    retrieve:async id=>{assert.equal(id,applied.id);return structuredClone(applied);},
    release:async(id,params)=>{
      assert.equal(id,applied.id);
      assert.deepEqual(params,{preserve_cancel_date:true});
      writes.push('release_previous');subscription.schedule=null;
    },
  }};
  const input={stripe,target,desired:true,allowed:()=>allowed,clock:()=>now*1000};
  await assert.rejects(setCapacityCancellation(input),/unavailable/u);
  assert.equal(reads,0);
  target.change=null;
  await assert.rejects(setCapacityCancellation(input),/unavailable/u);
  assert.deepEqual(writes,[]);
  subscription.schedule=applied.id;
  applied.phases.push({start_date:105000,end_date:106000,items:[{price:'price_Foreign',quantity:1}]});
  await assert.rejects(setCapacityCancellation(input),/unavailable/u);
  assert.deepEqual(writes,[]);
  applied.phases.pop();
  await assert.rejects(setCapacityCancellation(input),/response_lost/u);
  await setCapacityCancellation(input);
  assert.deepEqual(writes,['release_previous','cancel']);
  target.cancellationIntent={...target.cancellationIntent,desired:false,id:owner};
  allowed=false;
  await assert.rejects(setCapacityCancellation({...input,desired:false}),/unavailable/u);
  allowed=true;
  await setCapacityCancellation({...input,desired:false});
  await setCapacityCancellation({...input,desired:false});
  assert.deepEqual(writes,['release_previous','cancel','continue']);
  // A start-price customer can cancel too, but only with exactly that discount.
  const discount=coupon=>({object:'discount',source:{type:'coupon',coupon}});
  subscription.discounts=[discount('FanMindStart')];
  await assert.rejects(setCapacityCancellation({...input,desired:false}),/unavailable/u);
  target.startPriceCoupon='FanMindStart';
  await setCapacityCancellation({...input,desired:false});
  for(const discounts of [[discount('Other')],['di_Unexpanded'],[discount('FanMindStart'),discount('FanMindStart')]]) {
    subscription.discounts=discounts;
    await assert.rejects(setCapacityCancellation({...input,desired:false}),/unavailable/u);
  }
  subscription.discounts=[];
  subscription.status='canceled';
  await assert.rejects(setCapacityCancellation({...input,desired:false}),/unavailable/u);
  subscription.status='active';
  subscription.livemode=true;
  await assert.rejects(setCapacityCancellation({...input,desired:false}),/unavailable/u);
  assert.deepEqual(writes,['release_previous','cancel','continue']);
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
    sql(file('20270102130000_workspace_card_payment_method.sql'));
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
    sql(file('20270102120000_capacity_repurchase.sql'));
    assert.equal(state(),'EXACT','the chain check still accepts the schema');
    sql(file('20270102140000_released_purchase_retention.sql'));
    assert.equal(state(),'EXACT','also with the retention file');
    sql(file('20270102140000_released_purchase_retention_rollback.sql'));
    sql(file('20270102120000_capacity_repurchase_rollback.sql'));
    assert.equal(state(),'EXACT');
    assert.throws(()=>sql(file('20270102140000_released_purchase_retention.sql')),/released_purchase_retention_predecessor_missing/u);
    sql('DROP FUNCTION public.finish_capacity_sandbox_billing(text,text);');
    assert.equal(state(),'BLOCK');
    assert.throws(() => sql(schema.apply('CHECKOUT_ONLY')));
    sql(`DROP TRIGGER guard_capacity_sandbox_billing ON public.workspaces;
      DROP FUNCTION public.guard_capacity_sandbox_billing(),public.prepare_capacity_sandbox_workspace(uuid,text,text,text,text,text),public.capacity_checkout_session(uuid,uuid,text,timestamptz),
        public.read_capacity_sandbox_billing_context(uuid,text,text,jsonb),public.capacity_sandbox_package_change(uuid,uuid,text,text,uuid,text);
      DROP TABLE public.workspace_capacity_checkout_sessions,public.capacity_public_checkout,public.workspace_capacity_package_changes,public.workspace_capacity_cancellation_requests;`);
    assert.equal(state(),'CHECKOUT_ONLY');
    sql(schema.apply('CHECKOUT_ONLY'));
    assert.equal(state(),'EXACT');
    sql(`insert into fanmind_capacity_private.package_prices values ('price_Sandbox99','capacity_99',1,true),
        ('price_Sandbox199','capacity_199',1,true),('price_Sandbox312','capacity_312',1,true);
      update public.ai_capacity_admin_policy set runtime_activation_ready=true, package_sales_activation_ready=true,
        global_capacity_enabled=true, emergency_spend_freeze=false, fast_enabled=true, package_99_sales_enabled=true,
        package_199_sales_enabled=true,package_312_sales_enabled=true;`);
    const prepare = user => `select public.prepare_capacity_sandbox_workspace('${user}','Sandbox','capacity_99','price_Sandbox99','2026-12-v1',null)`;
    assert.throws(() => sql(service(prepare(confirmedUser))));
    assert.throws(() => sql(`begin;set local role authenticated;${prepare(owner)};rollback;`));
    // The application checks the exact displayed revision; the chain only accepts a well-formed one.
    assert.throws(() => sql(service(prepare(owner).replace('2026-12-v1','draft'))),/capacity_sandbox_admission_denied/u);
    const w = sql(service(prepare(owner)));
    assert.equal(sql(service(prepare(owner))), w);
    assert.equal(sql(`select count(*) from public.workspace_members where workspace_id='${w}' and role='owner'`),'1');
    assert.equal(sql(`select billing_status from public.workspaces where id='${w}'`),'pending_payment_setup');
    const checkoutEvidence = JSON.parse(sql(service(`select public.read_capacity_sandbox_billing_context('${w}',null,null,'{}')`)));
    assert.deepEqual({workspaceId:checkoutEvidence.workspaceId,basePriceId:checkoutEvidence.basePriceId,bound:checkoutEvidence.bound,
      customerId:checkoutEvidence.customerId,subscriptionId:checkoutEvidence.subscriptionId},
    {workspaceId:w,basePriceId:'price_Sandbox99',bound:false,customerId:null,subscriptionId:null});
    assert.ok(Date.parse(checkoutEvidence.admittedUntil) > Date.now()+11*3600_000);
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
    const subscription = {object:'subscription', id:'sub_Sandbox', customer:'cus_Sandbox', created:seconds-10, livemode:false, status:'active',discounts:[],
      metadata:{workspace_id:w}, pending_update:null,pause_collection:null, cancel_at_period_end:false,cancel_at:null,canceled_at:null,ended_at:null,
      items:{object:'list',has_more:false,data:[{id:'si_Sandbox',subscription:'sub_Sandbox',quantity:1,discounts:[],price:{object:'price',id:'price_Sandbox99',livemode:false},current_period_start:seconds-60,current_period_end:seconds+86400}]},
      latest_invoice:{object:'invoice',id:'in_Sandbox',livemode:false,discounts:[],total_discount_amounts:[],customer:'cus_Sandbox',parent:{subscription_details:{subscription:'sub_Sandbox'}},
        status:'paid',amount_remaining:0,amount_due:9900,amount_paid:9900,currency:'eur',created:seconds-10,attempt_count:1,next_payment_attempt:null,
        status_transitions:{paid_at:seconds-9},hosted_invoice_url:'https://invoice.example.invalid/test',invoice_pdf:null},lastResponse:{requestId:'req_Sandbox'}};
    let finishes=0;
    let forceGrantRollback=true;
    let capturedInput=input;
    let renewalLine;
    const stripe = {subscriptions:{retrieve:async()=>structuredClone(subscription),list:async()=>({object:'list',has_more:false,
      data:[{id:subscription.id,customer:subscription.customer,livemode:false}]})},invoices:{
      listLineItems:async()=>({object:'list',has_more:false,data:[renewalLine]}),
    }};
    const alerts = [];
    const adapters = {
      reportForeignDiscount: async alert => { alerts.push(alert); },
      stripe, testSecretKey:'sk_test_synthetic', clock:()=>now, finishAllowed:()=>true,
      rpc: async (name, values) => {
        // Like the real adapter: without the repurchase SQL nothing was released.
        if (name==='is_released_capacity_purchase') return sql(`select to_regprocedure('public.${name}(text,text)') is not null`)==='t' &&
          sql(service(`select public.${name}(${args(values)})`))==='t';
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
    const discount = coupon => ({object:'discount',source:{type:'coupon',coupon}});
    const start = discount('FanMindStartpreis'), foreign = discount('Foreign');
    for (const [ongoing, invoiced, position=[], applied=[]] of [[[foreign],[foreign]], [[],[foreign]], [[start,foreign],[start]], [['di_Unexpanded'],[]], [undefined,[]],
      [[],[],[foreign]], [[],[],[],[foreign]], [[start],[start],[],[start,foreign]], [[],[],[],['di_Unexpanded']], [[],[],null]]) {
      subscription.items.data[0].discounts = position ?? undefined;
      subscription.latest_invoice.total_discount_amounts = applied.map(item => ({amount:100,discount:item}));
      subscription.discounts = ongoing;
      subscription.latest_invoice.discounts = invoiced;
      assert.deepEqual(await processCapacitySandboxBilling(input,{...adapters,reportForeignDiscount:async()=>{throw new Error('down');}}),{status:'retry'});
      alerts.length = 0;
      assert.deepEqual(await processCapacitySandboxBilling(input,adapters),{status:'handled'});
      assert.deepEqual(alerts,[{workspaceId:w,invoiceId:'in_Sandbox',amountPaid:9900,currency:'eur',livemode:false}]);
      assert.equal(finishes,0,'a foreign discount never activates a package');
    }
    assert.equal(sql(`select billing_status='active' from public.workspaces where id='${w}'`),'f');
    subscription.discounts = [start];
    subscription.latest_invoice.discounts = [start];
    subscription.items.data[0].discounts = [];
    subscription.latest_invoice.total_discount_amounts = [{amount:4910,discount:start}];
    alerts.length = 0;
    assert.deepEqual(await processCapacitySandboxBilling(input,adapters),{status:'retry'});
    assert.equal(sql(`select billing_status='active' from public.workspaces where id='${w}'`),'f');
    assert.equal(sql('select count(*) from public.ai_capacity_workspace_entitlements'), '0');
    assert.equal(sql('select count(*) from public.workspace_stripe_billing_reconciliations'), '0');
    assert.deepEqual(await processCapacitySandboxBilling(input,adapters),{status:'handled'});
    assert.deepEqual(await processCapacitySandboxBilling(input,adapters),{status:'handled'});
    assert.equal(finishes,2);
    assert.deepEqual(alerts,[],'the start price raises no alert');
    assert.equal(sql(`select billing_status||':'||last_invoice_id from public.workspaces where id='${w}'`),'active:in_Sandbox');
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace()).allowed,true);
    assert.equal(sql(`select package_id||':'||active from public.ai_capacity_workspace_entitlements where workspace_id='${w}'`),'capacity_99:true');
    // The Staging purchase proof finds exactly this activated purchase.
    assert.deepEqual(JSON.parse(sql(purchasesSql())),[{workspace:w,customer:'cus_Sandbox',subscription:'sub_Sandbox',price:'price_Sandbox99'}]);
    for (const change of [`update public.workspaces set billing_status='payment_failed' where id='${w}'`, 'update public.ai_capacity_grants set reversed_eur_microcents=1',
      'update public.ai_capacity_grants set grant_key=grant_key||$$x$$', `insert into public.ai_capacity_grants select (jsonb_populate_record(g,jsonb_build_object('id',gen_random_uuid(),'grant_key','stripe-period:second','billing_period_key',repeat('e',64)))).* from public.ai_capacity_grants g`])
      assert.equal(sql(`begin; set local session_replication_role=replica; ${change}; set local session_replication_role=origin; ${purchasesSql()}; rollback;`).split('\n').at(-1),'[]',change);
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

    const changeRpc = (user,action,price=null,request=null,schedule=null) =>
      JSON.parse(sql(service(`select public.capacity_sandbox_package_change(${quote(w)},${quote(user)},${quote(action)},${quote(price)},${quote(request)},${quote(schedule)})`)));
    assert.throws(()=>changeRpc(confirmedUser,'begin','price_Sandbox199'));
    assert.throws(()=>sql(service(`select public.capacity_sandbox_package_change(null,'${confirmedUser}','status',null,null,null)`)));
    assert.equal(JSON.parse(sql(service(`select public.capacity_sandbox_package_change(null,'${owner}','status',null,null,null)`))).workspaceId,w);
    assert.throws(()=>changeRpc(owner,'begin','price_Outside'));
    assert.throws(()=>changeRpc(owner,'begin','price_Sandbox99'));
    const pending = changeRpc(owner,'begin','price_Sandbox199').change;
    assert.equal(pending.status,'preparing');
    assert.equal(changeRpc(owner,'begin','price_Sandbox199').change.id,pending.id);
    assert.throws(()=>changeRpc(owner,'begin','price_Sandbox312'));
    assert.throws(()=>changeRpc(owner,'schedule',null,pending.id,'sub_sched_Synthetic'));
    changeRpc(owner,'bind',null,pending.id,'sub_sched_Synthetic');
    assert.throws(()=>changeRpc(owner,'bind',null,pending.id,'sub_sched_Unrelated'));
    assert.equal(changeRpc(owner,'schedule',null,pending.id,'sub_sched_Synthetic').change.status,'scheduled');
    assert.throws(()=>changeRpc(owner,'cancel_request'),/capacity_package_change_withdraw_required/u);
    assert.equal(changeRpc(owner,'withdraw',null,pending.id).change.status,'withdrawing');
    assert.equal(changeRpc(owner,'withdrawn',null,pending.id,'sub_sched_Synthetic').change,null);
    assert.equal(sql('select granted_eur_microcents from public.ai_capacity_grants'),originalBudget);

    const cancellation=changeRpc(owner,'cancel_request').cancellationIntent;
    assert.equal(cancellation.desired,true);
    assert.equal(changeRpc(owner,'cancel_request').cancellationIntent.id,cancellation.id);
    assert.throws(()=>changeRpc(owner,'cancel_revoke'),/capacity_sandbox_cancellation_pending/u);
    assert.throws(()=>changeRpc(owner,'begin','price_Sandbox199'),/capacity_sandbox_cancellation_pending/u);

    const periodEnd = subscription.items.data[0].current_period_end;
    subscription.cancel_at_period_end = true;
    subscription.canceled_at = seconds+3;
    assert.deepEqual(await deliver('SandboxCancelScheduled','customer.subscription.updated',seconds+3,subscription,
      {billing_status:'active',subscription_cancel_at_period_end:true}),{status:'handled'});
    assert.equal(currentWorkspace().subscription_cancel_at_period_end,true);
    assert.equal(changeRpc(owner,'status').cancellationIntent,null);
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace()).allowed,true);
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace(),new Date(periodEnd*1000)).allowed,false);

    const continuation=changeRpc(owner,'cancel_revoke').cancellationIntent;
    assert.equal(continuation.desired,false);
    assert.notEqual(continuation.id,cancellation.id);
    subscription.cancel_at_period_end=false;
    subscription.canceled_at=null;
    assert.deepEqual(await deliver('SandboxContinued','customer.subscription.updated',seconds+4,subscription,
      {billing_status:'active',subscription_cancel_at_period_end:false}),{status:'handled'});
    assert.equal(changeRpc(owner,'status').cancellationIntent,null);
    assert.equal(currentWorkspace().subscription_cancel_at_period_end,false);

    subscription.status = 'canceled';
    subscription.cancel_at_period_end = false;
    subscription.ended_at = seconds+5;
    assert.deepEqual(await deliver('SandboxCancelled','customer.subscription.deleted',seconds+5,subscription,
      {billing_status:'cancelled',workspace_access_mode:'archived_readonly'}),{status:'handled'});
    assert.equal(currentWorkspace().billing_status,'cancelled');
    assert.equal(evaluateWorkspaceProcessingEntitlement(currentWorkspace()).reason,'workspace_archived');
    assert.equal(sql(`select active from public.ai_capacity_workspace_entitlements where workspace_id='${w}'`),'f');
    assert.equal(sql('select granted_eur_microcents from public.ai_capacity_grants'),originalBudget);

    async function renewInto(label, from, to, previousBudget, nextBudget) {
      // Start with a closed prior period and purchased balance. A provider
      // schedule is present only for a package change.
      const changesPackage=from!==to;
      const fixtureOwner=sql(`select gen_random_uuid()`);
      sql(`insert into auth.users values('${fixtureOwner}','${label}@example.invalid',now(),null,'{"capacity_checkout_synthetic":true}')`);
      const workspace=sql(service(`select public.prepare_capacity_sandbox_workspace('${fixtureOwner}','${label}','capacity_${from}','price_Sandbox${from}','2026-12-v1',null)`));
      const customer=`cus_${label}`;
      const sub=`sub_${label}`;
      const item=`si_${label}`;
      const schedule=`sub_sched_${label}`;
      const nextInvoice=`in_${label}`;
      const boundary=Math.floor(Date.now()/1000)-15;
      const oldPeriodStart=boundary-30*86400;
      const nextEnd=boundary+30*86400;
      const priorKey=`old-${label}`;
      sql(`begin;select set_config('fanmind.capacity_sandbox_finish','${workspace}',true);
        update public.workspaces set stripe_customer_id='${customer}',stripe_subscription_id='${sub}',billing_status='active',
          billing_current_period_end_at=to_timestamp(${boundary}),subscription_cancel_at_period_end=false where id='${workspace}';
        insert into public.ai_capacity_workspace_entitlements
          (workspace_id,billing_contract_version,package_id,billing_period_key,period_start,period_end,revision,active,source_fingerprint)
          values('${workspace}','capacity_v2','capacity_${from}','${priorKey}',to_timestamp(${oldPeriodStart}),to_timestamp(${boundary}),1,true,repeat('a',64));
        ${changesPackage ? `insert into public.workspace_capacity_package_changes
          (workspace_id,owner_user_id,from_price_id,to_price_id,period_start,effective_at,status,stripe_schedule_id)
          values('${workspace}','${fixtureOwner}','price_Sandbox${from}','price_Sandbox${to}',${oldPeriodStart},${boundary},'scheduled','${schedule}');` : ''}
        commit;`);
      sql(service(`select public.ai_capacity_grant_credit('${workspace}','included_period','included-${label}',
        'capacity_${from}','${priorKey}',to_timestamp(${oldPeriodStart}),to_timestamp(${boundary}),null,${previousBudget},'{}');
        select public.ai_capacity_grant_credit('${workspace}','purchased','purchased-${label}',null,null,null,null,null,200000000,'{}')`));
      Object.assign(subscription,{id:sub,customer,status:'past_due',schedule:changesPackage?schedule:null,created:oldPeriodStart,
        metadata:{workspace_id:workspace},cancel_at_period_end:false,canceled_at:null,ended_at:null,
        items:{object:'list',has_more:false,data:[{id:item,subscription:sub,quantity:1,price:{object:'price',id:`price_Sandbox${to}`,livemode:false},
          current_period_start:boundary,current_period_end:nextEnd}]},
        latest_invoice:{...paidInvoice,id:nextInvoice,customer,parent:{subscription_details:{subscription:sub}},
          billing_reason:'subscription_cycle',currency:'eur',status:'open',amount_due:to*100,amount_remaining:to*100,amount_paid:0,
          created:boundary,attempt_count:2,status_transitions:{paid_at:null}}});
      const changeStatus = () => sql(`select status from public.workspace_capacity_package_changes where workspace_id='${workspace}'`);
      const entitlement = () => sql(`select package_id||':'||active from public.ai_capacity_workspace_entitlements where workspace_id='${workspace}'`);
      const grants = () => JSON.parse(sql(`select json_agg(json_build_array(grant_kind,package_id,granted_eur_microcents)
        order by grant_kind,granted_eur_microcents) from public.ai_capacity_grants where workspace_id='${workspace}'`));
      if(changesPackage){
        const observedNext=structuredClone(subscription);
        subscription.status='active';
        subscription.items.data[0].price.id=`price_Sandbox${from}`;
        subscription.latest_invoice={...subscription.latest_invoice,id:`in_Old${label}`,status:'paid',amount_due:from*100,
          amount_remaining:0,amount_paid:from*100,status_transitions:{paid_at:boundary}};
        assert.deepEqual(await deliver(`${label}Old`,'invoice.paid',boundary,subscription.latest_invoice,
          {billing_status:'active'}),{status:'retry'});
        assert.equal(changeStatus(),'scheduled');
        assert.equal(entitlement(),`capacity_${from}:false`);
        assert.equal(grants().length,2);
        Object.assign(subscription,observedNext);
      }
      assert.deepEqual(await deliver(`${label}Failed`,'invoice.payment_failed',boundary+1,subscription.latest_invoice,
        {billing_status:'payment_failed'}),{status:'handled'});
      assert.equal(changeStatus(),changesPackage?'scheduled':'');
      assert.equal(entitlement(),`capacity_${from}:false`);
      assert.deepEqual(grants(),[['included_period',`capacity_${from}`,previousBudget],['purchased',null,200000000]]);

      subscription.status='active';
      subscription.latest_invoice={...subscription.latest_invoice,status:'paid',amount_remaining:0,amount_paid:to*100,
        status_transitions:{paid_at:boundary+2}};
      if(changesPackage){
        renewalLine={object:'line_item',invoice:nextInvoice,livemode:false,currency:'eur',quantity:1,amount:to*100,
          pricing:{type:'price_details',price_details:{price:`price_Sandbox${from}`}},
          parent:{type:'subscription_item_details',subscription_item_details:{subscription:sub,subscription_item:item,proration:false}},
          period:{start:boundary,end:nextEnd}};
        assert.deepEqual(await deliver(`${label}Paid`,'invoice.paid',boundary+2,subscription.latest_invoice,
          {billing_status:'active'}),{status:'retry'});
        assert.equal(changeStatus(),'scheduled');
        renewalLine.pricing.price_details.price=`price_Sandbox${to}`;
        assert.deepEqual(await processCapacitySandboxBilling(capturedInput,{...adapters,clock:()=>1000*(boundary+3)}),{status:'handled'});
      }else{
        assert.deepEqual(await deliver(`${label}Paid`,'invoice.paid',boundary+2,subscription.latest_invoice,
          {billing_status:'active'}),{status:'handled'});
      }
      assert.equal(changeStatus(),changesPackage?'applied':'');
      assert.equal(entitlement(),`capacity_${to}:true`);
      assert.deepEqual(await processCapacitySandboxBilling(capturedInput,{...adapters,clock:()=>1000*(boundary+4)}),{status:'handled'});
      await deliver(`${label}Again`,'invoice.updated',boundary+4,subscription.latest_invoice,{billing_status:'active'});
      const expectedIncluded=[['included_period',`capacity_${from}`,previousBudget],['included_period',`capacity_${to}`,nextBudget]]
        .sort((a,b)=>a[2]-b[2]);
      assert.deepEqual(grants(),[...expectedIncluded,['purchased',null,200000000]]);
      assert.equal(sql(`select extract(epoch from period_start)::bigint||':'||extract(epoch from period_end)::bigint
        from public.ai_capacity_workspace_entitlements where workspace_id='${workspace}'`),`${boundary}:${nextEnd}`);
      assert.equal(sql(`select price_id from public.workspace_capacity_checkout_contracts where workspace_id='${workspace}'`),`price_Sandbox${from}`);
    }
    // The existing same-period regression changes the 99 policy by 1; restore
    // the approved original budget before creating separate renewal fixtures.
    sql('update public.ai_capacity_admin_policy set package_99_budget_eur_microcents=package_99_budget_eur_microcents-1');
    await renewInto('Upgrade',99,312,1500000000,5000000000);
    await renewInto('Downgrade',312,199,5000000000,3000000000);
    await renewInto('Unchanged',199,199,3000000000,3000000000);

    // An ordinary account keeps its unpaid Workspace, may choose again until it
    // pays, and is admitted only for the terms revision an operator approved.
    const terms='2027-01-synthetic';
    const account=sql(`with created as (insert into public.workspaces(name,owner_user_id,plan_id,commercial_option,setup_fee_cents,
      monthly_fee_cents,commitment_months,billing_status,billing_provider,payment_collection_method,billing_manual_override,
      workspace_access_mode,test_access_flags) values('Account','${confirmedUser}','pilot','pilot_only',0,0,0,'pending_payment_setup',
      'stripe','none',false,'active','{"account_workspace":true}') returning id)
      insert into public.workspace_members select id,'${confirmedUser}','owner' from created returning workspace_id`);
    const choose=(packageId,released=null,version=terms)=>sql(service(`select public.prepare_capacity_sandbox_workspace(
      '${confirmedUser}','Ignored','capacity_${packageId}','price_Sandbox${packageId}',${quote(version)},${quote(released)})`));
    const checkoutSession=(session=null,admitted=null,user=confirmedUser)=>sql(service(`select public.capacity_checkout_session(
      '${user}',${quote(session&&account)},${quote(session)},${quote(admitted)})`));
    const context=()=>JSON.parse(sql(service(`select public.read_capacity_sandbox_billing_context('${account}',null,null,'{}')`)));
    assert.throws(()=>choose(99),/capacity_sandbox_admission_denied/u);
    assert.throws(()=>sql(`insert into public.capacity_public_checkout(terms_version,enabled) values('2026-06-v1',true)`));
    sql(`insert into public.capacity_public_checkout(terms_version) values('${terms}')`);
    assert.throws(()=>choose(99),/capacity_sandbox_admission_denied/u);
    sql('update public.capacity_public_checkout set enabled=true');
    assert.throws(()=>choose(99,null,'2026-06-v1'),/capacity_sandbox_admission_denied/u);
    assert.equal(checkoutSession(),'');
    // With the rule Production has today the first purchase stops; nothing is stored.
    const paymentRule=values=>sql(`alter table public.workspaces drop constraint workspaces_payment_collection_method_check,
      add constraint workspaces_payment_collection_method_check check (payment_collection_method is null or payment_collection_method in (${values})) not valid`);
    paymentRule("'none','manual_invoice','sepa_direct_debit'");
    assert.throws(()=>choose(99),/workspaces_payment_collection_method_check/u);
    paymentRule("'none','manual_invoice','sepa_direct_debit','card'");
    assert.equal(choose(99),account);
    const first=context();
    assert.equal(choose(99),account);
    assert.equal(context().admittedUntil,first.admittedUntil);
    assert.throws(()=>checkoutSession('cs_live_First','2020-01-01T00:00:00Z'),/capacity_checkout_session_denied/u);
    assert.throws(()=>checkoutSession('cs_live_First',first.admittedUntil,owner),/capacity_checkout_session_denied/u);
    assert.equal(checkoutSession('cs_live_First',first.admittedUntil),'cs_live_First');
    assert.equal(checkoutSession('cs_live_Second',first.admittedUntil),'cs_live_First');
    assert.throws(()=>choose(312),/capacity_checkout_session_open/u);
    assert.throws(()=>choose(312,'cs_live_Second'),/capacity_checkout_session_open/u);
    assert.equal(choose(312,checkoutSession()),account);
    assert.equal(checkoutSession(),'');
    assert.equal(context().basePriceId,'price_Sandbox312');
    assert.notEqual(context().admittedUntil,first.admittedUntil);
    assert.equal(sql(`select name||':'||(test_access_flags->>'capacity_checkout')||':'||payment_terms_version from public.workspaces where id='${account}'`),
      `Account:public:${terms}`);
    assert.throws(()=>sql(`update public.workspaces set test_access_flags='{}' where id='${account}'`));
    assert.throws(()=>sql(`update public.workspaces set billing_status='active' where id='${account}'`),/capacity_sandbox_requires_atomic_finish/u);

    // A stopped purchase, canceled and refunded at Stripe, frees the Workspace again.
    assert.throws(()=>sql(service(`select public.release_refunded_capacity_purchase('${account}','cus_Old','sub_Old')`)));
    sql(file('20270102120000_capacity_repurchase.sql'));
    sql(file('20270102140000_released_purchase_retention.sql'));
    const oldPurchase={...adapters,testSecretKey:'sk_live_synthetic',livemode:true};
    const oldEvent=(id,type,object)=>{capturedInput={event:{id,type,livemode:true,created:seconds,data:{object}},projection:{billing_status:'active'},signedEventVerified:true};return capturedInput;};
    const oldCheckout=oldEvent('evt_OldCheckout','checkout.session.completed',{id:'cs_live_Old',customer:'cus_Old',subscription:'sub_Old',metadata:{workspace_id:account},client_reference_id:account});
    const oldEnded={id:'sub_Old',customer:'cus_Old',metadata:{workspace_id:account}};
    const keep={subscription:structuredClone(subscription)};
    checkoutSession('cs_live_Old',context().admittedUntil);
    Object.assign(subscription,{id:'sub_Old',customer:'cus_Old',livemode:true,status:'canceled',metadata:{workspace_id:account}});
    assert.notEqual((await processCapacitySandboxBilling(oldCheckout,oldPurchase)).status,'unhandled');
    const accountState=()=>sql(`select billing_status||':'||workspace_access_mode from public.workspaces where id='${account}'`);
    assert.equal(accountState(),'suspended:archived_readonly');
    assert.throws(()=>choose(99,'cs_live_Old'),/capacity_sandbox_admission_conflict/u);
    const releaseSql=(customer,sub,target=account)=>sql(service(`select public.release_refunded_capacity_purchase('${target}','${customer}','${sub}')`));
    assert.throws(()=>releaseSql('cus_Old','sub_Old'),/capacity_repurchase_subscription_not_ended/u,'Stripe has not reported the end yet');
    await processCapacitySandboxBilling(oldEvent('evt_OldEnded','customer.subscription.deleted',oldEnded),oldPurchase);
    // Another lock on the Workspace is not this purchase's to lift.
    const lockState=sql(`select to_jsonb(x) from public.workspaces x where id='${account}'`);
    for(const lock of ["workspace_access_mode='archived_readonly',billing_suspended_at=null","workspace_access_mode='active',billing_suspended_at=statement_timestamp()"]) {
      sql(`update public.workspaces set billing_status='pending_payment_setup',billing_suspended_reason=null,${lock} where id='${account}'`);
      assert.throws(()=>releaseSql('cus_Old','sub_Old'),/capacity_repurchase_conflict/u,lock);
    }
    sql(`update public.workspaces w set (billing_status,workspace_access_mode,billing_suspended_at,billing_suspended_reason)=(select x.billing_status,x.workspace_access_mode,x.billing_suspended_at,x.billing_suspended_reason from jsonb_populate_record(null::public.workspaces,'${lockState.replaceAll("'","''")}') x) where id='${account}'`);
    const charge={object:'charge',amount:5000,amount_refunded:0,refunded:false};
    const oldInvoices=[{id:'in_Old',status:'paid',amount_paid:5000},{id:'in_OldVoid',status:'void',amount_paid:0}];
    const list=data=>({object:'list',has_more:false,data});
    const oldSubscription={id:'sub_Old',customer:'cus_Old',livemode:true,status:'active',metadata:{workspace_id:account}};
    const repurchase=(target=account,change={})=>allowCapacityRepurchase({workspaceId:target,invoiceId:'in_Old'},{livemode:true,releaseAllowed:()=>true,rpc:async(name,values)=>JSON.parse(sql(service(`select to_json(public.${name}(${args(values)}))`))),stripe:{
      subscriptions:{retrieve:async()=>oldSubscription},
      invoices:{retrieve:async id=>({id,livemode:true,customer:'cus_Old',parent:{subscription_details:{subscription:'sub_Old'}}}),list:async()=>list(oldInvoices)},
      invoicePayments:{list:async()=>list([{status:'paid',payment:{payment_intent:{latest_charge:charge}}}])}},...change});
    assert.deepEqual(await repurchase(),{status:'not_canceled'});
    oldSubscription.status='canceled';
    assert.deepEqual(await repurchase(),{status:'not_refunded'});
    Object.assign(charge,{amount_refunded:2500});
    assert.deepEqual(await repurchase(),{status:'not_refunded'},'a partial refund is not enough');
    Object.assign(charge,{amount_refunded:5000,refunded:true});
    oldInvoices.push({id:'in_OldOpen',status:'open',amount_paid:0});
    assert.deepEqual(await repurchase(),{status:'invoice_open'});
    oldInvoices.pop();
    assert.deepEqual(await repurchase(w),{status:'not_possible'},'the invoice belongs to another Workspace');
    assert.deepEqual(await repurchase(account,{releaseAllowed:()=>false}),{status:'not_possible'});
    assert.deepEqual(await repurchase(account,{livemode:false}),{status:'not_possible'});
    assert.throws(()=>releaseSql('cus_Other','sub_Old'),/capacity_repurchase_conflict/u);
    assert.throws(()=>releaseSql('cus_Old','sub_Other'),/capacity_repurchase_conflict/u);
    assert.throws(()=>releaseSql('cus_Sandbox','sub_Sandbox',w),/capacity_repurchase_conflict/u,'a package that was active is never released');
    for(const role of ['anon','authenticated']) assert.throws(()=>sql(`begin;set local role ${role};select public.release_refunded_capacity_purchase('${account}','cus_Old','sub_Old');rollback;`),/permission denied/u);
    assert.equal(accountState(),'suspended:archived_readonly');
    assert.deepEqual(await repurchase(account,{rpc:async()=>{throw Error('capacity_repurchase_subscription_not_ended');}}),{status:'not_reported'});
    assert.deepEqual(await repurchase(),{status:'released'});
    assert.equal(accountState(),'pending_payment_setup:active');
    assert.equal(sql(`select string_agg(event_id||':'||processing_state||':'||(workspace_id is null and workspace_id_candidate is null),',' order by event_id)
      from public.workspace_stripe_billing_events where stripe_customer_id='cus_Old'`),'evt_OldCheckout:ignored:true,evt_OldEnded:ignored:true','the evidence stays');
    capturedInput=oldCheckout;
    assert.deepEqual(await processCapacitySandboxBilling(oldCheckout,oldPurchase),{status:'handled'},'a repeated old event changes nothing');
    assert.equal(accountState(),'pending_payment_setup:active');
    assert.deepEqual(await repurchase(),{status:'not_possible'},'nothing left to release');
    // Late events of the old purchase change nothing, now and after the new payment.
    const lateEvents=async(moment)=>{
      const read=()=>sql(`select to_jsonb(x)||jsonb_build_object('contract',(select to_jsonb(c) from public.workspace_capacity_checkout_contracts c where workspace_id=x.id),
        'sessions',(select jsonb_agg(to_jsonb(c)) from public.workspace_capacity_checkout_sessions c where workspace_id=x.id),
        'streams',(select jsonb_agg(to_jsonb(c)) from public.workspace_stripe_billing_streams c where workspace_id=x.id),
        'open',(select count(*) from public.workspace_stripe_billing_events where processing_state in ('unresolved','reconciliation_needed'))) from public.workspaces x where id='${account}'`);
      const beforeLate=read();
      for(const [index,[type,object]] of [['customer.subscription.updated',oldEnded],['checkout.session.async_payment_succeeded',{id:'cs_live_Old',customer:'cus_Old',subscription:'sub_Old',metadata:{workspace_id:account},client_reference_id:account}],
        ['payment_intent.succeeded',{id:'pi_Old',customer:'cus_Old',metadata:{workspace_id:account}}]].entries())
        assert.deepEqual(await processCapacitySandboxBilling(oldEvent(`evt_OldLate${moment}${index}`,type,object),oldPurchase),{status:'handled'},`${type} ${moment}`);
      assert.equal(read(),beforeLate,moment);
      // The same events straight into the intake, without the program's own check.
      oldEvent(`evt_OldDirect${moment}`,'checkout.session.async_payment_succeeded',{id:'cs_live_Old',customer:'cus_Old',subscription:'sub_Old',metadata:{workspace_id:account},client_reference_id:account});
      assert.equal((await oldPurchase.capture()).reason,'stale_event',moment);
      assert.equal(read(),beforeLate,moment);
      assert.equal(sql(`select count(*)||':'||bool_and(processing_state='ignored' and workspace_id is null and workspace_id_candidate is null) from public.workspace_stripe_billing_events where event_id like 'evt_Old%${moment}%'`),'4:true',moment);
      assert.deepEqual(await repurchase(),{status:'not_possible'},'a second release never touches the new purchase');
      assert.equal(read(),beforeLate,moment);
    };
    await lateEvents('Released');

    // Stripe IDs of a released purchase go with the Workspace, all others stay.
    const released=()=>sql(`select string_agg(workspace_id||':'||stripe_customer_id||':'||stripe_subscription_id,',') from public.workspace_released_capacity_purchases`);
    assert.equal(released(),`${account}:cus_Old:sub_Old`,'late events add nothing');
    assert.throws(()=>sql(file('20270102140000_released_purchase_retention_rollback.sql')),/released_purchase_retention_in_use/u);
    const oldEvents=`(select count(*) from public.workspace_stripe_billing_events where stripe_customer_id='cus_Old' or stripe_subscription_id='sub_Old')`;
    const otherEvents=`(select count(*) from public.workspace_stripe_billing_events where stripe_customer_id is distinct from 'cus_Old')`;
    const others=sql(`select ${otherEvents}`);
    assert.ok(Number(sql(`select ${oldEvents}`))>=6&&Number(others)>0);
    const gone=sql(`begin;delete from public.workspace_members where workspace_id='${account}';delete from public.workspaces where id='${account}';
      select 'left:'||${oldEvents}||':'||(select count(*) from public.workspace_released_capacity_purchases)||':'||${otherEvents};rollback;`);
    assert.ok(gone.includes(`left:0:0:${others}`),gone);
    // Supabase deletes an account as supabase_auth_admin, which has no right on the events.
    for(const role of ['supabase_auth_admin','service_role']) {
      const account1=sql(`begin;do $$begin if not exists(select from pg_roles where rolname='supabase_auth_admin') then create role supabase_auth_admin nologin;end if;end$$;
        alter table public.workspaces drop constraint workspaces_owner_user_id_fkey, add constraint workspaces_owner_user_id_fkey foreign key (owner_user_id) references auth.users on delete cascade;
        delete from public.workspace_members where workspace_id='${account}';delete from public.profiles where id=(select owner_user_id from public.workspaces where id='${account}');
        revoke delete on public.workspace_stripe_billing_events from service_role;
        grant usage on schema auth to ${role};grant select,delete on auth.users to ${role};grant select on public.workspaces to ${role};
        set local role ${role};delete from auth.users where id=(select owner_user_id from public.workspaces where id='${account}');reset role;
        select 'left:'||${oldEvents}||':'||(select count(*) from public.workspaces where id='${account}')||':'||${otherEvents};rollback;`);
      assert.ok(account1.includes(`left:0:0:${others}`),`${role}: ${account1}`);
    }

    // Expired references without a Workspace are cleared with the next stored event.
    const missing='99999999-9999-4999-8999-999999999999';
    const storedEvent=(id,customer,age,candidate='null')=>`insert into public.workspace_stripe_billing_events(event_id,event_created_at,event_type,event_stream,binding_mode,
      workspace_id_candidate,workspace_candidate_conflict,stripe_customer_id,payload_fingerprint,processing_state,processing_reason,signature_verified_at,processed_at)
      values('${id}',1,'invoice.paid','lifecycle','customer_transaction',${candidate},false,'${customer}','${'a'.repeat(64)}','unresolved','tenant_binding_missing',now()-interval '${age} days',now());`;
    const expiry=(change='',check="select 'kept:'||(select string_agg(event_id,',' order by event_id) from public.workspace_stripe_billing_events where event_id like 'evt_Age%')")=>sql(`begin;
      ${storedEvent('evt_AgeDeleted','cus_Gone',91,`'${missing}'`)}${storedEvent('evt_AgeFresh','cus_Gone',89)}${storedEvent('evt_AgeExisting','cus_Else',400,`'${account}'`)}
      ${storedEvent('evt_AgeBound','cus_Sandbox',400)}${storedEvent('evt_AgeReleased','cus_Old',400)}
      insert into public.admin_notifications(source,created_at,metadata) select s,now()-make_interval(days=>d),jsonb_build_object('workspace_id',x) from
        (values('capacity_foreign_discount',366,'${missing}'),('capacity_payment_reversal',366,'${missing}'),('capacity_foreign_discount',364,'${missing}'),('capacity_foreign_discount',900,'${account}'),('other',900,'${missing}')) v(s,d,x);
      insert into public.operations_audit_log(action,created_at,target_id,technical_reference) select a,now()-make_interval(days=>d),x::uuid,'in_'||n from
        (values('allow_capacity_repurchase',366,'${missing}','Gone'),('resolve_payment_reversal',366,'${missing}','Cleared'),('allow_capacity_repurchase',364,'${missing}','Fresh'),('activate_foreign_discount_purchase',900,'${account}','Existing'),('other',900,'${missing}','Other')) v(a,d,x,n);
      ${change}${storedEvent('evt_AgeTrigger','cus_New',0)}${check};rollback;`);
    assert.match(expiry(),/kept:evt_AgeBound,evt_AgeExisting,evt_AgeFresh,evt_AgeReleased,evt_AgeTrigger/u);
    assert.match(expiry('update public.billing_retention_settings set ownerless_event_days=30;'),/kept:evt_AgeBound,evt_AgeExisting,evt_AgeReleased,evt_AgeTrigger/u,'the period is a setting');
    assert.match(expiry('',`select 'admin:'||(select count(*) from public.admin_notifications)||':'||(select count(*)||':'||string_agg(technical_reference,',' order by technical_reference) from public.operations_audit_log)`),/admin:3:5:in_Existing,in_Fresh,in_Other/u);
    assert.match(expiry('drop table public.operations_audit_log;'),/kept:[^\n]*evt_AgeTrigger/u,'a failed cleanup never stops an event');
    const holder=spawn('docker',['--host=unix:///var/run/docker.sock','exec','-i',container,'psql','-X','-qAt','-U','postgres','-d',database],{stdio:['pipe','pipe','ignore']});
    const held=new Promise(resolve=>holder.stdout.once('data',resolve));
    holder.stdin.write("begin;lock table public.operations_audit_log in access exclusive mode;select 'held';\n");
    await held;
    const started=Date.now();
    try { assert.match(sql(`begin;${storedEvent('evt_AgeLocked','cus_New',0)}select 'kept:'||count(*) from public.workspace_stripe_billing_events where event_id='evt_AgeLocked';rollback;`),/kept:1/u,'a locked log never loses an event'); }
    finally { holder.stdin.end('rollback;\n');await new Promise(resolve=>holder.once('close',resolve)); }
    assert.ok(Date.now()-started<10_000,'the cleanup gives up on a locked table');
    assert.throws(()=>sql('update public.billing_retention_settings set ownerless_event_days=1'),/check constraint/u);
    assert.throws(()=>sql('insert into public.billing_retention_settings default values'),/duplicate key/u);
    for(const role of ['anon','authenticated']) assert.throws(()=>sql(`begin;set local role ${role};select * from public.billing_retention_settings;rollback;`),/permission denied/u);
    assert.throws(()=>sql(service('select * from public.workspace_released_capacity_purchases')),/permission denied/u);
    sql(service('update public.billing_retention_settings set admin_reference_days=365'));
    assert.equal(checkoutSession(),'');
    assert.equal(choose(312),account);
    assert.equal(context().bound,false);
    await lateEvents('Chosen');
    for(const role of ['anon','authenticated']) assert.throws(()=>sql(`begin;set local role ${role};select public.is_released_capacity_purchase('cus_Old','sub_Old');rollback;`),/permission denied/u);
    const isReleased=(customer,sub)=>sql(service(`select public.is_released_capacity_purchase(${customer},${sub})`));
    assert.equal(isReleased("'cus_Old'","'sub_New'"),'f','the subscription decides');
    assert.equal(isReleased("'cus_Public'",'null'),'f');
    assert.equal(isReleased('null','null'),'f');
    Object.assign(subscription,keep.subscription);

    const paidAt=Math.floor(Date.now()/1000)-120;
    Object.assign(subscription,{id:'sub_Public',customer:'cus_Public',livemode:true,status:'active',schedule:null,created:paidAt,
      metadata:{workspace_id:account},cancel_at_period_end:false,canceled_at:null,ended_at:null,
      items:{object:'list',has_more:false,data:[{id:'si_Public',subscription:'sub_Public',quantity:1,discounts:[],
        price:{object:'price',id:'price_Sandbox312',livemode:true},current_period_start:paidAt,current_period_end:paidAt+30*86400}]},
      latest_invoice:{...paidInvoice,id:'in_Public',livemode:true,customer:'cus_Public',parent:{subscription_details:{subscription:'sub_Public'}},
        amount_due:31200,amount_paid:31200,created:paidAt,status_transitions:{paid_at:paidAt+1}},lastResponse:{requestId:'req_Public'}});
    capturedInput={event:{id:'evt_Public',type:'checkout.session.completed',livemode:true,created:paidAt+1,data:{object:{id:'cs_live_Public',
      customer:'cus_Public',subscription:'sub_Public',metadata:{workspace_id:account},client_reference_id:account}}},
      projection:{billing_status:'active',workspace_access_mode:'active',stripe_customer_id:'cus_Public',stripe_subscription_id:'sub_Public',
        stripe_checkout_session_id:'cs_live_Public'},signedEventVerified:true};
    const publicCharge={object:'charge',amount:31200,amount_refunded:0,refunded:false,disputed:false};
    let publicPayments=[{status:'paid',payment:{payment_intent:{latest_charge:publicCharge}}}];
    const live={...adapters,testSecretKey:'sk_live_synthetic',livemode:true,clock:()=>1000*(paidAt+3),
      stripe:{...stripe,invoicePayments:{list:async()=>list(publicPayments)},subscriptions:{...stripe.subscriptions,list:async()=>({object:'list',has_more:false,
        data:[{id:subscription.id,customer:subscription.customer,livemode:true}]})}}};
    // The test-mode chain ignores live money, and the live chain ignores test events.
    assert.deepEqual(await processCapacitySandboxBilling(capturedInput,{...live,livemode:false}),{status:'unhandled'});
    assert.deepEqual(await processCapacitySandboxBilling(input,live),{status:'unhandled'});
    // A foreign discount stops the purchase until an admin accepts exactly this invoice.
    subscription.latest_invoice.discounts=[foreign];
    assert.deepEqual(await processCapacitySandboxBilling(capturedInput,live),{status:'handled'});
    const publicState=()=>sql(`select billing_status||':'||coalesce(stripe_subscription_id,'') from public.workspaces where id='${account}'`);
    const publicGrants=()=>sql(`select count(*) from public.ai_capacity_grants where workspace_id='${account}'`);
    const accept=(change={},purchase={})=>activateForeignDiscountPurchase({workspaceId:account,invoiceId:'in_Public',...purchase},{...live,...change});
    assert.equal(publicState(),'suspended:');
    const newPurchase=capturedInput;
    await lateEvents('Pending');
    assert.deepEqual(await accept({},{invoiceId:'in_Other'}),{status:'not_possible'});
    assert.deepEqual(await accept({},{workspaceId:w}),{status:'already_active'});
    assert.deepEqual(await accept({finishAllowed:()=>false}),{status:'not_possible'});
    assert.deepEqual(await accept({livemode:false}),{status:'not_possible'});
    subscription.status='canceled';
    assert.deepEqual(await accept(),{status:'not_possible'});
    subscription.status='active';
    subscription.latest_invoice.amount_paid=0;
    subscription.latest_invoice.amount_due=0;
    assert.deepEqual(await accept(),{status:'not_possible'},'an invoice without payment never activates');
    subscription.latest_invoice.amount_paid=31200;
    subscription.latest_invoice.amount_due=31200;
    // Stripe already knows a refund or dispute whose event has not arrived here.
    for(const change of [{refunded:true,amount_refunded:31200},{amount_refunded:100},{disputed:true},{object:undefined}]) {
      const intact={...publicCharge};
      Object.assign(publicCharge,change);
      assert.deepEqual(await accept(),{status:'payment_not_intact'},JSON.stringify(change));
      Object.assign(publicCharge,intact);
    }
    const payments=publicPayments;
    publicPayments=[];
    assert.deepEqual(await accept(),{status:'payment_not_intact'},'no payment found');
    publicPayments=[...payments,{status:'paid',payment:{payment_intent:{latest_charge:{...publicCharge,disputed:true}}}}];
    assert.deepEqual(await accept(),{status:'payment_not_intact'},'every payment counts');
    publicPayments=[{status:'canceled',payment:{}},...payments];
    assert.equal(publicState(),'suspended:');
    assert.equal(publicGrants(),'0');
    // Two clicks at once: the slower one sees the finished purchase.
    let second;
    assert.deepEqual(await accept({rpc:async(name,values)=>{
      if(name==='finish_capacity_sandbox_billing'&&!second) { second=await accept(); throw Error('slower'); }
      return live.rpc(name,values);
    }}),{status:'already_active'});
    assert.deepEqual(second,{status:'activated'});
    assert.deepEqual(await accept(),{status:'already_active'});
    assert.equal(publicGrants(),'1');
    await lateEvents('Active');
    capturedInput=newPurchase;
    assert.deepEqual(await processCapacitySandboxBilling(capturedInput,live),{status:'handled'});
    assert.equal(publicGrants(),'1');
    assert.equal(sql(`select billing_status||':'||stripe_subscription_id from public.workspaces where id='${account}'`),'active:sub_Public');
    assert.equal(sql(`select package_id||':'||active from public.ai_capacity_workspace_entitlements where workspace_id='${account}'`),'capacity_312:true');
    assert.throws(()=>choose(99),/capacity_sandbox_admission_conflict/u);

    // A refund or dispute names only its payment. The package locks until an admin decides.
    const reversed=[];
    let tick=10;
    const intent={id:'pi_Public',livemode:true,customer:'cus_Public',latest_charge:Object.assign(publicCharge,{id:'ch_Public'})};
    let disputes=[];
    Object.assign(live.stripe,{paymentIntents:{retrieve:async()=>intent},charges:{retrieve:async()=>({...publicCharge,livemode:true,customer:'cus_Public'})},
      disputes:{list:async()=>list(disputes)}});
    const at=()=>({...live,clock:()=>1000*(paidAt+tick),reportReversal:async alert=>{reversed.push(alert);}});
    const reverse=async(id,type,object,change={})=>{
      tick+=2;
      subscription.lastResponse.requestId=`req_Rev${tick}`;
      const event=await withReversalCustomer({id:`evt_${id}`,type,livemode:true,created:paidAt+tick-1,data:{object}},live.stripe);
      capturedInput={event,projection:{stripe_customer_id:event.data.object.customer,billing_note:'synthetic'},signedEventVerified:true};
      return processCapacitySandboxBilling(capturedInput,{...at(),...change});
    };
    const resolve=(change={})=>{tick+=2;subscription.lastResponse.requestId=`req_Rev${tick}`;return resolveReversedPurchase({workspaceId:account},{...at(),...change});};
    const packageState=()=>sql(`select w.billing_status||':'||w.workspace_access_mode||':'||e.active from public.workspaces w join public.ai_capacity_workspace_entitlements e on e.workspace_id=w.id where w.id='${account}'`);
    const refund={id:'re_Public',status:'succeeded',amount:1000,currency:'eur',payment_intent:'pi_Public',charge:'ch_Public'};
    assert.equal(packageState(),'active:active:true');
    publicCharge.amount_refunded=1000;
    assert.deepEqual(await reverse('RefundUnstored','refund.created',refund,{reportReversal:async()=>{throw Error('down');}}),{status:'retry'},'no alert, no acknowledgement');
    assert.equal(packageState(),'suspended:archived_readonly:false');
    tick+=2;
    assert.deepEqual(await processCapacitySandboxBilling(capturedInput,at()),{status:'handled'},'the repeated event stores the alert');
    assert.deepEqual(reversed.pop(),{workspaceId:account,paymentId:'pi_Public',dispute:false,amount:1000,currency:'eur',livemode:true});
    assert.deepEqual(await resolve({finishAllowed:()=>false}),{status:'not_possible'});
    assert.deepEqual(await resolve(),{status:'resumed'},'a partial refund keeps the package');
    assert.equal(packageState(),'active:active:true');
    assert.equal(publicGrants(),'1','no second credit');
    assert.deepEqual(await resolve(),{status:'already_resolved'});
    assert.deepEqual(await processCapacitySandboxBilling(capturedInput,at()),{status:'handled'},'a repeated settled event changes nothing');
    assert.equal(packageState(),'active:active:true');
    assert.equal(reversed.length,0);

    Object.assign(publicCharge,{disputed:true});
    disputes=[{status:'needs_response'}];
    assert.deepEqual(await reverse('Dispute','charge.dispute.created',{id:'du_Public',status:'needs_response',amount:31200,currency:'eur',payment_intent:'pi_Public',charge:'ch_Public'}),{status:'handled'});
    assert.equal(packageState(),'suspended:archived_readonly:false');
    assert.equal(reversed.pop().dispute,true);
    assert.deepEqual(await resolve(),{status:'dispute_open'});
    disputes=[{status:'lost'}];
    assert.deepEqual(await resolve(),{status:'payment_reversed'});
    disputes=[];
    assert.deepEqual(await resolve(),{status:'not_possible'},'an unreadable dispute never unlocks');
    assert.equal(packageState(),'suspended:archived_readonly:false');
    disputes=[{status:'won'}];
    assert.deepEqual(await resolve(),{status:'resumed'});

    Object.assign(publicCharge,{amount_refunded:31200,refunded:true});
    assert.deepEqual(await reverse('RefundFull','charge.refunded',{id:'ch_Public',customer:'cus_Public',amount_refunded:31200,currency:'eur',payment_intent:'pi_Public'}),{status:'handled'});
    assert.equal(reversed.pop().amount,31200);
    assert.deepEqual(await resolve(),{status:'payment_reversed'});
    subscription.status='past_due';
    Object.assign(subscription.latest_invoice,{status:'open',amount_remaining:31200,amount_paid:0});
    assert.deepEqual(await resolve(),{status:'payment_open'});
    Object.assign(subscription.latest_invoice,{status:'paid',amount_remaining:0,amount_paid:31200});
    // The end of the subscription settles its refunds without an admin.
    subscription.status='canceled';
    subscription.ended_at=paidAt+tick;
    assert.deepEqual(await reverse('RefundEnded','customer.subscription.deleted',subscription),{status:'handled'});
    assert.equal(packageState(),'cancelled:archived_readonly:false');
    assert.deepEqual(await reverse('RefundLate','refund.updated',refund),{status:'handled'});
    assert.equal(packageState(),'cancelled:archived_readonly:false');
    assert.equal(reversed.length,0,'nothing left to decide');
    assert.deepEqual(await resolve(),{status:'already_resolved'});
    assert.equal(publicGrants(),'1');
});

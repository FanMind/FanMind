import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { processCapacitySandboxBilling } from '../src/lib/capacitySandboxBilling.mjs';
import { syncStripeBillingEvent } from '../src/lib/stripeBillingEventSync.mjs';
import { evaluateWorkspaceProcessingEntitlement } from '../src/lib/workspaceProcessingPolicy.mjs';
import { markerSql, reconcileSql } from '../scripts/operations/ai-capacity-install-contract.mjs';
import { assertSandboxSchemaRequest, sandboxSchemaPackage, sandboxSchemaQueries } from '../scripts/operations/capacity-sandbox-schema-staging.mjs';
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

    const paidAt=Math.floor(Date.now()/1000)-20;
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
    const live={...adapters,testSecretKey:'sk_live_synthetic',livemode:true,clock:()=>1000*(paidAt+3),
      stripe:{...stripe,subscriptions:{...stripe.subscriptions,list:async()=>({object:'list',has_more:false,
        data:[{id:subscription.id,customer:subscription.customer,livemode:true}]})}}};
    // The test-mode chain ignores live money, and the live chain ignores test events.
    assert.deepEqual(await processCapacitySandboxBilling(capturedInput,{...live,livemode:false}),{status:'unhandled'});
    assert.deepEqual(await processCapacitySandboxBilling(input,live),{status:'unhandled'});
    assert.deepEqual(await processCapacitySandboxBilling(capturedInput,live),{status:'handled'});
    assert.equal(sql(`select billing_status||':'||stripe_subscription_id from public.workspaces where id='${account}'`),'active:sub_Public');
    assert.equal(sql(`select package_id||':'||active from public.ai_capacity_workspace_entitlements where workspace_id='${account}'`),'capacity_312:true');
    assert.throws(()=>choose(99),/capacity_sandbox_admission_conflict/u);
});

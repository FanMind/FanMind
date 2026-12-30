import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { body, catalogueSql, hash, literal, markerSql, REFERENCE, sourcePackage } from './ai-capacity-install-contract.mjs';
import { capacityBackupForWrite, capacityGitHubApi, reportCapacityEvidenceFailure } from './ai-capacity-staging-install.mjs';
import { monthlySqlQueries } from './monthly-release-sql-verify.mjs';
import { completeChecks, readCompleteCheckRuns, REQUIRED_MAIN_CHECKS, REQUIRED_PR_CHECKS } from './production-release-preflight.mjs';
import { privatePassfileSnapshot } from './website-chat-retention-staging-runner.mjs';

const workflow = '.github/workflows/capacity-sandbox-schema-staging.yml';
const checkoutPath = 'supabase/controlled/ai_capacity_checkout_contracts.sql';
const chainPath = 'supabase/controlled/ai_capacity_sandbox_customer_chain.sql';
const ledgerPath = 'supabase/controlled/20260816210000_workspace_stripe_billing_event_ledger.sql';
const manifestPath = 'docs/operations/capacity-sandbox-schema-staging.json';
const ca = 'config/certificates/supabase-root-2021-ca.crt';
const target = 'vshyhvgcmrlagvfnvomc';
const production = 'drqkpdvtbbrrdwmtrodz';
const origin = 'https://staging.fanmind.ch';
const repository = 'FanMind/FanMind';
const owner = 270165082;
const commit = /^[a-f0-9]{40}$/u;
const digest = /^[a-f0-9]{64}$/u;
const fail = () => { throw Error('capacity_sandbox_schema_blocked'); };

const rpc = [
  ['prepare_capacity_sandbox_workspace', 'uuid,text,text,text,text,text', 'p_user,p_name,p_package,p_price,p_terms,p_released_session', 'uuid', true, 'v'],
  ['capacity_checkout_session', 'uuid,uuid,text,timestamptz', 'p_user,p_workspace,p_session,p_admitted_until', 'text', true, 'v'],
  ['read_capacity_sandbox_billing_context', 'uuid,text,text,jsonb', 'p_workspace,p_customer,p_subscription,p_references', 'jsonb', true, 's'],
  ['finish_capacity_sandbox_billing', 'text,text', 'p_snapshot,p_envelope', 'bigint', true, 'v'],
  ['capacity_sandbox_package_change','uuid,uuid,text,text,uuid,text','p_workspace,p_user,p_action,p_price,p_request,p_schedule','jsonb',true,'v'],
  ['guard_capacity_sandbox_billing', '', '', 'trigger', false, 'v'],
];
const triggerName = 'guard_capacity_sandbox_billing';
const triggerShape = 'CREATE TRIGGER guard_capacity_sandbox_billing BEFORE UPDATE OF billing_status, workspace_access_mode, billing_current_period_end_at, stripe_customer_id, stripe_subscription_id, last_invoice_id, last_invoice_status, billing_last_payment_at, test_access_flags ON workspaces FOR EACH ROW EXECUTE FUNCTION guard_capacity_sandbox_billing()';

export function sandboxSchemaPackage() {
  sourcePackage();
  const raw = readFileSync(manifestPath);
  const manifest = JSON.parse(raw);
  const paths = [checkoutPath, chainPath, ledgerPath, workflow, 'scripts/operations/capacity-sandbox-schema-staging.mjs',
    'scripts/operations/monthly-release-sql-verify.mjs', 'scripts/operations/monthly-release-control.mjs',
    'scripts/operations/production-release-preflight.mjs',
    'scripts/operations/website-chat-retention-staging-runner.mjs', ca];
  if (manifest.version !== 1 || manifest.target !== target || manifest.production !== production ||
    Object.keys(manifest.sha256).length !== paths.length ||
    paths.some(path => manifest.sha256[path] !== hash(readFileSync(path)))) fail();
  return hash(raw);
}

// Match the exact bodies, signatures and access restrictions in the pinned source.
function chainExactSql(source) {
  const functions = [...source.matchAll(/create function public\.(\w+)\([^]*?\bas \$fn\$([^]*?)\$fn\$;/gu)];
  if (functions.length !== rpc.length) fail();
  return rpc.map(([name, types, args, result, serviceRole, volatility]) => {
    const functionBody = functions.find(([, sourceName]) => sourceName === name)?.[2];
    if (!functionBody) fail();
    const signature = `public.${name}(${types})`;
    return `EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('${signature}')
      AND p.proowner=to_regrole('postgres') AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql')
      AND p.prokind='f' AND p.prosecdef=${serviceRole} AND p.provolatile='${volatility}' AND p.proparallel='u'
      AND NOT p.proretset AND NOT p.proisstrict AND NOT p.proleakproof AND p.pronargdefaults=0 AND p.provariadic=0 AND p.prosupport=0
      AND p.proconfig=ARRAY['search_path=""'] AND pg_get_function_result(p.oid)='${result}'
      AND coalesce(array_to_string(p.proargnames,','),'')='${args}'
      AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='${hash(functionBody)}'
      AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
      AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND has_function_privilege('service_role',p.oid,'EXECUTE')=${serviceRole}
      AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE a.grantee<>p.proowner ${serviceRole ? "AND (a.grantee<>to_regrole('service_role') OR a.is_grantable)" : ''}))`;
  }).join(' AND ');
}

function billingExactSql() {
  const source = readFileSync(ledgerPath, 'utf8');
  const functions = [...source.matchAll(/create function public\.(\w+)\([^]*?\bas \$function\$([^]*?)\$function\$;/gu)];
  const dependency = [
    ['apply_workspace_stripe_billing_event','boolean,boolean,text,bigint,text,text,text,uuid,boolean,text,text,text,text,text,text,text,text,text,text,jsonb',true],
    ['reconcile_workspace_stripe_billing_projection','uuid,text,text,timestamp with time zone,text,bigint,text,text,jsonb,text[],jsonb',true],
    ['workspace_stripe_billing_projection_valid','jsonb',false],
    ['apply_workspace_stripe_billing_projection','uuid,jsonb',false],
    ['mark_workspace_stripe_billing_reconciliation','uuid',false],
  ];
  const exact = dependency.map(([name, types, serviceRole]) => {
    const functionBody = functions.find(([, sourceName]) => sourceName === name)?.[2];
    if (!functionBody) fail();
    return `EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure('public.${name}(${types})')
      AND p.proowner=to_regrole('postgres') AND p.prokind='f'
      AND p.proconfig=ARRAY['search_path=pg_catalog, public, pg_temp']
      AND (NOT ${serviceRole} OR p.prosecdef)
      AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='${hash(functionBody)}'
      AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
      AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND has_function_privilege('service_role',p.oid,'EXECUTE')=${serviceRole}
      AND NOT EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
        WHERE a.grantee<>p.proowner ${serviceRole ? "AND (a.grantee<>to_regrole('service_role') OR a.is_grantable)" : ''}))`;
  });
  const tables = ['events','streams','object_bindings','reconciliations'].map(name => `'public.workspace_stripe_billing_${name}'::regclass`);
  exact.push(`(SELECT count(*)=4 AND bool_and(c.relkind='r' AND c.relowner=to_regrole('postgres')
    AND c.relrowsecurity AND c.relforcerowsecurity AND NOT EXISTS(SELECT FROM pg_policy WHERE polrelid=c.oid)
    AND NOT EXISTS(SELECT FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee<>c.relowner)
    AND NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid=c.oid AND attnum>0 AND NOT attisdropped AND attacl IS NOT NULL))
    FROM pg_class c WHERE c.oid IN(${tables.join(',')}))`);
  return exact.join(' AND ');
}

const check = expression => `SELECT 1 / CASE WHEN (${expression}) THEN 1 ELSE 0 END;`;
const statement = query => query.trim().replace(/;$/u, '');
const definedFunctions = names => `SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN(${names.map(literal).join(',')})`;
const triggers = `SELECT * FROM pg_trigger WHERE NOT tgisinternal AND tgrelid='public.workspaces'::regclass AND tgname='${triggerName}'`;
const checkoutAbsent = `to_regclass('public.workspace_capacity_checkout_contracts') IS NULL AND (${definedFunctions(['read_ai_capacity_checkout_contract'])})=0`;
const changesRelation = `to_regclass('public.workspace_capacity_package_changes')`;
const cancellationsRelation = `to_regclass('public.workspace_capacity_cancellation_requests')`;
const sessionsRelation = `to_regclass('public.workspace_capacity_checkout_sessions')`;
const publicCheckoutRelation = `to_regclass('public.capacity_public_checkout')`;
const chainAbsent = `(${definedFunctions(rpc.map(([name]) => name))})=0 AND NOT EXISTS(${triggers}) AND ${changesRelation} IS NULL AND ${cancellationsRelation} IS NULL
  AND ${sessionsRelation} IS NULL AND ${publicCheckoutRelation} IS NULL`;

function exactChangesRelation() {
  const columns = [
    ['id','uuid',true,'gen_random_uuid()'],['workspace_id','uuid',true,null],['owner_user_id','uuid',true,null],
    ['from_price_id','text',true,null],['to_price_id','text',true,null],['period_start','bigint',true,null],
    ['effective_at','bigint',true,null],['stripe_schedule_id','text',false,null],['status','text',true,null],
    ['created_at','timestamp with time zone',true,'statement_timestamp()'],
  ];
  const constraints = [
    'PRIMARY KEY (id)','UNIQUE (stripe_schedule_id)',
    'FOREIGN KEY (workspace_id) REFERENCES workspace_capacity_checkout_contracts(workspace_id) ON DELETE CASCADE',
    'FOREIGN KEY (from_price_id) REFERENCES fanmind_capacity_private.package_prices(price_id)',
    'FOREIGN KEY (to_price_id) REFERENCES fanmind_capacity_private.package_prices(price_id)',
    "CHECK ((stripe_schedule_id ~ '^sub_sched_[A-Za-z0-9_]+$'::text))",
    "CHECK ((status = ANY (ARRAY['preparing'::text, 'scheduled'::text, 'withdrawing'::text, 'withdrawn'::text, 'applied'::text, 'ended'::text])))",
    'CHECK (((from_price_id <> to_price_id) AND (period_start > 0) AND (effective_at > period_start)))',
    "CHECK (((status <> ALL (ARRAY['scheduled'::text, 'withdrawing'::text, 'withdrawn'::text, 'applied'::text])) OR (stripe_schedule_id IS NOT NULL)))",
  ].sort();
  const indexes = [
    "CREATE UNIQUE INDEX capacity_package_change_applied ON public.workspace_capacity_package_changes USING btree (workspace_id, effective_at DESC) WHERE (status = 'applied'::text)",
    "CREATE UNIQUE INDEX capacity_package_change_pending ON public.workspace_capacity_package_changes USING btree (workspace_id) WHERE (status = ANY (ARRAY['preparing'::text, 'scheduled'::text, 'withdrawing'::text]))",
    'CREATE UNIQUE INDEX workspace_capacity_package_changes_pkey ON public.workspace_capacity_package_changes USING btree (id)',
    'CREATE UNIQUE INDEX workspace_capacity_package_changes_stripe_schedule_id_key ON public.workspace_capacity_package_changes USING btree (stripe_schedule_id)',
  ].sort();
  return exactPrivateRelation(changesRelation,columns,constraints,indexes);
}

function exactCancellationsRelation() {
  return exactPrivateRelation(cancellationsRelation,[
    ['workspace_id','uuid',true,null],['id','uuid',true,'gen_random_uuid()'],['desired','boolean',true,null],
    ['period_start','bigint',true,null],['effective_at','bigint',true,null],['reconciled_at','timestamp with time zone',false,null],
  ],[
    'CHECK (((period_start > 0) AND (effective_at > period_start)))',
    'FOREIGN KEY (workspace_id) REFERENCES workspace_capacity_checkout_contracts(workspace_id) ON DELETE CASCADE',
    'PRIMARY KEY (workspace_id)',
  ],['CREATE UNIQUE INDEX workspace_capacity_cancellation_requests_pkey ON public.workspace_capacity_cancellation_requests USING btree (workspace_id)']);
}

function exactCheckoutRelations() {
  const sessions = exactPrivateRelation(sessionsRelation,[['workspace_id','uuid',true,null],['session_id','text',true,null]],[
    "CHECK ((session_id ~ '^cs_(test|live)_[A-Za-z0-9]+$'::text))",
    'FOREIGN KEY (workspace_id) REFERENCES workspace_capacity_checkout_contracts(workspace_id) ON DELETE CASCADE',
    'PRIMARY KEY (workspace_id)','UNIQUE (session_id)',
  ],[
    'CREATE UNIQUE INDEX workspace_capacity_checkout_sessions_pkey ON public.workspace_capacity_checkout_sessions USING btree (workspace_id)',
    'CREATE UNIQUE INDEX workspace_capacity_checkout_sessions_session_id_key ON public.workspace_capacity_checkout_sessions USING btree (session_id)',
  ]);
  const admission = exactPrivateRelation(publicCheckoutRelation,[
    ['singleton_id','smallint',true,'1'],['terms_version','text',true,null],['enabled','boolean',true,'false'],
  ],[
    'CHECK ((singleton_id = 1))',
    "CHECK (((terms_version <> ''::text) AND (terms_version <> '2026-06-v1'::text)))",
    'PRIMARY KEY (singleton_id)',
  ].sort(),['CREATE UNIQUE INDEX capacity_public_checkout_pkey ON public.capacity_public_checkout USING btree (singleton_id)']);
  return `${sessions} AND ${admission}`;
}

function exactPrivateRelation(relation,columns,constraints,indexes) {
  return `EXISTS(SELECT FROM pg_class c WHERE c.oid=${relation} AND c.relkind='r' AND c.relowner=to_regrole('postgres')
    AND c.relrowsecurity AND NOT c.relforcerowsecurity AND c.relpersistence='p' AND NOT c.relispartition AND c.reloptions IS NULL
    AND NOT EXISTS(SELECT FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee<>c.relowner)
    AND NOT EXISTS(SELECT FROM pg_policy WHERE polrelid=c.oid)
    AND NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid=c.oid AND NOT tgisinternal)
    AND NOT EXISTS(SELECT FROM pg_rewrite WHERE ev_class=c.oid)
    AND NOT EXISTS(SELECT FROM pg_inherits WHERE inhrelid=c.oid OR inhparent=c.oid)
    AND NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid=c.oid AND attnum>0
      AND (attisdropped OR attacl IS NOT NULL OR attidentity<>'' OR attgenerated<>''))
    AND (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum)
      FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
      WHERE a.attrelid=c.oid AND a.attnum>0)=${literal(JSON.stringify(columns))}::jsonb
    AND NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid=c.oid AND (NOT convalidated OR condeferrable))
    AND (SELECT jsonb_agg(pg_get_constraintdef(oid) ORDER BY pg_get_constraintdef(oid) COLLATE "C") FROM pg_constraint WHERE conrelid=c.oid)
      =${literal(JSON.stringify(constraints))}::jsonb
    AND (SELECT jsonb_agg(pg_get_indexdef(indexrelid) ORDER BY pg_get_indexdef(indexrelid) COLLATE "C")
      FROM pg_index WHERE indrelid=c.oid AND indisvalid AND indisready AND indislive)=${literal(JSON.stringify(indexes))}::jsonb)`;
}

export function sandboxSchemaQueries(marker) {
  if (!digest.test(marker ?? '')) fail();
  const checkout = readFileSync(checkoutPath, 'utf8');
  const chain = readFileSync(chainPath, 'utf8');
  const reference = JSON.parse(readFileSync(REFERENCE, 'utf8'));
  if (hash(JSON.stringify(reference.catalogue)) !== reference.catalogue_sha256) fail();
  const [checkoutProof] = monthlySqlQueries('checkout_contract');
  const checkoutExact = statement(checkoutProof.query);
  const exact = `(${checkoutExact}) AND ${exactChangesRelation()} AND ${exactCancellationsRelation()} AND ${exactCheckoutRelations()} AND (${definedFunctions(rpc.map(([name]) => name))})=${rpc.length}
    AND ${chainExactSql(chain)} AND EXISTS(SELECT FROM (${triggers}) t
      WHERE t.tgenabled='O' AND pg_get_triggerdef(t.oid,true)=${literal(triggerShape)})`;
  const state = `SELECT CASE WHEN ${exact} THEN 'EXACT' WHEN ${chainAbsent} AND (${checkoutExact}) THEN 'CHECKOUT_ONLY'
    WHEN ${chainAbsent} AND (${checkoutAbsent}) THEN 'ABSENT' ELSE 'BLOCK' END;`;
  const baseline = check(`(${statement(catalogueSql())})=${literal(JSON.stringify(reference.catalogue))}::jsonb
    AND (${markerSql()})=${literal(marker)} AND current_user='postgres'
    AND current_setting('server_version_num')::integer / 10000=17
    AND (SELECT count(*)=1 AND bool_and(NOT package_sales_activation_ready AND NOT package_99_sales_enabled
      AND NOT package_199_sales_enabled AND NOT package_312_sales_enabled) FROM public.ai_capacity_admin_policy)
    AND ${billingExactSql()}`);
  const settings = `SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s'; SET LOCAL row_security=off; SET LOCAL search_path=pg_catalog,public;`;
  return {
    verify: `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; ${settings} ${baseline} ${state} ROLLBACK;`,
    apply(previous) {
      if (!['ABSENT','CHECKOUT_ONLY'].includes(previous)) fail();
      const eligibility = previous === 'ABSENT' ? checkoutAbsent : checkoutExact;
      const checkoutPreflight = previous === 'CHECKOUT_ONLY' ? 'LOCK TABLE public.workspace_capacity_checkout_contracts IN ACCESS EXCLUSIVE MODE;' : '';
      return `BEGIN; ${settings}
        SELECT pg_advisory_xact_lock(hashtextextended('fanmind-capacity-install-v1',0));
        LOCK TABLE public.workspaces, public.ai_capacity_admin_policy, public.workspace_stripe_billing_events,
          public.workspace_stripe_billing_streams, public.workspace_stripe_billing_reconciliations, public.workspace_stripe_billing_object_bindings,
          fanmind_capacity_private.package_prices IN SHARE ROW EXCLUSIVE MODE;
        ${checkoutPreflight} ${baseline} ${check(`(${eligibility}) AND ${chainAbsent}`)}
        ${previous === 'ABSENT' ? body(checkout) : ''}
        ${body(chain)} ${check(exact)} ${baseline} COMMIT;`;
    },
  };
}

export function assertSandboxSchemaRequest(e, packageSha) {
  if (e.GITHUB_REPOSITORY !== repository || e.GITHUB_EVENT_NAME !== 'workflow_dispatch' || e.GITHUB_ACTOR_ID !== String(owner) ||
    e.GITHUB_REF !== 'refs/heads/main' || !commit.test(e.GITHUB_SHA ?? '') || e.REVIEWED_COMMIT !== e.GITHUB_SHA ||
    !commit.test(e.EXPECTED_LIVE ?? '') || !['verify','apply'].includes(e.CAPACITY_ACTION) ||
    e.CONFIRMATION !== `capacity-sandbox-schema-${e.CAPACITY_ACTION}` || e.PACKAGE_SHA256 !== packageSha ||
    !digest.test(e.REVIEWED_MARKER_SHA256 ?? '') || e.FANMIND_RUNTIME_ENVIRONMENT !== 'staging' ||
    e.FANMIND_TARGET_API_ORIGIN !== origin || e.NEXT_PUBLIC_SUPABASE_URL !== `https://${target}.supabase.co` ||
    e.FANMIND_TARGET_SUPABASE_PROJECT_REF !== target || e.FANMIND_PRODUCTION_SUPABASE_PROJECT_REF !== production ||
    e.PGHOST !== e.FANMIND_TARGET_DB_HOST || !/^aws-[a-z0-9-]+\.pooler\.supabase\.com$/u.test(e.PGHOST ?? '') ||
    e.PGPORT !== '5432' || e.PGDATABASE !== 'postgres' || e.PGUSER !== `postgres.${target}` ||
    e.PGSSLMODE !== 'verify-full' || realpathSync(e.PGSSLROOTCERT ?? '') !== resolve(ca)) fail();
  const apply = e.CAPACITY_ACTION === 'apply';
  if ((apply && e.GITHUB_RUN_ATTEMPT !== '1') || e.FANMIND_ENABLE_NON_PRODUCTION_WRITES !== String(apply) ||
    e.FANMIND_NON_PRODUCTION_WRITE_ACK !== (apply ? 'I_UNDERSTAND_NON_PRODUCTION_ONLY' : '')) fail();
}

async function assertSandboxApplySource(e) {
  if (!/^[1-9][0-9]*$/u.test(e.INSTALL_SOURCE_PR ?? '') || !e.GITHUB_TOKEN) fail();
  const get = capacityGitHubApi(e.GITHUB_TOKEN);
  const [branch, run, pr, checks, backup] = await Promise.all([
    get('branches/main'), get(`actions/runs/${e.GITHUB_RUN_ID}`), get(`pulls/${e.INSTALL_SOURCE_PR}`),
    readCompleteCheckRuns(get, e.GITHUB_SHA), capacityBackupForWrite(get),
  ]);
  if (branch.protected !== true || branch.commit?.sha !== e.GITHUB_SHA || run.id !== Number(e.GITHUB_RUN_ID) ||
    run.head_sha !== e.GITHUB_SHA || run.event !== 'workflow_dispatch' || run.path !== workflow || run.run_attempt !== 1 ||
    run.repository?.full_name !== repository || run.actor?.id !== owner || !Number.isSafeInteger(run.check_suite_id) ||
    pr.merge_commit_sha !== e.GITHUB_SHA || !pr.merged_at || pr.base?.ref !== 'main' || pr.head?.repo?.full_name !== repository ||
    !completeChecks(checks, REQUIRED_MAIN_CHECKS, run.check_suite_id) ||
    !completeChecks(await readCompleteCheckRuns(get, pr.head.sha), REQUIRED_PR_CHECKS)) fail();
  return backup;
}

async function run(e) {
  const packageSha = sandboxSchemaPackage();
  assertSandboxSchemaRequest(e, packageSha);
  const git = args => {
    const result = spawnSync('git', args, {
      cwd: process.cwd(), env: { PATH: '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C', HOME: process.env.HOME,
        GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0' },
      encoding: 'utf8', timeout: 15000, stdio: ['ignore','pipe','pipe'],
    });
    if (result.status !== 0 || result.error) fail();
    return result.stdout.trim();
  };
  function assertMain() {
    if (git(['rev-parse','HEAD']) !== e.GITHUB_SHA || git(['status','--porcelain','--untracked-files=normal']) ||
      git(['ls-remote','origin','refs/heads/main']).split(/\s/u)[0] !== e.GITHUB_SHA) fail();
  }
  async function assertLive() {
    const response = await fetch(`${origin}/api/version`, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!response.ok) fail();
    const version = await response.json();
    if (version.application !== 'fanmind' || version.runtimeEnvironment !== 'staging' || version.releaseCommit !== e.EXPECTED_LIVE) fail();
  }
  assertMain();
  await assertLive();
  const backup = e.CAPACITY_ACTION === 'apply' ? await assertSandboxApplySource(e) : null;
  const queries = sandboxSchemaQueries(e.REVIEWED_MARKER_SHA256);
  const snapshot = privatePassfileSnapshot(e);
  try {
    const pass = readFileSync(snapshot.snapshotPath, 'utf8').trimEnd();
    const prefix = `${e.PGHOST}:5432:postgres:${e.PGUSER}:`;
    if (!pass.startsWith(prefix) || /[\r\n]/u.test(pass) || !pass.slice(prefix.length)) fail();
    const query = (input, write = false) => {
      const result = spawnSync('psql', ['-X','-w','-Atq','-v','ON_ERROR_STOP=1','-v','VERBOSITY=sqlstate'], {
        input, encoding: 'utf8', timeout: 90000, maxBuffer: 1024 * 1024,
        env: { PATH: '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C', PGHOST: e.PGHOST, PGPORT: '5432',
          PGDATABASE: 'postgres', PGUSER: e.PGUSER, PGSSLMODE: 'verify-full', PGSSLROOTCERT: resolve(ca),
          PGPASSFILE: snapshot.snapshotPath, PGCONNECT_TIMEOUT: '10', PGOPTIONS: `-c default_transaction_read_only=${write ? 'off' : 'on'}` },
      });
      if (result.error || result.status !== 0) fail();
      return result.stdout.trim().split('\n').at(-1);
    };
    const previous = query(queries.verify);
    if (!['EXACT','ABSENT','CHECKOUT_ONLY'].includes(previous)) fail();
    if (e.CAPACITY_ACTION === 'verify' || previous === 'EXACT') return previous;

    await assertLive();
    assertMain();
    backup.assertCurrent();
    query(queries.apply(previous), true);
    if (query(queries.verify) !== 'EXACT') fail();
    await assertLive();
    assertMain();
    return 'INSTALLED_SCHEMA_ONLY';
  } finally {
    rmSync(snapshot.directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const state = process.argv[2] === '--check' ? (sandboxSchemaPackage(), 'SOURCE_PINNED') : await run(process.env);
    console.log(`CAPACITY_SANDBOX_STAGING_SCHEMA=${state}`);
  } catch (error) {
    reportCapacityEvidenceFailure(error);
    console.error('CAPACITY_SANDBOX_STAGING_SCHEMA=BLOCK');
    process.exitCode = 1;
  }
}

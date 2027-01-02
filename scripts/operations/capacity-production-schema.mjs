// Production install path for the dormant AI credit tables. It never enables
// usage, sales or Stripe writes and never installs the customer purchase chain.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { PATHS, REFERENCE, body, catalogueSql, hash, literal, reconcileSql, sourcePackage } from './ai-capacity-install-contract.mjs';
import { monthlySqlQueries, sqlAdapter } from './monthly-release-sql-verify.mjs';
import { completeChecks, readCompleteCheckRuns, REQUIRED_MAIN_CHECKS, REQUIRED_PR_CHECKS } from './production-release-preflight.mjs';
import { readProductionFile, targetFor } from './support-production-control.mjs';

export const WORKFLOW = '.github/workflows/capacity-schema-production.yml';
export const LEDGER = 'supabase/controlled/20260816210000_workspace_stripe_billing_event_ledger.sql';
const LEDGER_SHA256 = '2df73a07d9358d1465e900594eceb31123b7b5655e956c45a230386b895137cb';
const CHECKOUT = 'supabase/controlled/ai_capacity_checkout_contracts.sql';
// The purchase stage stores "card", which the Production rule does not allow yet.
export const PAYMENT_METHOD = 'supabase/controlled/20270102130000_workspace_card_payment_method.sql';
const paymentMethodRule = (...values) => `CHECK (payment_collection_method IS NULL OR (payment_collection_method = ANY (ARRAY[${values.map(value => `'${value}'::text`).join(', ')}])))`;
const PAYMENT_METHODS = ['none', 'manual_invoice', 'sepa_direct_debit'];
const LEDGER_TABLES = ['events', 'streams', 'object_bindings', 'reconciliations'].map(name => `workspace_stripe_billing_${name}`);
// Every switch that could make the new tables reachable must still be off.
export const SWITCHES = [
  'FANMIND_PRODUCTION_CAPACITY_CHECKOUT_READY', 'FANMIND_STAGING_CAPACITY_CHECKOUT_READY',
  'FANMIND_STAGING_CAPACITY_CUSTOMER_CHAIN_ENABLED', 'FANMIND_STRIPE_BILLING_EVENT_LEDGER_ENABLED',
];
const SHA = /^[a-f0-9]{40}$/u;
const MONTH_MS = 30 * 86_400_000;
const fail = code => { throw Error(code); };
const check = expression => `SELECT 1/(CASE WHEN (${expression}) THEN 1 ELSE 0 END);`;
const expression = query => `(${query.trim().replace(/;$/u, '')})`;

function ledgerSource() {
  const source = readFileSync(LEDGER, 'utf8');
  if (hash(source) !== LEDGER_SHA256) fail('source_changed');
  return source;
}

// One digest over all reviewed sources; the operator confirms exactly this set.
export function packageSha256() {
  sourcePackage();
  ledgerSource();
  const { sqlSha256 } = sqlAdapter('checkout_contract');
  if (hash(readFileSync(CHECKOUT)) !== sqlSha256) fail('source_changed');
  return hash([LEDGER, PATHS.foundation, PATHS.activation, PATHS.lifecycle, PATHS.writer, CHECKOUT, PAYMENT_METHOD, REFERENCE]
    .map(path => `${path}:${hash(readFileSync(path))}`).join('\n'));
}

function ledgerFunctions() {
  const found = [...ledgerSource().matchAll(/^create function public\.(\w+)\((?:(?!^create function)[^])*?\bas \$(\w+)\$([^]*?)\$\2\$;/gmu)];
  if (found.length !== 6 || new Set(found.map(([, name]) => name)).size !== found.length) fail('source_changed');
  return found.map(([, name, , source]) => ({ name, digest: hash(source) }));
}

function ledgerExact() {
  const functions = ledgerFunctions();
  const bodies = functions.map(({ name, digest }) => `(${literal(name)},${literal(digest)})`).join(',');
  return `(SELECT count(*)=${functions.length} AND bool_and(p.proowner=to_regrole('postgres')
      AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=f.digest
      AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE'))
    FROM (VALUES ${bodies}) f(name,digest) JOIN pg_proc p ON p.proname=f.name AND p.pronamespace='public'::regnamespace)
    AND (SELECT count(*)=${LEDGER_TABLES.length} AND bool_and(c.relkind='r' AND c.relowner=to_regrole('postgres') AND c.relrowsecurity AND c.relforcerowsecurity
      AND NOT EXISTS(SELECT FROM pg_policy WHERE polrelid=c.oid)
      AND NOT EXISTS(SELECT FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee<>c.relowner))
    FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relname IN(${LEDGER_TABLES.map(literal).join(',')}))`;
}

// Exactly one validated rule on this column, and it must be one of the given ones.
function paymentMethodRuleIs(...rules) {
  return `(SELECT count(*)=1 AND bool_and(convalidated AND conname='workspaces_payment_collection_method_check'
      AND pg_get_constraintdef(oid,true) IN(${rules.map(literal).join(',')}))
    FROM pg_constraint WHERE conrelid=to_regclass('public.workspaces') AND contype='c'
      AND (SELECT attnum FROM pg_attribute WHERE attrelid=to_regclass('public.workspaces') AND attname='payment_collection_method')=ANY(conkey))`;
}

function absent() {
  const functions = [...ledgerFunctions().map(({ name }) => name), 'read_ai_capacity_checkout_contract'];
  return `expected.catalogue @> '{"relations":[],"functions":[],"triggers":[]}'::jsonb AND expected.catalogue->'private_schema'='null'::jsonb
    AND jsonb_array_length(expected.catalogue->'relations')=0 AND jsonb_array_length(expected.catalogue->'functions')=0
    AND jsonb_array_length(expected.catalogue->'triggers')=0
    AND NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace
      AND (relname LIKE 'workspace\\_stripe\\_billing\\_%' OR relname LIKE 'workspace\\_capacity\\_%'))
    AND NOT EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN(${functions.map(literal).join(',')}))`;
}

export const SETTINGS = "SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s'; SET LOCAL row_security=off; SET LOCAL search_path=pg_catalog,public;";
// The backup worker records only finished, checked and off-site copies like this.
const FRESH_BACKUP = `EXISTS(SELECT FROM public.backup_runs WHERE backup_type IN('database','full') AND environment='production'
    AND status='succeeded' AND validation_status='passed' AND offsite_status='uploaded'
    AND finished_at<=clock_timestamp() AND finished_at>clock_timestamp()-interval '60 minutes')`;
// A running backup shows only in its job; backup_runs gets its row at the end.
// The lock keeps the worker from starting one before this transaction ends.
// The lease is ignored: a backup may run longer than its lease.
export const BACKUP_READY = `LOCK TABLE public.admin_operation_jobs IN SHARE MODE;
  ${check("NOT EXISTS(SELECT FROM public.admin_operation_jobs WHERE status IN('claimed','running'))")} ${check(FRESH_BACKUP)}`;
// Dormant: no switch on and no sale open.
export const DORMANT = `(SELECT count(*)=1 AND bool_and(emergency_spend_freeze AND NOT global_capacity_enabled AND NOT runtime_activation_ready
      AND NOT package_sales_activation_ready AND NOT top_up_sales_enabled
      AND NOT package_99_sales_enabled AND NOT package_199_sales_enabled AND NOT package_312_sales_enabled)
    FROM public.ai_capacity_admin_policy)`;

// PostgreSQL stores untouched default rights as an empty value after a restore,
// but written out after a grant and revoke. Both mean the same, so compare the
// written-out form. The pinned catalogue source itself stays unchanged.
export function comparableCatalogueSql() {
  return [['c.relacl::text', "coalesce(c.relacl,acldefault('r',c.relowner))::text"],
    ['p.proacl::text', "coalesce(p.proacl,acldefault('f',p.proowner))::text"],
    ['nspacl::text', "coalesce(nspacl,acldefault('n',nspowner))::text"]].reduce((sql, [stored, written]) => {
    if (sql.split(stored).length !== 2) fail('source_changed');
    return sql.replace(stored, () => written);
  }, catalogueSql());
}

// Everything this path installs, exactly as reviewed. Needs the CTE "expected".
function creditExact() {
  const reference = JSON.parse(readFileSync(REFERENCE, 'utf8'));
  if (hash(JSON.stringify(reference.catalogue)) !== reference.catalogue_sha256) fail('reference_changed');
  const [checkout] = monthlySqlQueries('checkout_contract');
  return `expected.catalogue=${literal(JSON.stringify(reference.catalogue))}::jsonb AND ${expression(checkout.query)} AND ${ledgerExact()}
    AND ${paymentMethodRuleIs(paymentMethodRule(...PAYMENT_METHODS, 'card'))}`;
}

// True while the credit tables are complete, for the purchase stage on top of them.
export function creditInstalled() {
  packageSha256();
  return `(WITH expected AS MATERIALIZED (SELECT ${expression(comparableCatalogueSql())} AS catalogue) SELECT (${creditExact()}) IS TRUE FROM expected)`;
}

export function productionSchemaQueries() {
  packageSha256();
  const settings = SETTINGS;
  const dormant = DORMANT;
  const [chain] = monthlySqlQueries('sandbox_customer_chain_absent');
  const exact = creditExact();
  const state = `WITH expected AS MATERIALIZED (SELECT ${expression(comparableCatalogueSql())} AS catalogue)
    SELECT CASE WHEN current_user<>'postgres' OR current_setting('server_version_num')::integer/10000<>17 OR NOT ${expression(chain.query)} THEN 'BLOCK'
      WHEN ${exact} THEN 'EXACT' WHEN ${absent()}
        AND ${paymentMethodRuleIs(paymentMethodRule(...PAYMENT_METHODS), paymentMethodRule(...PAYMENT_METHODS, 'card'))} THEN 'ABSENT' ELSE 'BLOCK' END FROM expected;`;
  const stateIs = wanted => check(`${expression(state)}=${literal(wanted)}`);
  return {
    verify: `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; ${settings} ${state} ROLLBACK;`,
    // One transaction: any failed step or difference leaves the database unchanged.
    apply: `BEGIN; ${settings}
      SELECT pg_advisory_xact_lock(hashtextextended('fanmind-capacity-install-v1',0));
      LOCK TABLE public.workspaces IN SHARE ROW EXCLUSIVE MODE;
      ${BACKUP_READY} ${stateIs('ABSENT')}
      SET LOCAL search_path="$user",public;
      ${body(ledgerSource())}
      ${[PATHS.foundation, PATHS.activation].map(path => body(readFileSync(path, 'utf8'))).join('\n')}
      ${reconcileSql}
      ${[PATHS.lifecycle, PATHS.writer, CHECKOUT, PAYMENT_METHOD].map(path => body(readFileSync(path, 'utf8'))).join('\n')}
      ${settings} ${stateIs('EXACT')} ${check(dormant)} COMMIT;`,
  };
}

const CREDIT = {
  workflow: WORKFLOW, confirmation: 'capacity-schema-production', label: 'CAPACITY_PRODUCTION_SCHEMA', switches: SWITCHES,
  restoreProof: true, packageSha256, queries: productionSchemaQueries,
};

export function assertProductionRequest(e, definition = CREDIT) {
  const action = e.CAPACITY_ACTION;
  if (!['verify', 'apply'].includes(action) || e.GITHUB_REPOSITORY !== 'FanMind/FanMind' || e.GITHUB_REF !== 'refs/heads/main' ||
    e.GITHUB_EVENT_NAME !== 'workflow_dispatch' || e.GITHUB_ACTOR_ID !== '270165082' || !SHA.test(e.GITHUB_SHA ?? '') ||
    e.REVIEWED_COMMIT !== e.GITHUB_SHA || !SHA.test(e.EXPECTED_LIVE ?? '') || e.PACKAGE_SHA256 !== definition.packageSha256() ||
    e.CONFIRMATION !== `${definition.confirmation}-${action}` || (action === 'apply' && e.GITHUB_RUN_ATTEMPT !== '1')) fail('request_invalid');
  assertSwitchesOff(e, definition);
  const owner = (e.FANMIND_ADMIN_EMAILS ?? '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean)[0];
  return targetFor({ ...e, FANMIND_SUPPORT_REVIEWED_COMMIT: e.GITHUB_SHA, FANMIND_SUPPORT_CONFIRM: 'support-production-verify' }, 'verify', owner);
}

function assertSwitchesOff(environment, { switches }) {
  if (switches.some(name => ![undefined, '', 'false'].includes(environment[name]))) fail('switch_not_off');
}

// GitHub renews "updated_at" without a new run, so only the start counts. A
// repeated attempt may have run a single job again and proves nothing.
function recentFirstAttempt(run, now) {
  const started = Date.parse(run.run_started_at);
  return run.run_attempt === 1 && started <= now && started > now - MONTH_MS;
}

async function assertRestoreProof(e, get, now) {
  if (!/^[1-9][0-9]{0,15}$/u.test(e.RESTORE_RUN_ID ?? '')) fail('restore_proof_missing');
  const restore = await get(`actions/runs/${e.RESTORE_RUN_ID}`);
  if (restore.id !== Number(e.RESTORE_RUN_ID) || restore.repository?.full_name !== 'FanMind/FanMind' ||
    restore.path !== '.github/workflows/restore-drill-database.yml' || restore.event !== 'workflow_dispatch' || restore.head_branch !== 'main' ||
    restore.status !== 'completed' || restore.conclusion !== 'success' || !recentFirstAttempt(restore, now)) fail('restore_proof_missing');
}

// A recent successful read of a real paid test purchase on Staging, for exactly
// this package: the workflow carries the package digest in its run name.
async function assertPurchaseProof(e, get, now, { purchaseProof, packageSha256: digest }) {
  if (!/^[1-9][0-9]{0,15}$/u.test(e.PURCHASE_RUN_ID ?? '')) fail('purchase_proof_missing');
  const proof = await get(`actions/runs/${e.PURCHASE_RUN_ID}`);
  if (proof.id !== Number(e.PURCHASE_RUN_ID) || proof.repository?.full_name !== 'FanMind/FanMind' ||
    proof.path !== purchaseProof.workflow || proof.display_title !== `${purchaseProof.title} ${digest()}` ||
    proof.event !== 'workflow_dispatch' || proof.head_branch !== 'main' || proof.actor?.id !== 270165082 ||
    proof.status !== 'completed' || proof.conclusion !== 'success' || !recentFirstAttempt(proof, now)) fail('purchase_proof_missing');
}

// Hosted check before an apply: reviewed merge, green checks and, where required,
// a recent restore drill and a paid test purchase.
export async function assertApplySource(e, get, now = Date.now(), definition = CREDIT) {
  if (definition.restoreProof) await assertRestoreProof(e, get, now);
  if (definition.purchaseProof) await assertPurchaseProof(e, get, now, definition);
  const [branch, run, prs, checks] = await Promise.all([
    get('branches/main'), get(`actions/runs/${e.GITHUB_RUN_ID}`), get(`commits/${e.GITHUB_SHA}/pulls?per_page=100`),
    readCompleteCheckRuns(get, e.GITHUB_SHA),
  ]);
  const pr = prs.find(item => item.merge_commit_sha === e.GITHUB_SHA && item.merged_at && item.base?.ref === 'main');
  if (branch.protected !== true || branch.commit?.sha !== e.GITHUB_SHA || run.head_sha !== e.GITHUB_SHA || run.path !== definition.workflow ||
    run.event !== 'workflow_dispatch' || run.run_attempt !== 1 || run.actor?.id !== 270165082 || !Number.isSafeInteger(run.check_suite_id) ||
    pr?.head?.repo?.full_name !== 'FanMind/FanMind' || !completeChecks(checks, REQUIRED_MAIN_CHECKS, run.check_suite_id) ||
    !completeChecks(await readCompleteCheckRuns(get, pr.head.sha), REQUIRED_PR_CHECKS)) fail('source_not_ready');
}

export function installProductionSchema(action, { assertUnchanged, query }, definition = CREDIT) {
  const queries = definition.queries();
  assertUnchanged();
  const before = query(queries.verify);
  if (!['ABSENT', 'EXACT'].includes(before)) {
    // Name the one harmless reason: the stage below is completely missing.
    if (definition.base && query(definition.base.queries().verify) === 'ABSENT') fail(definition.base.missing);
    fail('schema_partial_or_changed');
  }
  if (action === 'verify' || before === 'EXACT') return before;
  assertUnchanged();
  query(queries.apply, true);
  if (query(queries.verify) !== 'EXACT') fail('postflight_failed');
  assertUnchanged();
  return 'INSTALLED_SWITCHED_OFF';
}

function run(e, definition) {
  const target = assertProductionRequest(e, definition);
  if (process.getuid?.() !== 0) fail('root_required');
  const exec = (file, args, options) => execFileSync(file, args, { encoding: 'utf8', timeout: 90_000, maxBuffer: 2 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: '/usr/bin:/bin', LANG: 'C' }, ...options }).trim();
  const appOwner = Number(exec('/usr/bin/id', ['-u', 'ubuntu']));
  const settings = () => readProductionFile('/var/www/fanmind/.env.production', [0, appOwner], [0o600, 0o640], 1_048_576).content;
  const initial = hash(settings());
  // Read the application file on its own: the merged environment could hide a switch.
  const assertUnchanged = () => {
    const content = settings();
    assertSwitchesOff(parseEnv(content), definition);
    if (hash(content) !== initial) fail('configuration_changed');
    if (readProductionFile('.capacity-reviewed-source', [0], [0o600], 41).content.trim() !== e.GITHUB_SHA) fail('source_mismatch');
    const live = JSON.parse(exec('/usr/bin/curl', ['-q', '-fsS', '--proto', '=https', '--max-time', '15', '--max-filesize', '16384', 'https://fanmind.ch/api/version']));
    if (live.application !== 'fanmind' || live.runtimeEnvironment !== 'production' || live.releaseCommit !== e.EXPECTED_LIVE) fail('live_release_changed');
  };
  const directory = mkdtempSync(join(tmpdir(), 'fanmind-capacity-production-'));
  try {
    const passfile = join(directory, 'pgpass');
    writeFileSync(passfile, readProductionFile(e.FANMIND_BACKUP_PGPASSFILE, [0], [0o600], 65_536).content, { flag: 'wx', mode: 0o600 });
    const query = (input, write = false) => exec('/usr/bin/psql', ['-X', '-w', '-Atq', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate'], { input,
      env: { PATH: '/usr/bin:/bin', LANG: 'C', PGHOST: target.host, PGPORT: '5432', PGDATABASE: 'postgres', PGUSER: target.user, PGPASSFILE: passfile,
        PGSSLMODE: 'verify-full', PGSSLROOTCERT: resolve('config/certificates/supabase-root-2021-ca.crt'), PGCONNECT_TIMEOUT: '10',
        PGOPTIONS: `-c default_transaction_read_only=${write ? 'off' : 'on'}` } }).split('\n').at(-1);
    return installProductionSchema(e.CAPACITY_ACTION, { assertUnchanged, query }, definition);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function checkSource(e, definition) {
  if (!e.GITHUB_TOKEN) fail('source_not_ready');
  await assertApplySource(e, async path => {
    const response = await fetch(`https://api.github.com/repos/FanMind/FanMind/${path}`, { redirect: 'error', signal: AbortSignal.timeout(15_000),
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${e.GITHUB_TOKEN}` } });
    if (!response.ok) fail('source_not_ready');
    return response.json();
  }, Date.now(), definition);
  return 'SOURCE_READY';
}

export async function main(definition = CREDIT) {
  try {
    const mode = process.argv[2];
    const state = mode === '--package' ? definition.packageSha256() : mode === '--check-source' ? await checkSource(process.env, definition) : mode === undefined ? run(process.env, definition) : fail('arguments_invalid');
    console.log(`${definition.label}=${state}`);
  } catch (error) {
    // Fixed codes only: a database or file error could carry private text.
    console.error(`${definition.label}_ERROR=${/^[a-z_]{1,40}$/u.test(error?.message ?? '') ? error.message : 'operation_failed'}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

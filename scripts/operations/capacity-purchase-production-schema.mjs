// Production install path for the purchase stage on top of the credit tables.
// It opens no sale and turns nothing on. It shares the guarded request, source,
// backup and live checks with the credit tables and needs two more proofs: a
// restore drill and a paid test purchase on Staging, both from the last 30 days.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { body, hash } from './ai-capacity-install-contract.mjs';
import { BACKUP_READY, DORMANT, LEDGER, PAYMENT_METHOD, SETTINGS, SWITCHES, creditInstalled, main, packageSha256 as creditPackage, productionSchemaQueries } from './capacity-production-schema.mjs';
import { sandboxSchemaPackage, sandboxSchemaQueries } from './capacity-sandbox-schema-staging.mjs';

export const WORKFLOW = '.github/workflows/capacity-purchase-production.yml';
export const PROOF = { workflow: '.github/workflows/capacity-purchase-staging-proof.yml', title: 'Capacity purchase proof' };
export const CHAIN = 'supabase/controlled/ai_capacity_sandbox_customer_chain.sql';
const TABLES = ['workspace_capacity_checkout_contracts', 'workspace_capacity_checkout_sessions', 'workspace_capacity_package_changes',
  'workspace_capacity_cancellation_requests', 'capacity_public_checkout'];
const check = expression => `SELECT 1/(CASE WHEN (${expression}) THEN 1 ELSE 0 END);`;

// One digest over the purchase SQL, the credit package below it and the pinned
// Staging contract that proves both. The operator confirms exactly this set.
export function packageSha256() {
  return hash([`credit:${creditPackage()}`, `staging:${sandboxSchemaPackage()}`, ...[CHAIN, LEDGER, PAYMENT_METHOD].map(path => `${path}:${hash(readFileSync(path))}`)].join('\n'));
}

// The reviewed Staging comparison of every function, table, rule, right and
// trigger. Only its state query is used, not its Staging-bound preconditions.
export function purchaseStateSql() {
  const { verify } = sandboxSchemaQueries('0'.repeat(64));
  const start = verify.lastIndexOf('SELECT CASE WHEN (');
  const state = verify.slice(start).match(/^(SELECT CASE WHEN [^]+ THEN 'EXACT' WHEN [^]+ THEN 'CHECKOUT_ONLY'\s+WHEN [^]+ THEN 'ABSENT' ELSE 'BLOCK' END); ROLLBACK;$/u)?.[1];
  if (start < 0 || !state) throw Error('source_changed');
  return `(${state})`;
}

export function purchaseSchemaQueries() {
  packageSha256();
  const state = `SELECT CASE WHEN current_user<>'postgres' OR current_setting('server_version_num')::integer/10000<>17 OR NOT ${creditInstalled()} THEN 'BLOCK'
    ELSE CASE ${purchaseStateSql()} WHEN 'EXACT' THEN 'EXACT' WHEN 'CHECKOUT_ONLY' THEN 'ABSENT' ELSE 'BLOCK' END END`;
  return {
    verify: `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; ${SETTINGS} ${state}; ROLLBACK;`,
    // One transaction: any failed step or difference leaves the database unchanged.
    apply: `BEGIN; ${SETTINGS}
      SELECT pg_advisory_xact_lock(hashtextextended('fanmind-capacity-install-v1',0));
      LOCK TABLE public.workspaces, public.ai_capacity_admin_policy, public.workspace_capacity_checkout_contracts IN SHARE ROW EXCLUSIVE MODE;
      ${BACKUP_READY} ${check(`(${state})='ABSENT'`)} ${check(DORMANT)}
      SET LOCAL search_path="$user",public;
      ${body(readFileSync(CHAIN, 'utf8'))}
      ${SETTINGS} ${check(`(${state})='EXACT'`)} ${check(DORMANT)}
      ${check(TABLES.map(table => `NOT EXISTS(SELECT FROM public.${table})`).join(' AND '))} COMMIT;`,
  };
}

export const DEFINITION = {
  workflow: WORKFLOW, confirmation: 'capacity-purchase-production', label: 'CAPACITY_PURCHASE_PRODUCTION_SCHEMA', switches: SWITCHES,
  restoreProof: true, purchaseProof: PROOF, packageSha256, queries: purchaseSchemaQueries,
  base: { queries: productionSchemaQueries, missing: 'credit_stage_missing' },
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(DEFINITION);

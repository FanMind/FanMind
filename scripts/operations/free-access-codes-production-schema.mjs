// Production install path for the switched-off table of free access vouchers.
// It adds one empty table and three functions and changes no existing row. It
// shares the guarded request, backup, source and live checks with the credit tables.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { body, hash, literal } from './ai-capacity-install-contract.mjs';
import { main } from './capacity-production-schema.mjs';

export const WORKFLOW = '.github/workflows/free-access-codes-production.yml';
export const SOURCE = 'supabase/controlled/20270102090000_free_access_codes.sql';
const SOURCE_SHA256 = 'db3ce539b2d563292c430d6e2a400618b8b636531038f55903fe6f63b5b48625';
// Result of catalogueSql() after the reviewed file ran on PostgreSQL 17.
const CATALOGUE_SHA256 = 'f10929662f0f7d29821b7614ce805d89dc697e17eb6b9984002046f8f2b95097';
// Reviewed predecessors that the new functions call, with the digest of their body.
const PREDECESSORS = [
  ['public.prepare_account_workspace_for_admin_crm(uuid)', 'c1fd8db7865ab2e080ed43f0df9af492cb7989fb4d7d09da6286c8812a3695c4'],
  ['public.admin_set_registered_user_crm_access(uuid,uuid,text,text,timestamp with time zone)', 'e05aeb8958b80cdda346875ff36968fc3fd49f421047fa173d432d710d29ea31'],
];
const FUNCTIONS = ['redeem_free_access_code', 'release_expired_free_workspace', 'set_free_access_ai_limit'];
const fail = code => { throw Error(code); };

function source() {
  const text = readFileSync(SOURCE, 'utf8');
  if (hash(text) !== SOURCE_SHA256) fail('source_changed');
  return text;
}

export function packageSha256() {
  source();
  return hash([`${SOURCE}:${SOURCE_SHA256}`, CATALOGUE_SHA256, ...PREDECESSORS.flat()].join('\n'));
}

// Everything that defines the installed objects, but no row content.
export function catalogueSql() {
  const acl = (column, type, owner) => `(SELECT jsonb_agg(jsonb_build_array(coalesce(r.rolname,'public'),a.privilege_type,a.is_grantable) ORDER BY coalesce(r.rolname,'public'),a.privilege_type)
    FROM aclexplode(${type ? `coalesce(${column},acldefault('${type}',${owner}))` : column}) a LEFT JOIN pg_roles r ON r.oid=a.grantee)`;
  return `SELECT jsonb_build_object(
    'table',(SELECT jsonb_build_object('kind',c.relkind,'owner',c.relowner::regrole::text,'rls',c.relrowsecurity,'persistence',c.relpersistence,'acl',${acl('c.relacl', 'r', 'c.relowner')},
      'policies',(SELECT count(*) FROM pg_policy WHERE polrelid=c.oid),'triggers',(SELECT count(*) FROM pg_trigger WHERE tgrelid=c.oid AND NOT tgisinternal),
      'columns',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),${acl('a.attacl')}) ORDER BY a.attnum)
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
      'constraints',(SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid),convalidated) ORDER BY conname) FROM pg_constraint WHERE conrelid=c.oid),
      'indexes',(SELECT jsonb_agg(jsonb_build_array(pg_get_indexdef(indexrelid),indisvalid) ORDER BY pg_get_indexdef(indexrelid)) FROM pg_index WHERE indrelid=c.oid))
      FROM pg_class c WHERE c.oid=to_regclass('public.free_access_codes')),
    'functions',(SELECT jsonb_agg(jsonb_build_array(p.oid::regprocedure::text,p.proowner::regrole::text,p.prosecdef,p.proconfig,pg_get_function_result(p.oid),
      encode(sha256(convert_to(p.prosrc,'UTF8')),'hex'),${acl('p.proacl', 'f', 'p.proowner')}) ORDER BY p.oid::regprocedure::text)
      FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN(${FUNCTIONS.map(literal).join(',')})))`;
}

export function freeAccessCodesQueries() {
  // The shared helper expects the transaction on the first line, without the header.
  const sql = body(source().replace(/^(?:--.*\n)+/u, ''));
  const settings = "SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s'; SET LOCAL row_security=off; SET LOCAL search_path=pg_catalog,public;";
  const predecessors = PREDECESSORS.map(([signature, digest]) => `EXISTS(SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(${literal(signature)})
    AND p.proowner=to_regrole('postgres') AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')=${literal(digest)} AND has_function_privilege('service_role',p.oid,'EXECUTE'))`).join(' AND ');
  // The functions run with the rights of the service role.
  const rights = `(SELECT rolbypassrls FROM pg_roles WHERE rolname='service_role') AND has_table_privilege('service_role',to_regclass('public.workspaces'),'SELECT')
    AND has_table_privilege('service_role',to_regclass('public.workspaces'),'UPDATE') AND has_table_privilege('service_role',to_regclass('public.operations_audit_log'),'INSERT')`;
  const state = `WITH found AS MATERIALIZED (${catalogueSql()} AS catalogue)
    SELECT CASE WHEN current_user<>'postgres' OR current_setting('server_version_num')::integer/10000<>17
        OR (${predecessors} AND ${rights}) IS NOT TRUE THEN 'BLOCK'
      WHEN encode(sha256(convert_to(catalogue::text,'UTF8')),'hex')=${literal(CATALOGUE_SHA256)} THEN 'EXACT'
      WHEN catalogue='{"table":null,"functions":null}'::jsonb AND NOT EXISTS(SELECT FROM pg_class
        WHERE relnamespace='public'::regnamespace AND relname LIKE 'free\\_access\\_codes%') THEN 'ABSENT' ELSE 'BLOCK' END FROM found`;
  const check = expression => `SELECT 1/(CASE WHEN (${expression}) THEN 1 ELSE 0 END);`;
  const backup = check(`EXISTS(SELECT FROM public.backup_runs WHERE backup_type IN('database','full') AND environment='production'
    AND status='succeeded' AND validation_status='passed' AND offsite_status='uploaded'
    AND finished_at<=clock_timestamp() AND finished_at>clock_timestamp()-interval '60 minutes')`);
  return {
    verify: `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; ${settings} ${state}; ROLLBACK;`,
    // One transaction: any failed step or difference leaves the database unchanged.
    apply: `BEGIN; ${settings}
      SELECT pg_advisory_xact_lock(hashtextextended('fanmind-free-access-codes-install-v1',0));
      ${backup} ${check(`(${state})='ABSENT'`)}
      SET LOCAL search_path="$user",public;
      ${sql}
      ${settings} ${check(`(${state})='EXACT'`)} ${check('NOT EXISTS(SELECT FROM public.free_access_codes)')} COMMIT;`,
  };
}

export const DEFINITION = {
  workflow: WORKFLOW, confirmation: 'free-access-codes-production', label: 'FREE_ACCESS_CODES_PRODUCTION_SCHEMA',
  switches: ['FANMIND_FREE_ACCESS_CODES_ENABLED'],
  // Additive and empty: a backup from the last hour is required, a restore drill is not.
  restoreProof: false, packageSha256, queries: freeAccessCodesQueries,
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(DEFINITION);

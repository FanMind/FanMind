#!/usr/bin/env node
// Installs or verifies the reply send log on the isolated Staging database only.
// There is deliberately no Production target and no removal mode here.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { evaluateEnvironmentBoundary, NON_PRODUCTION_WRITE_ACKNOWLEDGEMENT } from "../../src/lib/environmentBoundaryPolicy.mjs";

export const META_REPLY_SCHEMA_SHA256 = "0fa7463a3cb465a6f3240f165b01789289e6e5f98569680b216ea330da769d8a";
const STAGING = "vshyhvgcmrlagvfnvomc";
const ORIGIN = "https://staging.fanmind.ch";
const fail = code => { throw new Error(`META_REPLY_SCHEMA_ERROR=${code}`); };
const clean = value => (typeof value === "string" ? value.trim() : "");

export function checkMetaReplyArtifact(sql) {
  if (typeof sql !== "string" || createHash("sha256").update(sql).digest("hex") !== META_REPLY_SCHEMA_SHA256) fail("artifact_checksum");
  return sql;
}

export function assertMetaReplySchemaEnvironment(environment, mode) {
  if (!["verify", "apply"].includes(mode)) fail("mode_invalid");
  const write = mode === "apply";
  const boundary = evaluateEnvironmentBoundary(environment, { allowWrite: write });
  if (!boundary.ok || boundary.runtimeEnvironment !== "staging" || boundary.appProduction ||
      boundary.supabaseProductionMatch || !boundary.supabaseTargetRefMatchesUrl) fail("environment_boundary");
  if (environment.GITHUB_REF !== "refs/heads/main" || !/^[0-9a-f]{40}$/u.test(clean(environment.GITHUB_SHA)) ||
      environment.FANMIND_META_REPLY_SCHEMA_REVIEWED_COMMIT !== environment.GITHUB_SHA) fail("reviewed_commit");
  if (environment.FANMIND_META_REPLY_SCHEMA_CONFIRM !== `${mode}-meta-reply-schema`) fail("confirmation");
  if (write ? environment.FANMIND_NON_PRODUCTION_WRITE_ACK !== NON_PRODUCTION_WRITE_ACKNOWLEDGEMENT
    : environment.FANMIND_ENABLE_NON_PRODUCTION_WRITES !== "false") fail("write_gate");
  const host = clean(environment.PGHOST).toLowerCase();
  if (clean(environment.NEXT_PUBLIC_APP_URL).replace(/\/$/u, "") !== ORIGIN || clean(environment.FANMIND_TARGET_SUPABASE_PROJECT_REF) !== STAGING ||
      clean(environment.FANMIND_PRODUCTION_SUPABASE_PROJECT_REF) === STAGING || environment.PGUSER !== `postgres.${STAGING}` ||
      !host.endsWith(".pooler.supabase.com") || host !== clean(environment.FANMIND_TARGET_DB_HOST).toLowerCase() ||
      environment.PGPORT !== "5432" || !/^[A-Za-z0-9_.-]{1,128}$/u.test(environment.PGDATABASE ?? "")) fail("database_target");
  if (environment.PGSSLMODE !== "verify-full" || !clean(environment.PGSSLROOTCERT).startsWith("/")) fail("database_tls");
  if (["PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE", "PGSYSCONFDIR"].some(name => clean(environment[name]))) fail("libpq_redirect");
}

const PREFLIGHT = `
do $preflight$
begin
 if current_setting('server_version_num')::integer / 10000 <> 17 then raise exception 'meta_reply_pg17_required'; end if;
 if to_regclass('public.social_connections_id_workspace_unique_idx') is null
   or to_regclass('public.conversations_id_workspace_unique_idx') is null
   or to_regclass('public.workspaces') is null or to_regclass('auth.users') is null
   then raise exception 'meta_reply_foundation_missing'; end if;
end $preflight$;
`;
export const META_REPLY_STATE_SQL = `
select 'META_REPLY_SCHEMA_STATE=' || case when to_regclass('public.meta_reply_send_requests') is null then 'absent' else 'present' end;
`;

// The expected table is built from the pinned file itself, in the temp schema,
// and compared with the installed one.
export function buildMetaReplyVerification(sql) {
  checkMetaReplyArtifact(sql);
  const start = sql.indexOf("create table public.meta_reply_send_requests");
  const end = sql.indexOf("notify pgrst");
  if (start < 0 || end < start) fail("reference_contract");
  const table = sql.slice(start, end)
    .replace("create table public.", "create temporary table pg_temp.")
    .replaceAll("public.", "pg_temp.")
    .replaceAll("auth.users", "pg_temp.users");
  const reference = `set search_path=pg_catalog;
create temporary table pg_temp.users(id uuid primary key);
create temporary table pg_temp.workspaces(id uuid primary key);
create temporary table pg_temp.social_connections(id uuid, workspace_id uuid, unique(id, workspace_id));
create temporary table pg_temp.conversations(id uuid, workspace_id uuid, unique(id, workspace_id));
${table}
create function pg_temp.meta_reply_normalize(def text) returns text language sql immutable as $norm$
 select regexp_replace(replace(def,'auth.users','users'),'(public|pg_temp(_[0-9]+)?)\\.','','g')
$norm$;
create function pg_temp.meta_reply_shape(target oid) returns jsonb language sql stable as $shape$
 select jsonb_build_object(
  'columns', (select jsonb_agg(jsonb_build_array(c.attname,format_type(c.atttypid,c.atttypmod),c.attnotnull,c.attidentity,c.attgenerated,
     pg_temp.meta_reply_normalize(pg_get_expr(d.adbin,d.adrelid)),c.attacl is null) order by c.attnum)
   from pg_attribute c left join pg_attrdef d on d.adrelid=c.attrelid and d.adnum=c.attnum where c.attrelid=target and c.attnum>0 and not c.attisdropped),
  'constraints', (select jsonb_agg(jsonb_build_array(conname,contype,convalidated,condeferrable,pg_temp.meta_reply_normalize(pg_get_constraintdef(oid))) order by conname)
   from pg_constraint where conrelid=target),
  'indexes', (select jsonb_agg(jsonb_build_array(i.indisvalid,i.indisready,pg_temp.meta_reply_normalize(pg_get_indexdef(i.indexrelid))) order by k.relname)
   from pg_index i join pg_class k on k.oid=i.indexrelid where i.indrelid=target),
  'security', (select jsonb_build_array(relkind,relrowsecurity,relforcerowsecurity,pg_get_userbyid(relowner),
     (select jsonb_agg(jsonb_build_array(grantee,privilege_type,is_grantable) order by grantee,privilege_type) from aclexplode(coalesce(relacl,acldefault('r',relowner)))))
   from pg_class where oid=target),
  'extras', (select count(*) from pg_policy where polrelid=target)
   + (select count(*) from pg_trigger where tgrelid=target and (not tgisinternal or tgenabled<>'O'))
   + (select count(*) from pg_rewrite where ev_class=target))
$shape$;
`;
  const body = `
do $verify$
declare actual oid := to_regclass('public.meta_reply_send_requests'); expected oid := to_regclass('pg_temp.meta_reply_send_requests');
 part text;
begin
 if actual is null or expected is null then raise exception 'meta_reply_table_missing'; end if;
 foreach part in array array['columns','constraints','indexes','security','extras'] loop
  if pg_temp.meta_reply_shape(actual)->part is distinct from pg_temp.meta_reply_shape(expected)->part
   then raise exception 'meta_reply_%_drift', part; end if;
 end loop;
 if exists(select 1 from pg_constraint a join pg_class e on e.oid=a.confrelid where a.conrelid=actual and a.contype='f'
   and a.confrelid is distinct from to_regclass(case when e.relname='users' then 'auth.users' else 'public.'||e.relname end))
  then raise exception 'meta_reply_foreign_parent_drift'; end if;
end $verify$;
`;
  return { reference, body, verify: `\\set ON_ERROR_STOP on
${reference}
begin read only;
${body}
select 'META_REPLY_SCHEMA_POSTFLIGHT=PASS';
rollback;
` };
}

export function buildMetaReplyApply(sql) {
  const { reference, body } = buildMetaReplyVerification(sql);
  const artifact = sql.replace(/^begin;$/mu, "").replace(/commit;\s*$/u, "");
  return `\\set ON_ERROR_STOP on
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
select pg_advisory_xact_lock(617041729115::bigint);
${PREFLIGHT}
${artifact}
${reference}
${body}
commit;
select 'META_REPLY_SCHEMA_APPLY=COMMITTED';
`;
}

const passed = (result, marker) => !result.error && result.status === 0 && result.stdout.trim().split(/\r?\n/u).includes(marker);

export function runMetaReplySchemaMode(mode, sql, environment, database) {
  checkMetaReplyArtifact(sql);
  assertMetaReplySchemaEnvironment(environment, mode);
  const found = database(`begin read only; ${PREFLIGHT} ${META_REPLY_STATE_SQL} rollback;`);
  const state = !found.error && found.status === 0 && found.stdout.trim().match(/^META_REPLY_SCHEMA_STATE=(absent|present)$/u)?.[1];
  if (!state) fail("preflight_failed");
  if (state === "absent" && mode === "verify") return ["META_REPLY_SCHEMA_STATE=absent", "META_REPLY_SCHEMA_NEXT=apply", "META_REPLY_SCHEMA_APPLY=not_requested"];
  if (state === "absent" && !passed(database(buildMetaReplyApply(sql)), "META_REPLY_SCHEMA_APPLY=COMMITTED")) fail("apply_indeterminate_verify_before_retry");
  if (!passed(database(buildMetaReplyVerification(sql).verify), "META_REPLY_SCHEMA_POSTFLIGHT=PASS")) fail("postflight_failed");
  return [`META_REPLY_SCHEMA_APPLY=${state === "absent" ? "committed" : "not_requested"}`, "META_REPLY_SCHEMA_STATE=verified", "META_REPLY_SCHEMA_POSTFLIGHT=PASS"];
}

function runPsql(input, environment) {
  const names = ["PATH", "LANG", "LC_ALL", "PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGSSLMODE", "PGSSLROOTCERT", "PGPASSFILE"];
  return spawnSync("psql", ["--no-password", "--no-psqlrc", "--quiet", "--tuples-only", "--no-align", "--set=ON_ERROR_STOP=1"], {
    env: { ...Object.fromEntries(names.filter(name => typeof environment[name] === "string").map(name => [name, environment[name]])),
      PGCONNECT_TIMEOUT: "10", PGOPTIONS: "-c statement_timeout=60000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=60000" },
    input, encoding: "utf8", timeout: 120000, maxBuffer: 1024 * 1024, stdio: ["pipe", "pipe", "pipe"],
  });
}

function assertPrivatePassfile(path) {
  if (!path || !isAbsolute(path)) fail("passfile_missing");
  const file = lstatSync(path);
  if (!file.isFile() || file.nlink !== 1 || (file.mode & 0o777) !== 0o600 || file.uid !== process.getuid()) fail("passfile_invalid");
}

export function main(args = process.argv.slice(2), environment = process.env) {
  const arg = args[0] ?? "--check";
  if (args.length > 1 || !["--check", "--verify", "--apply"].includes(arg)) fail("mode_invalid");
  const sql = checkMetaReplyArtifact(readFileSync(new URL("../../supabase/controlled/20261231130000_meta_reply_send_requests.sql", import.meta.url), "utf8"));
  buildMetaReplyVerification(sql);
  if (arg === "--check") { console.log("META_REPLY_SCHEMA_CHECKSUM=verified"); return; }
  const mode = arg.slice(2);
  assertMetaReplySchemaEnvironment(environment, mode);
  const head = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  if (head.status !== 0 || head.stdout.trim() !== environment.GITHUB_SHA) fail("checkout_mismatch");
  assertPrivatePassfile(environment.PGPASSFILE);
  for (const marker of runMetaReplySchemaMode(mode, sql, environment, input => runPsql(input, environment))) console.log(marker);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (error) {
    console.error(error instanceof Error && /^META_REPLY_SCHEMA_ERROR=[a-z0-9_]+$/u.test(error.message) ? error.message : "META_REPLY_SCHEMA_ERROR=unexpected_failure");
    process.exitCode = 1;
  }
}

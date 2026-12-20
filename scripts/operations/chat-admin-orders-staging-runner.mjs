#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { evaluateChatAdminStagingControlEnvironment } from "../../src/lib/chatAdminStagingControlPolicy.mjs";

export const SQL_PATH = "supabase/controlled/20261213000000_chat_admin_orders.sql";
export const SQL_SHA256 = "d2d8cf7466992b93b89773e1b3b94b6e3e83a7b4de703b0aeeea5b6a59090f16";

export const POSTFLIGHT_SQL = String.raw`\set ON_ERROR_STOP on
begin;
set transaction read only;
do $verify$
declare
  marker_count integer;
  orders_valid integer;
  settlements_valid integer;
  deliveries_valid integer;
  split_valid integer;
  policy_valid integer;
  offer_name_guard_count integer;
  delete_acl_count integer;
  cascade_count integer;
begin
  if to_regclass('public.chat_characters') is null or to_regclass('public.workspaces') is null then
    raise exception 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL';
  end if;

  select count(*) into marker_count
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public'
    and c.relname in ('chat_admin_orders','chat_admin_settlements','chat_admin_deliveries');

  if marker_count=0 then
    raise notice 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=ABSENT';
    return;
  end if;
  if marker_count<>3 then
    raise exception 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL';
  end if;

  select count(*) into orders_valid
  from information_schema.columns
  where table_schema='public' and table_name='chat_admin_orders'
    and column_name in ('id','workspace_id','character_id','fan_reference','offer_id','status','price_minor','currency','offer_name','paid_at','created_at','updated_at');

  select count(*) into settlements_valid
  from information_schema.columns
  where table_schema='public' and table_name='chat_admin_settlements'
    and column_name in ('id','workspace_id','currency','gross_minor','model_minor','agency_minor','settled_count','created_at');

  select count(*) into deliveries_valid
  from information_schema.columns
  where table_schema='public' and table_name='chat_admin_deliveries'
    and column_name in ('id','workspace_id','character_id','order_id','media_reference','expires_at','revoked','created_at');

  select count(*) into split_valid
  from pg_constraint
  where conname='chat_admin_settlement_split'
    and convalidated
    and regexp_replace(lower(pg_get_constraintdef(oid,true)), '[[:space:]()]', '', 'g') like '%model_minor=gross_minor*30/100%';

  select count(*) into policy_valid
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public'
    and c.relname in ('chat_admin_orders','chat_admin_settlements','chat_admin_deliveries')
    and c.relrowsecurity;

  select count(*) into delete_acl_count
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  cross join lateral aclexplode(c.relacl) acl
  where n.nspname='public'
    and c.relname in ('chat_admin_orders','chat_admin_settlements','chat_admin_deliveries')
    and acl.privilege_type='DELETE'
    and acl.grantee<>c.relowner;

  select count(*) into cascade_count
  from pg_constraint
  where conrelid in ('public.chat_admin_orders'::regclass,'public.chat_admin_settlements'::regclass,'public.chat_admin_deliveries'::regclass)
    and confdeltype='c';

  if orders_valid<>12 then raise exception 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL:orders_columns'; end if;
  select count(*) into offer_name_guard_count
    from pg_constraint k
   where k.conrelid='public.chat_admin_orders'::regclass
     and k.contype='c' and k.convalidated
     and regexp_replace(lower(pg_get_constraintdef(k.oid)), '[[:space:]()]', '', 'g')
        = 'checkchar_lengthoffer_name<=200';
  if offer_name_guard_count<>1 then
    raise exception 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL:offer_name_limit';
  end if;
  if settlements_valid<>8 then raise exception 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL:settlements_columns'; end if;
  if deliveries_valid<>8 then raise exception 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL:deliveries_columns'; end if;
  if split_valid<>1 then raise exception 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL:settlement_split'; end if;
  if policy_valid<>3 then raise exception 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL:rls'; end if;
  if delete_acl_count<>0 then raise exception 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL:delete_acl'; end if;
  if cascade_count<>0 then raise exception 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL:cascade'; end if;

  raise notice 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=VERIFIED';
end $verify$;
rollback;`;

function fail(code) {
  throw new Error(`CHAT_ADMIN_ORDERS_STAGING_ERROR=${code}`);
}

function run(sql, env, extraArguments = []) {
  return spawnSync(
    "psql",
    [
      "--no-password",
      "--no-psqlrc",
      "--quiet",
      "--set=ON_ERROR_STOP=1",
      ...extraArguments,
    ],
    { env, input: sql, encoding: "utf8" },
  );
}

function state(result) {
  const output = `${result.stderr ?? ""}${result.stdout ?? ""}`;
  if (result.status !== 0) {
    const partialCheck = output.match(/PARTIAL:([a-z_]+)/u)?.[1];
    fail(partialCheck ? `schema_partial_${partialCheck}` : output.includes("PARTIAL") ? "schema_partial" : "verify_failed");
  }
  if (output.includes("VERIFIED")) return "VERIFIED";
  if (output.includes("ABSENT")) return "ABSENT";
  fail("schema_state_unknown");
}

export function stateOrPartial(result) {
  const output = `${result.stderr ?? ""}${result.stdout ?? ""}`;
  if (output.includes("PARTIAL")) return "PARTIAL";
  return state(result);
}

export function parseRowCount(output) {
  const count = String(output ?? "").trim();
  if (!/^\d+$/u.test(count)) fail("row_count_invalid");
  return count;
}

export function validateSqlSource(source, mode) {
  if (createHash("sha256").update(source).digest("hex") !== SQL_SHA256) fail("checksum_mismatch");
  if (mode === "apply" && !/^begin;[\s\S]*commit;\s*$/u.test(source.trim().replace(/^--.*$/gmu, "").trim())) fail("transaction_contract");
}

export function validateApplyStartState(before) {
  if (before !== "ABSENT") fail(before === "VERIFIED" ? "apply_requires_absent_schema" : "schema_partial");
}

export const REPAIR_SQL = "alter table public.chat_admin_orders add column if not exists offer_name text not null default '' check (char_length(offer_name) <= 200);";
export function validateRepairStartState(before, rows) {
  if (before !== "PARTIAL") fail("repair_requires_partial_schema");
  if (rows !== "0") fail("repair_requires_empty_orders");
}

function rowCount(env) {
  const result = run(
    "\\set ON_ERROR_STOP on\nbegin;\nset transaction read only;\nselect count(*) from public.chat_admin_orders;\nrollback;",
    env,
    ["--tuples-only", "--no-align"],
  );
  if (result.status !== 0) fail("row_count_failed");
  return parseRowCount(result.stdout);
}

export const OFFER_NAME_REPAIR_CONFIRMATION = "repair-chat-admin-orders-offer-name";

export function buildOfferNameRepairSql(postflight = POSTFLIGHT_SQL) {
  const body = postflight.match(/(?:^|\n)(do \$verify\$[\s\S]+?end \$verify\$;)(?=\s*rollback;\s*$)/u)?.[1];
  const expectLimit = "if offer_name_guard_count<>1 then";
  const absentTable = "raise notice 'CHAT_ADMIN_ORDERS_SCHEMA_STATE=ABSENT';\n    return;";
  if (!body || body.split(expectLimit).length !== 2 || body.split(absentTable).length !== 2) fail("offer_name_guard_contract_invalid");
  const prerequisite = body.replace(expectLimit, "if offer_name_guard_count<>0 then")
    .replace(absentTable, "raise exception 'CHAT_ADMIN_ORDERS_REPAIR_REQUIRES_EXISTING_TABLES';");
  const strictPostflight = body.replace(absentTable, "raise exception 'CHAT_ADMIN_ORDERS_REPAIR_REQUIRES_EXISTING_TABLES';");
  return [
    "begin;",
    "set local search_path=pg_catalog,public;",
    "set local lock_timeout='2s';",
    "set local statement_timeout='10s';",
    "DO $relation_guard$\nBEGIN\n IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c WHERE c.oid=pg_catalog.to_regclass('public.chat_admin_orders') AND c.relkind='r' AND NOT c.relispartition)\n OR EXISTS (SELECT 1 FROM pg_catalog.pg_inherits i WHERE i.inhrelid=pg_catalog.to_regclass('public.chat_admin_orders') OR i.inhparent=pg_catalog.to_regclass('public.chat_admin_orders')) THEN\n   RAISE EXCEPTION 'CHAT_ADMIN_ORDERS_REPAIR_RELATION_DRIFT';\n END IF;\nEND $relation_guard$;",
    "lock table only public.chat_admin_orders in access exclusive mode;",
    "DO $relation_guard$\nBEGIN\n IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c WHERE c.oid=pg_catalog.to_regclass('public.chat_admin_orders') AND c.relkind='r' AND NOT c.relispartition)\n OR EXISTS (SELECT 1 FROM pg_catalog.pg_inherits i WHERE i.inhrelid=pg_catalog.to_regclass('public.chat_admin_orders') OR i.inhparent=pg_catalog.to_regclass('public.chat_admin_orders')) THEN\n   RAISE EXCEPTION 'CHAT_ADMIN_ORDERS_REPAIR_RELATION_DRIFT';\n END IF;\nEND $relation_guard$;",
    prerequisite,
    "DO $bounded_repair$\nDECLARE\n  target pg_catalog.regclass := pg_catalog.to_regclass('public.chat_admin_orders');\n  offer smallint;\nBEGIN\n  SELECT a.attnum INTO STRICT offer\n    FROM pg_catalog.pg_attribute a\n   WHERE a.attrelid=target AND a.attname='offer_name' AND NOT a.attisdropped\n     AND a.atttypid='pg_catalog.text'::pg_catalog.regtype AND a.attnotnull;\n  IF EXISTS (SELECT 1 FROM pg_catalog.pg_constraint c\n             WHERE c.conrelid=target\n               AND (c.conname='chat_admin_orders_offer_name_check'\n                    OR (c.contype='c' AND offer=ANY(c.conkey)))) THEN\n    RAISE EXCEPTION 'CHAT_ADMIN_ORDERS_REPAIR_UNEXPECTED_CHECK';\n  END IF;\n  IF EXISTS (SELECT 1 FROM ONLY public.chat_admin_orders WHERE pg_catalog.char_length(offer_name)>200) THEN\n    RAISE EXCEPTION 'CHAT_ADMIN_ORDERS_REPAIR_OVERSIZED_VALUES';\n  END IF;\nEND $bounded_repair$;",
    "alter table only public.chat_admin_orders add constraint chat_admin_orders_offer_name_check check (char_length(offer_name)<=200);",
    strictPostflight,
    "commit;",
  ].join("\n");
}

export function execute(mode, env = process.env) {
  const policyMode = mode === "verify" ? "schema" : "migration";
  if (!evaluateChatAdminStagingControlEnvironment(env, { mode: policyMode }).ok) fail("environment_invalid");
  const repairOfferName = mode === "repair-offer-name";
  if (repairOfferName && env.FANMIND_CHAT_ADMIN_ORDERS_LENGTH_REPAIR_CONFIRM !== OFFER_NAME_REPAIR_CONFIRMATION) fail("offer_name_repair_confirmation");
  const source = readFileSync(SQL_PATH, "utf8");
  validateSqlSource(source, mode);

  const directory = mkdtempSync(join(tmpdir(), "fanmind-chat-admin-orders-"));
  try {
    const passfile = join(directory, "pgpass");
    writeFileSync(passfile, readFileSync(env.PGPASSFILE), { mode: 0o600 });
    chmodSync(passfile, 0o600);
    const safeEnv = { ...env, PGPASSFILE: passfile };
    if (repairOfferName) {
      if (state(run(buildOfferNameRepairSql(), safeEnv)) !== "VERIFIED") fail("offer_name_repair_postflight");
      console.log("CHAT_ADMIN_ORDERS_SCHEMA_STATE=VERIFIED");
      return;
    }
    const verification = run(POSTFLIGHT_SQL, safeEnv);
    if (mode === "repair" && /CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL:offer_name_limit\b/u.test(String(verification.stderr ?? "") + String(verification.stdout ?? ""))) fail("separate_offer_name_limit_repair_required");
    const before = mode === "repair" ? stateOrPartial(verification) : state(verification);
    if (mode === "verify") {
      console.log(`CHAT_ADMIN_ORDERS_SCHEMA_STATE=${before}`);
      console.log(`CHAT_ADMIN_ORDERS_ROW_COUNT=${before === "ABSENT" ? "0" : rowCount(safeEnv)}`);
      return;
    }
    if (mode === "repair") {
      validateRepairStartState(before, rowCount(safeEnv));
      if (run(REPAIR_SQL, safeEnv).status !== 0) fail("repair_failed");
      const repaired = state(run(POSTFLIGHT_SQL, safeEnv));
      if (repaired !== "VERIFIED") fail("postflight_failed");
      console.log("CHAT_ADMIN_ORDERS_SCHEMA_STATE=VERIFIED");
      return;
    }
    validateApplyStartState(before);
    if (run(source, safeEnv).status !== 0) fail("apply_failed");
    const after = state(run(POSTFLIGHT_SQL, safeEnv));
    if (after !== "VERIFIED") fail("postflight_failed");
    console.log("CHAT_ADMIN_ORDERS_SCHEMA_STATE=VERIFIED");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  try {
    const arg = process.argv[2];
    if (!["--verify", "--apply", "--repair", "--repair-offer-name"].includes(arg)) fail("argument_invalid");
    execute(arg.slice(2));
  } catch (error) {
    console.error(error.message?.startsWith("CHAT_ADMIN_ORDERS_STAGING_ERROR=")
      ? error.message
      : "CHAT_ADMIN_ORDERS_STAGING_ERROR=unexpected_failure");
    process.exitCode = 1;
  }
}

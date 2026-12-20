import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildOfferNameRepairSql,
  execute,
  parseRowCount,
  POSTFLIGHT_SQL,
  REPAIR_SQL,
  SQL_PATH,
  SQL_SHA256,
  stateOrPartial,
  validateApplyStartState,
  validateRepairStartState,
  validateSqlSource,
} from "../scripts/operations/chat-admin-orders-staging-runner.mjs";

test("orders runner pins the only controlled SQL and exact schema contract", () => {
  assert.equal(SQL_PATH, "supabase/controlled/20261213000000_chat_admin_orders.sql");
  const source = readFileSync(SQL_PATH, "utf8");
  assert.equal(createHash("sha256").update(source).digest("hex"), SQL_SHA256);
  assert.match(POSTFLIGHT_SQL, /set transaction read only/u);
  assert.match(POSTFLIGHT_SQL, /CHAT_ADMIN_ORDERS_SCHEMA_STATE=ABSENT/u);
  assert.match(POSTFLIGHT_SQL, /CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL/u);
  assert.match(POSTFLIGHT_SQL, /CHAT_ADMIN_ORDERS_SCHEMA_STATE=VERIFIED/u);
  assert.match(POSTFLIGHT_SQL, /chat_admin_settlement_split/u);
  assert.match(POSTFLIGHT_SQL, /delete_acl_count/u);
  assert.match(POSTFLIGHT_SQL, /cascade_count/u);
  assert.match(POSTFLIGHT_SQL, /relrowsecurity/u);
  assert.doesNotMatch(POSTFLIGHT_SQL, /\bcommit\s*;/iu);
});

test("orders runner fails closed before database access outside the staging boundary", () => {
  assert.throws(
    () => execute("verify", {}),
    /CHAT_ADMIN_ORDERS_STAGING_ERROR=environment_invalid/u,
  );
  assert.throws(
    () => execute("apply", {}),
    /CHAT_ADMIN_ORDERS_STAGING_ERROR=environment_invalid/u,
  );
});

test("orders workflow is manual, exact-main, staging-only and production-write-free", () => {
  const workflow = readFileSync(
    ".github/workflows/chat-admin-orders-staging-migration.yml",
    "utf8",
  );
  assert.match(workflow, /workflow_dispatch:/u);
  assert.match(workflow, /environment: staging/u);
  assert.match(workflow, /\[\[ "\$GITHUB_REF" == refs\/heads\/main \]\]/u);
  assert.match(workflow, /\[\[ "\$REQUESTED_COMMIT" == "\$GITHUB_SHA" \]\]/u);
  assert.match(workflow, /VERIFY:verify-chat-admin-orders/u);
  assert.match(workflow, /APPLY:apply-chat-admin-orders/u);
  assert.match(workflow, /FANMIND_PRODUCTION_DB_HOST/u);
  assert.match(workflow, /PGSSLMODE: verify-full/u);
  assert.match(workflow, /db:chat-admin-orders:verify/u);
  assert.match(workflow, /db:chat-admin-orders:apply/u);
  assert.doesNotMatch(workflow, /environment: production/u);
  assert.doesNotMatch(workflow, /supabase db push/u);
});

test("orders row count parser accepts the controlled psql shape only", () => {
  assert.equal(parseRowCount("7\n"), "7");
  assert.equal(parseRowCount("  0  \n"), "0");
  assert.throws(
    () => parseRowCount(" count\n-------\n     7\n(1 row)\n"),
    /CHAT_ADMIN_ORDERS_STAGING_ERROR=row_count_invalid/u,
  );
  assert.throws(
    () => parseRowCount("7\n8\n"),
    /CHAT_ADMIN_ORDERS_STAGING_ERROR=row_count_invalid/u,
  );
  const runner = readFileSync(
    "scripts/operations/chat-admin-orders-staging-runner.mjs",
    "utf8",
  );
  assert.match(runner, /\["--tuples-only", "--no-align"\]/u);
});

test("orders APPLY permits only a clean schema and preserves fail-closed states", () => {
  assert.doesNotThrow(() => validateApplyStartState("ABSENT"));
  assert.throws(
    () => validateApplyStartState("VERIFIED"),
    /CHAT_ADMIN_ORDERS_STAGING_ERROR=apply_requires_absent_schema/u,
  );
  assert.throws(
    () => validateApplyStartState("PARTIAL"),
    /CHAT_ADMIN_ORDERS_STAGING_ERROR=schema_partial/u,
  );
  const runner = readFileSync(
    "scripts/operations/chat-admin-orders-staging-runner.mjs",
    "utf8",
  );
  assert.match(runner, /after\s*!==\s*"VERIFIED"/u);
});

test("orders repair only adds the missing snapshot column from empty PARTIAL", () => {
  assert.match(REPAIR_SQL, /add column if not exists offer_name/u);
  assert.doesNotThrow(() => validateRepairStartState("PARTIAL", "0"));
  assert.throws(
    () => validateRepairStartState("ABSENT", "0"),
    /CHAT_ADMIN_ORDERS_STAGING_ERROR=repair_requires_partial_schema/u,
  );
  assert.throws(
    () => validateRepairStartState("PARTIAL", "3"),
    /CHAT_ADMIN_ORDERS_STAGING_ERROR=repair_requires_empty_orders/u,
  );
  const workflow = readFileSync(
    ".github/workflows/chat-admin-orders-staging-migration.yml",
    "utf8",
  );
  assert.match(workflow, /REPAIR:repair-chat-admin-orders/u);
  assert.match(workflow, /db:chat-admin-orders:repair/u);
});

test("orders repair pre-state maps PARTIAL output instead of throwing it away", () => {
  assert.equal(stateOrPartial({ status: 1, stdout: "", stderr: "CHAT_ADMIN_ORDERS_SCHEMA_STATE=PARTIAL" }), "PARTIAL");
  assert.equal(stateOrPartial({ status: 0, stdout: "CHAT_ADMIN_ORDERS_SCHEMA_STATE=VERIFIED", stderr: "" }), "VERIFIED");
  const runner = readFileSync(
    "scripts/operations/chat-admin-orders-staging-runner.mjs",
    "utf8",
  );
  assert.match(runner, /mode === "repair" \? stateOrPartial/u);
});

test("orders postflight names the failing check for diagnosis", () => {
  for (const check of ["orders_columns", "settlements_columns", "deliveries_columns", "offer_name_limit", "settlement_split", "rls", "delete_acl", "cascade"]) {
    assert.ok(POSTFLIGHT_SQL.includes(`PARTIAL:${check}`), `missing postflight check ${check}`);
  }
  const runner = readFileSync(
    "scripts/operations/chat-admin-orders-staging-runner.mjs",
    "utf8",
  );
  assert.match(runner, /schema_partial_\$\{partialCheck\}/u);
});

test("orders runner rejects a changed SQL contract", () => {
  const source = readFileSync(SQL_PATH, "utf8");
  assert.doesNotThrow(() => validateSqlSource(source, "apply"));
  assert.throws(
    () => validateSqlSource(`${source}\n`, "apply"),
    /CHAT_ADMIN_ORDERS_STAGING_ERROR=checksum_mismatch/u,
  );
});

test("orders proof checks the relation-bound validated snapshot name limit", () => {
  assert.match(POSTFLIGHT_SQL, /conrelid='public\.chat_admin_orders'::regclass/u);
  assert.match(POSTFLIGHT_SQL, /contype='c' and k\.convalidated/u);
  assert.match(POSTFLIGHT_SQL, /checkchar_lengthoffer_name<=200/u);
  assert.match(REPAIR_SQL, /check \(char_length\(offer_name\) <= 200\)/u);
  const runner = readFileSync("scripts/operations/chat-admin-orders-staging-runner.mjs", "utf8");
  assert.match(runner, /mode === "repair" && .*PARTIAL:offer_name_limit/u);
  assert.match(runner, /separate_offer_name_limit_repair_required/u);
});

test('one staged ALTER between exact preflight and same-transaction postflight',()=>{
  const text=buildOfferNameRepairSql();
  assert.equal((text.match(/alter table/giu)??[]).length,1);
  assert.match(text,/^begin;\n[\s\S]*lock_timeout='2s'[\s\S]*access exclusive mode;[\s\S]*offer_name_guard_count<>0[\s\S]*CHAT_ADMIN_ORDERS_REPAIR_OVERSIZED_VALUES[\s\S]*alter table[\s\S]*offer_name_guard_count<>1[\s\S]*commit;$/iu);
  assert.doesNotMatch(text,/^\s*(insert|delete|update|truncate|drop|grant)\b/imu);
  assert.doesNotMatch(text,/SCHEMA_STATE=ABSENT/u);
});
test('drift in checked contract stops before any connection',()=>assert.throws(()=>buildOfferNameRepairSql(POSTFLIGHT_SQL.replace('offer_name_guard_count<>1','offer_name_guard_count<>2')),/offer_name_guard_contract_invalid/u));
test('default execution rejects external environment before database access',()=>assert.throws(()=>execute('repair-offer-name',{}),/environment_invalid/u));
test('workflow keeps separate exact confirmation and does not change VERIFY flags',()=>{
  const workflow = readFileSync('.github/workflows/chat-admin-orders-staging-migration.yml','utf8');
  assert.match(workflow,/REPAIR_OFFER_NAME:repair-chat-admin-orders-offer-name/u);
  assert.match(workflow,/mode == 'VERIFY'[\s\S]*?FANMIND_ENABLE_NON_PRODUCTION_WRITES: 'false'/u);
  assert.match(workflow,/mode == 'REPAIR_OFFER_NAME'[\s\S]*?FANMIND_CHAT_ADMIN_ORDERS_LENGTH_REPAIR_CONFIRM:[^\n]+[\s\S]*? --repair-offer-name/u);
});

test('repair rejects partition and inheritance drift and only addresses Orders',()=>{
 const s=buildOfferNameRepairSql();
 assert.match(s,/lock table only public\.chat_admin_orders in access exclusive mode/u);
 assert.equal((s.match(/FROM pg_catalog\.pg_inherits/gu)||[]).length,2);
 assert.equal((s.match(/NOT c\.relispartition/gu)||[]).length,2);
 assert.match(s,/FROM ONLY public\.chat_admin_orders WHERE/u);
 assert.match(s,/alter table only public\.chat_admin_orders add constraint/u);
 assert.ok(s.indexOf('CHAT_ADMIN_ORDERS_REPAIR_RELATION_DRIFT')<s.indexOf('lock table only'));
 assert.ok(s.lastIndexOf('CHAT_ADMIN_ORDERS_REPAIR_RELATION_DRIFT')>s.indexOf('lock table only'));
});

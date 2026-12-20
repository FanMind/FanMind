import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildOfferNameRepairSql, POSTFLIGHT_SQL, execute } from '../scripts/operations/chat-admin-orders-staging-runner.mjs';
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

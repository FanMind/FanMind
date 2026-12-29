import assert from 'node:assert/strict';
import {monthlySqlQueries} from '../scripts/operations/monthly-release-sql-verify.mjs';
// Called only inside existing disposable native-PG17 specialist fixtures.
export async function proveMonthlySqlNative(sql,id){
 for(const [index,check]of monthlySqlQueries(id).entries()){
  const result=(await sql(`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;SET LOCAL search_path=pg_catalog,public;${check.query.trim().replace(/;$/u,'')};ROLLBACK;`)).trim().split('\n').filter(row=>! /^(?:BEGIN|SET|ROLLBACK|MONTHLY_MUTATION_APPLIED|ALTER TABLE|CREATE (?:TYPE|FUNCTION|VIEW|INDEX)|DROP FUNCTION|GRANT|REVOKE)$/u.test(row)).join('\n');
  assert.equal(check.accept(result),true,`${id}[${index}]: exact source-recreated schema must verify (${result.slice(0,80)})`);
 }
}

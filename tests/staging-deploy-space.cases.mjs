import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs';
import {cleanBeforeCopy,createsRecoveryCopy,requireDeploySpace,MINIMUM_FREE_BYTES} from '../scripts/operations/staging-deploy-space.mjs';

const env={GITHUB_REPOSITORY:'FanMind/FanMind',GITHUB_REF:'refs/heads/main',GITHUB_RUN_ID:'12345',AUTOMATIC_STAGING_DEPLOY:'true',STAGING_OPERATOR_SESSION_ENABLED:'false'};
const run=(patch,cleanup)=>{const lines=[];return {state:cleanBeforeCopy({...env,...patch},{home:'/private-home',emit:line=>lines.push(line),cleanup}),text:lines.join('\n')};};

test('cleanup runs only for a main deployment that creates a new copy',()=>{
 assert.ok(createsRecoveryCopy(env));
 assert.ok(createsRecoveryCopy({...env,AUTOMATIC_STAGING_DEPLOY:'false',STAGING_OPERATOR_SESSION_ENABLED:'true'}));
 for(const patch of [{AUTOMATIC_STAGING_DEPLOY:'false'},{GITHUB_REF:'refs/heads/feat/1464-staging-agent-access'},{GITHUB_REPOSITORY:'other/repo'}])assert.equal(run(patch,()=>assert.fail('must not clean')).state,'skipped');
 let call;
 assert.equal(run({},(action,options)=>{call=[action,options.home,options.currentRun,options.expectedPlan];return {failed:0};}).state,'ok');
 assert.deepEqual(call,['apply','/private-home','12345',undefined]);
});

test('a failed cleanup is announced without private details and does not decide the deployment',()=>{
 for(const [cleanup,code] of [[()=>({failed:1}),'delete_failed'],[()=>{throw Error('unsafe_store');},'unsafe_store'],[()=>{throw Error('EACCES /private-home');},'operation_failed']]){
  const result=run({},cleanup);
  assert.equal(result.state,'failed');
  assert.ok(result.text.includes(`::warning title=Staging recovery cleanup failed::code=${code}`));
  assert.doesNotMatch(result.text,/private-home/u);
 }
});

test('the deployment needs 5 GiB and three copy sizes free on every filesystem',()=>{
 const check=(bytes,free,state='ok')=>requireDeploySpace({source:'s',paths:['a','b'],emit:()=>{},measure:()=>({state,bytes}),statfs:path=>({bavail:path==='b'?free:1e12,bsize:1})});
 assert.doesNotThrow(()=>check(1e9,MINIMUM_FREE_BYTES));
 assert.throws(()=>check(1e9,MINIMUM_FREE_BYTES-1),/space_insufficient/u);
 assert.doesNotThrow(()=>check(4e9,12e9));
 assert.throws(()=>check(4e9,12e9-1),/space_insufficient/u);
 assert.throws(()=>check(1e9,1e12,'partial'),/space_unmeasured/u);
 assert.throws(()=>requireDeploySpace({source:'s',paths:['a'],emit:()=>{},measure:()=>({state:'ok',bytes:1}),statfs:()=>{throw Error('denied');}}),/space_unmeasured/u);
});

test('the deployment checks space after deferral and before any Staging change',()=>{
 const workflow=fs.readFileSync('.github/workflows/deploy-staging.yml','utf8');
 const step=workflow.indexOf('scripts/operations/staging-deploy-space.mjs');
 assert.ok(step>workflow.indexOf('AUTOMATIC_STAGING=DEFERRED_'));
 for(const change of ['staging-release-state-recovery.mjs" --recover','mktemp -d "$RUNNER_TEMP/fanmind-staging-build','staging-release-recovery.mjs" prepare','rsync --archive --delete','npm ci','systemctl restart'])assert.ok(step<workflow.indexOf(change),change);
});

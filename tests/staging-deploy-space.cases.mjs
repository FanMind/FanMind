import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {cleanBeforeCopy,createsRecoveryCopy,requireDeploySpace} from '../scripts/operations/staging-deploy-space.mjs';

// Fixed on purpose: a changed limit in the script has to fail here.
const FIVE_GIB=5368709120;
const env={GITHUB_REPOSITORY:'FanMind/FanMind',GITHUB_REF:'refs/heads/main',GITHUB_RUN_ID:'12345',AUTOMATIC_STAGING_DEPLOY:'true',STAGING_OPERATOR_SESSION_ENABLED:'false'};
const run=(patch,cleanup)=>{const lines=[];return {state:cleanBeforeCopy({...env,...patch},{home:'/private-home',emit:line=>lines.push(line),cleanup}),text:lines.join('\n')};};
const disk=(free,used=0)=>({bsize:1,blocks:used+free,bfree:free,bavail:free});
const roomy=disk(9e11,1e11);
const check=(bytes,low,{state='ok',emit=()=>{}}={})=>requireDeploySpace({source:'s',paths:['a','b'],emit,measure:()=>({state,bytes}),statfs:path=>path==='b'?low:roomy});

test('cleanup runs only for a main deployment that creates a new copy',()=>{
 assert.ok(createsRecoveryCopy(env));
 assert.ok(createsRecoveryCopy({...env,AUTOMATIC_STAGING_DEPLOY:'false',STAGING_OPERATOR_SESSION_ENABLED:'true'}));
 for(const patch of [{AUTOMATIC_STAGING_DEPLOY:'false'},{GITHUB_REF:'refs/heads/feat/1464-staging-agent-access'},{GITHUB_REPOSITORY:'other/repo'}])assert.equal(run(patch,()=>assert.fail('must not clean')).state,'skipped');
 let call;
 assert.equal(run({},(action,options)=>{call=[action,options.home,options.currentRun,options.expectedPlan];return {failed:0};}).state,'ok');
 assert.deepEqual(call,['apply','/private-home','12345',undefined]);
});

test('a failed cleanup is announced without private details and leaves the decision to the space check',()=>{
 for(const [cleanup,code] of [[()=>({failed:1}),'delete_failed'],[()=>{throw Error('unsafe_store');},'unsafe_store'],[()=>{throw Error('EACCES /private-home');},'operation_failed']]){
  const result=run({},cleanup);
  assert.equal(result.state,'failed');
  assert.ok(result.text.includes(`::warning title=Staging recovery cleanup failed::code=${code}. The deployment continues if the free space check passes; an earlier reconcile step may already have changed Staging.`));
  assert.doesNotMatch(result.text,/private-home/u);
 }
});

test('the deployment needs 5 GiB and three copy sizes free on every filesystem',()=>{
 assert.throws(()=>check(1e9,disk(FIVE_GIB-1,1e11)),/space_insufficient/u);
 // Enough free for the fixed minimum, but it would fill the disk.
 assert.throws(()=>check(1e9,disk(FIVE_GIB,1e11)),/space_over_limit/u);
 assert.throws(()=>check(4e9,disk(12e9-1,1e11)),/space_insufficient/u);
 assert.throws(()=>check(4e9,disk(12e9,1e11)),/space_over_limit/u);
 assert.doesNotThrow(()=>check(4e9,roomy));
 assert.throws(()=>check(1e9,roomy,{state:'partial'}),/space_unmeasured/u);
 assert.throws(()=>requireDeploySpace({source:'s',paths:['a'],emit:()=>{},measure:()=>({state:'ok',bytes:1}),statfs:()=>{throw Error('denied');}}),/space_unmeasured/u);
});

test('usage including the need must stay below 89 percent',()=>{
 const usable=1e12,at=used=>disk(usable-used,used),limit=890000000000-FIVE_GIB;
 assert.doesNotThrow(()=>check(1e9,at(limit-1)));
 assert.throws(()=>check(1e9,at(limit)),/space_over_limit/u);
 // Blocks reserved for root count neither as used nor as free, as in df.
 assert.doesNotThrow(()=>check(1e9,{bsize:1,blocks:usable+5e10,bfree:usable-limit+1+5e10,bavail:usable-limit+1}));
});

test('the size is measured once more only when a file vanished',()=>{
 const measured=results=>{let calls=0;const action=()=>requireDeploySpace({source:'s',paths:['a'],emit:()=>{},measure:()=>results[Math.min(calls++,results.length-1)],statfs:()=>roomy});return {action,calls:()=>calls};};
 const gone={state:'partial',bytes:1,vanished:true},ok={state:'ok',bytes:1};
 for(const [results,calls,error] of [[[gone,ok],2],[[gone,gone,ok],2,/space_unmeasured/u],[[{state:'partial',bytes:1},ok],1,/space_unmeasured/u],[[ok],1]]){
  const probe=measured(results);
  if(error)assert.throws(probe.action,error);else assert.doesNotThrow(probe.action);
  assert.equal(probe.calls(),calls);
 }
});

// The start part runs as a real process. Only the fixed Staging path and the
// filesystem numbers are replaced from outside.
const PRELOAD=`import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
const plain=path=>String(path).replaceAll('\\\\','/'),source='/var/www/fanmind-staging';
const redirect=path=>plain(path).startsWith(source)?process.env.TEST_SOURCE+plain(path).slice(source.length):path;
for(const name of ['lstatSync','readdirSync']){const real=fs[name];fs[name]=(path,...rest)=>real(redirect(path),...rest);}
const disks=JSON.parse(process.env.TEST_DISKS);
fs.statfsSync=path=>disks[plain(path)===source?'source':plain(path)===plain(process.env.RUNNER_TEMP)?'temp':'home'];
syncBuiltinESMExports();
`;
function start(t,{disks={},patch={}}={}){
 const root=fs.mkdtempSync(join(tmpdir(),'fanmind-deploy-space-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const [home,source,temp]=['home','source','temp'].map(name=>{fs.mkdirSync(join(root,name));return join(root,name);});
 fs.writeFileSync(join(source,'page.js'),'runtime');
 const preload=join(root,'preload.mjs');fs.writeFileSync(preload,PRELOAD);
 const result=spawnSync(process.execPath,['--import',pathToFileURL(preload).href,resolve('scripts/operations/staging-deploy-space.mjs')],{encoding:'utf8',timeout:60000,env:{...process.env,...env,HOME:home,USERPROFILE:home,RUNNER_TEMP:temp,TEST_SOURCE:source,TEST_DISKS:JSON.stringify({home:roomy,source:roomy,temp:roomy,...disks}),...patch}});
 return {status:result.status,out:result.stdout,err:result.stderr};
}

test('started as a process it cleans up, checks the space and exits with success',t=>{
 const result=start(t);
 assert.equal(result.status,0,result.err);
 assert.match(result.out,/^RECOVERY_STORE=absent\nSTAGING_RECOVERY_CLEANUP=ok\nSTAGING_DEPLOY_SPACE free_mb=900000 required_mb=5400\nSTAGING_DEPLOY_SPACE=ok\n$/u);
});

test('started as a process it fails when any one of the three filesystems is too full',t=>{
 for(const name of ['home','source','temp'])for(const [value,code] of [[disk(1000,1e11),'space_insufficient'],[disk(2e10,9e11),'space_over_limit']]){
  const result=start(t,{disks:{[name]:value}});
  assert.equal(result.status,1,`${name} ${code}`);
  assert.ok(result.err.includes(`STAGING_DEPLOY_SPACE_ERROR=${code}`),result.err);
  assert.ok(result.err.includes(`::error title=Staging deployment stopped by the disk space check::code=${code}`));
  assert.doesNotMatch(result.out,/STAGING_DEPLOY_SPACE=ok/u);
 }
 const unmeasured=start(t,{patch:{RUNNER_TEMP:''}});
 assert.equal(unmeasured.status,1);assert.match(unmeasured.err,/STAGING_DEPLOY_SPACE_ERROR=space_unmeasured/u);
});

test('the public space line rounds free space down and the need up',()=>{
 const lines=[];
 requireDeploySpace({source:'s',paths:['a'],emit:line=>lines.push(line),measure:()=>({state:'ok',bytes:2000000001}),statfs:()=>disk(899999999999,1)});
 assert.deepEqual(lines,['STAGING_DEPLOY_SPACE free_mb=899900 required_mb=6100']);
});

const readWorkflow=()=>fs.readFileSync('.github/workflows/deploy-staging.yml','utf8').replace(/\r\n/gu,'\n');

test('the deployment checks space after deferral and before any Staging change',()=>{
 const workflow=readWorkflow();
 // Exact lines: no fallback such as "|| true" may swallow the result.
 const call=`
          low=(env)
          if command -v nice >/dev/null; then low+=(nice -n 19); fi
          if command -v ionice >/dev/null; then low+=(ionice -c 3); fi
          "\${low[@]}" timeout 600 node "$GITHUB_WORKSPACE/scripts/operations/staging-deploy-space.mjs"
`;
 assert.equal(workflow.split(call).length,2);
 assert.equal(workflow.split('staging-deploy-space.mjs').length,2);
 assert.doesNotMatch(workflow,/continue-on-error|set \+e\b/u);
 const step=workflow.indexOf(call);
 assert.ok(step>workflow.indexOf('AUTOMATIC_STAGING=DEFERRED_'));
 for(const change of ['staging-release-state-recovery.mjs" --recover','mktemp -d "$RUNNER_TEMP/fanmind-staging-build','staging-release-recovery.mjs" prepare','rsync --archive --delete','npm ci','systemctl restart'])assert.ok(step<workflow.indexOf(change),change);
});

test('a repeated manual run is refused first and restores nothing; automatic runs stay as before',()=>{
 const workflow=readWorkflow();
 const guard=workflow.indexOf("      - name: Refuse a repeated manual run\n        if: github.event_name != 'workflow_run' && github.run_attempt != 1\n        run: |\n");
 assert.ok(guard>0&&guard<workflow.indexOf('- name: Checkout exact reviewed staging release'));
 assert.match(workflow.slice(guard,workflow.indexOf('- name: Checkout exact reviewed staging release')),/\n {10}exit 1\n/u);
 const condition=/- name: Restore the private snapshot after a failed Staging rollout\n {8}if: (.+)\n/u.exec(workflow)[1];
 const restores=(event_name,run_attempt,staging_operator_session_enabled)=>Function('failure','cancelled','github','inputs',`return Boolean(${condition});`)(()=>true,()=>false,{ref:'refs/heads/main',event_name,run_attempt},{staging_operator_session_enabled});
 assert.equal(restores('workflow_dispatch',1,true),true);
 for(const event of ['workflow_dispatch','issue_comment'])assert.equal(restores(event,2,true),false,event);
 assert.equal(restores('workflow_dispatch',1,false),false);
 for(const attempt of [1,2])assert.equal(restores('workflow_run',attempt,undefined),true);
});

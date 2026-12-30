import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {assertCleanupBoundary,planCleanup,removeCopy,runCleanup} from '../scripts/operations/staging-recovery-cleanup.mjs';
import {reconcileAutomaticStaging} from '../scripts/operations/staging-release-recovery.mjs';

const receipt=(run,status)=>JSON.stringify({version:1,run,source:'b'.repeat(40),previous:'a'.repeat(40),status});
function sandbox(t){
 const root=fs.mkdtempSync(join(tmpdir(),'fanmind-recovery-cleanup-')),home=join(root,'home'),store=join(home,'.fanmind-staging-recovery'),outside=join(root,'outside');
 fs.mkdirSync(home);fs.mkdirSync(store,{mode:0o700});fs.mkdirSync(outside,{mode:0o700});fs.writeFileSync(join(outside,'keep'),'outside');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const add=(run,status='accepted',parent=store)=>{
  const folder=join(parent,run);fs.mkdirSync(folder,{mode:0o700});fs.mkdirSync(join(folder,'runtime'),{mode:0o700});
  fs.writeFileSync(join(folder,'runtime','page.js'),'copy');fs.symlinkSync(outside,join(folder,'runtime','link'));
  if(status!==null)fs.writeFileSync(join(folder,'receipt.json'),status,{mode:0o600});
  if(['ready','accepted','restored'].includes(status))fs.writeFileSync(join(folder,'receipt.json'),receipt(run,status));
  return folder;
 };
 return {root,home,store,outside,add,list:()=>fs.readdirSync(store).sort()};
}
const tree=path=>fs.readdirSync(path,{recursive:true}).sort();

test('plan is read-only and keeps the two newest finished copies by run number',t=>{
 const s=sandbox(t);for(const [run,status] of [['9','accepted'],['100','restored'],['101','accepted'],['1000','accepted']])s.add(run,status);
 const before=tree(s.store);
 const {lines,failed}=runCleanup('plan',{home:s.home});
 assert.equal(failed,0);
 assert.match(lines.join('\n'),/^COPY run=1000 decision=keep reason=newest age_days=0\nCOPY run=101 decision=keep reason=newest age_days=0\nCOPY run=100 decision=would_delete bytes=\d+ age_days=0\nCOPY run=9 decision=would_delete bytes=\d+ age_days=0\nCLEANUP=plan selected=2 selected_bytes=\d+ plan_digest=[a-f0-9]{64}$/u);
 assert.deepEqual(tree(s.store),before);
});

test('apply removes only older finished copies, follows no link and leaves reconcile working',async t=>{
 const s=sandbox(t);
 s.add('1');s.add('2','restored');s.add('3');s.add('4');
 s.add('50','ready');s.add('51',null);s.add('52','{broken');s.add('53',receipt('999','accepted'));
 const temporary=s.add('54');fs.writeFileSync(join(temporary,'receipt.json.0011223344556677'),'saving',{mode:0o600});
 const open=s.add('55');fs.chmodSync(open,0o755);
 s.add('56');
 const external=s.add('77','accepted',s.outside);fs.symlinkSync(external,join(s.store,'77'));
 fs.mkdirSync(join(s.store,'manual-notes'));
 const before=tree(s.outside);
 const {lines,failed}=runCleanup('apply',{home:s.home,currentRun:'56'});
 assert.equal(failed,0);
 assert.deepEqual(s.list(),['3','4','50','51','52','53','54','55','56','77','manual-notes']);
 assert.deepEqual(tree(s.outside),before);
 const text=lines.join('\n');
 for(const [run,reason] of [['77','symlink'],['56','current_run'],['55','unsafe_directory'],['54','unexpected_content'],['53','unknown'],['52','unknown'],['51','unknown'],['50','ready'],['4','newest'],['3','newest']])assert.ok(text.includes(`COPY run=${run} decision=keep reason=${reason}`),run);
 assert.match(text,/CLEANUP=apply selected=2 deleted=2 failed=0 deleted_bytes=\d+$/u);
 assert.doesNotMatch(text,/manual|\//u);
 // The remaining store must still satisfy the existing recovery reader.
 for(const run of ['52','53','55','77'])fs.renameSync(join(s.store,run),join(s.root,`aside-${run}`));
 await assert.rejects(reconcileAutomaticStaging({GITHUB_EVENT_NAME:'workflow_dispatch'},{home:s.home}),/interrupted_release/u);
});

test('a failed removal is reported and an interrupted one is finished by the next apply',t=>{
 const s=sandbox(t);for(const run of ['1','2','3'])s.add(run);
 const first=runCleanup('apply',{home:s.home,remove:(store,run)=>{fs.rmSync(join(store,run,'runtime'),{recursive:true,force:true});throw Error('interrupted');}});
 assert.equal(first.failed,1);assert.match(first.lines.join('\n'),/run=1 decision=delete_failed/u);
 assert.deepEqual(s.list(),['1','2','3']);
 assert.equal(runCleanup('apply',{home:s.home}).failed,0);
 assert.deepEqual(s.list(),['2','3']);
});

test('a linked or shared store is refused and an absent store is no error',t=>{
 const s=sandbox(t);for(const run of ['1','2','3'])s.add(run);
 fs.chmodSync(s.store,0o755);assert.throws(()=>runCleanup('apply',{home:s.home}),/unsafe_store/u);fs.chmodSync(s.store,0o700);
 const other=join(s.root,'other-home');fs.mkdirSync(other);
 assert.deepEqual(runCleanup('apply',{home:other}).lines,['RECOVERY_STORE=absent']);
 fs.symlinkSync(s.store,join(other,'.fanmind-staging-recovery'));
 assert.throws(()=>runCleanup('apply',{home:other}),/unsafe_store/u);
 assert.deepEqual(s.list(),['1','2','3']);
 assert.throws(()=>runCleanup('delete',{home:s.home}),/cleanup_action/u);
 assert.equal(planCleanup({home:s.home}).copies.filter(copy=>copy.remove).length,1);
});

test('copies owned by another user are never removed',{skip:process.getuid()!==0&&'needs root to create a foreign owner'},t=>{
 const s=sandbox(t);for(const run of ['1','2','3','4'])s.add(run);
 fs.chownSync(join(s.store,'1'),65534,65534);fs.chownSync(join(s.store,'2','runtime','page.js'),65534,65534);
 const text=runCleanup('apply',{home:s.home}).lines.join('\n');
 assert.match(text,/run=2 decision=keep reason=foreign_owner/u);assert.match(text,/run=1 decision=keep reason=unsafe_directory/u);
 assert.deepEqual(s.list(),['1','2','3','4']);
});

test('manual cleanup is owner-bound and confirmation-bound; only the deployment space step reuses it',()=>{
 const env={GITHUB_REPOSITORY:'FanMind/FanMind',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTOR_ID:'270165082',GITHUB_RUN_ATTEMPT:'1',GITHUB_RUN_ID:'12345',GITHUB_SHA:'c'.repeat(40),REVIEWED_COMMIT:'c'.repeat(40),CONFIRMATION:'plan-staging-recovery-cleanup'};
 assert.doesNotThrow(()=>assertCleanupBoundary(env,'plan'));
 assert.throws(()=>assertCleanupBoundary(env,'apply'),/cleanup_boundary/u);
 assert.doesNotThrow(()=>assertCleanupBoundary({...env,CONFIRMATION:'apply-staging-recovery-cleanup',PLAN_DIGEST:'d'.repeat(64)},'apply'));
 for(const PLAN_DIGEST of [undefined,'','d'.repeat(63)])assert.throws(()=>assertCleanupBoundary({...env,CONFIRMATION:'apply-staging-recovery-cleanup',PLAN_DIGEST},'apply'),/cleanup_boundary/u);
 for(const key of Object.keys(env))assert.throws(()=>assertCleanupBoundary({...env,[key]:'other'},'plan'),/cleanup_boundary/u);
 const read=path=>fs.readFileSync(path,'utf8').replace(/\r\n/gu,'\n');
 const workflow=read('.github/workflows/staging-recovery-cleanup.yml');
 for(const binding of ['permissions:\n  contents: read\n','default: plan','group: fanmind-staging-deploy','cancel-in-progress: false',"github.actor_id == '270165082'",'github.run_attempt == 1','inputs.reviewed_commit == github.sha',"format('{0}-staging-recovery-cleanup', inputs.action)",'runs-on: [self-hosted, fanmind-staging, exoscale, linux, x64]','persist-credentials: false'])assert.ok(workflow.includes(binding),binding);
 assert.doesNotMatch(workflow,/\bsudo\b|schedule:|push:|pull_request|workflow_run|workflow_call|secrets\./u);
 const callers=[...fs.readdirSync('.github/workflows').filter(name=>name!=='staging-recovery-cleanup.yml').map(name=>`.github/workflows/${name}`),'scripts/operations/staging-release-recovery.mjs','package.json'];
 for(const path of callers)assert.doesNotMatch(read(path),/staging-recovery-cleanup/u,path);
 const users=callers.filter(path=>/staging-deploy-space/u.test(read(path)));
 assert.deepEqual(users,['.github/workflows/deploy-staging.yml']);
 assert.ok(workflow.includes('PLAN_DIGEST: ${{ inputs.plan_digest }}'));
});

test('the newest accepted copy stays when two restored copies are newer',t=>{
 const s=sandbox(t);s.add('1');s.add('2');s.add('3','restored');s.add('4','restored');
 const text=runCleanup('apply',{home:s.home}).lines.join('\n');
 assert.match(text,/run=2 decision=keep reason=newest_accepted/u);
 assert.deepEqual(s.list(),['2','3','4']);
});

test('a copy without runtime never counts as one of the complete copies',t=>{
 const s=sandbox(t);for(const run of ['1','2','3','4'])s.add(run);
 for(const run of ['3','4'])fs.rmSync(join(s.store,run,'runtime'),{recursive:true});
 assert.equal(runCleanup('apply',{home:s.home}).failed,0);
 assert.deepEqual(s.list(),['1','2']);
});

test('a half removed copy is marked, never counts as complete and is finished later',async t=>{
 const s=sandbox(t);for(const run of ['1','2','3','4'])s.add(run);
 // The removal of the newest selected copy stops in the middle.
 const stop=path=>{fs.unlinkSync(join(path,'page.js'));throw Error('interrupted');};
 const first=runCleanup('apply',{home:s.home,remove:(store,run)=>removeCopy(store,run,run==='2'?{rm:stop}:{})});
 assert.equal(first.failed,1);assert.deepEqual(s.list(),['2','3','4']);
 assert.deepEqual(fs.readdirSync(join(s.store,'2')).sort(),['receipt.json','removing']);
 // With the two newer copies gone it still takes no place among the newest.
 for(const run of ['3','4'])fs.rmSync(join(s.store,run),{recursive:true});
 s.add('1');
 assert.deepEqual(planCleanup({home:s.home}).copies.map(copy=>[copy.run,copy.reason]),[['2',null],['1','newest']]);
 assert.equal(runCleanup('apply',{home:s.home}).failed,0);
 assert.deepEqual(s.list(),['1']);
});

test('the public cleanup log only shows sizes in 100 MB steps',t=>{
 const s=sandbox(t);for(const run of ['1','2','3'])s.add(run);
 const plan=runCleanup('plan',{home:s.home}).lines.join('\n'),applied=runCleanup('apply',{home:s.home}).lines.join('\n');
 for(const text of [plan,applied])for(const [,value] of text.matchAll(/bytes(?:_at_least)?=(\d+)/gu))assert.equal(Number(value),100000000);
 assert.match(plan,/selected_bytes=100000000 /u);assert.match(applied,/deleted_bytes=100000000$/u);
});

test('apply is bound to the reviewed plan and reports each removal at once',t=>{
 const s=sandbox(t);for(const run of ['1','2','3','4'])s.add(run);
 const digest=runCleanup('plan',{home:s.home}).lines.at(-1).split('plan_digest=')[1];
 s.add('5');
 assert.throws(()=>runCleanup('apply',{home:s.home,expectedPlan:digest}),/plan_changed/u);
 assert.deepEqual(s.list(),['1','2','3','4','5']);
 const current=runCleanup('plan',{home:s.home}).lines.at(-1).split('plan_digest=')[1];
 const seen=[];
 runCleanup('apply',{home:s.home,expectedPlan:current,emit:line=>seen.push(line),remove:(store,run)=>{
  // Everything decided before this removal is already on the log.
  seen.push(`removing ${run}`);fs.rmSync(join(store,run),{recursive:true});
 }});
 assert.deepEqual(seen.filter(line=>line.startsWith('removing ')||line.includes('decision=deleted')).map(line=>line.replace(/ bytes=.*/u,'')),['removing 3','COPY run=3 decision=deleted','removing 2','COPY run=2 decision=deleted','removing 1','COPY run=1 decision=deleted']);
 assert.throws(()=>runCleanup('apply'),/cleanup_home/u);
});

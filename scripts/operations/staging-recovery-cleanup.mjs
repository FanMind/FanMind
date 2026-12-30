// Cleanup of old private Staging recovery copies. "plan" only reads. A Staging
// deployment uses the same rule before it creates a new copy (see
// staging-deploy-space.mjs). The output goes to a public Actions log.
import {createHash} from 'node:crypto';
import * as fs from 'node:fs';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {RUN,measureTree,receiptStatus,sized,up} from './staging-disk-report.mjs';

export const KEEP_NEWEST=2;
const REMOVABLE=['accepted','restored'];
const fail=code=>{throw Error(code);};
const privateDirectory=stat=>stat.isDirectory()&&stat.uid===process.getuid()&&(stat.mode&0o777)===0o700;

// Every entry must be ours and on the same filesystem. Links are only listed.
function foreignEntry(root,dev){
 const pending=[root];
 while(pending.length){
  const path=pending.pop(),stat=fs.lstatSync(path);
  if(stat.uid!==process.getuid())return 'foreign_owner';
  if(stat.dev!==dev)return 'other_filesystem';
  if(stat.isDirectory())for(const name of fs.readdirSync(path))pending.push(join(path,name));
 }
 return null;
}

// Returns why a copy must stay, or null when it is a finished, intact copy.
export function keepReason(store,run,{currentRun,dev}){
 try{
  const folder=join(store,run),stat=fs.lstatSync(folder);
  if(stat.isSymbolicLink())return 'symlink';
  if(!privateDirectory(stat))return 'unsafe_directory';
  if(stat.dev!==dev)return 'other_filesystem';
  if(run===currentRun)return 'current_run';
  const status=receiptStatus(folder,run);
  if(!REMOVABLE.includes(status))return status;
  // A leftover receipt temp file or anything else means the state is not settled.
  const names=fs.readdirSync(folder);
  if(names.some(name=>!['receipt.json','runtime','removing'].includes(name)))return 'unexpected_content';
  if(names.includes('runtime')&&names.includes('removing'))return 'unexpected_content';
  for(const name of names)if(name!=='receipt.json'&&!fs.lstatSync(join(folder,name)).isDirectory())return 'unexpected_content';
  return foreignEntry(folder,dev);
 }catch{return 'unreadable';}
}

export function openStore(home){
 const store=join(fs.realpathSync(home),'.fanmind-staging-recovery');let stat;
 try{stat=fs.lstatSync(store);}catch(error){if(error.code==='ENOENT')return null;fail('store_unreadable');}
 if(!privateDirectory(stat))fail('unsafe_store');
 return {store,dev:stat.dev};
}

// Binds a manual apply to the plan the owner has seen.
export const planDigest=runs=>createHash('sha256').update([...runs].sort().join('\n')).digest('hex');

// A copy without its runtime cannot restore anything.
const restorable=(store,run)=>{try{return fs.lstatSync(join(store,run,'runtime')).isDirectory();}catch{return false;}};

export function planCleanup({home,currentRun}={}){
 if(!home)fail('cleanup_home');
 const opened=openStore(home);if(!opened)return {store:null,copies:[]};
 const {store,dev}=opened;
 const copies=fs.readdirSync(store).filter(name=>RUN.test(name))
  .sort((a,b)=>BigInt(a)>BigInt(b)?-1:1)
  .map(run=>({run,reason:keepReason(store,run,{currentRun,dev})}));
 // Only complete copies count; a remnant without runtime never takes a place.
 const complete=copies.filter(copy=>copy.reason===null&&restorable(store,copy.run));
 for(const copy of complete.slice(0,KEEP_NEWEST))copy.reason='newest';
 // The newest accepted copy stays even when newer restored ones exist.
 const accepted=complete.find(copy=>receiptStatus(join(store,copy.run),copy.run)==='accepted');
 if(accepted)accepted.reason??='newest_accepted';
 for(const copy of copies)copy.remove=copy.reason===null;
 return {store,dev,copies};
}

// runtime is renamed first. The rename is atomic and needs no space, so a half
// removed copy never counts as complete and can never be restored. The receipt
// goes last and the next apply finishes an interrupted removal. rmSync removes
// links themselves and never follows them.
export function removeCopy(store,run,{rm=fs.rmSync}={}){
 const folder=join(store,run),doomed=join(folder,'removing');
 try{fs.renameSync(join(folder,'runtime'),doomed);}catch(error){if(error.code!=='ENOENT')throw error;}
 rm(doomed,{recursive:true,force:true});
 fs.unlinkSync(join(folder,'receipt.json'));
 fs.rmdirSync(folder);
}

const ageDays=(folder,now)=>{try{return String(Math.max(0,Math.floor((now-fs.lstatSync(folder).mtimeMs)/86400000)));}catch{return 'unavailable';}};

// Every line is emitted at once, so an aborted run still shows what was removed.
export function runCleanup(action,{home,currentRun,expectedPlan,remove=removeCopy,emit=()=>{},now=Date.now()}={}){
 if(!['plan','apply'].includes(action))fail('cleanup_action');
 const {store,dev,copies}=planCleanup({home,currentRun});
 const lines=[],out=line=>{lines.push(line);emit(line);};
 const chosen=copies.filter(copy=>copy.remove).map(copy=>copy.run),digest=planDigest(chosen);
 if(expectedPlan!==undefined&&expectedPlan!==digest)fail('plan_changed');
 if(!store){out('RECOVERY_STORE=absent');return {lines,failed:0};}
 let removed=0,failed=0,bytes=0;
 for(const {run,reason,remove:eligible} of copies){
  const folder=join(store,run),age=ageDays(folder,now);
  if(!eligible){out(`COPY run=${run} decision=keep reason=${reason} age_days=${age}`);continue;}
  const size=measureTree(folder);
  const known=sized(size);
  if(action==='plan'){bytes+=size.bytes??0;out(`COPY run=${run} decision=would_delete ${known} age_days=${age}`);continue;}
  try{
   // Decide again immediately before removing; state may have moved since the plan.
   if(keepReason(store,run,{currentRun,dev})!==null)fail('changed');
   remove(store,run);removed++;bytes+=size.bytes??0;out(`COPY run=${run} decision=deleted ${known} age_days=${age}`);
  }catch{failed++;out(`COPY run=${run} decision=delete_failed`);}
 }
 out(action==='plan'?`CLEANUP=plan selected=${chosen.length} selected_bytes=${up(bytes)} plan_digest=${digest}`:`CLEANUP=apply selected=${chosen.length} deleted=${removed} failed=${failed} deleted_bytes=${up(bytes)}`);
 return {lines,failed};
}

export function assertCleanupBoundary(env,action){
 if(!['plan','apply'].includes(action)||env.GITHUB_REPOSITORY!=='FanMind/FanMind'||env.GITHUB_REF!=='refs/heads/main'||env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_ACTOR_ID!=='270165082'||env.GITHUB_RUN_ATTEMPT!=='1'||!RUN.test(env.GITHUB_RUN_ID??'')||!/^[a-f0-9]{40}$/u.test(env.GITHUB_SHA??'')||env.REVIEWED_COMMIT!==env.GITHUB_SHA||env.CONFIRMATION!==`${action}-staging-recovery-cleanup`||(action==='apply'&&!/^[a-f0-9]{64}$/u.test(env.PLAN_DIGEST??'')))fail('cleanup_boundary');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const action=process.argv[2]??'plan';
  assertCleanupBoundary(process.env,action);
  const {failed}=runCleanup(action,{home:homedir(),currentRun:process.env.GITHUB_RUN_ID,expectedPlan:action==='apply'?process.env.PLAN_DIGEST:undefined,emit:line=>console.log(line)});
  if(failed)process.exitCode=1;
 }catch(error){
  console.error(`STAGING_RECOVERY_CLEANUP_ERROR=${/^[a-z_]+$/u.test(error?.message??'')?error.message:'operation_failed'}`);process.exitCode=1;
 }
}

// Manual cleanup of old private Staging recovery copies. "plan" only reads.
// Nothing calls this automatically; the output goes to a public Actions log.
import * as fs from 'node:fs';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {RUN,measureTree,receiptStatus} from './staging-disk-report.mjs';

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
  if(names.some(name=>name!=='receipt.json'&&name!=='runtime'))return 'unexpected_content';
  if(names.includes('runtime')&&!fs.lstatSync(join(folder,'runtime')).isDirectory())return 'unexpected_content';
  return foreignEntry(folder,dev);
 }catch{return 'unreadable';}
}

export function openStore(home){
 const store=join(fs.realpathSync(home),'.fanmind-staging-recovery');let stat;
 try{stat=fs.lstatSync(store);}catch(error){if(error.code==='ENOENT')return null;fail('store_unreadable');}
 if(!privateDirectory(stat))fail('unsafe_store');
 return {store,dev:stat.dev};
}

export function planCleanup({home=homedir(),currentRun}={}){
 const opened=openStore(home);if(!opened)return {store:null,copies:[]};
 const {store,dev}=opened;
 const copies=fs.readdirSync(store).filter(name=>RUN.test(name))
  .sort((a,b)=>BigInt(a)>BigInt(b)?-1:1)
  .map(run=>({run,reason:keepReason(store,run,{currentRun,dev})}));
 let finished=0;
 for(const copy of copies){
  if(copy.reason===null&&++finished<=KEEP_NEWEST)copy.reason='newest';
  copy.remove=copy.reason===null;
  if(copy.remove)copy.size=measureTree(join(store,copy.run));
 }
 return {store,dev,copies};
}

// The receipt goes last: an interrupted removal stays recognisable and the next
// apply finishes it. rmSync removes links themselves and never follows them.
function removeCopy(store,run){
 const folder=join(store,run);
 fs.rmSync(join(folder,'runtime'),{recursive:true,force:true});
 fs.unlinkSync(join(folder,'receipt.json'));
 fs.rmdirSync(folder);
}

export function runCleanup(action,{home=homedir(),currentRun,remove=removeCopy}={}){
 if(!['plan','apply'].includes(action))fail('cleanup_action');
 const {store,dev,copies}=planCleanup({home,currentRun});
 if(!store)return {lines:['RECOVERY_STORE=absent'],failed:0};
 const lines=[];let selected=0,removed=0,failed=0,bytes=0;
 for(const {run,reason,remove:eligible,size} of copies){
  if(!eligible){lines.push(`COPY run=${run} decision=keep reason=${reason}`);continue;}
  selected++;
  const known=size.bytes===undefined?'unavailable':String(size.bytes);
  if(action==='plan'){bytes+=size.bytes??0;lines.push(`COPY run=${run} decision=would_delete bytes=${known}`);continue;}
  try{
   // Decide again immediately before removing; state may have moved since the plan.
   if(keepReason(store,run,{currentRun,dev})!==null)fail('changed');
   remove(store,run);removed++;bytes+=size.bytes??0;lines.push(`COPY run=${run} decision=deleted bytes=${known}`);
  }catch{failed++;lines.push(`COPY run=${run} decision=delete_failed`);}
 }
 lines.push(action==='plan'?`CLEANUP=plan selected=${selected} selected_bytes=${bytes}`:`CLEANUP=apply selected=${selected} deleted=${removed} failed=${failed} deleted_bytes=${bytes}`);
 return {lines,failed};
}

export function assertCleanupBoundary(env,action){
 if(!['plan','apply'].includes(action)||env.GITHUB_REPOSITORY!=='FanMind/FanMind'||env.GITHUB_REF!=='refs/heads/main'||env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_ACTOR_ID!=='270165082'||env.GITHUB_RUN_ATTEMPT!=='1'||!RUN.test(env.GITHUB_RUN_ID??'')||!/^[a-f0-9]{40}$/u.test(env.GITHUB_SHA??'')||env.REVIEWED_COMMIT!==env.GITHUB_SHA||env.CONFIRMATION!==`${action}-staging-recovery-cleanup`)fail('cleanup_boundary');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const action=process.argv[2]??'plan';
  assertCleanupBoundary(process.env,action);
  const {lines,failed}=runCleanup(action,{currentRun:process.env.GITHUB_RUN_ID});
  for(const line of lines)console.log(line);
  if(failed)process.exitCode=1;
 }catch(error){
  console.error(`STAGING_RECOVERY_CLEANUP_ERROR=${/^[a-z_]+$/u.test(error?.message??'')?error.message:'operation_failed'}`);process.exitCode=1;
 }
}

// Read-only disk usage report for the shared Staging host. The Actions log is
// public: only fixed labels, numbers and run identifiers may be printed.
import * as fs from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openRecoveryFile} from './staging-release-recovery.mjs';

export const RUN=/^[1-9][0-9]{0,19}$/u;
const SHA=/^[a-f0-9]{40}$/u;
const STATUSES=['ready','accepted','restored'];
const owned=stat=>stat.uid===process.getuid();

// "unknown" covers every receipt that is missing, unreadable or not exactly ours.
export function receiptStatus(folder,run){
 try{
  const path=join(folder,'receipt.json'),listed=fs.lstatSync(path);
  if(!listed.isFile()||!owned(listed)||(listed.mode&0o777)!==0o600||listed.size>1024*1024)return 'unknown';
  const {fd}=openRecoveryFile(path,listed);let receipt;
  try{receipt=JSON.parse(fs.readFileSync(fd,'utf8'));}finally{fs.closeSync(fd);}
  if(receipt?.version!==1||receipt.run!==run||!SHA.test(receipt.source??'')||!SHA.test(receipt.previous??'')||!STATUSES.includes(receipt.status))return 'unknown';
  return receipt.status;
 }catch{return 'unknown';}
}

// Allocated bytes like "du -x": links are never followed, mounts never entered.
// Anything that could not be counted turns the result into a lower bound.
export function measureTree(root,{deadline=Date.now()+45000,maxEntries=2000000}={}){
 let top;
 try{top=fs.lstatSync(root);}catch(error){return {state:error.code==='ENOENT'?'absent':'unavailable'};}
 if(!top.isDirectory())return {state:'unavailable'};
 let bytes=top.blocks*512,entries=0,complete=true,vanished=false;const linked=new Set();
 // An entry that disappears while measuring is marked so that a caller may measure again.
 const missed=error=>{complete=false;if(error.code==='ENOENT')vanished=true;};
 const pending=[root];
 while(pending.length){
  const folder=pending.pop();let names;
  try{names=fs.readdirSync(folder);}catch(error){if(folder===root)return {state:'unavailable'};missed(error);continue;}
  for(const name of names){
   if(++entries>maxEntries||(entries%256===1&&Date.now()>deadline))return {state:'partial',bytes};
   const path=join(folder,name);let stat;
   try{stat=fs.lstatSync(path);}catch(error){missed(error);continue;}
   if(stat.dev!==top.dev){complete=false;continue;}
   if(!stat.isDirectory()&&stat.nlink>1){const key=`${stat.dev}:${stat.ino}`;if(linked.has(key))continue;linked.add(key);}
   bytes+=stat.blocks*512;
   if(stat.isDirectory())pending.push(path);
  }
 }
 return {state:complete?'ok':'partial',bytes,...(vanished&&{vanished})};
}
// The log is public: sizes are rounded to 100 MB. A lower bound is rounded down,
// everything measured completely is rounded up so that it never reads as empty.
const STEP=100000000;
export const up=bytes=>Math.ceil(bytes/STEP)*STEP;
const down=bytes=>Math.floor(bytes/STEP)*STEP;
export const sized=result=>result.state==='ok'?`bytes=${up(result.bytes)}`:result.state==='partial'?`bytes_at_least=${down(result.bytes)}`:`bytes=${result.state}`;
// Production backups are only reported in broad classes.
export function sizeClass(result){
 if(result.bytes===undefined)return `size_class=${result.state}`;
 const gb=result.bytes/1e9;
 const name=gb<1?'under_1gb':gb<10?'1_to_10gb':gb<50?'10_to_50gb':'50gb_or_more';
 return `${result.state==='ok'?'size_class':'size_class_at_least'}=${name}`;
}

export function filesystemLine(label,path,statfs=fs.statfsSync){
 try{
  const s=statfs(path),size=Number(s.blocks)*Number(s.bsize),free=Number(s.bavail)*Number(s.bsize);
  const used=Number(s.blocks)-Number(s.bfree),usable=used+Number(s.bavail);
  if(!size||!usable)return `FILESYSTEM=${label} state=unavailable`;
  const inodes=Number(s.files)>0?`inodes=${Number(s.files)} inodes_free=${Number(s.ffree)}`:'inodes=unavailable inodes_free=unavailable';
  return `FILESYSTEM=${label} size_bytes=${up(size)} free_bytes=${down(free)} used_percent=${Math.ceil(used*100/usable)} ${inodes}`;
 }catch{return `FILESYSTEM=${label} state=unavailable`;}
}

export function recoveryLines(store,{now=Date.now(),deadline=Date.now()+180000}={}){
 let names;
 try{
  if(!fs.lstatSync(store).isDirectory())return ['RECOVERY_STORE=unavailable'];
  names=fs.readdirSync(store);
 }catch(error){return [`RECOVERY_STORE=${error.code==='ENOENT'?'absent':'unavailable'}`];}
 const runs=names.filter(name=>RUN.test(name)).sort((a,b)=>BigInt(a)<BigInt(b)?-1:1);
 const lines=[`RECOVERY_STORE=available copies=${runs.length} other_entries=${names.length-runs.length}`];
 for(const run of runs){
  const folder=join(store,run);let stat;
  try{stat=fs.lstatSync(folder);}catch{stat=null;}
  if(!stat?.isDirectory()){lines.push(`COPY run=${run} bytes=unavailable age_days=unavailable status=unknown`);continue;}
  const age=Math.max(0,Math.floor((now-stat.mtimeMs)/86400000));
  lines.push(`COPY run=${run} ${sized(measureTree(folder,{deadline}))} age_days=${age} status=${receiptStatus(folder,run)}`);
 }
 return lines;
}

export function reportTargets(env,home){
 const work=env.GITHUB_WORKSPACE?dirname(dirname(env.GITHUB_WORKSPACE)):'';
 return [
  ['recovery_store',join(home,'.fanmind-staging-recovery')],
  ['runner_work',work],
  ['runner_diag',work&&join(dirname(work),'_diag')],
  ['npm_cache',join(home,'.npm')],
  ['staging_runtime','/var/www/fanmind-staging'],
  ['production_releases','/var/www/fanmind-releases'],
  ['system_logs','/var/log'],
  ['backups_production','/var/backups/fanmind'],
  ['backups_staging','/var/backups/fanmind-staging'],
 ];
}

export function stagingDiskReport({env=process.env,home=homedir(),targets,filesystems,budgetMs=420000,now=Date.now()}={}){
 const end=Date.now()+budgetMs,until=ms=>Math.min(end,Date.now()+ms);
 const lines=(filesystems??[['root','/'],['runner_home',home]]).map(([label,path])=>filesystemLine(label,path));
 lines.push(...recoveryLines(join(home,'.fanmind-staging-recovery'),{now,deadline:until(180000)}));
 for(const [label,path] of targets??reportTargets(env,home)){
  const format=label==='backups_production'?sizeClass:sized;
  lines.push(`FOLDER=${label} ${format(path?measureTree(path,{deadline:until(45000)}):{state:'unavailable'})}`);
 }
 return lines;
}

export function assertReportBoundary(env){
 if(env.GITHUB_REPOSITORY!=='FanMind/FanMind'||env.GITHUB_REF!=='refs/heads/main'||env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_ACTOR_ID!=='270165082'||env.GITHUB_RUN_ATTEMPT!=='1'||!SHA.test(env.GITHUB_SHA??'')||env.REVIEWED_COMMIT!==env.GITHUB_SHA||env.CONFIRMATION!=='report-staging-disk')throw Error('report_boundary');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  assertReportBoundary(process.env);
  for(const line of stagingDiskReport())console.log(line);
  console.log('STAGING_DISK_REPORT=complete');
 }catch(error){
  console.error(`STAGING_DISK_REPORT_ERROR=${/^[a-z_]+$/u.test(error?.message??'')?error.message:'operation_failed'}`);process.exitCode=1;
 }
}

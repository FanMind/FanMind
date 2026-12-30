// Runs inside the Staging deployment before anything on Staging is changed:
// remove old finished recovery copies, then require enough free disk space.
// The output goes to a public Actions log.
import * as fs from 'node:fs';
import {homedir} from 'node:os';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {measureTree,up} from './staging-disk-report.mjs';
import {runCleanup} from './staging-recovery-cleanup.mjs';

export const MINIMUM_FREE_BYTES=5*1024**3;
export const COPY_FACTOR=3;
// The Production audit rejects the shared host disk above this usage.
export const MAXIMUM_USED_PERCENT=89;

// Same condition under which the deployment creates a new recovery copy.
export const createsRecoveryCopy=env=>env.GITHUB_REPOSITORY==='FanMind/FanMind'&&env.GITHUB_REF==='refs/heads/main'&&(env.AUTOMATIC_STAGING_DEPLOY==='true'||env.STAGING_OPERATOR_SESSION_ENABLED==='true');

// A failed cleanup is reported loudly but does not stop the deployment by itself:
// only the free space check after it decides, on purpose.
export function cleanBeforeCopy(env,{home,emit,cleanup=runCleanup}){
 if(!createsRecoveryCopy(env)){emit('STAGING_RECOVERY_CLEANUP=skipped_no_new_copy');return 'skipped';}
 let code=null;
 try{if(cleanup('apply',{home,currentRun:env.GITHUB_RUN_ID,emit}).failed)code='delete_failed';}
 catch(error){code=/^[a-z_]+$/u.test(error?.message??'')?error.message:'operation_failed';}
 if(!code){emit('STAGING_RECOVERY_CLEANUP=ok');return 'ok';}
 emit(`::warning title=Staging recovery cleanup failed::code=${code}. The deployment continues if the free space check passes; an earlier reconcile step may already have changed Staging.`);
 emit(`STAGING_RECOVERY_CLEANUP=failed code=${code}`);
 return 'failed';
}

// Every filesystem that receives the copy or the build needs the full amount.
export function requireDeploySpace({source,paths,emit,measure=measureTree,statfs=fs.statfsSync}){
 const once=()=>measure(source,{deadline:Date.now()+120000});
 let size=once();
 // A file that disappeared while measuring is worth exactly one new attempt.
 if(size.state==='partial'&&size.vanished)size=once();
 if(size.state!=='ok')throw Error('space_unmeasured');
 const required=Math.max(MINIMUM_FREE_BYTES,size.bytes*COPY_FACTOR);
 let free=Infinity,overLimit=false;
 for(const path of paths){
  let value,used;
  try{const s=statfs(path);value=Number(s.bavail)*Number(s.bsize);used=(Number(s.blocks)-Number(s.bfree))*Number(s.bsize);}catch{throw Error('space_unmeasured');}
  if(!Number.isFinite(value)||!Number.isFinite(used))throw Error('space_unmeasured');
  free=Math.min(free,value);
  // Usage as df counts it, including what this deployment needs.
  if((used+required)*100>=(used+value)*MAXIMUM_USED_PERCENT)overLimit=true;
 }
 // The log is public: 100 MB steps, free space down and need up.
 emit(`STAGING_DEPLOY_SPACE free_mb=${Math.floor(free/1e8)*100} required_mb=${up(required)/1e6}`);
 if(free<required)throw Error('space_insufficient');
 if(overLimit)throw Error('space_over_limit');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const emit=line=>console.log(line),source='/var/www/fanmind-staging';
 try{
  if(!process.env.RUNNER_TEMP)throw Error('space_unmeasured');
  cleanBeforeCopy(process.env,{home:homedir(),emit});
  requireDeploySpace({source,paths:[homedir(),source,process.env.RUNNER_TEMP],emit});
  console.log('STAGING_DEPLOY_SPACE=ok');
 }catch(error){
  const code=['space_unmeasured','space_insufficient','space_over_limit'].includes(error?.message)?error.message:'operation_failed';
  console.error(`::error title=Staging deployment stopped by the disk space check::code=${code}`);
  console.error(`STAGING_DEPLOY_SPACE_ERROR=${code}`);process.exitCode=1;
 }
}

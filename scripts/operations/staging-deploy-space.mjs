// Runs inside the Staging deployment before anything on Staging is changed:
// remove old finished recovery copies, then require enough free disk space.
// The output goes to a public Actions log.
import * as fs from 'node:fs';
import {homedir} from 'node:os';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {measureTree} from './staging-disk-report.mjs';
import {runCleanup} from './staging-recovery-cleanup.mjs';

export const MINIMUM_FREE_BYTES=5*1024**3;
export const COPY_FACTOR=3;

// Same condition under which the deployment creates a new recovery copy.
export const createsRecoveryCopy=env=>env.GITHUB_REPOSITORY==='FanMind/FanMind'&&env.GITHUB_REF==='refs/heads/main'&&(env.AUTOMATIC_STAGING_DEPLOY==='true'||env.STAGING_OPERATOR_SESSION_ENABLED==='true');

// A failed cleanup is reported loudly; the space check decides what happens next.
export function cleanBeforeCopy(env,{home,emit,cleanup=runCleanup}){
 if(!createsRecoveryCopy(env)){emit('STAGING_RECOVERY_CLEANUP=skipped_no_new_copy');return 'skipped';}
 let code=null;
 try{if(cleanup('apply',{home,currentRun:env.GITHUB_RUN_ID,emit}).failed)code='delete_failed';}
 catch(error){code=/^[a-z_]+$/u.test(error?.message??'')?error.message:'operation_failed';}
 if(!code){emit('STAGING_RECOVERY_CLEANUP=ok');return 'ok';}
 emit(`::warning title=Staging recovery cleanup failed::code=${code}`);
 emit(`STAGING_RECOVERY_CLEANUP=failed code=${code}`);
 return 'failed';
}

// Every filesystem that receives the copy or the build needs the full amount.
export function requireDeploySpace({source,paths,emit,measure=measureTree,statfs=fs.statfsSync}){
 const size=measure(source,{deadline:Date.now()+120000});
 if(size.state!=='ok')throw Error('space_unmeasured');
 const required=Math.max(MINIMUM_FREE_BYTES,size.bytes*COPY_FACTOR);
 let free=Infinity;
 for(const path of paths){
  let value;
  try{const s=statfs(path);value=Number(s.bavail)*Number(s.bsize);}catch{throw Error('space_unmeasured');}
  if(!Number.isFinite(value))throw Error('space_unmeasured');
  free=Math.min(free,value);
 }
 const mb=bytes=>Math.floor(bytes/1e6);
 emit(`STAGING_DEPLOY_SPACE free_mb=${mb(free)} required_mb=${mb(required)}`);
 if(free<required)throw Error('space_insufficient');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const emit=line=>console.log(line),source='/var/www/fanmind-staging';
 try{
  if(!process.env.RUNNER_TEMP)throw Error('space_unmeasured');
  cleanBeforeCopy(process.env,{home:homedir(),emit});
  requireDeploySpace({source,paths:[homedir(),source,process.env.RUNNER_TEMP],emit});
  console.log('STAGING_DEPLOY_SPACE=ok');
 }catch(error){
  const code=['space_unmeasured','space_insufficient'].includes(error?.message)?error.message:'operation_failed';
  console.error(`::error title=Staging deployment stopped before any change::code=${code}`);
  console.error(`STAGING_DEPLOY_SPACE_ERROR=${code}`);process.exitCode=1;
 }
}

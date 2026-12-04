import {closeSync,constants,fchmodSync,fstatSync,fsyncSync,lstatSync,openSync,readFileSync,rmSync,realpathSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {privatePassfileSnapshot} from './website-chat-retention-staging-runner.mjs';
import {capacityInstallSourceReady} from './ai-capacity-install-source.mjs';
import {syntheticAcceptanceSql} from './ai-capacity-synthetic-acceptance.mjs';
import {sourcePackage,hash,catalogueSql,markerSql,installSql,baselinePredicate,observationSql,REFERENCE,CONTROL} from './ai-capacity-install-contract.mjs';
const fail=()=>{throw Error('capacity_install_blocked');};
const stagingProject='vshyhvgcmrlagvfnvomc';
const authorizedBackupRelease='c3746dc9554e428e2229319258b1858266d6b982';
const digest=/^[a-f0-9]{64}$/u;
const commit=/^[a-f0-9]{40}$/u;
const dayMs=86_400_000;
const backupWorkflow='staging-private-database-backup.yml';
const restoreWorkflow='restore-drill-database.yml';
const backupReceiptPath='/var/backups/fanmind-staging/owner-20261201-c3746dc/backup-receipt.json';
const restoreJob='Restore verified full backup to the empty disposable database';
const requiredRestoreSteps=[
 'Verify isolated resources without writes',
 'Verify isolated PostgreSQL 17 target read-only',
 'Decrypt privately and restore the exact database dump',
 'Upload private database restore receipts',
 'Remove plaintext dump and private receipts from the runner',
];
const runId=value=>typeof value==='string'&&/^[1-9][0-9]{0,15}$/u.test(value)&&Number.isSafeInteger(Number(value));
const fresh=(value,now,maxAge)=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&Date.parse(value)<=now&&Date.parse(value)>=now-maxAge;

function readPrivateReceipt(path) {
 if(!path||realpathSync(path)!==path)fail();
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const before=fstatSync(fd,{bigint:true});
  if(!before.isFile()||before.nlink!==1n||before.uid!==BigInt(process.getuid())||(before.mode&0o777n)!==0o600n||before.size<1n||before.size>16384n)fail();
  const raw=readFileSync(fd);
  const after=fstatSync(fd,{bigint:true});
  if(BigInt(raw.length)!==before.size||after.nlink!==1n||after.size!==before.size||after.mtimeNs!==before.mtimeNs||after.ctimeNs!==before.ctimeNs)fail();
  return raw;
 }finally{closeSync(fd);}
}

function successfulRun(run,id,path) {
 return runId(id)&&run?.id===Number(id)&&run.repository?.full_name==='FanMind/FanMind'&&run.path===path&&
  run.status==='completed'&&run.conclusion==='success'&&Number.isFinite(Date.parse(run.updated_at));
}

export function restoreRunMatchesReceipt(restore,receipt) {
 return successfulRun(restore,receipt.restore_run_id,'.github/workflows/restore-drill-database.yml')&&
  Date.parse(restore.updated_at)>=Date.parse(receipt.restore_verified_at)-60_000;
}

export function buildCapacityBackupReceipt(raw,{backupId,restoreId,restoreVerifiedAt,now=Date.now()}) {
 if(!raw||Object.keys(raw).sort().join(',')!=='controller_commit,database_sha256,github_run_id,project,release_commit,roles_sha256,verified_at,version'||
  raw.version!==1||raw.project!==stagingProject||raw.release_commit!==authorizedBackupRelease||!runId(backupId)||raw.github_run_id!==backupId||
  !commit.test(raw.controller_commit??'')||!digest.test(raw.database_sha256??'')||!digest.test(raw.roles_sha256??'')||!fresh(raw.verified_at,now,dayMs)||
  !runId(restoreId)||!fresh(restoreVerifiedAt,now,30*dayMs))fail();
 return {version:1,project:stagingProject,database_sha256:raw.database_sha256,roles_sha256:raw.roles_sha256,
  verified_at:raw.verified_at,restore_run_id:restoreId,restore_verified_at:new Date(Date.parse(restoreVerifiedAt)).toISOString()};
}

export function assertCapacityBackupRunEvidence(raw,receipt,{backupId,backup,backupJobs,restore}) {
 const job=backupJobs?.jobs?.[0];
 if(!successfulRun(backup,backupId,'.github/workflows/staging-private-database-backup.yml')||backup.head_sha!==raw.controller_commit||
  backup.event!=='workflow_dispatch'||backup.head_branch!=='main'||backup.run_attempt!==1||backup.actor?.id!==270165082||
  backupJobs?.total_count!==1||!Array.isArray(backupJobs.jobs)||backupJobs.jobs.length!==1||job?.name!=='backup'||job.head_sha!==raw.controller_commit||
  job.run_id!==Number(backupId)||job.status!=='completed'||job.conclusion!=='success'||
  !Array.isArray(job.steps)||!job.steps.some(step=>step?.name==='Save and verify the private Staging database and role archives'&&step.conclusion==='success')||
  !Number.isFinite(Date.parse(backup.run_started_at))||Date.parse(raw.verified_at)<Date.parse(backup.run_started_at)||
  Date.parse(raw.verified_at)>Date.parse(backup.updated_at)||
  !restoreRunMatchesReceipt(restore,receipt)||restore.event!=='workflow_dispatch'||restore.head_branch!=='main'||
  Date.parse(restore.updated_at)!==Date.parse(receipt.restore_verified_at)||Date.parse(receipt.restore_verified_at)>=Date.parse(backup.run_started_at))fail();
}

export function capacityGitHubApi(token) {
 if(!token)fail();
 return async path=>{
  const response=await fetch('https://api.github.com/repos/FanMind/FanMind/'+path,{
   headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},
   redirect:'error',signal:AbortSignal.timeout(10000),
  });
  if(!response.ok)fail();
  return response.json();
 };
}

function successfulStep(job,name) {
 const steps=job?.steps?.filter(step=>step.name===name)??[];
 return steps.length===1&&steps[0].conclusion==='success';
}

function runJob(inventory,run,name) {
 if(!Array.isArray(inventory.jobs)||inventory.total_count!==inventory.jobs.length)fail();
 const matches=inventory.jobs.filter(job=>job.name===name);
 const job=matches[0];
 if(matches.length!==1||!Number.isSafeInteger(job.id)||job.id<1||job.run_id!==run.id||
  job.run_attempt!==run.run_attempt||job.head_sha!==run.head_sha||job.status!=='completed'||job.conclusion!=='success')fail();
 return job;
}

async function currentSuccessfulRun(get,workflow,selectedId) {
 const inventory=await get(`actions/workflows/${workflow}/runs?branch=main&event=workflow_dispatch&status=success&per_page=100`);
 const matches=inventory.workflow_runs?.filter(run=>String(run.id)===selectedId)??[];
 if(matches.length!==1||!Number.isSafeInteger(matches[0].id)||matches[0].id<1)fail();
 return get(`actions/runs/${matches[0].id}`);
}

async function qualifyRestore(get,run,id,now) {
 if(!successfulRun(run,id,`.github/workflows/${restoreWorkflow}`)||
  run.event!=='workflow_dispatch'||run.head_branch!=='main'||!commit.test(run.head_sha??'')||
  !Number.isSafeInteger(run.run_attempt)||run.run_attempt<1||!fresh(run.updated_at,now,30*dayMs))fail();
 const jobs=await get(`actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`);
 const job=runJob(jobs,run,restoreJob);
 const dispatch=runJob(jobs,run,'Reject an invalid database-restore dispatch');
 const host=runJob(jobs,run,'Verify the isolated restore host before loading the environment');
 if(!successfulStep(dispatch,'Validate main, reviewed commits, and the exact confirmation')||
  !successfulStep(host,'Verify the preinstalled isolated restore host gate without Restore secrets')||
  !requiredRestoreSteps.every(step=>successfulStep(job,step)))fail();
 return run;
}

export async function checkRestoreBeforeBackup(e,get=capacityGitHubApi(e.GITHUB_TOKEN),now=Date.now()) {
 const id=e.REVIEWED_RESTORE_RUN_ID;
 const backupId=e.GITHUB_RUN_ID;
 if(!runId(id)||!runId(backupId))fail();
 const [restore,backup]=await Promise.all([get(`actions/runs/${id}`),get(`actions/runs/${backupId}`)]);
 if(backup.id!==Number(backupId)||backup.repository?.full_name!=='FanMind/FanMind'||
  backup.path!==`.github/workflows/${backupWorkflow}`||backup.event!=='workflow_dispatch'||
  backup.head_branch!=='main'||backup.head_sha!==e.GITHUB_SHA||backup.actor?.id!==270165082||
  backup.run_attempt!==1||backup.status!=='in_progress'||!fresh(backup.run_started_at,now,dayMs)||
  Date.parse(restore.updated_at)>=Date.parse(backup.run_started_at))fail();
 const run=await qualifyRestore(get,restore,id,now);
 return run.run_attempt;
}

export function assertCapacityArchives(receipt,directory=dirname(backupReceiptPath)) {
 if(realpathSync(directory)!==directory)fail();
 const root=lstatSync(directory);
 if(!root.isDirectory()||root.uid!==process.getuid()||(root.mode&0o777)!==0o700)fail();
 for(const [name,sha] of [['database.dump.age',receipt.database_sha256],['roles.sql.age',receipt.roles_sha256]]){
  const archive=lstatSync(join(directory,name));
  if(!archive.isFile()||archive.nlink!==1||archive.uid!==process.getuid()||(archive.mode&0o777)!==0o600||archive.size<1)fail();
  if(readPrivateReceipt(join(directory,name+'.sha256')).toString('utf8')!==`${sha}  ${name}\n`)fail();
 }
}

export async function capacityBackupForWrite(get,{now=Date.now(),read=()=>readPrivateReceipt(backupReceiptPath),checkArchives=assertCapacityArchives}={}) {
 let phase='LOCAL_RECEIPT';
 try{
  const bytes=read();
  const {restore_run_id:restoreId,restore_attempt:restoreAttempt,nonce,...raw}=JSON.parse(bytes);
  const backupId=raw.github_run_id;
  if(!runId(backupId)||!runId(restoreId)||!digest.test(nonce??'')||
   !Number.isSafeInteger(restoreAttempt)||restoreAttempt<1)fail();
  phase='RUN_PROVENANCE';
  const [backup,restore]=await Promise.all([
   currentSuccessfulRun(get,backupWorkflow,backupId),
   currentSuccessfulRun(get,restoreWorkflow,restoreId),
  ]);
  const receipt=buildCapacityBackupReceipt(raw,{backupId,restoreId,restoreVerifiedAt:restore.updated_at,now});
  if(restore.run_attempt!==restoreAttempt||backup.run_attempt!==1)fail();
  const [backupJobs]=await Promise.all([
   get(`actions/runs/${backup.id}/attempts/1/jobs?per_page=100`),
   qualifyRestore(get,restore,restoreId,now),
  ]);
  assertCapacityBackupRunEvidence(raw,receipt,{backupId,backup,backupJobs,restore});
  const job=runJob(backupJobs,backup,'backup');
  phase='RECEIPT_SEAL';
  const annotations=await get(`check-runs/${job.id}/annotations?per_page=100`);
  const seals=annotations.filter(entry=>entry.title==='FanMind private backup commitment');
  if(seals.length!==1||seals[0].path!=='scripts/operations/staging-private-database-backup.sh'||
   seals[0].annotation_level!=='notice'||seals[0].message!==hash(bytes))fail();
  const assertCurrent=(at=Date.now())=>{
   try{
    if(!fresh(receipt.verified_at,at,dayMs)||!fresh(receipt.restore_verified_at,at,30*dayMs)||!read().equals(bytes))fail();
    checkArchives(receipt);
   }catch{throw Error('CAPACITY_EVIDENCE=BLOCKED_CHANGED_OR_EXPIRED');}
  };
  assertCurrent(now);
  return {receipt,assertCurrent};
 }catch{throw Error(`CAPACITY_EVIDENCE=BLOCKED_${phase}`);}
}

export function reportCapacityEvidenceFailure(error) {
 if(/^CAPACITY_EVIDENCE=BLOCKED_(LOCAL_RECEIPT|RUN_PROVENANCE|RECEIPT_SEAL|CHANGED_OR_EXPIRED)$/u.test(error?.message??'')){
  console.error(error.message);
 }
}

async function prepareBackupReceipt(args,e) {
 const [input,output,backupId,restoreId,restoreVerifiedAt]=args;
 if(args.length!==5||output!==resolve(output??''))fail();
 const raw=JSON.parse(readPrivateReceipt(input));
 const receipt=buildCapacityBackupReceipt(raw,{backupId,restoreId,restoreVerifiedAt});
 const get=async path=>{
  const headers={Accept:'application/vnd.github+json'};
  if(e.GITHUB_TOKEN)headers.Authorization=`Bearer ${e.GITHUB_TOKEN}`;
  const response=await fetch(`https://api.github.com/repos/FanMind/FanMind/actions/runs/${path}`,{
   headers,redirect:'error',signal:AbortSignal.timeout(10000),
  });
  if(!response.ok)fail();
  return response.json();
 };
 const [backup,backupJobs,restore]=await Promise.all([get(backupId),get(`${backupId}/attempts/1/jobs`),get(restoreId)]);
 assertCapacityBackupRunEvidence(raw,receipt,{backupId,backup,backupJobs,restore});
 const contents=JSON.stringify(receipt)+'\n';
 const file=openSync(output,'wx',0o600);
 try{
  fchmodSync(file,0o600);
  writeFileSync(file,contents);
  fsyncSync(file);
 }finally{closeSync(file);}
 console.log(`CAPACITY_BACKUP_RECEIPT_SHA256=${hash(contents)}`);
}
export function installationRequest(e){
 if(e.GITHUB_REPOSITORY!=='FanMind/FanMind'||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||e.GITHUB_ACTOR_ID!=='270165082'||e.GITHUB_REF!=='refs/heads/main'||! /^[a-f0-9]{40}$/u.test(e.GITHUB_SHA??'')||e.REVIEWED_COMMIT!==e.GITHUB_SHA||! /^[a-f0-9]{40}$/u.test(e.EXPECTED_LIVE??'')||!['verify','apply','acceptance'].includes(e.CAPACITY_ACTION)||e.CONFIRMATION!==`capacity-staging-${e.CAPACITY_ACTION}`)fail();
 if(e.FANMIND_RUNTIME_ENVIRONMENT!=='staging'||e.FANMIND_TARGET_API_ORIGIN!=='https://staging.fanmind.ch'||e.NEXT_PUBLIC_SUPABASE_URL!=='https://vshyhvgcmrlagvfnvomc.supabase.co'||e.FANMIND_TARGET_SUPABASE_PROJECT_REF!=='vshyhvgcmrlagvfnvomc'||e.FANMIND_PRODUCTION_SUPABASE_PROJECT_REF!=='drqkpdvtbbrrdwmtrodz')fail();
 if(!e.PGHOST||e.PGHOST!==e.FANMIND_TARGET_DB_HOST||!/^aws-[a-z0-9-]+\.pooler\.supabase\.com$/u.test(e.PGHOST)||e.PGPORT!=='5432'||e.PGDATABASE!=='postgres'||e.PGUSER!=='postgres.vshyhvgcmrlagvfnvomc'||e.PGSSLMODE!=='verify-full'||realpathSync(e.PGSSLROOTCERT??'')!==resolve('config/certificates/supabase-root-2021-ca.crt'))fail();
 if(!/^[a-f0-9]{64}$/u.test(e.REVIEWED_MARKER_SHA256??'')||e.PACKAGE_SHA256!==hash(readFileSync(CONTROL)))fail();
 if(e.CAPACITY_ACTION!=='verify'&&(e.GITHUB_RUN_ATTEMPT!=='1'||e.FANMIND_ENABLE_NON_PRODUCTION_WRITES!=='true'||e.FANMIND_NON_PRODUCTION_WRITE_ACK!=='I_UNDERSTAND_NON_PRODUCTION_ONLY'))fail();
 if(e.CAPACITY_ACTION==='verify'&&(e.FANMIND_ENABLE_NON_PRODUCTION_WRITES!=='false'||e.FANMIND_NON_PRODUCTION_WRITE_ACK!==''))fail();
}
export function backupReceipt(e,now=Date.now()){
 const raw=readPrivateReceipt(e.CAPACITY_BACKUP_RECEIPT);if(hash(raw)!==e.BACKUP_RECEIPT_SHA256)fail();const r=JSON.parse(raw);
 if(Object.keys(r).sort().join(',')!=='database_sha256,project,restore_run_id,restore_verified_at,roles_sha256,verified_at,version'||r.version!==1||r.project!==stagingProject||!digest.test(r.database_sha256)||!digest.test(r.roles_sha256)||!runId(r.restore_run_id)||!fresh(r.verified_at,now,dayMs)||!fresh(r.restore_verified_at,now,30*dayMs))fail();
 return r;
}
export async function runInstallation(e=process.env){
 sourcePackage();installationRequest(e);
 const git=(args)=>{const r=spawnSync('git',args,{cwd:process.cwd(),env:{PATH:'/usr/bin:/bin',LANG:'C',LC_ALL:'C',HOME:process.env.HOME,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'},encoding:'utf8',timeout:15000,stdio:['ignore','pipe','pipe']});if(r.status!==0)fail();return r.stdout.trim();};
 if(git(['rev-parse','HEAD'])!==e.GITHUB_SHA||git(['status','--porcelain','--untracked-files=normal']))fail();
 if(git(['ls-remote','origin','refs/heads/main']).split(/\s/u)[0]!==e.GITHUB_SHA)fail();
 const live=async()=>{const r=await fetch('https://staging.fanmind.ch/api/version',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)fail();const v=await r.json();if(v.application!=='fanmind'||v.runtimeEnvironment!=='staging'||v.releaseCommit!==e.EXPECTED_LIVE)fail();};
 await live();
 let backup;
 if(e.CAPACITY_ACTION!=='verify'){
  if(!/^[1-9][0-9]*$/u.test(e.INSTALL_SOURCE_PR??''))fail();
  const api=capacityGitHubApi(e.GITHUB_TOKEN);
  const [branch,run,pr,checks,evidence]=await Promise.all([api('branches/main'),api('actions/runs/'+e.GITHUB_RUN_ID),api('pulls/'+e.INSTALL_SOURCE_PR),api('commits/'+e.GITHUB_SHA+'/check-runs?per_page=100'),capacityBackupForWrite(api)]);
  const prChecks=await api('commits/'+pr.head.sha+'/check-runs?per_page=100');
  if(run.run_attempt!==1||!capacityInstallSourceReady(e,branch,run,pr,checks,prChecks))fail();
  backup=evidence;
 }
 const reference=JSON.parse(readFileSync(REFERENCE,'utf8'));if(hash(JSON.stringify(reference.catalogue))!==reference.catalogue_sha256)fail();
 const snapshot=privatePassfileSnapshot(e);
 // Reuse the reviewed snapshot mechanism, additionally bind the exact sole pgpass target.
 try{
  const pass=readFileSync(snapshot.snapshotPath,'utf8');const prefix=`${e.PGHOST}:5432:postgres:postgres.vshyhvgcmrlagvfnvomc:`;
  if(!pass.startsWith(prefix)||pass.trimEnd().includes('\n')||!pass.slice(prefix.length).trim())fail();
  const query=(s,write=false)=>{const r=spawnSync('psql',['--no-password','--no-psqlrc','-Atq','-v','ON_ERROR_STOP=1','-v','VERBOSITY=sqlstate'],{input:s,encoding:'utf8',timeout:90000,maxBuffer:1024*1024,env:{PATH:'/usr/bin:/bin',LANG:'C',LC_ALL:'C',PGHOST:e.PGHOST,PGPORT:'5432',PGDATABASE:'postgres',PGUSER:e.PGUSER,PGSSLMODE:'verify-full',PGSSLROOTCERT:resolve('config/certificates/supabase-root-2021-ca.crt'),PGPASSFILE:snapshot.snapshotPath,PGCONNECT_TIMEOUT:'10',PGOPTIONS:`-c default_transaction_read_only=${write?'off':'on'}`}});if(r.error||r.status!==0)fail();return r.stdout.trim();};
  const read=s=>query(`BEGIN READ ONLY;SET LOCAL statement_timeout='10s';SET LOCAL row_security=off;SET LOCAL search_path=pg_catalog,public;${s};ROLLBACK;`);
  if(read(markerSql())!==e.REVIEWED_MARKER_SHA256)fail();
  const actual=JSON.parse(read(catalogueSql()));
  const exact=JSON.stringify(actual)===JSON.stringify(reference.catalogue); // JSONB key order is compared structurally below.
  const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
  if(exact||canonical(actual)===canonical(reference.catalogue)){
   if(e.CAPACITY_ACTION==='acceptance'){
    const before=read(`SELECT jsonb_build_object('policy',to_jsonb(p),'grants',(SELECT count(*) FROM public.ai_capacity_grants),'reservations',(SELECT count(*) FROM public.ai_capacity_reservations),'allocations',(SELECT count(*) FROM public.ai_capacity_reservation_allocations),'ledger',(SELECT count(*) FROM public.ai_capacity_ledger_events),'entitlements',(SELECT count(*) FROM public.ai_capacity_workspace_entitlements)) FROM public.ai_capacity_admin_policy p`);
    const fx=JSON.parse(e.CAPACITY_FX_SNAPSHOT??'null');
    if(fx?.source!=='https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'||!/^ecb-usd-eur-/u.test(fx.version??''))fail();
    await live();if(git(['ls-remote','origin','refs/heads/main']).split(/\s/u)[0]!==e.GITHUB_SHA)fail();
    backup.assertCurrent();query(syntheticAcceptanceSql({workspaceA:e.CAPACITY_WORKSPACE_A,workspaceB:e.CAPACITY_WORKSPACE_B,runId:e.GITHUB_RUN_ID,fx}),true);
    const after=read(`SELECT jsonb_build_object('policy',to_jsonb(p),'grants',(SELECT count(*) FROM public.ai_capacity_grants),'reservations',(SELECT count(*) FROM public.ai_capacity_reservations),'allocations',(SELECT count(*) FROM public.ai_capacity_reservation_allocations),'ledger',(SELECT count(*) FROM public.ai_capacity_ledger_events),'entitlements',(SELECT count(*) FROM public.ai_capacity_workspace_entitlements)) FROM public.ai_capacity_admin_policy p`);
    if(before!==after||canonical(JSON.parse(read(catalogueSql())))!==canonical(reference.catalogue))fail();
    console.log('CAPACITY_STAGING_ACCEPTANCE=PASS_ROLLBACK_VERIFIED');return;
   }
   console.log('CAPACITY_STAGING_INSTALL=EXACT');return;
  }
  if(e.CAPACITY_ACTION==='acceptance')fail();
  if(e.CAPACITY_ACTION==='verify'){
   const observation=observationSql().replace(/;\s*$/u,'');
   if(read(`SELECT ${baselinePredicate('observation',true)} FROM (${observation}) AS v(observation)`)!=='t')fail();
   console.log('CAPACITY_STAGING_INSTALL=RECONCILIATION_REQUIRED_RUNTIME_OFF');return;
  }
  await live();if(git(['ls-remote','origin','refs/heads/main']).split(/\s/u)[0]!==e.GITHUB_SHA)fail();
  backup.assertCurrent();
  query(installSql(e.REVIEWED_MARKER_SHA256,reference),true);
  if(canonical(JSON.parse(read(catalogueSql())))!==canonical(reference.catalogue))fail();
  console.log('CAPACITY_STAGING_INSTALL=INSTALLED_RUNTIME_OFF');
 }finally{rmSync(snapshot.directory,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const command=process.argv[2];
 try{
  if(command==='--prepare-backup-receipt')await prepareBackupReceipt(process.argv.slice(3),process.env);
  else if(command==='--check-restore')console.log(await checkRestoreBeforeBackup(process.env));
  else if(command===undefined)await runInstallation();
  else fail();
 }catch(error){
  reportCapacityEvidenceFailure(error);
  console.error('CAPACITY_STAGING_INSTALL=BLOCK');
  process.exitCode=1;
 }
}

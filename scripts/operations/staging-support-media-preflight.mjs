#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {runSupportStaging} from './support-centre-staging.mjs';
import {privatePassfileSnapshot} from './website-chat-retention-staging-runner.mjs';
import {canonical} from './support-centre-schema.mjs';
export const RETENTION_PROOF_PATHS=['supabase/controlled','src/lib/environmentBoundaryPolicy.mjs','src/lib/websiteChatStagingControlPolicy.mjs','src/lib/websiteChatRetentionStagingPolicy.mjs','scripts/operations/support-centre-staging.mjs','scripts/operations/support-centre-schema.mjs','scripts/operations/website-chat-retention-staging-runner.mjs','scripts/operations/website-chat-retention-migration-check.mjs','docs/operations/support-centre-reference.json','.github/workflows/website-chat-retention-staging.yml','config/certificates/supabase-root-2021-ca.crt','package-lock.json'];
// Reviewed additive files only. Native PG17 proves the full existing Support
// catalogue and real retention results unchanged before/after each addition.
// No existing-file change, unknown SQL, mode change or receipt rewrite is admitted.
export const RETENTION_INDEPENDENT_ADDITIONS=Object.freeze({
 'supabase/controlled/ai_capacity_entitlement_writer.sql':'536c15017c53a979d876d3b1174caecfbfb719ff49fc7b0262d174b1bb0128dc',
 'supabase/controlled/support_ai_consent.sql':'cd610fc3775b5d6e9f074b6f8af0125effd5bc360367bf992e5809b45c0f8e61',
});
export function assertRetentionSourceEquivalent(source,commit,cwd=process.cwd()){
 if(!/^[a-f0-9]{40}$/.test(source??'')||! /^[a-f0-9]{40}$/.test(commit??''))throw Error('retention_source_invalid');
 const git=args=>{const r=spawnSync('git',args,{cwd,encoding:'utf8',timeout:10000,maxBuffer:65536});if(r.error||r.status!==0)throw Error('retention_source_not_equivalent');return r.stdout;};
 git(['merge-base','--is-ancestor',source,commit]);
 for(const path of [...RETENTION_PROOF_PATHS,'package.json']){git(['cat-file','-e',`${source}:${path}`]);git(['cat-file','-e',`${commit}:${path}`]);}
 const paths=[...RETENTION_PROOF_PATHS];
 for(const [path,sha256] of Object.entries(RETENTION_INDEPENDENT_ADDITIONS)){
  if(git(['diff','--no-renames','--name-status',source,commit,'--',path]).trim()!==`A\t${path}`)continue;
  if(!git(['ls-tree',commit,'--',path]).startsWith('100644 blob ')||
   createHash('sha256').update(git(['show',`${commit}:${path}`])).digest('hex')!==sha256)throw Error('retention_source_not_equivalent');
  paths.push(`:(exclude)${path}`);
 }
 git(['diff','--quiet',source,commit,'--',...paths]);
 // The pinned Support workflow invokes node directly, never an npm script.
 const manifestAt=ref=>{try{const value=JSON.parse(git(['show',`${ref}:package.json`]));if(!value||Array.isArray(value)||typeof value!=='object')throw Error();delete value.scripts;return canonical(value);}catch{throw Error('retention_source_not_equivalent');}};
 if(manifestAt(source)!==manifestAt(commit))throw Error('retention_source_not_equivalent');
}

// Read-only: exactly one confirmed Support owner, a recent successful retention
// run of the equivalent source and no public write policy on private storage.
export function supportRuntimePreflightSql(commit,owner,retentionSource=commit){
 if(!/^[a-f0-9]{40}$/.test(commit??'')||!/^[a-f0-9]{40}$/.test(retentionSource??'')||!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(owner??''))throw Error('invalid_binding');
 return `BEGIN READ ONLY; SET LOCAL statement_timeout='10s';
 SELECT 1/(CASE WHEN
 (SELECT count(*) FROM public.support_centre_owners)=1 AND EXISTS(SELECT 1 FROM public.support_centre_owners WHERE user_id='${owner}')
 AND EXISTS(SELECT 1 FROM auth.users WHERE id='${owner}' AND email_confirmed_at IS NOT NULL AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until<now()))
 AND EXISTS(SELECT 1 FROM public.support_retention_runs WHERE status='succeeded' AND source_commit='${retentionSource}' AND completed_at BETWEEN clock_timestamp()-interval '30 hours' AND clock_timestamp())
 AND (SELECT status='succeeded' FROM public.support_retention_runs ORDER BY started_at DESC LIMIT 1)
 AND NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND cmd IN('ALL','INSERT','UPDATE','DELETE') AND 'public'=ANY(roles))
 THEN 1 ELSE 0 END);
 ROLLBACK;
 SELECT 'STAGING_SUPPORT_PREFLIGHT=PASS';`;
}
export function preflight(env=process.env){
 runSupportStaging('verify',env);
 const {directory,snapshotPath}=privatePassfileSnapshot(env);
 try{
  const safe=Object.fromEntries(['PATH','PGHOST','PGPORT','PGDATABASE','PGUSER','PGSSLMODE','PGSSLROOTCERT'].map(k=>[k,env[k]]));
  const proof=spawnSync('psql',['--no-password','--no-psqlrc','-qAt','-v','ON_ERROR_STOP=1'],{env:{...safe,PGPASSFILE:snapshotPath,PGCONNECT_TIMEOUT:'10',PGOPTIONS:'-c default_transaction_read_only=on'},input:"BEGIN READ ONLY;SET LOCAL statement_timeout='10s';SELECT source_commit FROM public.support_retention_runs WHERE status='succeeded' AND completed_at BETWEEN clock_timestamp()-interval '30 hours' AND clock_timestamp() ORDER BY started_at DESC LIMIT 1;ROLLBACK;",encoding:'utf8',timeout:30000,maxBuffer:65536});
  if(proof.error||proof.status!==0)throw Error('retention_proof_read_failed');
  const retentionSource=proof.stdout.trim();
  assertRetentionSourceEquivalent(retentionSource,env.GITHUB_SHA);
  const sql=supportRuntimePreflightSql(env.GITHUB_SHA,env.SUPPORT_OWNER_UUID,retentionSource);
  const r=spawnSync('psql',['--no-password','--no-psqlrc','-qAt','-v','ON_ERROR_STOP=1'],{env:{...safe,PGPASSFILE:snapshotPath,PGCONNECT_TIMEOUT:'10',PGOPTIONS:'-c default_transaction_read_only=on'},input:sql,encoding:'utf8',timeout:30000,maxBuffer:65536});
  if(r.error||r.status!==0||!r.stdout.split(/\r?\n/).includes('STAGING_SUPPORT_PREFLIGHT=PASS'))throw Error('preflight_failed');
  console.log(`STAGING_SUPPORT_RETENTION_PROOF_SOURCE=${retentionSource}`);
  console.log('STAGING_SUPPORT_RETENTION_SOURCE_EQUIVALENT=PASS');
  console.log('STAGING_SUPPORT_PREFLIGHT=PASS');
 }finally{rmSync(directory,{recursive:true,force:true});}
}
if(process.argv[1]?.endsWith('/staging-support-media-preflight.mjs')){try{preflight();}catch{console.error('STAGING_SUPPORT_PREFLIGHT=FAIL');process.exitCode=1;}}

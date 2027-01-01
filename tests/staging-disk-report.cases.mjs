import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs';
import nodeFs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {inspect} from 'node:util';
import {assertReportBoundary as assertSyncBoundary,ERROR_TITLES,stagingMetaSyncReport} from '../scripts/operations/staging-meta-sync-report.mjs';
import {createMetaConversationSyncCounts} from '../src/lib/metaConversationPaginationPolicy.mjs';
import {assertReportBoundary,filesystemLine,measureTree,receiptStatus,recoveryLines,sized,sizeClass,stagingDiskReport} from '../scripts/operations/staging-disk-report.mjs';

const receipt=(run,status='accepted')=>JSON.stringify({version:1,run,source:'b'.repeat(40),previous:'a'.repeat(40),status});
function sandbox(t){const root=fs.mkdtempSync(join(tmpdir(),'fanmind-disk-report-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
function snapshot(store,run,body=receipt(run),mode=0o600){
 const folder=join(store,run);fs.mkdirSync(join(folder,'runtime'),{recursive:true,mode:0o700});
 fs.writeFileSync(join(folder,'runtime','customer-name.txt'),'PRIVATE_CONTENT_CANARY');
 if(body!==null){fs.writeFileSync(join(folder,'receipt.json'),body);fs.chmodSync(join(folder,'receipt.json'),mode);}
 return folder;
}

test('receipt status is unknown unless the private receipt is exactly bound to its copy',t=>{
 const store=sandbox(t);
 for(const [run,status] of [['11','ready'],['12','accepted'],['13','restored']])assert.equal(receiptStatus(snapshot(store,run,receipt(run,status)),run),status);
 assert.equal(receiptStatus(snapshot(store,'1',null),'1'),'unknown');
 assert.equal(receiptStatus(snapshot(store,'2','{broken'),'2'),'unknown');
 assert.equal(receiptStatus(snapshot(store,'3',receipt('4')),'3'),'unknown');
 assert.equal(receiptStatus(snapshot(store,'5',receipt('5','other')),'5'),'unknown');
 assert.equal(receiptStatus(snapshot(store,'6',receipt('6'),0o644),'6'),'unknown');
 const linked=snapshot(store,'7',null);fs.symlinkSync(join(store,'12','receipt.json'),join(linked,'receipt.json'));
 assert.equal(receiptStatus(linked,'7'),'unknown');
});

test('tree size never follows links and marks unreadable parts instead of reporting zero',t=>{
 const root=sandbox(t),inside=join(root,'inside'),outside=join(root,'outside');fs.mkdirSync(inside);fs.mkdirSync(outside);
 fs.writeFileSync(join(outside,'large'),Buffer.alloc(4*1024*1024,1));fs.symlinkSync(outside,join(inside,'link'));
 const measured=measureTree(inside);assert.equal(measured.state,'ok');assert.ok(measured.bytes<1024*1024);
 assert.deepEqual(measureTree(join(root,'missing')),{state:'absent'});
 assert.deepEqual(measureTree(join(inside,'link')),{state:'unavailable'});
 assert.equal(measureTree(outside,{maxEntries:0}).state,'partial');
 assert.equal(measureTree(outside,{deadline:0}).state,'partial');
 // Root ignores directory modes, so this part needs an ordinary user.
 if(process.getuid()!==0){
  const closed=join(inside,'closed');fs.mkdirSync(closed);fs.chmodSync(closed,0);
  try{assert.equal(measureTree(inside).state,'partial');assert.deepEqual(measureTree(closed),{state:'unavailable'});}finally{fs.chmodSync(closed,0o700);}
 }
});

test('a file that vanishes while measuring is marked so that it can be measured again',t=>{
 const root=sandbox(t);fs.writeFileSync(join(root,'gone'),'x');
 const real=nodeFs.lstatSync;let code='ENOENT';
 t.mock.method(nodeFs,'lstatSync',(path,...rest)=>{if(String(path).endsWith('gone'))throw Object.assign(Error(code),{code});return real(path,...rest);});
 syncBuiltinESMExports();
 try{
  const vanished=measureTree(root);assert.deepEqual([vanished.state,vanished.vanished],['partial',true]);
  code='EACCES';const denied=measureTree(root);assert.deepEqual([denied.state,denied.vanished],['partial',undefined]);
 }finally{t.mock.restoreAll();syncBuiltinESMExports();}
});

test('report lists run identifiers and numbers without names or contents and writes nothing',t=>{
 const home=sandbox(t),store=join(home,'.fanmind-staging-recovery');fs.mkdirSync(store,{mode:0o700});
 assert.deepEqual(recoveryLines(join(home,'absent')),['RECOVERY_STORE=absent']);
 snapshot(store,'200');snapshot(store,'30',null);fs.mkdirSync(join(store,'secret-customer-folder'));
 const before=fs.readdirSync(home,{recursive:true}).sort();
 const lines=stagingDiskReport({home,filesystems:[['root',home]],targets:[['npm_cache',join(home,'no-cache')],['runner_work','']]});
 assert.match(lines[0],/^FILESYSTEM=root size_bytes=\d+ free_bytes=\d+ used_percent=\d+ inodes=/u);
 assert.equal(lines[1],'RECOVERY_STORE=available copies=2 other_entries=1');
 assert.match(lines[2],/^COPY run=30 bytes=\d+ age_days=0 status=unknown$/u);
 assert.match(lines[3],/^COPY run=200 bytes=\d+ age_days=0 status=accepted$/u);
 assert.deepEqual(lines.slice(4),['FOLDER=npm_cache bytes=absent','FOLDER=runner_work bytes=unavailable']);
 assert.doesNotMatch(lines.join('\n'),/CANARY|customer|secret|\//u);
 assert.deepEqual(fs.readdirSync(home,{recursive:true}).sort(),before);
});

test('filesystem values that cannot be read are unavailable, never zero',()=>{
 assert.equal(filesystemLine('root','/',()=>{throw Error('denied');}),'FILESYSTEM=root state=unavailable');
 assert.equal(filesystemLine('root','/',()=>({blocks:0,bsize:4096,bfree:0,bavail:0})),'FILESYSTEM=root state=unavailable');
 assert.equal(filesystemLine('root','/',()=>({blocks:100,bsize:10,bfree:10,bavail:10,files:0,ffree:0})),'FILESYSTEM=root size_bytes=100000000 free_bytes=0 used_percent=90 inodes=unavailable inodes_free=unavailable');
});

test('disk report is manual, owner-bound, exact-main and read-only',()=>{
 const env={GITHUB_REPOSITORY:'FanMind/FanMind',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTOR_ID:'270165082',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:'c'.repeat(40),REVIEWED_COMMIT:'c'.repeat(40),CONFIRMATION:'report-staging-disk'};
 assert.doesNotThrow(()=>assertReportBoundary(env));
 for(const key of Object.keys(env))assert.throws(()=>assertReportBoundary({...env,[key]:'other'}),/report_boundary/u);
 const workflow=fs.readFileSync('.github/workflows/staging-disk-report.yml','utf8').replace(/\r\n/gu,'\n');
 for(const binding of ['permissions:\n  contents: read\n','group: fanmind-staging-deploy','cancel-in-progress: false',"github.actor_id == '270165082'",'inputs.reviewed_commit == github.sha','github.run_attempt == 1','runs-on: [self-hosted, fanmind-staging, exoscale, linux, x64]','persist-credentials: false','nice -n 19','ionice -c 3','timeout-minutes: 15'])assert.ok(workflow.includes(binding),binding);
 assert.doesNotMatch(workflow,/\bsudo\b|schedule:|push:|pull_request|workflow_run|upload-artifact|secrets\./u);
 const script=fs.readFileSync('scripts/operations/staging-disk-report.mjs','utf8');
 assert.doesNotMatch(script,/\bsudo\b|writeFile|appendFile|rmSync|rmdirSync|unlink|rename|chmod|child_process/u);
});

test('public sizes are rounded to 100 MB and Production backups only have classes',t=>{
 assert.equal(sized({state:'ok',bytes:4096}),'bytes=100000000');
 assert.equal(sized({state:'ok',bytes:0}),'bytes=0');
 assert.equal(sized({state:'partial',bytes:250000000}),'bytes_at_least=200000000');
 assert.equal(sizeClass({state:'ok',bytes:4096}),'size_class=under_1gb');
 assert.equal(sizeClass({state:'ok',bytes:2e9}),'size_class=1_to_10gb');
 assert.equal(sizeClass({state:'partial',bytes:6e10}),'size_class_at_least=50gb_or_more');
 assert.equal(sizeClass({state:'unavailable'}),'size_class=unavailable');
 const home=sandbox(t);fs.writeFileSync(join(home,'dump'),'x');
 const lines=stagingDiskReport({home,filesystems:[],targets:[['backups_production',home]]});
 assert.equal(lines.at(-1),'FOLDER=backups_production size_class=under_1gb');
});

// One journal record per printed line, as journalctl --output=json returns them.
const journal=(...messages)=>messages.flatMap(([second,text,pid='7'])=>text.split('\n').map(line=>JSON.stringify({__REALTIME_TIMESTAMP:String(Date.UTC(2027,0,1,10,0,second)*1000),_PID:pid,MESSAGE:line}))).join('\n');
const logged=(title,value)=>`${title} ${inspect(value)}`;

const ERROR='Instagram conversations fetch failed';
const errorOutput=(detail,second='01')=>`2027-01-01T10:00:${second}.000Z error title="${ERROR}" ${detail}`;
const report=(...messages)=>stagingMetaSyncReport(journal(...messages)).slice(0,-1);

test('meta sync report rebuilds counts and provider codes from the exact logged shapes',()=>{
 const counts={...createMetaConversationSyncCounts('instagram'),conversationsReturned:3,completed:true};
 const text=logged('Meta conversation sync counts',counts);
 assert.ok(text.split('\n').length>1);
 assert.deepEqual(stagingMetaSyncReport(journal(
  [1,text],
  [2,logged(ERROR,{code:190,type:'OAuthException'})],
  [3,'Facebook Messenger conversations fetch failed {\n  code: null,\n  type: null\n}'],
  [4,logged('Facebook OAuth code exchange failed',{code:100,type:'GraphMethodException'})],
  [5,logged('Facebook Page subscribe failed',{code:10,type:'IGApiException'})],
 )),[
  '2027-01-01T10:00:01.000Z counts channel=instagram conversationsReturned=3 conversationsSkippedByTime=0 conversationsChecked=0 conversationsImported=0 messagesImported=0 messagesWithoutSenderId=0 nextPagePending=false completed=true',
  errorOutput('code=190 type=OAuthException','02'),
  '2027-01-01T10:00:03.000Z error title="Facebook Messenger conversations fetch failed" code=null type=none',
  '2027-01-01T10:00:04.000Z error title="Facebook OAuth code exchange failed" code=100 type=GraphMethodException',
  '2027-01-01T10:00:05.000Z error title="Facebook Page subscribe failed" code=10 type=IGApiException',
  'ENTRIES=5',
 ]);
});

test('meta sync report never prints a type outside its fixed list',()=>{
 const types=['EAAGfakeCanaryToken123456','E'+'a1'.repeat(31)+'Z','abcdef0123456789abcdef0123456789','eyJhbGci.eyJzdWIi.c2ln','Mustermann','erika.example.invalid'];
 for(const type of types){
  assert.deepEqual(report([1,logged(ERROR,{code:190,type})]),[errorOutput('code=190 type=other')],type);
 }
 assert.deepEqual(report([1,logged(ERROR,{code:190,type:'instagram_provider_error'})]),[errorOutput('code=190 type=instagram_provider_error')]);
});

test('meta sync report does not read values out of any other shape',()=>{
 const canary='CanaryName';
 const hostile=[
  logged(ERROR,{code:1,type:'OAuthException',message:`hi, type: '${canary}', code: 42, x`}),
  logged(ERROR,{code:190,type:{type:canary},error:{type:canary,message:'x'.repeat(70)}}),
  logged(ERROR,{type:canary,code:190}),
  logged(ERROR,{code:190,type:'EAAG'+'a1'.repeat(98)}),
  `${ERROR} { code: 1, type: '${canary} erika@example.invalid' }`,
  `${ERROR} { code: 4, type: 'OAuthException' } ${canary}`,
  `${ERROR} {\n  code: 190,\n  type: 'OAuthException',\nOther log {\n  type: '${canary}',\n}`,
  `${ERROR} {\n  code: 190,\n    type: '${canary}'\n}`,
  `${ERROR} {\n  code: 190,\n  type: 'OAuthException'`,
 ];
 for(const text of hostile)assert.deepEqual(report([1,text]),[errorOutput('code=unparsed')],text);
 // Lines of another process never enter an entry.
 assert.deepEqual(report([1,`${ERROR} {`],[1,`  type: '${canary}',`,'8'],[1,"  code: 5,\n  type: 'OAuthException'\n}"]),[errorOutput('code=5 type=OAuthException')]);
 assert.doesNotThrow(()=>stagingMetaSyncReport('{"__REALTIME_TIMESTAMP":"1798797600000000","_PID":{"toString":1},"MESSAGE":"x"}'));
});

test('meta sync report accepts counts only in their exact shape and repeats no content',()=>{
 const title='Meta conversation sync counts';
 const base=createMetaConversationSyncCounts('instagram');
 const canaries=['Erika Mustermann','EAAGsecretToken123','17841400000000000','private message text','https://graph.example/x?access_token=abc'];
 const [name,token,id,message,url]=canaries;
 const hostile=[
  logged(title,{...base,senderName:name}),
  logged(title,{...base,conversationsReturned:id}),
  logged(title,{...base,completed:token}),
  logged(title,{...base,channel:name}),
  logged(title,{channel:'instagram',conversationsReturned:1,url}),
  logged(title,base).split('\n').toSpliced(1,0,`  ${message}`).join('\n'),
 ];
 const output=stagingMetaSyncReport(journal([1,`${name} wrote: ${message} ${token} ${url}`],...hostile.map(text=>[2,text])));
 for(const canary of canaries)assert.ok(!output.join('\n').includes(canary),canary);
 assert.deepEqual(output,[...hostile.map(()=>'2027-01-01T10:00:02.000Z counts values=unparsed'),'ENTRIES=6']);
});

test('meta sync report says when it finds nothing and limits its output',()=>{
 assert.deepEqual(stagingMetaSyncReport(''),['JOURNAL=empty_or_not_readable']);
 assert.deepEqual(stagingMetaSyncReport(journal([1,'ready'])),['RESULT=no_matching_entries']);
 const many=stagingMetaSyncReport(journal(...Array.from({length:130},()=>[1,"Instagram profile fetch failed { code: 1, type: 'OAuthException' }"])));
 assert.equal(many.length,102);
 assert.equal(many[0],'OMITTED_OLDER_ENTRIES=30');
 assert.equal(many.at(-1),'ENTRIES=100');
});

test('meta sync report titles are exactly those the integrations log',()=>{
 const sources=['src/lib/instagramIntegration.ts','src/lib/facebookIntegration.ts'].map(path=>fs.readFileSync(path,'utf8')).join('\n');
 for(const title of ERROR_TITLES)assert.ok(sources.includes(`"${title}"`),title);
});

test('meta sync report is manual, owner-bound, exact-main and read-only',()=>{
 const env={GITHUB_REPOSITORY:'FanMind/FanMind',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTOR_ID:'270165082',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:'c'.repeat(40),REVIEWED_COMMIT:'c'.repeat(40),CONFIRMATION:'report-staging-meta-sync',REPORT_HOURS:'3'};
 for(const hours of ['1','3','24'])assert.doesNotThrow(()=>assertSyncBoundary({...env,REPORT_HOURS:hours}));
 for(const key of Object.keys(env))assert.throws(()=>assertSyncBoundary({...env,[key]:'other'}),/report_boundary/u);
 const workflow=fs.readFileSync('.github/workflows/staging-meta-sync-report.yml','utf8').replace(/\r\n/gu,'\n');
 for(const binding of ['permissions:\n  contents: read\n','group: fanmind-staging-deploy','cancel-in-progress: false','environment: staging',"github.ref == 'refs/heads/main'","github.actor_id == '270165082'",'inputs.reviewed_commit == github.sha','github.run_attempt == 1',"inputs.confirmation == 'report-staging-meta-sync'","options: ['1', '3', '24']",'runs-on: [self-hosted, fanmind-staging, exoscale, linux, x64]','persist-credentials: false','nice -n 19','ionice -c 3','timeout-minutes: 10'])assert.ok(workflow.includes(binding),binding);
 assert.doesNotMatch(workflow,/\bsudo\b|schedule:|push:|pull_request|workflow_run|upload-artifact|secrets\.|\.env/u);
 const script=fs.readFileSync('scripts/operations/staging-meta-sync-report.mjs','utf8');
 assert.doesNotMatch(script,/\bsudo\b|writeFile|appendFile|rmSync|rmdirSync|unlink|rename|chmod|readFile|dotenv|\.env\.(?:local|staging|production)/u);
});

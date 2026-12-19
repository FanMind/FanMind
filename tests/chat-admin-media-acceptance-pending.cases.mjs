import assert from 'node:assert/strict';
import test from 'node:test';
import {confirmPendingMediaDeletion,mediaRequestAllowed,recoverUnconfirmedMediaDeletion} from '../scripts/operations/chat-admin-media-acceptance-policy.mjs';
const url='https://staging.fanmind.ch/api/chatadmin/media';
const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const b={mode:'media-acceptance',marker:'synthetic-run',ids:{MEDIA_CHARACTER_ID:other,STAGING_WORKSPACE_ID:id}};
const row={id,workspace_id:id,character_id:other,revision:2,deleted:true,original_filename:'synthetic-run.png'};
const value={deletion_pending:true,character:{id:other,workspace_id:id,revision:3},assets:[row]};
const pending=(body=value)=>({status:()=>202,json:async()=>body});
const ok={status:()=>200};
const clock=()=>{let t=0;return {now:()=>t,sleep:async m=>{t+=m;}};};
test('exact follow-up proves success without repeating DELETE',async()=>{
 const ops=[];const out=await confirmPendingMediaDeletion(pending(),b,id,async body=>{ops.push(body);assert.equal(mediaRequestAllowed(url,'PATCH',b,body,id),true);return ops.length===1?pending():ok;},clock());
 assert.equal(out,ok);assert.equal(ops.length,2);assert.ok(ops.every(o=>o.action==='verify_delete'&&o.id===id&&o.revision===2));
});
test('pending does not claim success when elapsed or when test object is not bound',async()=>{
 let calls=0;await assert.rejects(confirmPendingMediaDeletion(pending(),b,id,async()=>{calls++;return pending()},clock()),/media_cleanup_pending_deadline/u);
 assert.equal(calls,6);
 calls=0;await assert.rejects(confirmPendingMediaDeletion(pending({...value,assets:[{...row,original_filename:'foreign.png'}]}),b,id,async()=>{calls++;return ok},clock()),/media_pending_binding/u);
 assert.equal(calls,0);
});
test('the network guard permits only the exact pending action for the bound test object',()=>{
 const body={action:'verify_delete',character_id:other,character_revision:3,id,revision:2};
 assert.equal(mediaRequestAllowed(url,'PATCH',b,body,id),true);
 for(const replacement of [{id:other},{character_id:id},{unexpected:true},{revision:0}])assert.equal(mediaRequestAllowed(url,'PATCH',b,{...body,...replacement},id),false);
 assert.equal(mediaRequestAllowed(url+'?extra=1','PATCH',b,body,id),false);
 assert.equal(mediaRequestAllowed(url,'PATCH',b,body),false);
 assert.equal(mediaRequestAllowed(url,'PATCH',{...b,mode:'media-probe'},body,id),false);
});

test('dedicated deletion mode verifies the exact video bound to the fixture',async()=>{
 const bound={...b,mode:'media-deletion'};
 const video={...row,media_type:'video',folder_id:null,original_filename:'synthetic-run.mp4'};
 const body={action:'verify_delete',character_id:other,character_revision:3,id,revision:2};
 assert.equal(mediaRequestAllowed(url,'PATCH',bound,body,id),true);
 assert.equal(mediaRequestAllowed(url,'PATCH',bound,body,other),false);
 assert.equal(mediaRequestAllowed(url,'PATCH',bound,{...body,action:'other'},id),false);
 assert.equal(await confirmPendingMediaDeletion(pending({...value,assets:[video]}),bound,id,async request=>{
  assert.deepEqual(request,body);
  return ok;
 },clock()),ok);
 await assert.rejects(confirmPendingMediaDeletion(pending(),bound,id,async()=>ok,clock()),/media_pending_binding/u);
});

test('only explicit recovery with a proven surviving origin may retry the same DELETE once',async()=>{
 const response=(status,error)=>({status:()=>status,json:async()=>({error})});
 let checks=0,retries=0;
 const options={recovery:true,proveOriginPresent:()=>{checks++;return true;},retry:()=>{retries++;return ok;}};
 assert.equal(await recoverUnconfirmedMediaDeletion(pending(),options).then(r=>r.status()),202);
 await recoverUnconfirmedMediaDeletion(response(400,'media_cleanup_unverified'),{...options,recovery:false});
 await recoverUnconfirmedMediaDeletion(response(403,'resource_forbidden'),options);
 await recoverUnconfirmedMediaDeletion(response(400,'stale_media_context'),options);
 assert.deepEqual([checks,retries],[0,0]);
 const result=await recoverUnconfirmedMediaDeletion(response(400,'media_cleanup_unverified'),{...options,proveOriginPresent:()=>false});
 assert.equal(result.status(),400);assert.equal(retries,0);
 assert.equal(await recoverUnconfirmedMediaDeletion(response(400,'media_cleanup_unverified'),options),ok);
 assert.deepEqual([checks,retries],[1,1]);
});

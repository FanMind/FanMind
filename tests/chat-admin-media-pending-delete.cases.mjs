import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";

const routeSource=stripTypeScriptTypes(readFileSync("src/app/api/chatadmin/media/route.ts","utf8"))
 .replace(/^import[^\n]*;\s*$/gmu,"").replace(/^export /gmu,"")+"\n({DELETE,PATCH})";
const json=(value,options={})=>({value,status:options.status??200});
function harness({authorize=true,probeState="media_cleanup_pending"}={}){
 class MediaError extends Error{constructor(code){super(code);this.code=code;}}
 class AuthError extends MediaError{}
 let entry={id:"asset-a",revision:4,deleted:false,media_type:"image"};
 const ops=[];
 const route=runInNewContext(routeSource,{
  NextResponse:{json},ChatAdminMediaError:MediaError,WorkspaceAuthorizationError:AuthError,
  isTrustedFanMindMutationRequest:()=>true, requireMediaEnabled:()=>{},
  requireChatAdminCapability:async()=>{if(!authorize)throw new AuthError("resource_forbidden");return {workspace:{id:"workspace-a"},user:{id:"owner-a"}};},
  readBoundedJsonRequest:async request=>({ok:true,value:request}),
  mediaId:v=>v,assertMediaCharacter:async()=>({id:"character-a",revision:8}),
  getMediaAsset:async()=>({...entry}), loadCharacterMedia:async()=>({assets:entry?[{...entry}]:[]}),
  updateMediaAsset:async(w,c,asset,value)=>{entry={...asset,...value,revision:asset.revision+1};ops.push("tombstone");return {...entry};},
  mediaObject:async(w,c,id,m)=>{ops.push(m);if(probeState)throw new MediaError(probeState);},
  mediaScope:()=>"workspace_id=eq.workspace-a&character_id=eq.character-a",
  mediaRest:async path=>{ops.push(path);const old=entry;entry=null;return [old];}
 });
 return {route,ops,change:value=>{probeState=value;},value:()=>entry};
}
const payload={character_id:"character-a",character_revision:8,id:"asset-a",revision:4};
test("pending blocks success, then exact recheck removes only the bound tombstone",async()=>{
 const h=harness();const initial=await h.route.DELETE(payload);assert.equal(initial.status,202);assert.equal(initial.value.deletion_pending,true);assert.equal(h.value().revision,5);assert.deepEqual(h.ops,["tombstone","DELETE"]);
 h.change("");const done=await h.route.PATCH({...payload,revision:5,action:"verify_delete"});assert.equal(done.status,200);assert.equal(h.value(),null);assert.equal(h.ops.filter(x=>x==="DELETE").length,1);assert.equal(h.ops[2],"VERIFY_DELETE");assert.match(h.ops[3],/workspace_id=eq\.workspace-a&character_id=eq\.character-a&id=eq\.asset-a&revision=eq\.5&deleted=eq\.true/u);
});
test("no second delete, no metadata removal on ambiguous evidence or mismatched authorization/revision",async()=>{
 const h=harness();assert.equal((await h.route.PATCH({...payload,action:"verify_delete"})).status,409);assert.deepEqual(h.ops,[]);
 await h.route.DELETE(payload);assert.equal((await h.route.PATCH({...payload,action:"verify_delete"})).status,409);
 h.change("media_cleanup_unverified");assert.equal((await h.route.PATCH({...payload,revision:5,action:"verify_delete"})).status,400);assert.equal(h.value().deleted,true);assert.deepEqual(h.ops,["tombstone","DELETE","VERIFY_DELETE"]);
 const forbidden=harness({authorize:false});assert.equal((await forbidden.route.PATCH({...payload,action:"verify_delete"})).status,403);assert.deepEqual(forbidden.ops,[]);
});

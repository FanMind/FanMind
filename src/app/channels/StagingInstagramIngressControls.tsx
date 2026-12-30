"use client";
import {useState} from 'react';
import {inspectInstagramIngress,activateInstagramIngress,syncInstagramComments} from './stagingInstagramIngressActions';
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt } from "@/lib/workspaceCopy";
export function StagingInstagramIngressControls({ locale }: { locale: FanMindLanguage }) {
 function expiry(value:number|null) { return value===null?wt(locale, "vom Provider nicht angegeben"):value===0?wt(locale, "kein zeitlicher Ablauf laut Provider"):new Date(value*1000).toISOString(); }
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const [mediaEvidence,setMediaEvidence]=useState<Array<{mediaId:string;permalink:string|null;commentsRead:true}>>([]);
 async function run(action:'check'|'activate'|'comments') {
  setBusy(true);
  setMediaEvidence([]);
  try {
   if(action==='comments'){const r=await syncInstagramComments();setMediaEvidence(r.mediaEvidence);setStatus(r.ok?`${wt(locale, "Kommentarabgleich:")} ${r.posts} ${wt(locale, "Beiträge")} · ${r.comments} ${wt(locale, "Kommentare geprüft.")}`:wt(locale, "Kommentarabgleich fehlgeschlagen."));}
   else {const r=await(action==='check'?inspectInstagramIngress():activateInstagramIngress());setStatus(`${wt(locale, "Instagram-Abonnement:")} ${wt(locale, r.ok?"bestätigt":"nicht bestätigt")}. ${wt(locale, "Nachrichten")}: ${wt(locale, r.messages?"aktiv":"fehlt")}. ${wt(locale, "Kommentare")}: ${wt(locale, r.comments?"aktiv":"fehlt")}.`+(r.diagnostics?` ${wt(locale, "Konto-ID:")} ${r.diagnostics.accountId}. ${wt(locale, "Token-Typ:")} ${r.diagnostics.tokenType}. ${wt(locale, "Tokenablauf:")} ${expiry(r.diagnostics.expiresAt)}. ${wt(locale, "Datenzugriff:")} ${expiry(r.diagnostics.dataAccessExpiresAt)}. ${wt(locale, "Rechte:")} ${r.diagnostics.scopes.join(', ')}.`:'')+(r.failureCode?` ${wt(locale, "Diagnose:")} ${r.failureCode}.`:''));}
  }catch{setStatus(wt(locale, "Instagram-Prüfung fehlgeschlagen."));}finally{setBusy(false);}
 }
 return <div><button disabled={busy} onClick={()=>run('check')}>{wt(locale, "Instagram-Abonnement prüfen")}</button><button disabled={busy} onClick={()=>run('activate')}>{wt(locale, "Instagram-Empfang aktivieren")}</button><button disabled={busy} onClick={()=>run('comments')}>{wt(locale, "Instagram-Kommentare abgleichen")}</button><p role="status">{status}</p>{mediaEvidence.length>0&&<ul aria-label={wt(locale, "Eigene Instagram-Mediennachweise")}>{mediaEvidence.map(media=><li key={media.mediaId}>{wt(locale, "Medien-ID:")} {media.mediaId} · {wt(locale, "Kommentarabruf erfolgreich")}{media.permalink&&<> · <a href={media.permalink} target="_blank" rel="noopener noreferrer">{wt(locale, "Eigenen Beitrag öffnen")}</a></>}</li>)}</ul>}</div>;
}

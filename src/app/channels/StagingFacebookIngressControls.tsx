"use client";
import { useState } from 'react';
import { inspectStagingFacebookIngress, activateStagingFacebookIngress } from './stagingFacebookIngressActions';
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt } from "@/lib/workspaceCopy";
export function StagingFacebookIngressControls({ locale }: { locale: FanMindLanguage }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function run(activate: boolean) {
    setBusy(true);
    try {
      const result = await (activate ? activateStagingFacebookIngress() : inspectStagingFacebookIngress());
      setStatus(`${wt(locale, "Seitenabonnement:")} ${result.ok ? wt(locale, "bestätigt") : result.code}. Messenger: ${wt(locale, result.messages ? "aktiv" : "fehlt")}. ${wt(locale, "Kommentare")}: ${wt(locale, result.feed ? "aktiv" : "fehlt")}.`);
    } catch { setStatus(wt(locale, "Seitenabonnement konnte nicht geprüft werden.")); }
    finally { setBusy(false); }
  }
  return <div>
    <button type="button" disabled={busy} onClick={() => run(false)}>{wt(locale, "Staging-Seitenabonnement prüfen")}</button>
    <button type="button" disabled={busy} onClick={() => run(true)}>{wt(locale, "Staging-Empfang aktivieren")}</button>
    <p role="status">{status}</p>
  </div>;
}

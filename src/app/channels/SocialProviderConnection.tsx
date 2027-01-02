"use client";

import { useCallback, useEffect, useState } from "react";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt } from "@/lib/workspaceCopy";
import { ChannelConnectionSteps } from "./ChannelConnectionSteps";
import { isKnownSocialResult } from "./channelNotices";
import styles from "./channels.module.css";

export type SocialProviderKey = "tiktok" | "x" | "threads";
/** Name and the only login address the browser may be sent to. */
const providers: Record<SocialProviderKey, { name: string; authorize: string }> = {
  tiktok: { name: "TikTok", authorize: "https://www.tiktok.com/v2/auth/authorize/" },
  x: { name: "X / Twitter", authorize: "https://x.com/i/oauth2/authorize" },
  threads: { name: "Threads", authorize: "https://threads.com/oauth/authorize" },
};
type Status = { available: boolean; connected: boolean; accountName: string | null; expiresAt: string | null; nextReadAt: string | null; initialReadPending: boolean };
type Message = { id: string; kind?: "reply" | "mention"; senderId: string; text: string; receivedAt: string; openUrl: string };
const errors: Record<string, string> = {
  rate_limited: "Bitte später erneut versuchen. Der Lesezugriff ist auf einen Abruf alle 15 Minuten begrenzt.",
  reconnect_required: "Bitte verbinde dein Konto erneut.",
  provider_access_required: "Die Plattform hat den Zugriff noch nicht freigegeben. Bei X muss auch das API-Guthaben verfügbar sein.",
  oauth_denied: "Die Anmeldung wurde abgebrochen.",
  oauth_invalid: "Diese Anmeldung ist abgelaufen oder bereits verwendet. Bitte starte sie erneut.",
  connection_changed: "Die Verbindung hat sich geändert. Bitte lade ihren Status erneut.",
  provider_cleanup_required: "Die Anmeldung konnte nicht abgeschlossen und die Plattformfreigabe nicht bestätigt entfernt werden. Entferne FanMind bitte in den App-Berechtigungen der Plattform.",
};
function errorMessage(locale: FanMindLanguage, code: unknown) {
  return typeof code === "string" && Object.hasOwn(errors, code)
    ? wt(locale, errors[code]) : wt(locale, "Die Verbindung konnte nicht abgeschlossen werden.");
}
export function SocialProviderConnection({ provider, demo, locale, onConnection }: { provider: SocialProviderKey; demo: boolean; locale: FanMindLanguage; onConnection?: (provider: SocialProviderKey, connected: boolean) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const endpoint = `/api/integrations/social/${provider}`;
  const { name, authorize } = providers[provider];
  const perform = useCallback(async (action: "start" | "disconnect" | "messages" | "initial-messages", signal?: AbortSignal) => {
    setBusy(true); setMessages([]);
    if (action === "initial-messages") setNotice(wt(locale, "Dein Konto ist verbunden. Die ersten verfügbaren Nachrichten werden geladen …"));
    try {
      const response = await fetch(`${endpoint}/${action}`, { method: "POST", cache: "no-store", redirect: "error", signal });
      const result = await response.json();
      if (signal?.aborted) return;
      if (!response.ok) { setNotice(errorMessage(locale, result.error)); return; }
      if (action === "start") {
        const target = new URL(result.authorizationUrl);
        if (`${target.origin}${target.pathname}` !== authorize || target.username || target.password || target.hash) throw new Error();
        // Top-level navigation after a same-origin POST respects form-action 'self'.
        window.location.assign(target.href);
      } else if (action === "disconnect") {
        setStatus(current => current ? { ...current, connected: false, accountName: null, initialReadPending: false } : null);
        onConnection?.(provider, false);
        setNotice(result.providerRevoked ? wt(locale, "Verbindung getrennt und Zugriff bei der Plattform widerrufen.") : wt(locale, "Verbindung in FanMind getrennt. Entferne FanMind zusätzlich in den App-Berechtigungen der Plattform."));
      } else {
        setMessages(result.messages);
        if (provider === "threads") {
          setNotice(`${result.messages.length} ${wt(locale, "Antworten und Erwähnungen zur Prüfung geladen.")} ${result.skipped} ${wt(locale, "nicht unterstützte Einträge ausgelassen.")}${result.mentionsAvailable ? "" : ` ${wt(locale, "Erwähnungen hat Threads noch nicht freigegeben.")}`}${result.hasMore ? ` ${wt(locale, "Es gibt weitere Einträge; diese Vorschau zeigt höchstens 20.")}` : ""}`);
          return;
        }
        setNotice(`${result.messages.length} ${wt(locale, "eingehende Nachrichten zur Prüfung geladen.")} ${result.skipped} ${wt(locale, "nicht unterstützte Einträge ausgelassen.")}${result.hasMore ? ` ${wt(locale, "Weitere Nachrichten sind vorhanden; diese Vorschau lädt höchstens 20 Ereignisse.")}` : ""}`);
      }
    } catch { if (!signal?.aborted) setNotice(wt(locale, "Die Aktion konnte nicht abgeschlossen werden. Bitte prüfe den Verbindungsstatus.")); }
    finally { if (!signal?.aborted) setBusy(false); }
  }, [authorize, endpoint, provider, locale, onConnection]);
  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    fetch(`${endpoint}/status`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const nextStatus = await response.json();
        if (controller.signal.aborted) return;
        setStatus(nextStatus);
        onConnection?.(provider, nextStatus.connected === true);
        const query = new URLSearchParams(window.location.search);
        if (query.get("social") === provider) {
          const code = query.get("social_result");
          if (isKnownSocialResult(code)) setNotice(code === "connected" && nextStatus.connected === true
            ? wt(locale, "Dein Konto wurde verbunden.") : errorMessage(locale, code));
        }
        // The database grants this once; URL text cannot create an initial read.
        if (provider === "x" && nextStatus.available === true && nextStatus.connected === true && nextStatus.initialReadPending === true) {
          await perform("initial-messages", controller.signal);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setNotice(wt(locale, "Verbindungsstatus derzeit nicht verfügbar.")); });
    return () => controller.abort();
  }, [demo, endpoint, provider, perform, locale, onConnection]);
  return <section className={styles.releaseBox} aria-label={wt(locale, "{name} verbinden").replace("{name}", name)}>
    <strong>{name}{status?.connected ? null : <> · {wt(locale, "Anbindung in Vorbereitung")}</>}</strong>
    <ChannelConnectionSteps name={name} locale={locale} />
    <p>{provider === "tiktok"
      ? wt(locale, "Die offizielle Anmeldung verbindet dein Profil. Nachrichten und Kommentare benötigen einen gesondert freigegebenen Zugang und sind hier noch nicht abrufbar.")
      : provider === "threads"
      ? wt(locale, "FanMind liest auf deinen Klick die Antworten unter deinen fünf neuesten Beiträgen und Beiträge, in denen du erwähnt wirst. Direktnachrichten gibt Threads nicht frei.")
      : wt(locale, "Nach der freigegebenen Anmeldung lädt FanMind einmalig die ersten verfügbaren Direktnachrichten als Vorschau. Ein Abruf umfasst bis zu 20 aktuelle Ereignisse.")}</p>
    <p>{wt(locale, "Für alle Kanäle gilt derselbe persönliche Schreibstil deines Accounts.")}</p>
    {status?.connected ? <p>{wt(locale, "Verbundenes Konto:")} <strong>{status.accountName}</strong></p> : null}
    {status?.connected && !status.available ? null : <p>{demo ? wt(locale, "Verbindungen sind im Demo-Modus deaktiviert.") : status?.available ? wt(locale, "Für diesen Testaccount freigegeben.") : wt(locale, "Die Verbindung wird nach Einrichtung der Plattform-App und Freigabe des Testzugangs verfügbar.")}</p>}
    <div className={styles.connectionCardActions}>
      <button type="button" disabled={demo || busy || !status?.available} onClick={() => perform("start")}>{status?.connected ? wt(locale, "Anmeldung erneuern") : wt(locale, "Eigenes {name}-Konto verbinden").replace("{name}", name)}</button>
      {status?.connected ? <button type="button" disabled={busy} onClick={() => perform("disconnect")}>{wt(locale, "Verbindung trennen")}</button> : null}
      {provider === "x" && status?.connected ? <button type="button" disabled={busy || !status.available} onClick={() => perform("messages")}>{wt(locale, "Direktnachrichten prüfen")}</button> : null}
      {provider === "threads" && status?.connected ? <button type="button" disabled={busy || !status.available} onClick={() => perform("messages")}>{wt(locale, "Antworten und Erwähnungen prüfen")}</button> : null}
    </div>
    {provider === "x" ? <p>{wt(locale, "Die Vorschau zeigt eingehende Einzelchats. Sie speichert keine Fans oder Nachrichten im CRM. X kann API-Abrufe berechnen. Antworten werden auf X manuell gesendet.")}</p> : null}
    {provider === "threads" ? <p>{wt(locale, "Die Vorschau speichert keine Fans oder Antworten in FanMind. Du antwortest selbst auf Threads.")}</p> : null}
    {notice ? <p role="status">{notice}</p> : null}
    {messages.length ? <ul className={styles.compactStatusList}>{messages.map(message => <li key={message.id}>
      <strong>{provider === "threads" ? `@${message.senderId} · ${message.kind === "mention" ? wt(locale, "Erwähnung") : wt(locale, "Antwort")}` : `${wt(locale, "X-Nutzer")} ${message.senderId}`}</strong><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{message.text}</p>
      <a href={provider === "threads" ? message.openUrl : "https://x.com/messages"} target="_blank" rel="noopener noreferrer">{provider === "threads" ? wt(locale, "Auf Threads öffnen") : wt(locale, "X-Nachrichten öffnen")}</a>
    </li>)}</ul> : null}
  </section>;
}

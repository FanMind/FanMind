"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import styles from "./fan-detail.module.css";

const messages: Record<string, [string, string]> = {
  window_closed: ["Die 24 Stunden sind abgelaufen. Freie Antworten gehen erst wieder, wenn der Kontakt schreibt.", "The 24 hours have passed. Free replies are possible again once the contact writes."],
  repeat_blocked: ["Derselbe Text wurde gerade schon gesendet oder ist ungeklärt. Nicht erneut gesendet.", "The same text was just sent or is unresolved. Not sent again."],
  already_requested: ["Diese Antwort wurde schon angefordert. Nicht erneut gesendet.", "This reply was already requested. Not sent again."],
  outcome_unknown: ["Unklar, ob die Nachricht angekommen ist. Nicht erneut senden, ohne das zu prüfen.", "It is unclear whether the message arrived. Do not send again without checking."],
  token_invalid: ["Der Zugriff bei Meta ist ungültig. Verbinde WhatsApp unter Kanäle neu.", "Meta access is invalid. Reconnect WhatsApp under Channels."],
  rate_limited: ["Meta bremst gerade. Versuche es später noch einmal.", "Meta is limiting requests. Try again later."],
  undeliverable: ["WhatsApp kann diesen Empfänger nicht erreichen.", "WhatsApp cannot reach this recipient."],
  payment_method: ["Bei Meta fehlt eine gültige Zahlungsart.", "A valid payment method is missing at Meta."],
  not_registered: ["Die Nummer ist bei WhatsApp noch nicht registriert.", "The number is not registered with WhatsApp yet."],
  history_not_saved: ["Gesendet, aber nicht im Verlauf gespeichert. Nicht erneut senden.", "Sent, but not saved to the history. Do not send again."],
};

export function WhatsAppReplyBox({
  conversationId,
  windowOpen,
  closesAt,
  locale,
}: {
  conversationId: string;
  windowOpen: boolean;
  closesAt: string | null;
  locale: FanMindLanguage;
}) {
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  const router = useRouter();
  const [text, setText] = useState("");
  // One key per draft: the server never sends the same key twice.
  const [requestKey, setRequestKey] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");

  async function send() {
    if (sending || !text.trim()) return;
    const key = requestKey || crypto.randomUUID();
    setRequestKey(key);
    setSending(true);
    setNotice("");
    try {
      const response = await fetch("/api/integrations/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, requestKey: key, text, confirmed: true }),
      });
      const result = (await response.json()) as { status?: string; errorCode?: string | null };
      const known = result.errorCode ? messages[result.errorCode] : undefined;
      if (result.status === "accepted") {
        setText("");
        setRequestKey("");
        setNotice(known ? t(known[0], known[1]) : t("An WhatsApp übergeben.", "Handed over to WhatsApp."));
        router.refresh();
      } else {
        // Only a clear refusal may be tried again with a new key.
        if (result.status === "failed") setRequestKey("");
        setNotice(known ? t(known[0], known[1]) : t("Nicht gesendet.", "Not sent."));
      }
    } catch {
      setNotice(t(messages.outcome_unknown[0], messages.outcome_unknown[1]));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className={`${styles.card} ${styles.whatsappCard}`}>
      <h2>{t("Per WhatsApp antworten", "Reply on WhatsApp")}</h2>
      {windowOpen && closesAt ? (
        <>
          <p className={styles.syncHint}>
            {t("Antworten möglich bis", "Replies possible until")}{" "}
            <time dateTime={closesAt} suppressHydrationWarning>
              {new Date(closesAt).toLocaleString(locale === "en" ? "en-US" : "de-CH", { dateStyle: "medium", timeStyle: "short" })}
            </time>
            . {t("Gesendet wird nur, wenn du auf den Knopf klickst.", "Nothing is sent unless you click the button.")}
          </p>
          <textarea
            aria-label={t("Deine Antwort", "Your reply")}
            rows={4}
            maxLength={4096}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setRequestKey("");
            }}
          />
          <button type="button" onClick={send} disabled={sending || !text.trim()}>
            {sending ? t("Wird gesendet ...", "Sending ...") : t("Jetzt per WhatsApp senden", "Send on WhatsApp now")}
          </button>
        </>
      ) : (
        <p className={styles.syncHint}>
          {t(messages.window_closed[0], messages.window_closed[1])}{" "}
          {t("Vorher ginge nur eine von Meta genehmigte Vorlage, die FanMind noch nicht senden kann.", "Until then only a template approved by Meta is allowed, which FanMind cannot send yet.")}
        </p>
      )}
      {notice ? <p role="status">{notice}</p> : null}
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import styles from "./fan-detail.module.css";

const messages: Record<string, [string, string]> = {
  window_closed: ["Die 24 Stunden sind abgelaufen. Antworten gehen erst wieder, wenn der Kontakt schreibt.", "The 24 hours have passed. Replies are possible again once the contact writes."],
  invalid_text: ["Der Text ist leer oder zu lang.", "The text is empty or too long."],
  repeat_blocked: ["Derselbe Text wurde gerade schon gesendet oder ist ungeklärt. Nicht erneut gesendet.", "The same text was just sent or is unresolved. Not sent again."],
  already_requested: ["Diese Antwort wurde schon angefordert. Nicht erneut gesendet.", "This reply was already requested. Not sent again."],
  outcome_unknown: ["Unklar, ob die Nachricht angekommen ist. Nicht erneut senden, ohne das zu prüfen.", "It is unclear whether the message arrived. Do not send again without checking."],
  token_invalid: ["Der Zugriff bei Meta ist ungültig. Verbinde den Kanal unter Kanäle neu.", "Meta access is invalid. Reconnect the channel under Channels."],
  permission_missing: ["Meta erlaubt das Senden für diese Verbindung nicht.", "Meta does not allow sending for this connection."],
  rate_limited: ["Meta bremst gerade. Versuche es später noch einmal.", "Meta is limiting requests. Try again later."],
  undeliverable: ["Diese Person ist gerade nicht erreichbar.", "This person cannot be reached right now."],
  recipient_unknown: ["Der Empfänger ließ sich nicht eindeutig bestimmen. Nicht gesendet.", "The recipient could not be identified. Not sent."],
  history_not_saved: ["Gesendet, aber nicht im Verlauf gespeichert. Nicht erneut senden.", "Sent, but not saved to the history. Do not send again."],
};

export function MetaReplyBox({
  platform,
  conversationId,
  windowOpen,
  closesAt,
  locale,
}: {
  platform: "facebook" | "instagram";
  conversationId: string;
  windowOpen: boolean;
  closesAt: string | null;
  locale: FanMindLanguage;
}) {
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  const name = platform === "facebook" ? "Facebook" : "Instagram";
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
      const response = await fetch("/api/integrations/meta/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, requestKey: key, text, confirmed: true }),
      });
      const result = (await response.json()) as { status?: string; errorCode?: string | null };
      const known = result.errorCode ? messages[result.errorCode] : undefined;
      if (result.status === "accepted") {
        setText("");
        setRequestKey("");
        setNotice(known ? t(known[0], known[1]) : t(`An ${name} übergeben.`, `Handed over to ${name}.`));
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
      <h2>{t(`Per ${name} antworten`, `Reply on ${name}`)}</h2>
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
            aria-label={t(`Deine Antwort auf ${name}`, `Your reply on ${name}`)}
            rows={4}
            maxLength={platform === "facebook" ? 1999 : 1000}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setRequestKey("");
            }}
          />
          <button type="button" onClick={send} disabled={sending || !text.trim()}>
            {sending ? t("Wird gesendet ...", "Sending ...") : t(`Jetzt per ${name} senden`, `Send on ${name} now`)}
          </button>
        </>
      ) : (
        <p className={styles.syncHint}>{t(messages.window_closed[0], messages.window_closed[1])}</p>
      )}
      {notice ? <p role="status">{notice}</p> : null}
    </div>
  );
}

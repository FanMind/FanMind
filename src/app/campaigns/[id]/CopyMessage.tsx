"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import dashboardStyles from "../../dashboard/dashboard.module.css";
import styles from "../campaigns.module.css";

/** The text can be changed for this fan before copying; the change is not stored. */
export function CopyMessage({
  href,
  locale,
  message,
  name,
}: {
  href: string;
  locale: FanMindLanguage;
  message: string;
  name: string;
}) {
  const t = (de: string, en: string) => (locale === "en" ? en : de);
  const text = useRef<HTMLTextAreaElement>(null);
  const [result, setResult] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text.current?.value ?? "");
      setResult(t("Kopiert.", "Copied."));
    } catch {
      text.current?.select();
      setResult(t("Bitte den markierten Text selbst kopieren.", "Please copy the selected text yourself."));
    }
  }

  return (
    <>
      <textarea
        aria-label={t(`Nachricht für ${name}`, `Message for ${name}`)}
        className={styles.message}
        defaultValue={message}
        onChange={() => setResult("")}
        ref={text}
        rows={4}
      />
      <div className={styles.actions}>
        <button className={dashboardStyles.secondaryButton} onClick={copy} type="button">
          {t("Text kopieren", "Copy text")}
        </button>
        <Link className={dashboardStyles.secondaryButton} href={href} target="_blank">
          {t("Fan öffnen", "Open fan")}
        </Link>
        <span aria-live="polite" className={styles.note}>{result}</span>
      </div>
    </>
  );
}

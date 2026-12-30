"use client";

import { useEffect, useState } from "react";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { st } from "@/lib/settingsCopy";
import dashboardStyles from "../dashboard/dashboard.module.css";

type ReferralCopyButtonProps = {
  value: string | null | undefined;
  label: string;
  locale?: FanMindLanguage;
};

export function ReferralCopyButton(props: ReferralCopyButtonProps) {
  return <CopyControl key={props.value} {...props} />;
}

function CopyControl({ value, label, locale = "de" }: ReferralCopyButtonProps) {
  const [status, setStatus] = useState<"idle" | "pending" | "copied" | "error">("idle");

  useEffect(() => {
    if (status !== "copied") return;
    const timeout = window.setTimeout(() => setStatus("idle"), 1800);
    return () => window.clearTimeout(timeout);
  }, [status]);

  async function copyValue() {
    if (!value?.trim() || status === "pending") return;
    setStatus("pending");
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
  }

  return (
    <>
      <button className={dashboardStyles.referralCopyButton} type="button" onClick={copyValue} disabled={!value?.trim()}>
        {label}
      </button>
      <span role="status">
        {status === "copied" && st(locale, "Kopiert")}
        {status === "error" && st(locale, "Kopieren fehlgeschlagen. Bitte den Wert im Feld markieren und manuell kopieren.")}
      </span>
      {status === "error" && (
        <input aria-label={`${label} ${st(locale, "(manuell)")}`} readOnly value={value ?? ""} onFocus={event => event.currentTarget.select()} />
      )}
    </>
  );
}

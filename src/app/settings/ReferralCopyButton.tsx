"use client";

import { useEffect, useState } from "react";
import dashboardStyles from "../dashboard/dashboard.module.css";

type ReferralCopyButtonProps = {
  value: string | null | undefined;
  label: string;
};

export function ReferralCopyButton(props: ReferralCopyButtonProps) {
  return <CopyControl key={props.value} {...props} />;
}

function CopyControl({ value, label }: ReferralCopyButtonProps) {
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
        {status === "copied" && "Kopiert"}
        {status === "error" && "Kopieren fehlgeschlagen. Bitte den Wert im Feld markieren und manuell kopieren."}
      </span>
      {status === "error" && (
        <input aria-label={`${label} (manuell)`} readOnly value={value ?? ""} onFocus={event => event.currentTarget.select()} />
      )}
    </>
  );
}

"use client";

import { useState } from "react";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { st } from "@/lib/settingsCopy";
import styles from "./BillingCheckoutButton.module.css";

export function BillingPortalButton({ locale = "de" }: { locale?: FanMindLanguage }) {
  const t = (text: string) => st(locale, text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function openPortal() {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/billing/portal", { method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: "{}" });
      const payload = await response.json() as { url?: string };
      const url = new URL(payload.url ?? "");
      if (!response.ok || url.origin !== "https://billing.stripe.com" || url.username || url.password) throw new Error();
      window.location.assign(url.href);
    } catch { setError(true); } finally { setBusy(false); }
  }
  return <div className={styles.wrap}>
    <button type="button" className={styles.button} onClick={openPortal} disabled={busy}>
      {t(busy ? "Rechnungsportal wird geöffnet …" : "Rechnungsportal in der Stripe-Sandbox öffnen")}
    </button>
    {error ? <p className={styles.error} role="alert">{t("Das Rechnungsportal konnte nicht geöffnet werden. Bitte erneut versuchen.")}</p> : null}
  </div>;
}

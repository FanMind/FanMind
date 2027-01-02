"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../billing/adminBilling.module.css";

type NotificationActionsProps = {
  item: { id: string; title: string; read_at: string | null; acknowledged_at: string | null };
  /** Loads the surrounding list again; without it the page reloads its data. */
  onUpdated?: () => Promise<void>;
};

export function NotificationActions({ item, onUpdated }: NotificationActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function update(acknowledge: boolean) {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/admin/notifications/${item.id}/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acknowledge }),
      });
      if (!response.ok) throw new Error("notification_update_failed");
    } catch {
      setFailed(true);
      setBusy(false);
      return;
    }
    // Saved. A failed reload of the list is not a failed confirmation.
    if (onUpdated) await onUpdated().catch(() => undefined);
    else router.refresh();
    setBusy(false);
  }

  return (
    <div className={styles.actions}>
      <button type="button" className={styles.buttonSecondary} onClick={() => update(false)} disabled={busy || Boolean(item.read_at)}>
        {item.read_at ? "Gelesen" : "Als gelesen markieren"}
      </button>
      <button type="button" className={styles.buttonPrimary} onClick={() => update(true)} disabled={busy || Boolean(item.acknowledged_at)}>
        {item.acknowledged_at ? "Quittiert" : "Quittieren"}
      </button>
      {failed ? (
        <p role="alert" className={styles.badgeBad}>Nicht gespeichert. Bitte versuche es noch einmal.</p>
      ) : null}
    </div>
  );
}

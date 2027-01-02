"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../billing/adminBilling.module.css";

type NotificationActionsProps = {
  item: { id: string; title: string; updated_at: string; read_at: string | null; acknowledged_at: string | null };
  /** Also loads a list that the page itself does not hold, such as the menu. */
  onUpdated?: () => Promise<void>;
};

export function NotificationActions({ item, onUpdated }: NotificationActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"failed" | "changed" | null>(null);

  async function update(acknowledge: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(`/api/admin/notifications/${item.id}/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acknowledge, seenUntil: item.updated_at }),
      });
      // It changed meanwhile: nothing was confirmed, show the new state.
      if (response.status === 409) setProblem("changed");
      else if (!response.ok) throw new Error("notification_update_failed");
    } catch {
      setProblem("failed");
      setBusy(false);
      return;
    }
    // A failed reload of the list is not a failed confirmation.
    if (onUpdated) await onUpdated().catch(() => undefined);
    router.refresh();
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
      {problem ? (
        <p role="alert" className={styles.badgeBad}>{problem === "changed" ? "Nicht gespeichert. Die Meldung hat sich geändert oder wurde schon quittiert. Hier steht jetzt der neue Stand." : "Nicht gespeichert. Bitte versuche es noch einmal."}</p>
      ) : null}
    </div>
  );
}

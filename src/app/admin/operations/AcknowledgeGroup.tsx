"use client";

import { useFormStatus } from "react-dom";
import styles from "../billing/adminBilling.module.css";
import { acknowledgeWarningsAction } from "./actions";

/** Locked while it is being saved, so a second click cannot send it again. */
function ConfirmButton({ count }: { count: number }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={styles.buttonPrimary} disabled={pending}>
      {pending ? "Wird gespeichert …" : `Ja, alle ${count} quittieren`}
    </button>
  );
}

export function AcknowledgeGroup({ ids, severity, seenUntil }: { ids: string[]; severity: string; seenUntil: string }) {
  return (
    <details className={styles.confirmGroup}>
      <summary>
        <span data-when="closed">Alle {ids.length} quittieren</span>
        <span data-when="open">Abbrechen</span>
      </summary>
      <form action={acknowledgeWarningsAction}>
        <input type="hidden" name="ids" value={ids.join(",")} />
        <input type="hidden" name="severity" value={severity} />
        <input type="hidden" name="seenUntil" value={seenUntil} />
        <input type="hidden" name="confirmed" value="yes" />
        <p>Diese {ids.length} Meldungen gelten danach als erledigt. Gelöscht wird nichts, und neue Meldungen bleiben offen.</p>
        <ConfirmButton count={ids.length} />
      </form>
    </details>
  );
}

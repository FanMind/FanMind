export type DailyStatus = { enabled: boolean; cleanupRequired: boolean; neverSet: boolean };

const CLEANUP_OPEN = "Daily ist ausgeschaltet, aber offene Zahlungslinks müssen noch vollständig gesperrt werden. Bitte führe die Sperrung erneut aus.";

/** What the admin reads above the settings; null when there is nothing to say. Names only the state that really applies. */
export function dailyMessage(result: string | undefined, { enabled, cleanupRequired, neverSet }: DailyStatus): string | null {
  const still = enabled ? "an" : "aus";
  if (result === "failed") return `Nicht gespeichert. Daily ist noch ${still}.`;
  if (result === "busy") return `Nicht gespeichert, weil Daily gerade an anderer Stelle geändert wird. Daily ist jetzt ${still}.`;
  if (result === "enabled" && enabled) return "Daily-Beta ist für neue Anmeldungen eingeschaltet.";
  if (neverSet) return "Für Daily ist hier noch nichts gespeichert, deshalb ist es aus. Klicke bei Daily einmal auf „Offene Daily-Zahlungslinks sperren“, bevor du es einschaltest.";
  if (cleanupRequired || result === "disabled_cleanup_required") return CLEANUP_OPEN;
  if (result === "not_ready") return "Freigabe blockiert: Daily-Provisioning oder Stripe-/Webhook-Konfiguration ist noch nicht vollständig bereit.";
  if (!result) return null;
  return enabled ? "Daily-Beta ist für neue Anmeldungen eingeschaltet." : "Daily-Beta ist für neue Anmeldungen ausgeschaltet. Bestehende Daily-Abos laufen weiter.";
}

/** A change that worked, but whose history entry did not. */
export const withHistoryNote = (text: string, historyFailed: boolean) =>
  historyFailed ? `${text} Nur der Eintrag unter „Letzte Änderungen“ hat nicht geklappt.` : text;

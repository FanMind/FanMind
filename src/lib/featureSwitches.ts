import "server-only";

import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Finished parts of the app that a platform admin turns on and off on
 * /admin/funktionen. To add a switch, add an entry here and ask
 * `isFeatureOn("<key>")` where the part is shown or written.
 */
export const featureSwitches = {
  fanLists: {
    name: "Fan-Listen",
    description:
      "Fertige Listen auf der Fan-Seite, zum Beispiel neue oder lange stille Fans, und eigene Listen für mehrere Fans auf einmal.",
    tables: [],
  },
  ownAnalytics: {
    name: "Auswertungen",
    description: "Zahlen und Verläufe aus den eigenen Fans, Nachrichten und Follow-ups.",
    tables: [],
  },
  campaigns: {
    name: "Kampagnen",
    description: "Ein Text für eine Gruppe von Fans. FanMind sendet nichts, der Kunde verschickt jede Nachricht selbst.",
    /** supabase/controlled/workspace_campaigns.sql */
    tables: ["workspace_campaigns", "workspace_campaign_recipients"],
  },
} as const satisfies Record<string, { name: string; description: string; tables: readonly string[] }>;

export type FeatureKey = keyof typeof featureSwitches;
type SavedSwitch = { enabled: boolean; updatedAt: string; updatedBy: string };
type SavedSwitches = Partial<Record<FeatureKey, SavedSwitch>>;

export function isFeatureKey(value: unknown): value is FeatureKey {
  return typeof value === "string" && Object.hasOwn(featureSwitches, value);
}

/** Next to the runtime settings file, so the choice survives a release. */
function switchesPath(): string {
  const settings = process.env.FANMIND_RUNTIME_SETTINGS_FILE?.trim();
  const folder = settings
    ? path.dirname(settings)
    : process.env.NODE_ENV === "production"
      ? "/var/www/fanmind"
      : /* turbopackIgnore: true */ process.cwd();
  return path.join(/* turbopackIgnore: true */ folder, ".fanmind-feature-switches.json");
}

/** Empty if nothing was ever saved; throws if the file cannot be read. */
function readSwitches(): SavedSwitches {
  let text: string;
  try {
    text = readFileSync(/* turbopackIgnore: true */ switchesPath(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
  const saved: unknown = JSON.parse(text);
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) throw new Error("feature_switches_invalid");
  return saved as SavedSwitches;
}

/** Null if the saved switches cannot be read; every feature is off then. */
export function getSavedSwitches(): SavedSwitches | null {
  try {
    return readSwitches();
  } catch {
    return null;
  }
}

/** Off unless a platform admin turned it on: missing or unreadable settings mean off. */
export function isFeatureOn(key: FeatureKey): boolean {
  return getSavedSwitches()?.[key]?.enabled === true;
}

/**
 * Reading, changing and replacing the file happens without a pause, so two
 * admins at once cannot undo each other. Production runs one process.
 */
export function saveFeatureSwitch(key: FeatureKey, enabled: boolean, updatedBy: string): void {
  // An unreadable file means "all off" already; saving starts a new one.
  const switches = getSavedSwitches() ?? {};
  switches[key] = { enabled, updatedAt: new Date().toISOString(), updatedBy };
  const target = switchesPath();
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    writeFileSync(/* turbopackIgnore: true */ temporary, `${JSON.stringify(switches, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    renameSync(/* turbopackIgnore: true */ temporary, target);
  } finally {
    rmSync(/* turbopackIgnore: true */ temporary, { force: true });
  }
}

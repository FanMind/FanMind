import "server-only";

import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

type FeatureSwitch = {
  name: string;
  description: string;
  /** What customers notice, shown before the admin confirms. */
  whenOn: string;
  whenOff: string;
  tables: readonly string[];
  /** On without a saved choice. Without this line a switch starts off. */
  startsOn?: true;
};

/**
 * Switches a platform admin turns on and off on /admin/settings. To add one,
 * add an entry here and ask `isFeatureOn("<key>")` where the part is shown or
 * written. A switch never replaces a server setting: both must allow the part.
 */
export const featureSwitches = {
  aiReplies: {
    name: "KI für alle Kunden",
    description: "Antwortvorschläge, Auswertungen und KI-Hilfe. Zum schnellen Abschalten bei einem Problem oder hohen Kosten.",
    whenOn: "Alle Kunden können die KI sofort wieder nutzen. Dadurch entstehen wieder KI-Kosten.",
    whenOff: "Kein Kunde bekommt mehr Antwortvorschläge oder KI-Auswertungen, auch zahlende nicht. Alles andere geht weiter.",
    tables: [],
    startsOn: true,
  },
  publicHelp: {
    name: "KI-Hilfe für Besucher",
    description: "Der Hilfe-Chat, den Besucher ohne Anmeldung nutzen können.",
    whenOn: "Besucher bekommen wieder Antworten. Dadurch entstehen wieder KI-Kosten.",
    whenOff: "Besucher bekommen im Hilfe-Chat keine Antwort mehr.",
    tables: [],
    startsOn: true,
  },
  publicDemo: {
    name: "Kostenlose Demo",
    description: "Der Testbereich ohne Registrierung.",
    whenOn: "Jeder Besucher kann wieder eine Demo starten.",
    whenOff: "Niemand kann mehr eine neue Demo starten. Laufende Demos enden wie gewohnt.",
    tables: [],
    startsOn: true,
  },
} as const satisfies Record<string, FeatureSwitch>;

/** Amounts a platform admin changes on /admin/settings, in whole units. */
export const adminNumbers = {
  aiMonthlyWarningUsd: {
    name: "Warnung bei KI-Kosten",
    description: "Unter Geld, KI-Kosten, erscheint eine Warnung, wenn sich der Monat diesem Betrag nähert. Abgeschaltet wird nichts.",
    unit: "US-Dollar",
    min: 1,
    max: 10_000,
  },
} as const;

export type FeatureKey = keyof typeof featureSwitches;
export type AdminNumberKey = keyof typeof adminNumbers;
type Saved = { updatedAt: string; updatedBy: string };
type SavedSwitches = Partial<Record<FeatureKey, Saved & { enabled: boolean }> & Record<AdminNumberKey, Saved & { value: number }>>;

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

function startsOn(key: FeatureKey): boolean {
  return (featureSwitches[key] as FeatureSwitch).startsOn === true;
}

/** Without a saved choice the start value counts. Unreadable settings mean off. */
export function isFeatureOn(key: FeatureKey): boolean {
  const saved = getSavedSwitches();
  if (!saved) return false;
  return Object.hasOwn(saved, key) ? saved[key]?.enabled === true : startsOn(key);
}

export function isAdminNumberKey(value: unknown): value is AdminNumberKey {
  return typeof value === "string" && Object.hasOwn(adminNumbers, value);
}

/** A whole number inside the allowed range, otherwise null. */
export function parseAdminNumber(key: AdminNumberKey, value: unknown): number | null {
  const number = typeof value === "string" && /^\d{1,6}$/u.test(value.trim()) ? Number(value) : value;
  const { min, max } = adminNumbers[key];
  return typeof number === "number" && Number.isInteger(number) && number >= min && number <= max ? number : null;
}

/** Null without a usable saved amount; the caller then keeps its server setting. */
export function getAdminNumber(key: AdminNumberKey): number | null {
  return parseAdminNumber(key, getSavedSwitches()?.[key]?.value);
}

/**
 * Reading, changing and replacing the file happens without a pause, so two
 * admins at once cannot undo each other. Production runs one process.
 */
function save(change: SavedSwitches, updatedBy: string): void {
  // An unreadable file meant "all off". Starting a new one must not turn on
  // what starts on, so that state is written down.
  const switches: SavedSwitches = getSavedSwitches() ?? Object.fromEntries(
    (Object.keys(featureSwitches) as FeatureKey[]).filter(startsOn)
      .map((key) => [key, { enabled: false, updatedAt: new Date().toISOString(), updatedBy }]),
  );
  Object.assign(switches, change);
  const target = switchesPath();
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    writeFileSync(/* turbopackIgnore: true */ temporary, `${JSON.stringify(switches, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    renameSync(/* turbopackIgnore: true */ temporary, target);
  } finally {
    rmSync(/* turbopackIgnore: true */ temporary, { force: true });
  }
}

export function saveFeatureSwitch(key: FeatureKey, enabled: boolean, updatedBy: string): void {
  save({ [key]: { enabled, updatedAt: new Date().toISOString(), updatedBy } }, updatedBy);
}

export function saveAdminNumber(key: AdminNumberKey, value: number, updatedBy: string): void {
  if (parseAdminNumber(key, value) === null) throw new Error("admin_number_out_of_range");
  save({ [key]: { value, updatedAt: new Date().toISOString(), updatedBy } }, updatedBy);
}

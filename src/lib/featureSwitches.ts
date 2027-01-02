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
    description: "Antwortvorschläge, Auswertungen, KI-Antworten im Website-Chat der Kunden und KI-Hilfe. Zum schnellen Abschalten bei einem Problem oder hohen Kosten.",
    whenOn: "Alle Kunden können die KI sofort wieder nutzen, auch im Website-Chat und in der Hilfe. Dadurch entstehen wieder KI-Kosten.",
    whenOff: "Kein Kunde bekommt mehr Antwortvorschläge oder KI-Auswertungen, auch zahlende nicht. Auch der Website-Chat der Kunden und der Hilfe-Chat für Besucher antworten nicht mehr mit KI. Angemeldete Kunden bekommen in der Hilfe nur noch gespeicherte Antworten.",
    tables: [],
    startsOn: true,
  },
  publicHelp: {
    name: "KI-Hilfe für Besucher",
    description: "Der Hilfe-Chat, den Besucher ohne Anmeldung nutzen können. Die Hilfe für angemeldete Kunden läuft davon unabhängig.",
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
  fanLists: {
    name: "Fan-Listen",
    description: "Fertige Listen auf der Fan-Seite, zum Beispiel neue oder lange stille Fans, und eigene Listen für mehrere Fans auf einmal.",
    whenOn: "Alle Kunden sehen die Listen auf der Fan-Seite.",
    whenOff: "Kein Kunde sieht die Listen mehr. Tags, die schon vergeben sind, bleiben erhalten.",
    tables: [],
  },
  ownAnalytics: {
    name: "Auswertungen",
    description: "Zahlen und Verläufe aus den eigenen Fans, Nachrichten und Follow-ups.",
    whenOn: "Alle Kunden sehen die Auswertungen im Menü.",
    whenOff: "Kein Kunde sieht die Auswertungen mehr. Es geht nichts verloren.",
    tables: [],
  },
  campaigns: {
    name: "Kampagnen",
    description: "Ein Text für eine Gruppe von Fans. FanMind sendet nichts, der Kunde verschickt jede Nachricht selbst.",
    whenOn: "Alle Kunden sehen die Kampagnen im Menü und können eigene anlegen.",
    whenOff: "Kein Kunde kann Kampagnen mehr öffnen oder anlegen. Gespeicherte Kampagnen bleiben erhalten.",
    // supabase/controlled/workspace_campaigns.sql
    tables: ["workspace_campaigns", "workspace_campaign_recipients"],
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
type SavedSwitches = Partial<Record<FeatureKey, Saved & { enabled: boolean }> & Record<AdminNumberKey, Saved & { value: number | null }>>;

export function isFeatureKey(value: unknown): value is FeatureKey {
  return typeof value === "string" && Object.hasOwn(featureSwitches, value);
}

/** Next to the runtime settings file, so the choice survives a release. */
function switchesPath(): string {
  const settings = process.env.FANMIND_RUNTIME_SETTINGS_FILE?.trim();
  // The test site runs on the same server and must never share the live choice.
  const folder = settings
    ? path.dirname(settings)
    : process.env.NODE_ENV !== "production"
      ? /* turbopackIgnore: true */ process.cwd()
      : process.env.FANMIND_RUNTIME_ENVIRONMENT?.trim().toLowerCase() === "staging"
        ? "/var/www/fanmind-staging"
        : "/var/www/fanmind";
  return path.join(/* turbopackIgnore: true */ folder, ".fanmind-feature-switches.json");
}

/** `damaged` is proven by the content; `unreadable` may be over in a moment. */
export type SwitchFileProblem = "unreadable" | "damaged" | "lost";
type SwitchFile = { exists: boolean; saved: SavedSwitches | null; problem: SwitchFileProblem | null };

// The last good content, shared by all parts of this server process.
const memory = ((globalThis as Record<symbol, unknown>)[Symbol.for("fanmind.feature-switches")] ??= { saved: {}, problem: {}, heldOff: new Set() }) as {
  saved: Record<string, SavedSwitches | undefined>;
  /** Turned off although saving failed: off until a save works or a restart. */
  heldOff: Set<FeatureKey>;
  problem: Record<string, SwitchFileProblem | null | undefined>;
};

function readFile(file: string): { text: string } | { missing: boolean } {
  try {
    return { text: readFileSync(/* turbopackIgnore: true */ file, "utf8") };
  } catch (error) {
    return { missing: (error as NodeJS.ErrnoException).code === "ENOENT" };
  }
}

function parseSwitches(text: string): SavedSwitches | null {
  try {
    const saved: unknown = JSON.parse(text);
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved as SavedSwitches : null;
  } catch {
    return null;
  }
}

/** With a problem the last good choice stays in force, or null if there is none. */
function readSwitches(): SwitchFile {
  const file = switchesPath();
  const read = readFile(file);
  const saved = "text" in read ? parseSwitches(read.text) : null;
  const last = memory.saved[file];
  let result: SwitchFile;
  if (saved) {
    memory.saved[file] = saved;
    result = { exists: true, saved, problem: null };
  } else if ("text" in read) {
    result = { exists: true, saved: last ?? null, problem: "damaged" };
  } else if (read.missing) {
    result = { exists: false, saved: last ?? {}, problem: last ? "lost" : null };
  } else {
    result = { exists: true, saved: last ?? null, problem: "unreadable" };
  }
  if (result.problem && memory.problem[file] !== result.problem) console.error(`feature_switches_${result.problem}`);
  memory.problem[file] = result.problem;
  return result;
}

/** Null if the choice was never readable; every feature is off then. */
export function getSavedSwitches(): SavedSwitches | null {
  return readSwitches().saved;
}

export function getSwitchFileState(): Pick<SwitchFile, "exists" | "problem"> {
  const { exists, problem } = readSwitches();
  return { exists, problem };
}

function startsOn(key: FeatureKey): boolean {
  return (featureSwitches[key] as FeatureSwitch).startsOn === true;
}

export function isHeldOff(key: FeatureKey): boolean {
  return memory.heldOff.has(key);
}

export function hasUnsavedSwitches(): boolean {
  return memory.heldOff.size > 0;
}

/** Without a saved choice the start value counts. Never readable means off. */
export function isFeatureOn(key: FeatureKey): boolean {
  if (memory.heldOff.has(key)) return false;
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
 * Throws `feature_switches_<problem>` when saving could overwrite a good file.
 */
function save(change: SavedSwitches, updatedBy: string, replacesDamaged: boolean): void {
  const { saved, problem } = readSwitches();
  if (problem === "unreadable" || (problem === "damaged" && !replacesDamaged)) throw new Error(`feature_switches_${problem}`);
  // Without a last good choice everything was off. A new file must not turn on
  // what starts on, so that state is written down.
  const switches: SavedSwitches = {
    ...(saved ?? Object.fromEntries(
      (Object.keys(featureSwitches) as FeatureKey[]).filter(startsOn)
        .map((key) => [key, { enabled: false, updatedAt: new Date().toISOString(), updatedBy }]),
    )),
    ...Object.fromEntries([...memory.heldOff].map((key) => [key, { enabled: false, updatedAt: new Date().toISOString(), updatedBy }])),
    ...change,
  };
  const target = switchesPath();
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    writeFileSync(/* turbopackIgnore: true */ temporary, `${JSON.stringify(switches, null, 2)}\n`, { flag: "wx", mode: 0o600 });
    renameSync(/* turbopackIgnore: true */ temporary, target);
    memory.saved[target] = switches;
    memory.heldOff.clear();
  } finally {
    rmSync(/* turbopackIgnore: true */ temporary, { force: true });
  }
}

/** Turning off always works: if it cannot be saved, it holds until a restart. */
export function saveFeatureSwitch(key: FeatureKey, enabled: boolean, updatedBy: string): "saved" | "until_restart" {
  try {
    save({ [key]: { enabled, updatedAt: new Date().toISOString(), updatedBy } }, updatedBy, true);
    return "saved";
  } catch (error) {
    if (enabled) throw error;
    memory.heldOff.add(key);
    console.error("feature_switch_off_not_saved");
    return "until_restart";
  }
}

/** What counts right now, as the admin sees it. */
export function currentSwitchState(): Record<FeatureKey | AdminNumberKey, boolean | number | null> {
  return Object.fromEntries([
    ...(Object.keys(featureSwitches) as FeatureKey[]).map((key) => [key, isFeatureOn(key)]),
    ...(Object.keys(adminNumbers) as AdminNumberKey[]).map((key) => [key, getAdminNumber(key)]),
  ]);
}

/** Writes down what counts right now, so that nothing is left to a start value. */
export function confirmSwitches(updatedBy: string): void {
  const saved = getSavedSwitches() ?? {};
  const entry = { updatedAt: new Date().toISOString(), updatedBy };
  save(Object.fromEntries(Object.entries(currentSwitchState()).filter(([key]) => !Object.hasOwn(saved, key))
    .map(([key, value]) => [key, typeof value === "boolean" ? { enabled: value, ...entry } : { value, ...entry }])), updatedBy, true);
}

export function saveAdminNumber(key: AdminNumberKey, value: number, updatedBy: string): void {
  if (parseAdminNumber(key, value) === null) throw new Error("admin_number_out_of_range");
  save({ [key]: { value, updatedAt: new Date().toISOString(), updatedBy } }, updatedBy, false);
}

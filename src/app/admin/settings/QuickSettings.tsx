import {
  adminNumbers,
  currentSwitchState,
  featureSwitches,
  getAdminNumber,
  getSavedSwitches,
  isFeatureOn,
  isHeldOff,
  type AdminNumberKey,
  type FeatureKey,
} from "@/lib/featureSwitches";
import { getSwitchHistory, SWITCHES_CONFIRMED, type SwitchHistoryEntry } from "@/lib/operations";
import { confirmSwitchesAction, saveAdminNumberAction, switchFeatureAction } from "./actions";
import styles from "./quickSettings.module.css";
import { channelStatus, type ServerStatus } from "./serverStatus";
import { findSwitchProblem, type SwitchProblem } from "./switchProblem";
import { featureBlockedReason } from "./switchReadiness";

const results: Record<string, { text: string; ok?: true }> = {
  on: { text: "Eingeschaltet. Es gilt ab sofort.", ok: true },
  off: { text: "Ausgeschaltet. Es gilt ab sofort, gespeicherte Daten bleiben erhalten.", ok: true },
  off_unsaved: { text: "Ausgeschaltet, aber nicht gespeichert. Es gilt nur, bis der Server neu startet." },
  saved: { text: "Gespeichert.", ok: true },
  confirmed: { text: "Der Stand ist gespeichert.", ok: true },
  changed: { text: "Der Stand hat sich inzwischen geändert. Bitte prüfe ihn noch einmal." },
  not_ready: { text: "Nicht eingeschaltet, weil dafür noch etwas fehlt. Der Grund steht beim Schalter." },
  range: { text: "Nicht gespeichert. Bitte gib eine ganze Zahl im erlaubten Bereich ein." },
  failed: { text: "Nicht gespeichert. Bitte versuche es noch einmal." },
  unreadable: { text: "Nicht gespeichert, weil die Schalter gerade nicht lesbar sind. Bitte versuche es gleich noch einmal." },
  damaged: { text: "Nicht gespeichert. Bitte prüfe zuerst die Schalter und stelle einen davon neu ein." },
  invalid: { text: "Es wurde nichts geändert." },
};

const problems: Record<SwitchProblem, string> = {
  unreadable: "Die gespeicherten Schalter sind gerade nicht lesbar. Einschalten und Speichern geht erst wieder, wenn sie lesbar sind. Ausschalten geht, gilt dann aber nur bis zum Neustart des Servers.",
  damaged: "Die gespeicherten Schalter sind beschädigt. Bitte prüfe alle Werte und übernimm den Stand oder stelle einen Schalter neu ein.",
  unsaved: "Ein ausgeschalteter Schalter ist noch nicht gespeichert und wäre nach einem Neustart wieder an. Bitte übernimm den Stand.",
  on_again: "Ein Schalter, den du ausgeschaltet hattest, ist nach einem Neustart des Servers wieder an, denn das Ausschalten war nicht gespeichert. Bitte prüfe alle Schalter und übernimm dann den Stand.",
  lost: "Gespeicherte Einstellungen sind verloren gegangen. Was du ausgeschaltet hattest, kann wieder an sein. Bitte prüfe alle Werte und übernimm dann den Stand.",
};

const groups: Array<{ title: string; switches: FeatureKey[]; numbers: AdminNumberKey[] }> = [
  { title: "KI", switches: ["aiReplies", "publicHelp"], numbers: ["aiMonthlyWarningUsd"] },
  { title: "Anmeldung", switches: ["publicDemo"], numbers: [] },
  { title: "Neue Bereiche für Kunden", switches: ["fanLists", "ownAnalytics", "campaigns"], numbers: [] },
];

const changedAt = new Intl.DateTimeFormat("de-AT", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Vienna" });

function lastChange(value?: string) {
  const date = new Date(value ?? "");
  return Number.isNaN(date.getTime()) ? null : `Zuletzt geändert: ${changedAt.format(date)}`;
}

/** Opens the question below it; once open, the same button closes it again. */
function ChangeButton({ label, about }: { label: string; about: string }) {
  return (
    <summary>
      <span className={styles.whenClosed}>{label}<span className={styles.hidden}>: {about}</span></span>
      <span className={styles.whenOpen}>Abbrechen</span>
    </summary>
  );
}

async function SwitchRow({ feature, saved }: { feature: FeatureKey; saved?: { enabled: boolean; updatedAt: string } }) {
  const { name, description, whenOn, whenOff } = featureSwitches[feature];
  const on = isFeatureOn(feature);
  const blocked = await featureBlockedReason(feature);
  const changed = lastChange(saved?.updatedAt);
  const verb = on ? "ausschalten" : "einschalten";

  return (
    <li className={styles.row}>
      <div>
        <h3>{name}</h3>
        <p>{description}</p>
        {blocked ? <p className={styles.reason}>{blocked}</p> : null}
        {isHeldOff(feature) ? <p className={styles.reason}>Nicht gespeichert, gilt nur bis zum Neustart des Servers.</p> : null}
        {changed ? <small>{changed}</small> : null}
      </div>
      <strong className={styles.state} data-state={blocked ? "blocked" : on ? "on" : "off"}>
        {blocked ? "Gesperrt" : on ? "An" : "Aus"}
      </strong>
      {!blocked || saved?.enabled === true ? (
        <details className={styles.change}>
          <ChangeButton label={on ? "Ausschalten" : "Einschalten"} about={name} />
          <form action={switchFeatureAction}>
            <input type="hidden" name="feature" value={feature} />
            <input type="hidden" name="enabled" value={on ? "false" : "true"} />
            <input type="hidden" name="confirmed" value="yes" />
            <p>{on ? whenOff : whenOn}</p>
            <button type="submit" data-danger={on || undefined}>Ja, {name} {verb}</button>
          </form>
        </details>
      ) : null}
    </li>
  );
}

function NumberRow({ number }: { number: AdminNumberKey }) {
  const { name, description, unit, min, max } = adminNumbers[number];
  const serverCents = Number(process.env.FANMIND_AI_ADMIN_MONTHLY_BUDGET_CENTS);
  const value = getAdminNumber(number) ?? (serverCents > 0 ? serverCents / 100 : null);

  return (
    <li className={styles.row}>
      <div>
        <h3>{name}</h3>
        <p>{description}</p>
      </div>
      <strong className={styles.state}>{value === null ? "Keine" : `${value.toLocaleString("de-AT")} ${unit}`}</strong>
      <details className={styles.change}>
        <ChangeButton label="Ändern" about={name} />
        <form action={saveAdminNumberAction}>
          <input type="hidden" name="number" value={number} />
          <label>
            {unit} im Monat, {min} bis {max.toLocaleString("de-AT")}
            <input name="value" type="number" inputMode="numeric" min={min} max={max} step={1} required defaultValue={value === null ? undefined : Math.round(value)} />
          </label>
          <button type="submit">Speichern</button>
        </form>
      </details>
    </li>
  );
}

function StatusRow({ name, text, state }: ServerStatus) {
  return (
    <li className={styles.row}>
      <div>
        <h3>{name}</h3>
        <p>{text}</p>
      </div>
      <strong className={styles.state} data-state={state}>{{ on: "An", off: "Aus", blocked: "Gesperrt" }[state]}</strong>
    </li>
  );
}

function historyValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "An" : "Aus";
  return typeof value === "number" ? value.toLocaleString("de-AT") : "Server-Einstellung";
}

function History({ entries }: { entries: SwitchHistoryEntry[] | null }) {
  const names: Record<string, { name: string } | undefined> = { ...featureSwitches, ...adminNumbers };
  return (
    <details className={styles.more}>
      <summary>Letzte Änderungen</summary>
      {entries?.length ? (
        <ul>
          {entries.map(({ id, created_at, actor_email, metadata }) => (
            <li key={id}>
              {changedAt.format(new Date(created_at))}: {metadata?.setting === SWITCHES_CONFIRMED ? "Stand übernommen" : <>{names[metadata?.setting ?? ""]?.name ?? "Einstellung"} von „{historyValue(metadata?.from)}“ auf „{historyValue(metadata?.to)}“{metadata?.saved === false ? " (nicht gespeichert, nur bis zum Neustart)" : ""}</>}, {actor_email ?? "Admin"}
            </li>
          ))}
        </ul>
      ) : <p>{entries ? "Noch nichts geändert." : "Gerade nicht abrufbar."}</p>}
    </details>
  );
}

export async function QuickSettings({
  result,
  historyFailed,
  sale,
}: {
  result?: string;
  historyFailed: boolean;
  sale: ServerStatus;
}) {
  const saved = getSavedSwitches();
  const [problem, history] = await Promise.all([findSwitchProblem(), getSwitchHistory()]);
  const message = result && Object.hasOwn(results, result) ? results[result] : null;

  return (
    <>
      {message ? (
        <p className={styles.message} data-ok={message.ok} role="status">
          {message.text}{historyFailed ? " Nur der Eintrag unter „Letzte Änderungen“ hat nicht geklappt." : ""}
        </p>
      ) : null}
      {problem ? (
        <div className={styles.message} role="alert">
          <p>{problems[problem]} {!saved ? "Zur Sicherheit ist gerade alles aus, was du hier schalten kannst." : problem === "unreadable" || problem === "damaged" ? "Bis dahin gilt die letzte bekannte Auswahl." : ""}</p>
          {problem === "unreadable" ? null : (
            <form action={confirmSwitchesAction}>
              <input type="hidden" name="shown" value={JSON.stringify(currentSwitchState())} />
              <button type="submit">Stand so übernehmen</button>
            </form>
          )}
        </div>
      ) : null}
      {groups.map(({ title, switches, numbers }) => (
        <section className={styles.group} key={title}>
          <h2>{title}</h2>
          <ul>
            {switches.map((key) => <SwitchRow key={key} feature={key} saved={saved?.[key]} />)}
            {numbers.map((key) => <NumberRow key={key} number={key} />)}
          </ul>
        </section>
      ))}
      <section className={styles.group}>
        <h2>Kanäle und Verkauf</h2>
        <p>Hier siehst du nur den Stand. Umgestellt wird beides erst nach den nötigen Prüfungen.</p>
        <ul>
          {[...channelStatus(), sale].map((row) => <StatusRow key={row.name} {...row} />)}
        </ul>
      </section>
      <History entries={history} />
    </>
  );
}

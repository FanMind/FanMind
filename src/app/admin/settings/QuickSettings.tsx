import { CAPACITY_COMMERCIAL_TERMS_VERSION } from "@/lib/capacityBillingTarget.mjs";
import { INSTAGRAM_ALL_WORKSPACES, isMetaChannelEnabled } from "@/lib/channelAvailability.mjs";
import {
  adminNumbers,
  featureSwitches,
  getAdminNumber,
  getSavedSwitches,
  isFeatureOn,
  type AdminNumberKey,
  type FeatureKey,
} from "@/lib/featureSwitches";
import { saveAdminNumberAction, switchFeatureAction } from "./actions";
import styles from "./quickSettings.module.css";
import { featureBlockedReason } from "./switchReadiness";

const results: Record<string, { text: string; ok?: true }> = {
  on: { text: "Eingeschaltet. Es gilt ab sofort.", ok: true },
  off: { text: "Ausgeschaltet. Es gilt ab sofort, gespeicherte Daten bleiben erhalten.", ok: true },
  saved: { text: "Gespeichert.", ok: true },
  not_ready: { text: "Nicht eingeschaltet, weil dafür noch etwas fehlt. Der Grund steht beim Schalter." },
  range: { text: "Nicht gespeichert. Bitte gib eine ganze Zahl im erlaubten Bereich ein." },
  failed: { text: "Nicht gespeichert. Bitte versuche es noch einmal." },
  invalid: { text: "Es wurde nichts geändert." },
};

const groups: Array<{ title: string; switches: FeatureKey[]; numbers: AdminNumberKey[] }> = [
  { title: "KI", switches: ["aiReplies", "publicHelp"], numbers: ["aiMonthlyWarningUsd"] },
  { title: "Anmeldung", switches: ["publicDemo"], numbers: [] },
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

function StatusRow({ name, text, state }: { name: string; text: string; state: "on" | "off" | "blocked" }) {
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

/** Channels and sales only show their state: their own checks decide, not this page. */
function channelRows() {
  const environment = process.env;
  const instagram = isMetaChannelEnabled(environment, "instagram");
  const facebook = isMetaChannelEnabled(environment, "facebook");
  const whatsapp = environment.FANMIND_WHATSAPP_ENABLED?.trim() === "true";
  const own = "Nur für freigegebene eigene Konten.";
  return [
    {
      name: "Instagram",
      on: instagram,
      text: environment.FANMIND_INSTAGRAM_WORKSPACE_ID === INSTAGRAM_ALL_WORKSPACES ? "Für alle Kunden." : own,
    },
    { name: "Facebook", on: facebook, text: "Nachrichten der verbundenen Facebook-Seite." },
    {
      name: "WhatsApp",
      on: whatsapp,
      text: environment.FANMIND_WHATSAPP_WORKSPACE_ID?.trim() ? own : "Für alle Kunden.",
    },
  ].map(({ name, on, text }) => ({ name, text: on ? text : "Am Server ausgeschaltet.", state: on ? "on" as const : "off" as const }));
}

export async function QuickSettings({
  result,
  sale,
}: {
  result?: string;
  sale: { capacityInstalled: boolean; package99Released: boolean; taxReady: boolean };
}) {
  const saved = getSavedSwitches();
  const message = result && Object.hasOwn(results, result) ? results[result] : null;
  const missing = [
    CAPACITY_COMMERCIAL_TERMS_VERSION === null ? "Zahlungsbedingungen" : null,
    sale.taxReady ? null : "Steuer",
    sale.capacityInstalled ? null : "KI-Guthaben in der Datenbank",
    sale.package99Released ? null : "Freigabe des Pakets",
  ].filter(Boolean);

  return (
    <>
      {message ? <p className={styles.message} data-ok={message.ok} role="status">{message.text}</p> : null}
      {saved ? null : (
        <p className={styles.message} role="alert">
          Die gespeicherten Schalter sind nicht lesbar. Zur Sicherheit ist gerade alles aus, was du hier schalten kannst.
        </p>
      )}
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
          {channelRows().map((row) => <StatusRow key={row.name} {...row} />)}
          {missing.length ? <StatusRow name="Paket 99 verkaufen" text={`Es fehlt noch: ${missing.join(", ")}.`} state="blocked" /> : null}
        </ul>
      </section>
    </>
  );
}

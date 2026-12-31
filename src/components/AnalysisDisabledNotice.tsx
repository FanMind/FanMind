import type { FanMindLanguage } from "@/lib/fanmindCopy";
import styles from "./AnalysisDisabledNotice.module.css";

const COPY = {
  de: {
    title: "Analysefunktionen sind deaktiviert",
    text: "Die Freigabe für die Analysefunktionen in deinem Arbeitsbereich ist nicht mehr gültig. Wir haben die Analysen deshalb deaktiviert. Deine gespeicherten Daten bleiben erhalten. Wenn du die Funktionen weiter nutzen möchtest, ist eine neue Bestätigung nötig:",
    dismiss: "Verstanden",
  },
  en: {
    title: "Analysis features are switched off",
    text: "The approval for the analysis features in your workspace is no longer valid, so we have switched the analyses off. Your stored data is kept. If you want to keep using these features, a new confirmation is required:",
    dismiss: "Got it",
  },
} as const;

export function AnalysisDisabledNotice({
  locale,
  dismissAction,
}: {
  locale: FanMindLanguage;
  dismissAction: () => Promise<void>;
}) {
  const copy = COPY[locale === "en" ? "en" : "de"];
  return (
    <section className={styles.notice} aria-labelledby="analysis-disabled-title">
      <div>
        <h2 id="analysis-disabled-title">{copy.title}</h2>
        <p>
          {copy.text} <a href="mailto:fanmind@fanmind.ch">fanmind@fanmind.ch</a>
        </p>
      </div>
      <form action={dismissAction}>
        <button type="submit">{copy.dismiss}</button>
      </form>
    </section>
  );
}

import Link from "next/link";
import styles from "@/app/dashboard/dashboard.module.css";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import {
  getFirstSteps,
  type FirstStep,
  type FirstStepContact,
  type FirstStepKey,
  type FirstStepSignals,
} from "@/lib/firstSteps";
import { wt } from "@/lib/workspaceCopy";

const stepCopy: Record<FirstStepKey, { title: string; text: string; action: string }> = {
  fan: {
    title: "Fan anlegen",
    text: "Ein Name reicht. Zum Ausprobieren bitte einen erfundenen Namen nehmen.",
    action: "Neuen Fan anlegen",
  },
  message: {
    title: "Nachricht eintragen",
    text: "Öffne den Fan, tippe auf „Nachricht eintragen“ und schreib hinein, was er dir geschrieben haben könnte.",
    action: "Fan öffnen",
  },
  reply: {
    title: "Antwort vorschlagen lassen",
    text: "Tippe beim Fan auf „KI-Vorschläge erzeugen“. Such dir eine Antwort aus und kopiere sie. FanMind verschickt nichts von selbst.",
    action: "Zum Fan",
  },
};

/** Shown for the message step while every fan belongs to a channel. */
const manualFanCopy = {
  title: stepCopy.message.title,
  text: "Von Hand geht das nur bei Fans mit der Quelle „Manuell / Sonstiges“. Leg dafür einen neuen Fan an.",
  action: stepCopy.fan.action,
};

/** `blocked`: something else comes first, so no step is marked as the next one. */
export function FirstStepsList({
  steps,
  locale,
  blocked = false,
}: {
  steps: FirstStep[];
  locale: FanMindLanguage;
  blocked?: boolean;
}) {
  const next = blocked ? undefined : steps.find((step) => !step.done);

  return (
    <ol className={styles.onboardingChecklist}>
      {steps.map((step, index) => {
        const copy = step.needsManualFan ? manualFanCopy : stepCopy[step.key];
        const isNext = step === next;
        const state = step.done ? "done" : isNext ? "next" : "recommended";
        // The fan form opens through :target, which next/link does not trigger.
        const ActionLink = step.href?.includes("#") ? "a" : Link;
        return (
          <li
            aria-current={isNext ? "step" : undefined}
            className={styles[`onboarding-${state}`]}
            key={step.key}
          >
            <div className={styles.onboardingStepIndex}>{index + 1}</div>
            <div>
              <div className={styles.onboardingStepHeader}>
                <h3>{wt(locale, copy.title)}</h3>
                <span>
                  {wt(locale, step.done ? "Erledigt" : isNext ? "Nächster Schritt" : "Danach")}
                </span>
              </div>
              {step.done ? null : <p>{wt(locale, copy.text)}</p>}
              {!step.done && step.href ? (
                <div className={styles.emptyActions}>
                  <ActionLink
                    className={isNext ? styles.primaryButton : styles.secondaryButton}
                    href={step.href}
                  >
                    {wt(locale, copy.action)}
                  </ActionLink>
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Start help for a new workspace. It disappears once all steps are done. */
export function FirstStepsCard({
  contacts,
  signals,
  locale,
}: {
  contacts: readonly FirstStepContact[];
  signals: FirstStepSignals;
  locale: FanMindLanguage;
}) {
  const steps = getFirstSteps(contacts, signals);
  const doneCount = steps.filter((step) => step.done).length;
  if (doneCount === steps.length) return null;

  return (
    <section className={styles.moduleCard} aria-labelledby="first-steps-title">
      <div className={styles.moduleHeader}>
        <div>
          <p className={styles.eyebrow}>{wt(locale, "Erste Schritte")}</p>
          <h2 id="first-steps-title">{wt(locale, "So funktioniert FanMind")}</h2>
        </div>
        <span>
          {locale === "en"
            ? `${doneCount} of ${steps.length} done`
            : `${doneCount} von ${steps.length} erledigt`}
        </span>
      </div>
      <FirstStepsList locale={locale} steps={steps} />
    </section>
  );
}

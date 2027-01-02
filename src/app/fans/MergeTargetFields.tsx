"use client";

import { useState } from "react";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt } from "@/lib/workspaceCopy";
import styles from "./fans.module.css";

type StatusChoice = { value: string; label: string };

/** The target of a merge and, when the two fans differ, the status that stays. */
export function MergeTargetFields({
  id,
  locale,
  selectedId,
  source,
  targets,
}: {
  id: string;
  locale: FanMindLanguage;
  selectedId: string;
  source: { name: string; status: StatusChoice };
  targets: Array<{ id: string; label: string; name: string; status: StatusChoice }>;
}) {
  const [targetId, setTargetId] = useState(selectedId);
  const target = targets.find((entry) => entry.id === targetId);

  return (
    <>
      <label htmlFor={id}>{wt(locale, "Ziel-Fan auswählen")}</label>
      <select
        id={id}
        name="target_contact_id"
        onChange={(event) => setTargetId(event.target.value)}
        required
        value={targetId}
      >
        <option value="" disabled>{wt(locale, "Nach Name/Handle auswählen")}</option>
        {targets.map((entry) => (
          <option key={entry.id} value={entry.id}>{entry.label}</option>
        ))}
      </select>
      {!target ? null : target.status.value === source.status.value ? (
        <>
          <input name="merge_status" type="hidden" value={target.status.value} />
          <p className={styles.fieldHint}>
            {wt(locale, "Status nach dem Zusammenführen:")} {target.status.label}
          </p>
        </>
      ) : (
        <fieldset className={styles.mergeStatus} key={target.id}>
          <legend>{wt(locale, "Die beiden haben einen unterschiedlichen Status. Welcher soll bleiben?")}</legend>
          {[
            { ...target.status, name: target.name, hint: "Ziel-Fan" },
            { ...source.status, name: source.name, hint: "Quelle" },
          ].map((choice) => (
            <label key={choice.value}>
              <input name="merge_status" required type="radio" value={choice.value} />
              <span>
                <strong>{choice.label}</strong> ({wt(locale, choice.hint)}: {choice.name})
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}

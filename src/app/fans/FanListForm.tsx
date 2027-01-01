"use client";

import { useRef } from "react";
import { useFormStatus } from "react-dom";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt } from "@/lib/workspaceCopy";
import dashboardStyles from "../dashboard/dashboard.module.css";
import { tagFans } from "./actions";
import styles from "./fans.module.css";

/** Own lists are tags: the boxes in the table belong to this form and show only while it is open. */
export function FanListForm({
  tagOptions,
  returnTo,
  locale,
}: {
  tagOptions: string[];
  returnTo: string;
  locale: FanMindLanguage;
}) {
  const form = useRef<HTMLFormElement>(null);
  const t = (text: string) => wt(locale, text);

  function selectAll() {
    const boxes = [...(form.current?.elements ?? [])].filter(
      (element): element is HTMLInputElement => element instanceof HTMLInputElement && element.type === "checkbox",
    );
    const checked = boxes.some((box) => !box.checked);
    for (const box of boxes) box.checked = checked;
  }

  return (
    <details className={styles.listForm} data-fan-list-form>
      <summary>{t("Eigene Liste bearbeiten")}</summary>
      <p className={styles.filterStatus}>
        {t("Wähle unten Fans aus und gib ihnen denselben Tag. Über den Tag-Filter findest du deine Liste wieder.")}
      </p>
      <form action={tagFans} className={styles.tagFilter} id="fan-list-form" ref={form}>
        <input name="return_to" type="hidden" value={returnTo} />
        <label htmlFor="fan-list-tag">{t("Name der Liste (Tag)")}</label>
        <input id="fan-list-tag" list="fan-list-tags" maxLength={40} name="tag" pattern="[^,]+" required />
        <datalist id="fan-list-tags">
          {tagOptions.map((tag) => (
            <option key={tag} value={tag} />
          ))}
        </datalist>
        <button className={dashboardStyles.secondaryButton} onClick={selectAll} type="button">
          {t("Alle angezeigten auswählen")}
        </button>
        <Buttons add={t("Auf die Liste setzen")} remove={t("Von der Liste nehmen")} />
      </form>
    </details>
  );
}

function Buttons({ add, remove }: { add: string; remove: string }) {
  const { pending } = useFormStatus();
  return (
    <>
      <button className={dashboardStyles.primaryButton} disabled={pending} name="intent" type="submit" value="add">
        {add}
      </button>
      <button className={dashboardStyles.secondaryButton} disabled={pending} name="intent" type="submit" value="remove">
        {remove}
      </button>
    </>
  );
}

"use client";

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { FormEvent, ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { localizedPath, type FanMindLanguage } from "@/lib/fanmindCopy";
import { manualSaveNotice } from "@/lib/manualEntry.mjs";
import dashboardStyles from "../../dashboard/dashboard.module.css";
import type { ManualSaveState } from "../manualSave";
import styles from "./fan-detail.module.css";

type Props = {
  save: (
    previousState: ManualSaveState,
    formData: FormData,
  ) => Promise<ManualSaveState>;
  contactId: string;
  locale: FanMindLanguage;
  /** Without a label the form is always open. */
  label?: ReactNode;
  submitLabel: string;
  footnote?: string;
  /** For editing: a reset would bring back the old select values. */
  keepValues?: boolean;
  detailsClassName?: string;
  formClassName?: string;
  buttonClassName?: string;
  children: ReactNode;
};

/** False for forms in a tab that is mounted but hidden behind another tab. */
export const FormTabActiveContext = createContext(true);

export function ManualSaveForm({
  save,
  contactId,
  locale,
  label,
  submitLabel,
  footnote,
  keepValues = false,
  detailsClassName = styles.inlineDisclosure,
  formClassName = styles.manualActionForm,
  buttonClassName = dashboardStyles.secondaryButton,
  children,
}: Props) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const savingRef = useRef(false);
  const editedWhileSavingRef = useRef(false);
  // The success message that is done: its tab or the window was left, or new
  // text was entered.
  // Errors are never put here.
  const [doneState, setDoneState] = useState<ManualSaveState>(null);
  const [state, submit, pending] = useActionState(
    async (
      previousState: ManualSaveState,
      formData: FormData,
    ): Promise<ManualSaveState> => {
      try {
        const result = await save(previousState, formData);
        // A form without a label keeps its text, so newer text is still unsaved.
        if (result?.ok && editedWhileSavingRef.current && (!label || keepValues)) {
          setDoneState(result);
        }
        return result;
      } catch (error) {
        unstable_rethrow(error);
        return { ok: false, code: "save_unconfirmed" };
      } finally {
        savingRef.current = false;
      }
    },
    null,
  );

  const active = useContext(FormTabActiveContext);
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    // Saved while the tab was hidden: the message waits for the next visit.
    if (!active) setDoneState(state);
  }
  const showSuccess = Boolean(state?.ok) && !pending && doneState !== state;

  useEffect(() => {
    if (!showSuccess) return;
    const wrapper = wrapperRef.current;
    const area = wrapper?.closest('[role="tabpanel"]') ?? wrapper;
    const finish = () => setDoneState(state);
    area?.addEventListener("input", finish);
    // Otherwise it would still be there after signing in again in another window.
    // Saved while the window was in the background: it waits for the next visit.
    window.addEventListener("blur", finish);
    return () => {
      area?.removeEventListener("input", finish);
      window.removeEventListener("blur", finish);
    };
  }, [showSuccess, state]);

  useEffect(() => {
    if (!state?.ok || !detailsRef.current) return;
    formRef.current?.reset();
    if (detailsRef.current.contains(document.activeElement)) {
      detailsRef.current.querySelector("summary")?.focus();
    }
    detailsRef.current.open = false;
  }, [state]);

  const notice =
    state && !pending ? manualSaveNotice(state.code, locale) : null;

  const submitByHand = (event: FormEvent<HTMLFormElement>) => {
    // React resets forms after an action, which would drop the text on
    // errors. Submitting by hand keeps the input until it is saved.
    event.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    editedWhileSavingRef.current = false;
    const formData = new FormData(event.currentTarget);
    startTransition(() => submit(formData));
  };

  const noteEdit = () => {
    editedWhileSavingRef.current = savingRef.current;
  };

  const fields = (
    <>
      <input name="contact_id" type="hidden" value={contactId} />
      {children}
      {notice && !state?.ok ? (
        <p className={dashboardStyles.error} role="alert">
          <strong>{notice}</strong>
          {state?.code === "auth_unconfirmed" ? (
            <a
              href={localizedPath("/login", locale)}
              rel="noopener"
              target="_blank"
            >
              {locale === "en"
                ? "Sign in (opens in a new tab)"
                : "Anmelden (öffnet in neuem Tab)"}
            </a>
          ) : null}
        </p>
      ) : null}
      <div className={styles.replyFooter}>
        <button
          aria-disabled={pending}
          className={buttonClassName}
          type="submit"
        >
          {pending
            ? locale === "en"
              ? "Saving …"
              : "Wird gespeichert …"
            : submitLabel}
        </button>
        {footnote ? <small className={styles.muted}>{footnote}</small> : null}
      </div>
    </>
  );

  return (
    <div className={styles.manualSave} ref={wrapperRef}>
      {label ? (
        <details className={detailsClassName} ref={detailsRef}>
          <summary>{label}</summary>
          <form
            action={submit}
            className={formClassName}
            onInput={noteEdit}
            onSubmit={submitByHand}
            ref={keepValues ? undefined : formRef}
          >
            {fields}
          </form>
        </details>
      ) : (
        <form
          action={submit}
          className={formClassName}
          onInput={noteEdit}
          onSubmit={submitByHand}
        >
          {fields}
        </form>
      )}
      <div role="status">
        {notice && showSuccess ? (
          <p className={styles.safeNotice}>
            <strong>{notice}</strong>
          </p>
        ) : null}
      </div>
    </div>
  );
}

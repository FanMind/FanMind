"use client";

import type { ReactNode } from "react";

/** Asks before the form is sent, for steps that change more than one entry. */
export function ConfirmSubmitButton({
  children,
  className,
  disabled,
  question,
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  question: string;
}) {
  return (
    <button
      className={className}
      disabled={disabled}
      onClick={(event) => {
        // An incomplete form shows its own hint first.
        if (event.currentTarget.form?.checkValidity() === false) return;
        if (!window.confirm(question)) event.preventDefault();
      }}
      type="submit"
    >
      {children}
    </button>
  );
}

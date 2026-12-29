"use client";

import { useFormStatus } from "react-dom";
import { FanMindFunctionIcon } from "@/components/FanMindFunctionIcon";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt } from "@/lib/workspaceCopy";
import dashboardStyles from "../dashboard/dashboard.module.css";
import { updateTopFanMark } from "./actions";
import styles from "./fans.module.css";

type TopFanToggleFormProps = {
  contactId: string;
  contactName?: string | null;
  isTopFan: boolean | null;
  returnTo: string;
  compact?: boolean;
  locale: FanMindLanguage;
};

export function TopFanToggleForm({
  contactId,
  contactName,
  isTopFan,
  returnTo,
  compact = false,
  locale,
}: TopFanToggleFormProps) {
  const marked = Boolean(isTopFan);

  return (
    <form
      action={updateTopFanMark}
      onSubmit={(event) => {
        if (marked && !window.confirm(wt(locale, "Top-Fan-Markierung wirklich entfernen?"))) {
          event.preventDefault();
        }
      }}
    >
      <input name="contact_id" type="hidden" value={contactId} />
      <input name="is_top_fan" type="hidden" value={marked ? "false" : "true"} />
      <input name="return_to" type="hidden" value={returnTo} />
      {compact ? (
        <StarButton contactName={contactName} locale={locale} marked={marked} />
      ) : (
        <SubmitButton locale={locale} marked={marked} />
      )}
    </form>
  );
}

/** The name stays the same, aria-pressed tells the state; the tooltip tells what a click does. */
function StarButton({
  contactName,
  locale,
  marked,
}: {
  contactName?: string | null;
  locale: FanMindLanguage;
  marked: boolean;
}) {
  const { pending } = useFormStatus();
  const label = wt(locale, "Als Top-Fan markieren");
  return (
    <button
      aria-label={contactName ? `${label}: ${contactName}` : label}
      aria-pressed={marked}
      className={styles.topFanStar}
      disabled={pending}
      title={marked ? wt(locale, "Top-Fan-Markierung entfernen") : label}
      type="submit"
    >
      <FanMindFunctionIcon name="topFans" />
    </button>
  );
}

function SubmitButton({
  locale,
  marked,
}: {
  locale: FanMindLanguage;
  marked: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      className={marked ? dashboardStyles.secondaryButton : dashboardStyles.primaryButton}
      disabled={pending}
      type="submit"
    >
      {pending
        ? wt(locale, "Speichern ...")
        : marked
          ? wt(locale, "Top-Fan-Markierung entfernen")
          : wt(locale, "Als Top-Fan markieren")}
    </button>
  );
}

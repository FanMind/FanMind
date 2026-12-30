"use client";

import { useActionState } from "react";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { wt } from "@/lib/workspaceCopy";
import { syncFacebookCommentsFromChannelPage } from "./metaSyncActions";

export function FacebookCommentSyncForm({ disabled, authorized, locale }: {
  disabled: boolean;
  authorized: boolean;
  locale: FanMindLanguage;
}) {
  const [state, action, pending] = useActionState(
    syncFacebookCommentsFromChannelPage,
    null,
  );

  return (
    <form action={action} aria-busy={pending}>
      <button
        type="submit"
        disabled={disabled || !authorized || pending}
        title={authorized ? undefined : wt(locale, "Zuerst die Kommentar-Berechtigung bei Meta freigeben")}
      >
        {pending ? wt(locale, "Facebook-Kommentare werden abgerufen …") : wt(locale, "Facebook-Kommentare jetzt synchronisieren")}
      </button>
      <p role="status" aria-live="polite">
        {pending ? wt(locale, "Kommentarabruf läuft …") : state ? (
          state.ok ? (
            <>
              {state.continuationPending ? wt(locale, "Teilabgleich abgeschlossen. Weitere Kommentare warten auf Fortsetzung.") : wt(locale, "Kommentarabruf abgeschlossen.")}
              {" "}{state.postsChecked} {wt(locale, "Beiträge geprüft")} · {state.commentsChecked} {wt(locale, "Kommentare gefunden")} · {state.importedCount} {wt(locale, "neu importiert.")}
              {state.commentsChecked === 0 ? ` ${wt(locale, "In den geprüften Beiträgen wurden keine Kommentare gefunden.")}` : null}
              {" "}{wt(locale, "Abruf:")} {new Date(state.fetchedAt).toLocaleString(locale === "en" ? "en-US" : "de-AT")}.
            </>
          ) : wt(locale, "Kommentarabruf fehlgeschlagen. Verbindung und Kommentar-Berechtigung prüfen.")
        ) : null}
      </p>
    </form>
  );
}

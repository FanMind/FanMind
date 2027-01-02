import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  isMetaChannelEnabled,
  isMetaChannelEnabledForWorkspace,
} from "@/lib/channelAvailability.mjs";
import { areDemoConnectionsDisabled } from "@/lib/demoMode";
import {
  fetchFacebookPages,
  verifyPendingFacebookPageSelection,
} from "@/lib/facebookIntegration";
import { FACEBOOK_PAGE_SELECTION_COOKIE } from "@/lib/facebookPageSelectionPolicy.mjs";
import { canManageMetaConnections } from "@/lib/metaIntegrationPolicy.mjs";
import { requireActiveAuthorizedWorkspace } from "@/lib/workspaceAuthorization";
import { FanMindLogo } from "@/components/FanMindLogo";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { wt } from "@/lib/workspaceCopy";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import styles from "./page.module.css";

export { generateAccountMetadata as generateMetadata } from "../../../settings/accountMetadata";

export const dynamic = "force-dynamic";

export default async function FacebookPageSelectionPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string | string[]; lang?: string | string[] }>;
}) {
  let authorization;
  try {
    authorization = await requireActiveAuthorizedWorkspace();
  } catch {
    redirect("/channels?facebook_error=processing");
  }
  const { user, workspace } = authorization;
  if (!isMetaChannelEnabled(process.env, "facebook"))
    redirect("/channels?facebook_error=channel_unavailable");
  if (!isMetaChannelEnabledForWorkspace(process.env, "facebook", workspace.id))
    redirect("/channels?facebook_error=channel_unavailable");
  if (!canManageMetaConnections(workspace.role))
    redirect("/channels?facebook_error=role");
  if (areDemoConnectionsDisabled(user, workspace))
    redirect("/channels?facebook_error=demo_disabled");

  const pending = verifyPendingFacebookPageSelection(
    (await cookies()).get(FACEBOOK_PAGE_SELECTION_COOKIE)?.value,
  );
  if (
    !pending ||
    pending.userId !== user.id ||
    pending.workspaceId !== workspace.id
  ) {
    redirect("/channels?facebook_error=page_selection_expired");
  }

  let pages: Awaited<ReturnType<typeof fetchFacebookPages>> = [];
  try {
    pages = await fetchFacebookPages(pending.userAccessToken);
  } catch {
    redirect("/channels?facebook_error=page_selection_fetch");
  }
  if (!pages.length) redirect("/channels?facebook_error=no_page");

  const params = (await searchParams) ?? {};
  const locale = await resolveWorkspaceLocale({ user, lang: params.lang });
  const t = (text: string) => wt(locale, text);

  return (
    <main className={styles.page}>
      <DocumentLanguage language={locale} />
      <section className={styles.card} aria-labelledby="page-title">
        <FanMindLogo
          className={styles.logo}
          href="/channels"
          ariaLabel={t("Zurück zu den FanMind Kanälen")}
        />
        <p className={styles.eyebrow}>{t("Facebook · sichere Kontowahl")}</p>
        <h1 id="page-title">{t("Welche Seite gehört zu diesem Workspace?")}</h1>
        <p className={styles.intro}>
          {t("Diese Seiten konnten über deinen Meta-Zugriff abgerufen werden. Fehlt eine bei Meta ausgewählte Seite, prüfe dort die Seitenrechte und starte die Verbindung erneut. Die Meta-Auswahl allein garantiert keinen API-Zugriff. Wähle ausdrücklich die Seite, die mit diesem Workspace verbunden werden soll:")}{" "}
          <strong>{workspace.name}</strong>. {t("FanMind übernimmt keine andere Seite automatisch.")}
        </p>

        {[params.error].flat()[0] === "invalid" ? (
          <p className={styles.notice} role="alert">
            {t("Die Auswahl konnte nicht bestätigt werden. Bitte prüfe die Seite und versuche es erneut.")}
          </p>
        ) : null}

        <form
          action="/api/integrations/facebook/select"
          method="post"
          className={styles.form}
        >
          <fieldset>
            <legend>{t("Verfügbare Facebook-Seiten")}</legend>
            <div className={styles.options}>
              {pages.map((page) => (
                <label key={page.id} className={styles.option}>
                  <input
                    type="radio"
                    name="page_id"
                    value={page.id}
                    required
                    disabled={!page.accessToken}
                  />
                  <span>
                    <strong>{page.name}</strong>
                    <small>{t("Meta-Seiten-ID:")} {page.id}</small>
                    {!page.accessToken ? <small>{t("Für diese Seite fehlt FanMind der Zugriff. Bitte prüfe die Seitenrechte bei Meta.")}</small> : null}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className={styles.actions}>
            <button type="submit">{t("Ausgewählte Seite verbinden")}</button>
            <Link href="/channels">{t("Abbrechen")}</Link>
          </div>
        </form>

        <ul className={styles.securityNotes}>
          <li>{t("Dein Facebook-Passwort wird nicht an FanMind übergeben.")}</li>
          <li>{t("Die Auswahl gilt nur für den aktuell angemeldeten Workspace.")}</li>
          <li>{t("Der kurzlebige Zugriff bei Meta bleibt verschlüsselt auf dem Server.")}</li>
        </ul>
      </section>
    </main>
  );
}

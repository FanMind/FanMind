import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { st } from "@/lib/settingsCopy";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { getBillingStatusLabel } from "@/lib/billing";
import { isAdminCrmAccessWorkspace } from "@/lib/adminCrmAccessPolicy.mjs";
import { getBillingContinuationHref } from "@/lib/preActivation";
import { getSupabaseServerUser, getUserWorkspaceDashboard } from "@/lib/supabase/server";
import styles from "../../dashboard/dashboard.module.css";

export const dynamic = "force-dynamic";

type BillingSuccessSearchParams = {
  session_id?: string;
  lang?: string | string[];
};

function getLoginHref(locale: "de" | "en", sessionId?: string) {
  const params = new URLSearchParams();
  if (sessionId) params.set("session_id", sessionId);
  if (locale === "en") params.set("lang", locale);
  const returnTo = params.size ? `/billing/success?${params}` : "/billing/success";
  const login = new URLSearchParams({ returnTo });
  if (locale === "en") login.set("lang", locale);
  return `/login?${login}`;
}

export default async function BillingSuccessPage({ searchParams }: { searchParams?: Promise<BillingSuccessSearchParams> }) {
  const params = await searchParams;
  const sessionId = params?.session_id;
  const { data } = await getSupabaseServerUser();

  const locale = await resolveWorkspaceLocale({ user: data.user, lang: params?.lang });
  const t = (value: string) => st(locale, value);

  if (!data.user) {
    if (!sessionId) redirect(getLoginHref(locale));

    return (
      <main className={styles.page}>
        <DocumentLanguage language={locale} />
        <section className={styles.fallbackCard} aria-labelledby="return-title">
          <p className={styles.eyebrow}>{t("Sichere Zahlungsseite")}</p>
          <h1 id="return-title">{t("Zurück vom Bezahlfenster")}</h1>
          <p>{t("Melde dich an, um den Status deiner Freischaltung zu prüfen.")}</p>
          <div className={styles.emptyActions}>
            <Link className={styles.primaryButton} href={getLoginHref(locale, sessionId)}>{t("Zur Anmeldung")}</Link>
          </div>
        </section>
      </main>
    );
  }

  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") redirect("/login?demo_deleted=1");
  const workspace = workspaceResult.workspace;
  const continuationHref = getBillingContinuationHref(workspace, data.user.email);
  if (isAdminCrmAccessWorkspace(workspace)) redirect(continuationHref);

  const isActive = workspace?.billing_status === "active" && continuationHref === "/dashboard";
  const awaitingPayment = workspace?.billing_status === "pending_payment_setup" || workspace?.billing_status === "pending_sepa_mandate";

  return (
    <main className={styles.page}>
      <DocumentLanguage language={locale} />
      <section className={styles.fallbackCard} aria-labelledby="return-title">
        <p className={styles.eyebrow}>{t("Sichere Zahlungsseite")}</p>
        <h1 id="return-title">{t(isActive ? "Freischaltung erfolgreich" : awaitingPayment ? "Freischaltung steht aus" : "Status der Freischaltung")}</h1>
        <p>{t(isActive ? "Dein FanMind-Workspace ist freigeschaltet." : "Für deinen Workspace liegt keine Freischaltungsbestätigung vor.")}</p>
        {workspace?.billing_status === "pending_sepa_mandate" ? <p>{t("Deine Zahlung ist eingereicht. Die endgültige Bestätigung steht noch aus.")}</p> : null}
        {workspace ? <div className={styles.emptyState}><strong>{t("Aktueller Status")}: {t(getBillingStatusLabel(workspace.billing_status))}</strong></div> : null}
        <div className={styles.emptyActions}>
          <Link className={styles.primaryButton} href={continuationHref}>{t(isActive ? "Zum Dashboard" : "Weiter")}</Link>
          {awaitingPayment ? <Link className={styles.secondaryButton} href="/billing/pending">{t("Zum Zahlungsstatus")}</Link> : null}
        </div>
      </section>
    </main>
  );
}

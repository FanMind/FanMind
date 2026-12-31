import { landingPath } from "@/lib/fanmindCopy";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { wt } from "@/lib/workspaceCopy";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { BillingCheckoutButton } from "@/components/BillingCheckoutButton";
import { billingClosedMessage, isBillingOpen } from "@/lib/billingOpenPolicy.mjs";
import { getBillingCheckoutActionLabel, shouldShowBillingCheckoutAction } from "@/lib/billing";
import { isAdminCrmAccessWorkspace } from "@/lib/adminCrmAccessPolicy.mjs";
import { getBillingContinuationHref } from "@/lib/preActivation";
import { getSupabaseServerUser, getUserWorkspaceDashboard } from "@/lib/supabase/server";
import styles from "../../dashboard/dashboard.module.css";

export default async function BillingCancelPage({ searchParams }: { searchParams?: Promise<{ lang?: string | string[] }> }) {
  const { data } = await getSupabaseServerUser();
  const workspaceResult = data.user ? await getUserWorkspaceDashboard(data.user) : { workspace: null };
  const workspace = workspaceResult.workspace;
  if (isAdminCrmAccessWorkspace(workspace)) {
    redirect(getBillingContinuationHref(workspace, data.user?.email));
  }
  const locale = await resolveWorkspaceLocale({ user: data.user, lang: (await searchParams)?.lang });
  const t = (value: string) => wt(locale, value);
  return (
    <main className={styles.page}>
      <DocumentLanguage language={locale} />
      <section className={styles.fallbackCard}>
        <p className={styles.eyebrow}>{t("Sichere Zahlungsseite")}</p>
        <h1>{t("Zahlung nicht abgeschlossen")}</h1>
        <p>{t("Du kannst die verfügbaren Pakete erneut ansehen.")}</p>
        {!isBillingOpen() ? <p role="status">{billingClosedMessage(locale)}</p> : workspace && shouldShowBillingCheckoutAction(workspace) ? (
          <BillingCheckoutButton planId={workspace.plan_id} commercialOption={workspace.commercial_option} label={t(getBillingCheckoutActionLabel(workspace.billing_status))} hint={t("Du wirst zur sicheren Zahlungsseite weitergeleitet.")} />
        ) : (
          <Link className={styles.primaryButton} href="/billing/start">{t("Zahlung erneut versuchen")}</Link>
        )}
        <div className={styles.emptyActions}>
          <Link className={styles.secondaryButton} href={landingPath(locale, locale === "en" ? "#pricing" : "#preise")}>{t("Zur Paketauswahl")}</Link>
          <Link className={styles.secondaryButton} href="/dashboard">{t("Zum Dashboard")}</Link>
        </div>
      </section>
    </main>
  );
}

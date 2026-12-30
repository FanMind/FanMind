import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { st } from "@/lib/settingsCopy";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { getBillingStatusLabel } from "@/lib/billing";
import { isAdminCrmAccessWorkspace } from "@/lib/adminCrmAccessPolicy.mjs";
import { getBillingContinuationHref } from "@/lib/preActivation";
import { getCommercialOptionLabel } from "@/lib/dashboardFeatures";
import { resolvePublicWorkspacePlanId } from "@/lib/publicDailyPlanPolicy.mjs";
import { getSupabaseServerUser, getUserWorkspaceDashboard, signOutSupabaseServerSession } from "@/lib/supabase/server";
import styles from "../../dashboard/dashboard.module.css";

export const dynamic = "force-dynamic";

export { generateAccountMetadata as generateMetadata } from "../../settings/accountMetadata";

async function logout() {
  "use server";
  await signOutSupabaseServerSession();
  redirect("/");
}

function planLabel(workspace: Parameters<typeof resolvePublicWorkspacePlanId>[0]) {
  const planId = resolvePublicWorkspacePlanId(workspace);
  if (planId === "daily") return "Daily";
  if (planId === "starter") return "Starter";
  if (planId === "growth") return "Growth";
  if (planId === "agency") return "Agency";
  return "FanMind-Paket";
}

export default async function BillingPendingPage({ searchParams }: { searchParams?: Promise<{ lang?: string | string[] }> }) {
  const params = await searchParams;
  const { data } = await getSupabaseServerUser();
  const locale = await resolveWorkspaceLocale({ user: data.user, lang: params?.lang });
  const t = (value: string) => st(locale, value);
  if (!data.user) redirect(locale === "en" ? "/login?lang=en&returnTo=%2Fbilling%2Fpending%3Flang%3Den" : "/login?returnTo=/billing/pending");

  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") redirect("/login?demo_deleted=1");
  const workspace = workspaceResult.workspace;
  const continuationHref = getBillingContinuationHref(workspace, data.user.email);
  if (isAdminCrmAccessWorkspace(workspace)) redirect(continuationHref);

  return (
    <main className={styles.page}>
      <DocumentLanguage language={locale} />
      <section className={styles.fallbackCard} aria-label={t("Zahlung eingereicht")}>
        <div>
          <p className={styles.eyebrow}>{t("Freischaltung in Bearbeitung")}</p>
          <h1>{t("Zahlung eingereicht")}</h1>
          <p>{t("Danke – deine Zahlung ist eingereicht. Die endgültige Bestätigung steht noch aus.")}</p>
        </div>

        {workspace ? (
          <dl className={styles.onboardingFacts}>
            <div><dt>{t("Gebuchtes Paket")}</dt><dd>{t(planLabel(workspace))}</dd></div>
            {workspace.commercial_option !== "pilot_only" ? <div><dt>{t("Option")}</dt><dd>{t(getCommercialOptionLabel(workspace.commercial_option))}</dd></div> : null}
            <div><dt>{t("Zahlungsstatus")}</dt><dd>{t(getBillingStatusLabel(workspace.billing_status))}</dd></div>
          </dl>
        ) : (
          <div className={styles.emptyState}><strong>{t("Wir bereiten deinen Zugang vor.")}</strong><p>{t("Bitte aktualisiere den Status in Kürze erneut.")}</p></div>
        )}

        <div className={styles.emptyActions}>
          <Link className={styles.primaryButton} href={continuationHref}>{t("Status aktualisieren")}</Link>
          {workspace?.billing_status === "pending_sepa_mandate" && workspace.stripe_subscription_id ? (
            <Link className={styles.secondaryButton} href="/settings/package">{t("Paket und Kündigung verwalten")}</Link>
          ) : null}
          <form action={logout}><button className={styles.secondaryButton} type="submit">{t("Abmelden")}</button></form>
        </div>
      </section>
    </main>
  );
}

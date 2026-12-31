import { DocumentLanguage } from "@/components/DocumentLanguage";
import { CapacityPackageSelection } from "@/components/CapacityPackageSelection";
import { CapacityPurchaseForm } from "@/components/CapacityPurchaseForm";
import { PaidOrderConsent } from "@/components/PaidOrderConsent";
import { ensureAccountWorkspace } from "@/lib/accountWorkspace";
import { recordWorkspacePaymentTermsAcceptance } from "@/lib/paymentTermsAcceptanceRecord";
import { canPrepareCapacitySandboxWorkspace, prepareCapacitySandboxWorkspace } from "@/lib/capacitySandboxWorkspace";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getBillingContinuationHref } from "@/lib/preActivation";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { getUserAuthorizedWorkspaceDashboard } from "@/lib/workspaceAuthorization";
import { isInternalDailyTestAdmissionReady, isInternalDailyTestBillingRuntimeReady } from "@/lib/internalDailyTestReadinessPolicy.mjs";
import {
  isPaymentTermsActivationEnabled,
  CURRENT_PAYMENT_TERMS_VERSION,
  evaluatePaymentTermsSubmission,
  PAYMENT_TERMS_ACTIVATION_BLOCK_CODE,
} from "@/lib/paymentTermsActivationPolicy.mjs";
import { getPublicDailyTestPlanEnabled } from "@/lib/runtimeProductSettings";
import { billingClosedMessage, isBillingOpen } from "@/lib/billingOpenPolicy.mjs";
import { canBookDaily } from "@/lib/dailyAccess";
import { getStripeConfigStatus } from "@/lib/stripeBilling";
import { capacityChainLivemode } from "@/lib/stripeCapacityCheckout";
import {
  buildTrustedProvisioningUser,
  parseTrustedProvisioningSelection,
} from "@/lib/trustedWorkspaceProvisioning";
import {
  DAILY_ACCESS_DENIED_ERROR,
  ensureUserWorkspace,
  getSupabaseServerUser,
  isInternalDailyTestWorkspaceProvisioningReady,
  PUBLIC_DAILY_TEST_PLAN_UNAVAILABLE_ERROR,
  PUBLIC_DAILY_TEST_BILLING_UNAVAILABLE_ERROR,
  PUBLIC_DAILY_TEST_PROVISIONING_UNAVAILABLE_ERROR,
  signOutSupabaseServerSession,
} from "@/lib/supabase/server";
import styles from "../../dashboard/dashboard.module.css";

export const dynamic = "force-dynamic";

async function logout() {
  "use server";
  await signOutSupabaseServerSession();
  redirect("/");
}

async function prepareCapacityWorkspace(formData: FormData) {
  "use server";

  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login?returnTo=/workspace/setup");
  const prepared = await prepareCapacitySandboxWorkspace(data.user, {
    planId: formData.get("capacityPackagePreference"),
    paymentTermsAccepted: formData.get("paymentTermsAccepted") === "on",
    paymentTermsVersion: formData.get("paymentTermsVersion"),
  });
  if (!prepared) redirect("/workspace/setup?error=capacity_sandbox_unavailable");
  redirect("/billing/start");
}

async function createAccountWorkspace() {
  "use server";

  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login?returnTo=/workspace/setup");
  if (!(await ensureAccountWorkspace(data.user))) redirect("/workspace/setup?error=workspace_setup_failed");
  redirect("/billing/start");
}

async function provisionWorkspace(formData: FormData) {
  "use server";

  if (!isPaymentTermsActivationEnabled()) {
    redirect(`/workspace/setup?error=${PAYMENT_TERMS_ACTIVATION_BLOCK_CODE}`);
  }

  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login?returnTo=/workspace/setup");

  const selection = parseTrustedProvisioningSelection({
    planId: formData.get("planId"),
    commercialOption: formData.get("commercialOption"),
  });
  const paymentTermsAccepted = formData.get("paymentTermsAccepted") === "on";
  if (!selection || paymentTermsAccepted !== true) {
    redirect("/workspace/setup?error=payment_terms_required");
  }

  const paymentTermsVersion = formData.get("paymentTermsVersion");
  if (!evaluatePaymentTermsSubmission({
    paymentTermsAccepted,
    paymentTermsVersion,
  }).ready) {
    redirect("/workspace/setup?error=payment_terms_changed");
  }

  const trustedUser = buildTrustedProvisioningUser(
    data.user,
    selection,
    true,
    paymentTermsVersion,
  );
  if (!trustedUser) {
    redirect(`/workspace/setup?error=${PAYMENT_TERMS_ACTIVATION_BLOCK_CODE}`);
  }

  const result = await ensureUserWorkspace(trustedUser);
  if (!result.workspace) {
    if (result.error?.message === DAILY_ACCESS_DENIED_ERROR) {
      redirect(`/workspace/setup?error=${DAILY_ACCESS_DENIED_ERROR}`);
    }
    const dailyUnavailable =
      result.error?.message === PUBLIC_DAILY_TEST_PLAN_UNAVAILABLE_ERROR ||
      result.error?.message === PUBLIC_DAILY_TEST_BILLING_UNAVAILABLE_ERROR ||
      result.error?.message ===
        PUBLIC_DAILY_TEST_PROVISIONING_UNAVAILABLE_ERROR;
    redirect(
      `/workspace/setup?error=${
        dailyUnavailable ? "daily_test_window_closed" : "workspace_setup_failed"
      }`,
    );
  }
  // If this write fails, /billing/start asks for the confirmation again.
  await recordWorkspacePaymentTermsAcceptance(result.workspace.id, data.user.id);
  redirect(getBillingContinuationHref(result.workspace));
}

export default async function WorkspaceSetupPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string | string[]; error?: string | string[] }>;
}) {
  const params = await searchParams;
  const { data } = await getSupabaseServerUser();
  if (!data.user) {
    const requestedLang = Array.isArray(params?.lang)
      ? params.lang[0]
      : params?.lang;
    const returnTo = requestedLang === "en"
      ? "/workspace/setup?lang=en"
      : "/workspace/setup";
    redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  }

  const locale = await resolveWorkspaceLocale({
    lang: params?.lang,
    user: data.user,
  });

  const existingWorkspaceResult = await getUserAuthorizedWorkspaceDashboard(data.user);
  if (existingWorkspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") redirect("/login?demo_deleted=1");
  if (existingWorkspaceResult.workspace) redirect(getBillingContinuationHref(existingWorkspaceResult.workspace));

  const billingOpen = isBillingOpen();
  const dailyBetaEnabled = await getPublicDailyTestPlanEnabled();
  const dailyVisible = billingOpen && dailyBetaEnabled && canBookDaily(data.user);
  const dailyPreferred = dailyVisible &&
    data.user.user_metadata?.registration_option_preference === "internal_daily_test";
  const activationEnabled = isPaymentTermsActivationEnabled();
  const dailyTestAvailable = activationEnabled && dailyVisible
    ? isInternalDailyTestAdmissionReady({
        windowEnabled: dailyBetaEnabled,
        workspaceProvisioningReady:
          await isInternalDailyTestWorkspaceProvisioningReady(),
        billingRuntimeReady: isInternalDailyTestBillingRuntimeReady(),
        stripeConfig: getStripeConfigStatus(),
      })
    : false;
  const errorCode = Array.isArray(params?.error) ? params.error[0] : params?.error;
  const capacityPackages = <CapacityPackageSelection language={locale} preference={data.user.user_metadata?.registration_plan_preference} />;

  const purchaseAvailable = billingOpen && canPrepareCapacitySandboxWorkspace(data.user);

  return (
    <main className={styles.page}>
      <DocumentLanguage language={locale} />
      <section
        className={styles.fallbackCard}
        aria-label={locale === "en" ? "Set up workspace" : "Workspace einrichten"}
      >
        <div>
          <p className={styles.eyebrow}>FanMind Setup</p>
          <h1>
            {locale === "en" ? "Your account is ready" : "Dein Konto ist bereit"}
          </h1>
          <p>
            {!billingOpen
              ? `${locale === "en" ? "Your registration is complete." : "Deine Registrierung ist abgeschlossen."} ${billingClosedMessage(locale)}`
              : purchaseAvailable
              ? locale === "en"
                ? "Your registration is complete. Choose your package. No subscription has started."
                : "Deine Registrierung ist abgeschlossen. Wähle dein Paket. Es wurde kein Abo gestartet."
              : locale === "en"
                ? "Your registration is complete. Paid package activation is still being prepared. Your account remains available, and you can return here after signing in. No subscription has started."
                : "Deine Registrierung ist abgeschlossen. Die Aktivierung kostenpflichtiger Pakete wird noch vorbereitet. Dein Konto bleibt erhalten; du kannst nach der Anmeldung hier fortfahren. Es wurde kein Abo gestartet."}
          </p>
        </div>

        <div className={styles.emptyState} aria-label={!billingOpen ? "Workspace" : locale === "en" ? "Monthly packages" : "Monatspakete"}>
          {purchaseAvailable
            ? <CapacityPurchaseForm action={prepareCapacityWorkspace} buttonClassName={styles.primaryButton} language={locale} live={capacityChainLivemode()} preference={data.user.user_metadata?.registration_plan_preference} />
            : <>
              <form action={createAccountWorkspace}>
                <p>{!billingOpen ? locale === "en" ? "Create your Workspace now, free of charge. After that you wait for us to activate your access." : "Lege deinen Workspace jetzt kostenlos an. Danach wartest du auf die Freischaltung durch uns." : locale === "en" ? "Create your Workspace now, free of charge. You can choose a package once activation is available." : "Lege deinen Workspace jetzt kostenlos an. Ein Paket kannst du wählen, sobald die Aktivierung verfügbar ist."}</p>
                <button type="submit" className={styles.primaryButton}>{locale === "en" ? "Create free Workspace" : "Kostenlosen Workspace anlegen"}</button>
              </form>
              {billingOpen ? capacityPackages : null}
            </>}
          <p>{locale === "en" ? "Your account is free. No paid package is activated here and no subscription has started." : "Dein Konto ist kostenlos. Hier wird kein kostenpflichtiges Paket aktiviert und es wurde kein Abo gestartet."}</p>
          {!activationEnabled && <Link className={styles.primaryButton} href={locale === "en" ? "/login?demo=1&lang=en" : "/login?demo=1"}>
            {locale === "en" ? "Start free demo" : "Kostenlose Demo starten"}
          </Link>}
        </div>

        {dailyVisible ? <div className={styles.emptyState}>
          <form action={provisionWorkspace}>
            {dailyPreferred ? (
              <p>
                <strong>{locale === "en" ? "Your saved selection: Daily" : "Deine vorgemerkte Auswahl: Daily"}</strong>
              </p>
            ) : null}
            <input type="hidden" name="paymentTermsVersion" value={CURRENT_PAYMENT_TERMS_VERSION} />
            <input type="hidden" name="planId" value="pilot" />
            <input
              type="hidden"
              name="commercialOption"
              value="internal_daily_test"
            />
            <PaidOrderConsent language={locale} disabled={!dailyTestAvailable} />
            <button
              className={styles.primaryButton}
              type="submit"
              disabled={!dailyTestAvailable}
              aria-describedby={!dailyTestAvailable ? "daily-activation-status" : undefined}
              style={!dailyTestAvailable ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
            >
              {locale === "en"
                ? "Daily · €1/day"
                : "Daily · 1 €/Tag"}
            </button>
            {!dailyTestAvailable ? (
              <p id="daily-activation-status" role="status">
                {locale === "en"
                  ? "Daily activation is still being prepared. Your account and saved selection remain available. No subscription or payment has started."
                  : "Die Daily-Aktivierung wird noch vorbereitet. Dein Konto und deine vorgemerkte Auswahl bleiben erhalten. Es wurde kein Abo und keine Zahlung gestartet."}
              </p>
            ) : null}
          </form>
        </div> : null}

        {errorCode ? (
          <p className={styles.error} role="alert">
            {errorCode === "daily_access_denied"
              ? locale === "en"
                ? "This offer is not available for your account. No workspace was created."
                : "Dieses Angebot ist für dein Konto nicht verfügbar. Es wurde kein Workspace angelegt."
              : errorCode === "payment_terms_required"
              ? locale === "en"
                ? "Please accept the Terms and Payment Terms and confirm that you are ordering as a business."
                : "Bitte akzeptiere AGB und Zahlungsbedingungen und bestätige, dass du als Unternehmer bestellst."
              : errorCode === "payment_terms_changed"
              ? locale === "en"
                ? "The payment terms have changed. Please review the current terms and confirm your package again."
                : "Die Zahlungsbedingungen wurden geändert. Bitte lies die aktuellen Bedingungen und bestätige dein Paket erneut."
              : errorCode === "daily_test_window_closed"
              ? locale === "en"
                ? "Daily activation is not ready yet. No workspace was created. Please try again after activation becomes available."
                : "Die Daily-Aktivierung ist noch nicht bereit. Es wurde kein Workspace angelegt. Bitte versuche es nach der Freischaltung erneut."
              : locale === "en"
                ? "Your workspace could not be set up. Please try again later."
                : "Dein Workspace konnte noch nicht eingerichtet werden. Bitte versuche es später erneut."}
          </p>
        ) : null}

        <div className={styles.emptyActions}>
          <form action={logout}>
            <button className={styles.secondaryButton} type="submit">
              {locale === "en" ? "Sign out" : "Abmelden"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}

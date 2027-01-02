import Link from "next/link";
import { redirect } from "next/navigation";
import buttonStyles from "@/components/BillingCheckoutButton.module.css";
import { CapacityPurchaseForm } from "@/components/CapacityPurchaseForm";
import { FanMindLogo } from "@/components/FanMindLogo";
import { isUnpaidAccountWorkspace } from "@/lib/accountWorkspace";
import { canPrepareCapacitySandboxWorkspace, prepareCapacitySandboxWorkspace } from "@/lib/capacitySandboxWorkspace";
import { capacityChainLivemode } from "@/lib/stripeCapacityCheckout";
import { PaidOrderConsent } from "@/components/PaidOrderConsent";
import {
  CURRENT_PAYMENT_TERMS_VERSION,
  evaluatePaymentTermsSubmission,
  isPaymentTermsActivationEnabled,
} from "@/lib/paymentTermsActivationPolicy.mjs";
import { recordWorkspacePaymentTermsAcceptance } from "@/lib/paymentTermsAcceptanceRecord";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import { shouldShowBillingCheckoutAction } from "@/lib/billing";
import { isPlatformAdminEmail } from "@/lib/admin";
import { isAdminCrmAccessWorkspace } from "@/lib/adminCrmAccessPolicy.mjs";
import { isDemoWorkspace, isTemporaryDemoUser } from "@/lib/demoMode";
import { canBookDaily } from "@/lib/dailyAccess";
import { hasCurrentWorkspacePaymentTermsEvidence } from "@/lib/paymentTermsServerEvidence";
import { isFreeAccessCodesEnabled, normalizeFreeAccessCode } from "@/lib/freeAccessCodePolicy.mjs";
import { redeemFreeAccessCode } from "@/lib/freeAccessCodes";
import { consumeSharedRateLimit } from "@/lib/sharedRateLimit";
import { getPreActivationRedirect } from "@/lib/preActivation";
import { getSupabaseServerUser, getUserWorkspaceDashboard } from "@/lib/supabase/server";
import { capacityStartPriceNotice } from "@/lib/capacityRegistrationPolicy.mjs";
import { createStripeCheckoutSession, getStripeConfigStatus, resolveWorkspaceCheckoutPlan } from "@/lib/stripeBilling";
import { isInternalDailyTestBillingRuntimeReady, isInternalDailyTestStripeReady } from "@/lib/internalDailyTestReadinessPolicy.mjs";
import { getPublicDailyTestPlanEnabled } from "@/lib/runtimeProductSettings";
import {
  isStripeBillingWriteFrozen,
  STRIPE_BILLING_WRITE_FREEZE_CODE,
  STRIPE_BILLING_WRITE_FREEZE_MESSAGE,
} from "@/lib/stripeBillingWriteFreeze.mjs";
import styles from "./billingStart.module.css";

export const dynamic = "force-dynamic";

type BillingPlanSummary = {
  name: string;
  dueToday: string;
  monthly?: string;
  term: string;
  status: string;
};

function getBillingPlanSummary(planId?: string | null, commercialOption?: string | null): BillingPlanSummary {
  if (planId === "pilot" && commercialOption === "internal_daily_test") {
    return {
      name: "Daily · 1 €/Tag",
      dueToday: "1 €/Tag",
      term: "Tägliche Abrechnung · täglich kündbar",
      status: "Zahlung offen",
    };
  }

  if (planId === "pilot") {
    return {
      name: "Interne Demo / Legacy",
      dueToday: "Nicht öffentlich buchbar",
      term: "Kein aktives Kundenpaket",
      status: "Zahlung offen",
    };
  }

  if (planId === "starter" && commercialOption === "starter_no_setup_commitment") {
    return {
      name: "Starter 12 Monate",
      dueToday: "312 € netto",
      monthly: "312 €/Monat",
      term: "12 Monate Mindestlaufzeit · danach monatlich",
      status: "Zahlung offen",
    };
  }

  if (planId === "starter" && commercialOption === "starter_paid_setup") {
    return {
      name: "Starter Flex",
      dueToday: "312 € netto",
      monthly: "312 €/Monat",
      term: "zum Ende des bezahlten Monats kündbar",
      status: "Zahlung offen",
    };
  }

  return {
    name: "Ausgewähltes Paket",
    dueToday: "gemäß Auswahl",
    monthly: "gemäß Auswahl",
    term: "gemäß Auswahl",
    status: "Zahlung offen",
  };
}

async function choosePackage(formData: FormData) {
  "use server";

  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login?returnTo=/billing/start");
  const prepared = await prepareCapacitySandboxWorkspace(data.user, {
    planId: formData.get("capacityPackagePreference"),
    paymentTermsAccepted: formData.get("paymentTermsAccepted") === "on",
    paymentTermsVersion: formData.get("paymentTermsVersion"),
  });
  redirect(prepared ? "/billing/start" : "/billing/start?error=package-selection");
}

const voucherErrors: Record<string, { de: string; en: string }> = {
  "voucher-invalid": {
    de: "Dieser Gutschein gilt nicht oder wurde schon eingelöst. Einen Gutschein für den Startpreis gibst du erst beim Bezahlen ein.",
    en: "This voucher is not valid or has already been used. A start price voucher is entered during payment.",
  },
  "voucher-account": {
    de: "Der Gutschein gilt nur für neue Konten. Bitte kontaktiere FanMind.",
    en: "This voucher is for new accounts only. Please contact FanMind.",
  },
  "voucher-wait": {
    de: "Zu viele Versuche. Bitte warte zehn Minuten.",
    en: "Too many attempts. Please wait ten minutes.",
  },
  "voucher-failed": {
    de: "Der Gutschein konnte gerade nicht geprüft werden. Bitte versuche es erneut.",
    en: "The voucher could not be checked right now. Please try again.",
  },
};

async function redeemVoucher(formData: FormData) {
  "use server";

  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login?returnTo=/billing/start");
  if (isTemporaryDemoUser(data.user) || !isFreeAccessCodesEnabled()) redirect("/billing/start");
  let result: string;
  try {
    const limit = await consumeSharedRateLimit({ scope: "free_access_code", subject: data.user.id, maxRequests: 5, windowMs: 600_000 });
    const code = normalizeFreeAccessCode(formData.get("voucher"));
    result = !limit.allowed ? "wait" : code ? await redeemFreeAccessCode(data.user.id, code) : "invalid";
  } catch {
    result = "failed";
  }
  redirect(result === "redeemed" ? "/dashboard" : `/billing/start?error=voucher-${result}`);
}

// Only the codes this page sends itself; any other value shows no message.
const termsErrorCodes = ["terms-version_unresolved", "terms-not_accepted", "terms-version_mismatch", "terms-save"];

const checkoutSteps = ["Konto erstellt", "Zahlung", "Freischaltung"];

// Accounts without consent to the current version confirm it here. Without the
// stored evidence no checkout route creates a Stripe session.
async function acceptPaymentTerms(formData: FormData) {
  "use server";

  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login?returnTo=/billing/start");
  if (isTemporaryDemoUser(data.user)) redirect("/dashboard");

  const submission = evaluatePaymentTermsSubmission({
    paymentTermsAccepted: formData.get("paymentTermsAccepted") === "on",
    paymentTermsVersion: formData.get("paymentTermsVersion"),
  });
  if (!submission.ready) redirect(`/billing/start?error=terms-${submission.code}`);

  const { workspace } = await getUserWorkspaceDashboard(data.user);
  if (!workspace || workspace.owner_user_id !== data.user.id ||
    isDemoWorkspace(workspace) || isAdminCrmAccessWorkspace(workspace)) redirect("/billing/start");

  if (!(await recordWorkspacePaymentTermsAcceptance(workspace.id, data.user.id))) {
    redirect("/billing/start?error=terms-save");
  }
  redirect("/billing/start");
}

function PaymentTermsForm({ language, error }: { language: "de" | "en"; error?: string }) {
  return (
    <form action={acceptPaymentTerms}>
      <input type="hidden" name="paymentTermsVersion" value={CURRENT_PAYMENT_TERMS_VERSION} />
      <PaidOrderConsent language={language} />
      {error ? (
        <p role="alert">
          {error === "terms-save"
            ? language === "en" ? "Your confirmation could not be saved. Please try again." : "Deine Bestätigung konnte nicht gespeichert werden. Bitte versuche es erneut."
            : language === "en" ? "Please tick the box for the current version." : "Bitte bestätige das Häkchen für den aktuellen Stand."}
        </p>
      ) : null}
      <button className={buttonStyles.button} type="submit">
        {language === "en" ? "Confirm and continue" : "Bestätigen und weiter"}
      </button>
    </form>
  );
}

export default async function BillingStartPage({ searchParams }: { searchParams?: Promise<{ error?: string | string[]; lang?: string | string[] }> }) {
  const params = await searchParams;
  // A repeated parameter arrives as a list; the first value counts.
  const errorCode = [params?.error].flat()[0];
  const termsError = errorCode && termsErrorCodes.includes(errorCode) ? errorCode : undefined;
  const { data } = await getSupabaseServerUser();
  // Only an explicit English request is carried along; returnTo stays unchanged.
  if (!data.user) redirect([params?.lang].flat()[0] === "en" ? "/login?returnTo=/billing/start&lang=en" : "/login?returnTo=/billing/start");
  const workspaceResult = await getUserWorkspaceDashboard(data.user);
  if (workspaceResult.error?.message === "TEMPORARY_DEMO_DELETED") redirect("/login?demo_deleted=1");
  const workspace = workspaceResult.workspace;
  const stripe = getStripeConfigStatus();
  const isDemo = isTemporaryDemoUser(data.user) || isDemoWorkspace(workspace);
  if (isDemo) redirect("/dashboard");

  const redirectTarget = getPreActivationRedirect(workspace, data.user.email);
  // An active owner without consent to the current version stays here and
  // confirms it. No checkout session is created for this view.
  if (
    isPaymentTermsActivationEnabled() &&
    workspace?.billing_status === "active" &&
    workspace.owner_user_id === data.user.id &&
    !isAdminCrmAccessWorkspace(workspace) &&
    (redirectTarget === null || redirectTarget === "/dashboard") &&
    !(await hasCurrentWorkspacePaymentTermsEvidence(workspace.id, data.user.id))
  ) {
    const language = await resolveWorkspaceLocale({ lang: undefined, user: data.user });
    return (
      <main className={styles.shell}>
        <section className={styles.overlay} aria-label={language === "en" ? "Confirm terms" : "Bedingungen bestätigen"}>
          <header className={styles.header}>
            <h1>{language === "en" ? "Please confirm the current terms" : "Bitte bestätige die aktuellen Bedingungen"}</h1>
            <p>{language === "en" ? "Your subscription stays unchanged. No payment is started." : "Dein Abo bleibt unverändert. Es wird keine Zahlung gestartet."}</p>
          </header>
          <PaymentTermsForm language={language} error={termsError} />
          <Link className={styles.logout} href="/dashboard">{language === "en" ? "Back to dashboard" : "Zurück zum Dashboard"}</Link>
        </section>
      </main>
    );
  }
  if (isPlatformAdminEmail(data.user.email)) redirect("/dashboard");
  if (isAdminCrmAccessWorkspace(workspace)) {
    redirect(redirectTarget ?? "/dashboard");
  }
  if (redirectTarget === "/workspace/setup") redirect("/workspace/setup");
  if (workspace?.billing_status === "active" || redirectTarget === "/dashboard") redirect("/dashboard");
  if (redirectTarget === "/billing/pending") redirect("/billing/pending");
  if (redirectTarget === "/billing/suspended") redirect("/billing/suspended");

  const paymentTermsReady = workspace
    ? await hasCurrentWorkspacePaymentTermsEvidence(workspace.id, data.user.id)
    : false;
  const resolvedCheckoutPlan = workspace ? await resolveWorkspaceCheckoutPlan(workspace, data.user.id) : null;
  const checkoutPaymentMethodText =
    "Zahlung per Kreditkarte";

  const hasUnclearPaymentOption = Boolean(workspace && !resolvedCheckoutPlan && !isDemo);
  let checkoutFrozen = isStripeBillingWriteFrozen();
  const dailyAdmissionReady = workspace?.commercial_option !== "internal_daily_test" ||
    ((await getPublicDailyTestPlanEnabled()) && isInternalDailyTestBillingRuntimeReady());
  const capacityPlan = resolvedCheckoutPlan?.billingContract === "capacity_v2" ? resolvedCheckoutPlan : null;
  const checkoutReady = workspace?.commercial_option === "internal_daily_test"
    ? isInternalDailyTestStripeReady(stripe)
    : capacityPlan
      ? stripe.readyForWebhook && stripe.readyForTax && stripe.hasAppUrl
      : stripe.readyForCheckout;
  const dailyAccessDenied = workspace?.commercial_option === "internal_daily_test" && !capacityPlan &&
    !canBookDaily(data.user);
  const canStartCheckout = Boolean(
    workspace &&
      !checkoutFrozen &&
      !dailyAccessDenied &&
      dailyAdmissionReady &&
      paymentTermsReady &&
      (capacityPlan || shouldShowBillingCheckoutAction(workspace)) &&
      checkoutReady &&
      !isDemo &&
      resolvedCheckoutPlan,
  );
  // An account Workspace without a current admission has no package to pay for yet.
  const packageMissing = isUnpaidAccountWorkspace(workspace) && !capacityPlan;
  const packageSelectable = isUnpaidAccountWorkspace(workspace) && !checkoutFrozen &&
    canPrepareCapacitySandboxWorkspace(data.user);
  let checkoutUrl: string | undefined;
  let checkoutPreparationFailed = false;

  if (canStartCheckout && workspace && resolvedCheckoutPlan && !capacityPlan) {
    try {
      const session = await createStripeCheckoutSession({
        plan: resolvedCheckoutPlan,
        userId: data.user.id,
        workspaceId: workspace.id,
        userEmail: data.user.email,
        actor: data.user,
      });
      checkoutFrozen = session.code === STRIPE_BILLING_WRITE_FREEZE_CODE;
      checkoutUrl = session.url;
      checkoutPreparationFailed = !checkoutUrl;
    } catch (error) {
      checkoutPreparationFailed = true;
      console.error("Stripe checkout session could not be created", error);
    }
  }

  const packageAmount = capacityPlan
    ? new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" }).format(capacityPlan.monthlyFeeCents / 100)
    : null;
  const plan = capacityPlan ? {
    name: `FanMind ${capacityPlan.planId.slice("capacity_".length)}`,
    dueToday: `${packageAmount} netto`,
    monthly: `${packageAmount} netto`,
    term: "Monatliche Abrechnung",
    status: "Zahlung offen",
  } : workspace ? getBillingPlanSummary(workspace.plan_id, workspace.commercial_option) : null;
  const paymentTermsBlocked = !paymentTermsReady;
  const canAcceptPaymentTerms = isPaymentTermsActivationEnabled() &&
    Boolean(workspace && workspace.owner_user_id === data.user.id);
  const language = await resolveWorkspaceLocale({ lang: undefined, user: data.user });
  const startPriceNotice = capacityPlan ? capacityStartPriceNotice(capacityPlan.planId, language) : null;
  const voucherError = errorCode && Object.hasOwn(voucherErrors, errorCode) ? voucherErrors[errorCode][language] : null;
  const packageForm = <CapacityPurchaseForm action={choosePackage} buttonClassName={buttonStyles.button} language={language} live={capacityChainLivemode()}
    preference={capacityPlan?.planId ?? data.user.user_metadata?.registration_plan_preference} />;

  return (
    <main className={styles.shell}>
      <section className={styles.overlay} aria-label="FanMind freischalten">
        <div className={styles.topbar}>
          <div className={styles.brandBlock}>
            <FanMindLogo className={styles.logo} compact href="/" ariaLabel={language === "en" ? "Open FanMind homepage" : "FanMind Startseite öffnen"} />
            <p>Einrichtung &amp; Zahlung</p>
          </div>
          <ol className={styles.progress} aria-label="Checkout-Fortschritt">
            {checkoutSteps.map((step, index) => (
              <li className={index === 1 ? styles.activeStep : undefined} key={step} aria-current={index === 1 ? "step" : undefined}>
                <span>{index + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        </div>

        <header className={styles.header}>
          <h1>FanMind freischalten</h1>
          <p>{packageMissing ? "Dein Workspace ist angelegt. Es wurde kein Abo gestartet." : "Schließe deine Zahlung ab, damit dein Workspace aktiviert werden kann."}</p>
        </header>

        {packageMissing ? (
          packageSelectable ? packageForm : (
            <div className={styles.infoBox}>Die Pakete sind noch nicht buchbar. Dein Workspace bleibt erhalten; du kannst nach der Freischaltung hier ein Paket wählen.</div>
          )
        ) : workspace && plan ? (
          <div className={styles.grid}>
            <section className={styles.panel} aria-labelledby="billing-plan-title">
              <p className={styles.panelKicker}>Ausgewähltes Angebot</p>
              <h2 id="billing-plan-title">Dein Paket</h2>
              <dl className={styles.facts}>
                <div><dt>Paketname</dt><dd>{plan.name}</dd></div>
                <div><dt>Heute fällig</dt><dd>{plan.dueToday}</dd></div>
                {plan.monthly ? <div><dt>Danach monatlich</dt><dd>{plan.monthly}</dd></div> : null}
                <div><dt>Laufzeit</dt><dd>{plan.term}</dd></div>
                <div><dt>Status</dt><dd><span className={styles.status}>{plan.status}</span></dd></div>
              </dl>
            </section>

            <section className={styles.panel} aria-labelledby="billing-payment-title">
              <p className={styles.panelKicker}>Nächster Schritt</p>
              <h2 id="billing-payment-title">Sichere Zahlung</h2>
              <dl className={styles.facts}>
                <div><dt>Workspace</dt><dd>{workspace.name}</dd></div>
                <div><dt>Zahlungsabwicklung</dt><dd>Sichere Zahlung</dd></div>
                <div><dt>Zahlart</dt><dd>{checkoutPaymentMethodText}</dd></div>
                <div><dt>Zahlungsdaten</dt><dd>Stripe erfasst sie und führt die Abbuchung durch.</dd></div>
                <div><dt>Steuer</dt><dd>Nettopreis · Stripe Tax berechnet den anwendbaren Steuersatz oder Reverse Charge.</dd></div>
              </dl>
            </section>
          </div>
        ) : (
          <div className={styles.infoBox}>Dein Workspace wird vorbereitet. Bitte aktualisiere die Seite in Kürze.</div>
        )}

        {packageMissing && isFreeAccessCodesEnabled() ? (
          <form action={redeemVoucher} className={styles.voucher}>
            <label htmlFor="voucher">{language === "en" ? "Voucher for free access" : "Gutschein für kostenlosen Zugang"}</label>
            <input id="voucher" name="voucher" required maxLength={64} autoComplete="off" autoCapitalize="characters" spellCheck={false}
              placeholder="FM-XXXX-XXXX-XXXX-XXXX" aria-describedby={voucherError ? "voucher-error" : undefined} />
            <button className={buttonStyles.button} type="submit">{language === "en" ? "Redeem" : "Einlösen"}</button>
            {voucherError ? <p id="voucher-error" role="alert">{voucherError}</p> : null}
          </form>
        ) : null}

        <div className={styles.checkoutFooter}>
          <ul className={styles.trustList} aria-label="Sicherheit und Vertrauen">
            <li>Sichere Zahlung</li>
            <li>{checkoutPaymentMethodText}</li>
            <li>Keine Bankdaten in FanMind</li>
            <li>Kartendaten werden von FanMind nicht gespeichert</li>
          </ul>
          <div className={styles.actions}>
            {errorCode === "package-selection" ? (
              <div className={styles.infoBox} role="alert">Das Paket konnte nicht übernommen werden. Bitte versuche es erneut oder kontaktiere FanMind.</div>
            ) : null}
            {packageMissing ? null : checkoutFrozen ? (
              <div className={styles.infoBox}>{STRIPE_BILLING_WRITE_FREEZE_MESSAGE}</div>
            ) : dailyAccessDenied ? (
              <div className={styles.infoBox}>{language === "en" ? "This offer is not available for your account. Please contact FanMind." : "Dieses Angebot ist für dein Konto nicht verfügbar. Bitte kontaktiere FanMind."}</div>
            ) : paymentTermsBlocked && canAcceptPaymentTerms ? (
              <PaymentTermsForm language={language} error={termsError} />
            ) : paymentTermsBlocked ? (
              <div className={styles.infoBox}>Die verbindliche Version der Zahlungsbedingungen ist noch nicht serverseitig bestätigt. Bis dahin wird keine Stripe-Zahlungssitzung erzeugt.</div>
            ) : !checkoutReady && !isDemo ? (
              <div className={styles.infoBox}>Die Zahlung ist aktuell noch nicht vollständig konfiguriert. Bitte kontaktiere FanMind.</div>
            ) : hasUnclearPaymentOption || errorCode === "payment-option" ? (
              <div className={styles.infoBox}>Deine Zahlungsoption konnte nicht eindeutig zugeordnet werden. Bitte kontaktiere FanMind.</div>
            ) : checkoutPreparationFailed || errorCode === "payment-start" ? (
              <div className={styles.infoBox}>Die Zahlung konnte aktuell nicht vorbereitet werden. Bitte versuche es erneut oder kontaktiere FanMind.</div>
            ) : capacityPlan && canStartCheckout ? (
              <form action="/billing/checkout" method="post">
                {startPriceNotice ? <p>{startPriceNotice} {language === "en" ? "Enter your code on the payment page." : "Deinen Gutschein gibst du auf der Zahlungsseite ein."}</p> : null}
                <button className={buttonStyles.button} type="submit">Weiter zur Zahlung</button>
              </form>
            ) : checkoutUrl ? (
              <div className={buttonStyles.wrap}>
                <a className={buttonStyles.button} href={checkoutUrl}>Weiter zur Zahlung</a>
              </div>
            ) : isDemo ? (
              <div className={styles.infoBox}>Demo-Zugang aktiv. Für diesen Zugang ist keine Zahlung erforderlich.</div>
            ) : null}
          </div>
        </div>
        {capacityPlan && packageSelectable ? (
          <details>
            <summary>{language === "en" ? "Choose another package" : "Anderes Paket wählen"}</summary>
            {packageForm}
          </details>
        ) : null}
        <Link className={styles.logout} href="/logout" prefetch={false}>Abmelden</Link>
      </section>
    </main>
  );
}

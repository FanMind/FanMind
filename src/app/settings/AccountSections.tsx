import { CapacityPackageSelection } from "@/components/CapacityPackageSelection";
import { capacityRegistrationPackages } from "@/lib/capacityRegistrationPolicy.mjs";
import type { CapacityPackageManagement } from "@/lib/capacityPackageManagement";
import { BillingCheckoutButton } from "@/components/BillingCheckoutButton";
import { ComingSoonMark } from "@/components/ComingSoonMark";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { AI_TIER_IDS, formatAiTierPrice, getAiTierConfig } from "@/config/aiTiers.mjs";
import {
  getBillingCheckoutActionLabel,
  shouldShowBillingCheckoutAction,
} from "@/lib/billing";
import { getCustomerOptionLabel, getWorkspacePlanLabel } from "@/lib/dashboardFeatures";
import { resolvePublicWorkspacePlanId } from "@/lib/publicDailyPlanPolicy.mjs";
import { getBillingStatusLabel } from "@/lib/billing";
import { resolveSubscriptionCancellation } from "@/lib/subscriptionCancellation";
import type { CustomerInvoiceSummary } from "@/lib/customerBilling";
import type {
  SupabaseServerUser,
  WorkspaceDashboardRow,
} from "@/lib/supabase/server";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import type { FanMindBrightness } from "@/lib/userPreferences";
import { st } from "@/lib/settingsCopy";
import { AccountTabs, SETTINGS_ACCOUNT_TABS, type SettingsAccountPage } from "./AccountTabs";
export type { SettingsAccountPage } from "./AccountTabs";
import { SettingsPreferenceForm } from "./SettingsPreferenceForm";
import { requestCapacitySandboxCancellation, revokeCapacitySandboxCancellation, submitCapacityPackageChange } from "./package/actions";
import dashboardStyles from "../dashboard/dashboard.module.css";
import profileStyles from "./profile/profile.module.css";
import { isAdminCrmAccessWorkspace } from "@/lib/adminCrmAccessPolicy.mjs";
export type ProfileField = {
  label: string;
  value: string;
  source: "real" | "placeholder";
  group: "personal" | "workspace" | "tax";
};

const EMPTY_VALUE = "Noch nicht hinterlegt";

type PackageCard = {
  key: string;
  name: string;
  price: string;
  description: string;
  features: string[];
  planId: "pilot" | "starter";
  commercialOption: string;
  canStartCheckout: boolean;
};

type AddOnCard = {
  key: string;
  name: string;
  purpose: string;
  status: "Nicht aktiv" | "Aktiv" | "Coming Soon" | "Auf Anfrage";
  price: string;
  features?: string[];
  showComingSoonMark?: boolean;
};

// Contracts that are no longer offered. A card is shown only to a workspace
// that already has exactly this commercial option.
const EXISTING_CONTRACT_CARDS: PackageCard[] = [
  {
    key: "starter_paid_setup",
    name: "Starter Flex",
    price: "312 €/Monat",
    description: "Dein bestehender Vertrag ohne Mindestlaufzeit; Kündigung zum Ende des bezahlten Abrechnungsmonats.",
    features: [
      "jederzeit zum Monatsende kündbar",
      "laufender Monat vollständig zahlbar",
      "produktiver CRM-Kern",
      "Copy-&-Open Workflow",
    ],
    planId: "starter",
    commercialOption: "starter_paid_setup",
    canStartCheckout: false,
  },
  {
    key: "starter_no_setup_commitment",
    name: "Starter 12 Monate",
    price: "312 €/Monat",
    description: "Dein bestehender Vertrag mit 12 Monaten Mindestlaufzeit.",
    features: [
      "12 Monate Mindestlaufzeit",
      "danach Verlängerung um jeweils einen Monat",
      "produktiver CRM-Kern",
      "Planungssicherheit",
    ],
    planId: "starter",
    commercialOption: "starter_no_setup_commitment",
    canStartCheckout: false,
  },
  {
    key: "internal_daily_test",
    name: "Daily",
    price: "1 €/Tag",
    description: "FanMind mit täglicher Abrechnung.",
    features: ["täglich kündbar", "Copy-&-Open Workflow"],
    planId: "pilot",
    commercialOption: "internal_daily_test",
    canStartCheckout: true,
  },
];

const AI_ADD_ON_CARDS: AddOnCard[] = AI_TIER_IDS.map((tierId) => {
  const tier = getAiTierConfig(tierId);
  return {
    key: `ai_${tier.id}`,
    name: tier.name,
    purpose: tier.description,
    status: tier.publicStatus,
    price: formatAiTierPrice(tier),
    features: [...tier.features],
    showComingSoonMark: tier.publicStatus === "Coming Soon",
  };
});

const ADD_ON_CARDS: AddOnCard[] = [
  {
    key: "reach_analysis",
    name: "Reichweitenanalyse",
    purpose:
      "Vorbereitete Auswertung für Reichweite und Resonanz ohne Voll-Analytics-Suite.",
    status: "Nicht aktiv",
    price: "auf Anfrage",
    features: ["vorbereitet", "manuelle Prüfung"],
    showComingSoonMark: true,
  },
  {
    key: "campaign_insights",
    name: "Kampagnen-Insights",
    purpose: "Spätere Einordnung von Kampagnenwirkung ohne Versandautomation.",
    status: "Coming Soon",
    price: "auf Anfrage",
    features: ["Roadmap-Vorschau", "keine Versandautomation"],
    showComingSoonMark: true,
  },
  {
    key: "custom",
    name: "Custom Add-on",
    purpose: "Platzhalter für geprüfte Zusatzmodule auf Anfrage.",
    status: "Auf Anfrage",
    price: "auf Anfrage",
    features: ["individueller Wunsch", "manuelle Freigabe"],
    showComingSoonMark: true,
  },
];

function getPackageCards(workspace: WorkspaceDashboardRow): PackageCard[] {
  if (isAdminCrmAccessWorkspace(workspace)) return [];
  return EXISTING_CONTRACT_CARDS.filter((card) => card.commercialOption === workspace.commercial_option);
}

function getAddOnChipClass(status: AddOnCard["status"]): string {
  if (status === "Aktiv") return profileStyles.statusChip;
  if (status === "Coming Soon") return profileStyles.mutedBadge;
  if (status === "Auf Anfrage") return profileStyles.warningChip;
  return profileStyles.softChip;
}

function getAddOnRequestHref(
  workspace: WorkspaceDashboardRow,
  addOn: AddOnCard,
  action: "add" | "cancel",
  t: (text: string) => string,
): string {
  const actionLabel =
    action === "add" ? t("Hinzufügen anfragen") : t("Kündigung anfragen");
  const subject = encodeURIComponent(
    `FanMind Add-on ${actionLabel}: ${t(addOn.name)}`,
  );
  const body = encodeURIComponent(
    [
      `Workspace: ${workspace.name}`,
      `Add-on: ${t(addOn.name)}`,
      `${t("Aktion:")} ${actionLabel}`,
      t("Bitte prüft die Abrechnung manuell. Es soll keine automatische Abbuchung ohne bestätigten Flow erfolgen."),
    ].join("\n"),
  );

  return `mailto:fanmind@fanmind.ch?subject=${subject}&body=${body}`;
}

export function getSettingsAccountPageTitle(
  activePage: SettingsAccountPage,
  locale: FanMindLanguage = "de",
): string {
  const tab = SETTINGS_ACCOUNT_TABS.find((item) => item.key === activePage);
  return (locale === "en" ? tab?.labelEn : tab?.label) ?? st(locale, "Profil");
}

export function getSettingsAccountPageHref(
  activePage: SettingsAccountPage,
): string {
  return (
    SETTINGS_ACCOUNT_TABS.find((item) => item.key === activePage)?.href ??
    "/settings/profile"
  );
}

export function getPlanLabel(workspace: WorkspaceDashboardRow): string {
  if (isAdminCrmAccessWorkspace(workspace)) return "Starter CRM · kostenloser Adminzugang";
  if (resolvePublicWorkspacePlanId(workspace) === "daily") return getWorkspacePlanLabel(workspace);
  return getCustomerOptionLabel(workspace.commercial_option);
}

export function getProfileFields(
  user: SupabaseServerUser,
  workspace: WorkspaceDashboardRow,
  userDisplayName: string,
  locale: FanMindLanguage,
): ProfileField[] {
  const email =
    typeof user.email === "string" && user.email.trim()
      ? user.email.trim()
      : EMPTY_VALUE;
  const workspaceName = workspace.name?.trim() || EMPTY_VALUE;
  const metadata = user.user_metadata ?? {};
  const value = (...keys: string[]) => {
    for (const key of keys) {
      const candidate = metadata[key];
      if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    }
    return EMPTY_VALUE;
  };
  const field = (label: string, fieldValue: string, group: ProfileField["group"]): ProfileField => ({
    label,
    value: fieldValue,
    source: fieldValue === EMPTY_VALUE ? "placeholder" : "real",
    group,
  });

  return [
    field("Anzeigename / Name", userDisplayName, "personal"),
    field("E-Mail", email, "personal"),
    field("Telefon", value("phone", "phone_number", "telephone"), "personal"),
    field("Sprache", locale === "en" ? "English" : "Deutsch", "personal"),
    field("Rolle / Zielgruppe", value("role_audience", "role", "target_group", "audience"), "personal"),
    field("Workspace-Name", workspaceName, "workspace"),
    field("Unternehmen / Club / Creator", workspace.organization_name?.trim() || (value("organization", "organisation", "company", "club", "creator_name") === EMPTY_VALUE ? workspaceName : value("organization", "organisation", "company", "club", "creator_name")), "workspace"),
    field("Straße / Hausnummer", workspace.street_address?.trim() || value("street", "address_street", "street_address"), "workspace"),
    field("PLZ", workspace.postal_code?.trim() || value("postal_code", "zip", "address_zip"), "workspace"),
    field("Ort", workspace.city?.trim() || value("city", "address_city", "locality"), "workspace"),
    field("Land", workspace.country?.trim() || value("country", "address_country"), "workspace"),
    field("UID / VAT ID", workspace.vat_id?.trim() || value("vat_id", "uid", "tax_id"), "tax"),
    field("Steuernummer", workspace.tax_number?.trim() || value("tax_number"), "tax"),
    field("Firmenbuchnummer", workspace.company_register_number?.trim() || value("company_register_number", "commercial_register_number"), "tax"),
    field("Firmenbuchgericht", workspace.company_register_court?.trim() || value("company_register_court", "commercial_register_court"), "tax"),
  ];
}

export function SettingsHeaderBar({
  activePage,
  locale = "de",
}: {
  activePage: SettingsAccountPage;
  locale?: FanMindLanguage;
}) {
  return <AccountTabs activePage={activePage} locale={locale} />;
}

function formatMoney(cents: number | null | undefined, locale: FanMindLanguage): string {
  return typeof cents === "number"
    ? (cents / 100).toLocaleString(locale === "en" ? "en-GB" : "de-DE", {
        style: "currency",
        currency: "EUR",
      })
    : "—";
}

function formatDate(value: string | null | undefined, locale: FanMindLanguage): string {
  return value ? new Date(value).toLocaleDateString(locale === "en" ? "en-GB" : "de-DE") : "—";
}

export function ProfileSettingsSection({
  fields,
  hasOnlyRealValues,
  preferencesAction,
  locale,
  brightness,
  preferencesError,
  personalAction,
  workspaceAction,
  taxAction,
  profileSaved,
  workspaceSaved,
  taxSaved,
  personalError,
  workspaceError,
  taxError,
}: {
  fields: ProfileField[];
  hasOnlyRealValues: boolean;
  preferencesAction: (formData: FormData) => void;
  personalAction: (formData: FormData) => void;
  workspaceAction: (formData: FormData) => void;
  taxAction: (formData: FormData) => void;
  profileSaved?: boolean;
  workspaceSaved?: boolean;
  taxSaved?: boolean;
  personalError?: string | null;
  workspaceError?: string | null;
  taxError?: string | null;
  locale: FanMindLanguage;
  brightness: FanMindBrightness;
  preferencesError?: string | null;
}) {
  const t = (text: string) => st(locale, text);
  const valueFor = (label: string) => fields.find((field) => field.label === label)?.value ?? "";
  const inputValue = (label: string) => {
    const value = valueFor(label);
    return value === EMPTY_VALUE ? "" : value;
  };
  const input = (name: string, label: string, maxLength: number, readOnly = false, type = "text") => (
    <label className={profileStyles.formField}>
      <span>{t(label)}</span>
      <input name={name} type={type} defaultValue={inputValue(label)} maxLength={maxLength} readOnly={readOnly} aria-readonly={readOnly} />
    </label>
  );

  return (
    <div className={profileStyles.profileGrid}>
      <section className={profileStyles.compactCard} aria-labelledby="personal-profile-title">
        <div className={profileStyles.cardHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>{t("Profil")}</p>
            <h2 id="personal-profile-title">{t("Persönliche Daten")}</h2>
          </div>
          <span className={profileStyles.softChip}>{t(hasOnlyRealValues ? "Vollständig" : "Editierbar")}</span>
        </div>
        <p className={profileStyles.headerCopy}>{t("Deine E-Mail-Adresse ist geschützt und kann hier nicht geändert werden. Diese Karte speichert nur Name, Telefon und Rolle/Zielgruppe.")}</p>
        {profileSaved ? <p className={profileStyles.successNotice}>{t("Persönliche Daten wurden gespeichert.")}</p> : null}
        {personalError ? <p className={dashboardStyles.error}>{t(personalError)}</p> : null}
        <form action={personalAction} className={profileStyles.profileForm}>
          <div className={profileStyles.formGrid}>
            {input("displayName", "Anzeigename / Name", 120)}
            {input("email", "E-Mail", 180, true, "email")}
            {input("phone", "Telefon", 40, false, "tel")}
            {input("roleAudience", "Rolle / Zielgruppe", 120)}
          </div>
          <div className={profileStyles.actionRow}><button type="submit" className={profileStyles.smallSaveButton}>{t("Persönliche Daten speichern")}</button></div>
        </form>
      </section>

      <section className={profileStyles.compactCard} aria-labelledby="workspace-profile-title">
        <div className={profileStyles.cardHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>Workspace</p>
            <h2 id="workspace-profile-title">{t("Workspace / Unternehmen")}</h2>
          </div>
          <span className={profileStyles.softChip}>{t("Stammdaten")}</span>
        </div>
        <p className={profileStyles.headerCopy}>{t("Diese Karte aktualisiert nur Workspace-Name, Organisation und Adresse.")}</p>
        {workspaceSaved ? <p className={profileStyles.successNotice}>{t("Workspace-Stammdaten wurden gespeichert.")}</p> : null}
        {workspaceError ? <p className={dashboardStyles.error}>{t(workspaceError)}</p> : null}
        <form action={workspaceAction} className={profileStyles.profileForm}>
          <div className={profileStyles.formGrid}>
            {input("workspaceName", "Workspace-Name", 120)}
            {input("organizationName", "Unternehmen / Club / Creator", 160)}
            {input("streetAddress", "Straße / Hausnummer", 180)}
            {input("postalCode", "PLZ", 24)}
            {input("city", "Ort", 100)}
            {input("country", "Land", 80)}
          </div>
          <div className={profileStyles.actionRow}><button type="submit" className={profileStyles.smallSaveButton}>{t("Workspace speichern")}</button></div>
        </form>
      </section>

      <section className={profileStyles.compactCard} aria-labelledby="tax-profile-title">
        <div className={profileStyles.cardHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>{t("Steuern")}</p>
            <h2 id="tax-profile-title">{t("Steuerdaten")}</h2>
          </div>
          <span className={profileStyles.softChip}>{t("Separat")}</span>
        </div>
        <p className={profileStyles.headerCopy}>{t("Diese Karte speichert ausschließlich UID/VAT ID, Steuernummer und Registerdaten.")}</p>
        {taxSaved ? <p className={profileStyles.successNotice}>{t("Steuerdaten wurden gespeichert.")}</p> : null}
        {taxError ? <p className={dashboardStyles.error}>{t(taxError)}</p> : null}
        <form action={taxAction} className={profileStyles.profileForm}>
          <div className={profileStyles.formGrid}>
            {input("vatId", "UID / VAT ID", 40)}
            {input("taxNumber", "Steuernummer", 60)}
            {input("companyRegisterNumber", "Firmenbuchnummer", 80)}
            {input("companyRegisterCourt", "Firmenbuchgericht", 120)}
          </div>
          <div className={profileStyles.actionRow}><button type="submit" className={profileStyles.smallSaveButton}>{t("Steuerdaten speichern")}</button></div>
        </form>
      </section>

      <section className={profileStyles.compactCard} aria-labelledby="preference-profile-title">
        <div className={profileStyles.cardHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>{t("Einstellungen")}</p>
            <h2 id="preference-profile-title">{t("Sprache & Helligkeit")}</h2>
          </div>
          <span className={profileStyles.softChip}>{t("Gespeichert pro Nutzer")}</span>
        </div>
        {preferencesError ? <p className={dashboardStyles.error}>{t(preferencesError)}</p> : null}
        <SettingsPreferenceForm action={preferencesAction} locale={locale} brightness={brightness} returnTo="/settings/profile" formClassName={profileStyles.profilePreferenceForm} buttonClassName={profileStyles.profilePreferenceButton} />
      </section>

      <section className={profileStyles.compactCard} aria-labelledby="gdpr-profile-title">
        <div className={profileStyles.cardHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>{locale === "en" ? "Privacy" : "DSGVO"}</p>
            <h2 id="gdpr-profile-title">{locale === "en" ? "Data disclosure" : "Datenauskunft"}</h2>
          </div>
          <span className={profileStyles.warningChip}>{t("Sicherer Ablauf")}</span>
        </div>
        <p className={profileStyles.headerCopy}>{locale === "en" ? "The PDF contains the account, authorized workspace, contacts, own stored Support conversations and current Support AI consent evidence (status, text version, grant/withdrawal times), stored Meta chats/comments, stored copies of your own posts, saved post figures and analysis profiles. Passwords, access keys and data from other workspaces are not included." : "Die PDF enthält Konto, autorisierten Workspace, Kontakte, eigene gespeicherte Supportgespräche und den aktuellen Support-KI-Einwilligungsnachweis (Status, Textversion, Erteilungs-/Widerrufszeitpunkt), gespeicherte Meta-Chats/Kommentare, gespeicherte Kopien deiner eigenen Beiträge, gespeicherte Beitragszahlen und Analyseprofile. Passwörter, Zugangsschlüssel und Daten anderer Workspaces sind nicht enthalten."}</p>
        <div className={profileStyles.actionRowSplit}>
          <a className={profileStyles.mailButton} href={`/settings/profile/data-export?lang=${locale}`}>{locale === "en" ? "Download PDF data disclosure" : "PDF-Datenauskunft herunterladen"}</a>
          <a className={profileStyles.mailButton} href="/settings/account-deletion">{locale === "en" ? "Delete account and data" : "Account und Daten löschen"}</a>
        </div>
      </section>
    </div>
  );
}


function CapacityPackageChangeSection({ management, result, locale }: { management: CapacityPackageManagement; result?: string | null; locale: FanMindLanguage }) {
  const t = (text: string) => st(locale, text);
  const packages = capacityRegistrationPackages(locale);
  const current = packages.find(plan => plan.id === management.currentPackage);
  const queued = packages.find(plan => plan.id === management.pending?.packageId);
  const nextDate = management.pending && new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-AT", {
    dateStyle:"medium", timeStyle:"short", timeZone:"Europe/Vienna",
  }).format(new Date(management.pending.effectiveAt*1000));
  const pending = management.pending;
  return (
    <section className={profileStyles.managementCard} aria-labelledby="capacity-change-title">
      <h3 id="capacity-change-title">{t("Monatspaket wechseln")}</h3>
      <p>{t("Das bisher bezahlte Paket gilt bis zum Ende der laufenden Abrechnungsperiode. Für das neue Paket wird erst bei der regulären Verlängerung der volle Monatspreis zuzüglich anwendbarer Steuern fällig.")}</p>
      {current ? <p>{t("Aktuelles Paket:")} {current.name} · {current.price}</p> : null}
      {result === "unavailable" ? <p role="alert" className={dashboardStyles.error}>{t("Der Paketwechsel konnte nicht bestätigt werden. Prüfe den angezeigten Status vor einem erneuten Versuch.")}</p> : null}
      {result === "withdrawn" && !pending ? <p role="status">{t("Der vorgemerkte Wechsel wurde zurückgenommen.")}</p> : null}
      {pending ? <>
        <p role="status">{t(pending.status === "scheduled" ? "Vorgemerkt" : pending.status === "withdrawing" ? "Rücknahme in Prüfung" : "Vormerkung in Prüfung")}: {queued?.name} · {queued?.price} {t("ab")} {nextDate} {t("(Wien), vorbehaltlich der bestätigten Zahlung.")}</p>
        {management.canRequest && pending.status === "preparing" ? <form action={submitCapacityPackageChange}>
          <input type="hidden" name="changeAction" value="schedule" />
          <input type="hidden" name="capacityPackage" value={pending.packageId} />
          <input type="hidden" name="confirmChange" value="on" />
          <button type="submit" className={profileStyles.packageButton}>{t("Vormerkung fortsetzen")}</button>
        </form> : null}
        {management.canRequest && pending.status !== "preparing" ? <form action={submitCapacityPackageChange}>
          <input type="hidden" name="changeAction" value="withdraw" />
          <button type="submit" className={profileStyles.packageButton}>{t("Vormerkung zurücknehmen")}</button>
        </form> : null}
      </> : management.canRequest ? <form action={submitCapacityPackageChange}>
        <input type="hidden" name="changeAction" value="schedule" />
        <label>{t("Neues Monatspaket")} <select name="capacityPackage" defaultValue="" required>
          <option value="" disabled>{t("Bitte wählen")}</option>
          {packages.filter(plan=>plan.id!==management.currentPackage).map(plan=><option key={plan.id} value={plan.id}>{plan.name} · {plan.price}</option>)}
        </select></label>
        <label><input type="checkbox" name="confirmChange" required /> {t("Wechsel zum nächsten regulären Abrechnungstermin bestätigen")}</label>
        <button type="submit" className={profileStyles.packageButton}>{t("Paketwechsel vormerken")}</button>
      </form> : null}
    </section>
  );
}

export function PackageSettingsSection({
  workspace,
  cancelAction,
  revokeCancelAction,
  cancelError,
  cancelSaved,
  capacityManagement,
  capacityChangeResult,
  capacityCancellationResult,
  locale = "de",
}: {
  locale?: FanMindLanguage;
  workspace: WorkspaceDashboardRow;
  cancelAction: () => Promise<void>;
  revokeCancelAction: () => Promise<void>;
  cancelError?: string | null;
  cancelSaved?: string | null;
  capacityManagement?: CapacityPackageManagement | null;
  capacityChangeResult?: string | null;
  capacityCancellationResult?: string | null;
}) {
  const t = (text: string) => st(locale, text);
  const packageCards = capacityManagement ? [] : getPackageCards(workspace);
  // KI Standard, Plus and Ultra belong to the former Starter contracts only.
  const hasStarterContract = packageCards.some((card) => card.planId === "starter");
  const addOnCards = (hasStarterContract ? [...AI_ADD_ON_CARDS, ...ADD_ON_CARDS] : ADD_ON_CARDS)
    .filter((addOn) => showUnfinished.plannedAddOns || !addOn.showComingSoonMark);
  const cancellation = resolveSubscriptionCancellation(workspace);
  const hasCancellation = capacityManagement?.cancellationPending ?? Boolean(workspace.subscription_cancel_requested_at);
  const cancellationInProgress = capacityManagement && capacityManagement.cancellationIntent !== null;
  const withdrawingCancellation = cancellationInProgress ? capacityManagement.cancellationIntent === false : hasCancellation;

  return (
    <section aria-labelledby="package-profile-title">
      <h2 id="package-profile-title" className={profileStyles.visuallyHidden}>
        {t("Hauptpakete und Add-ons")}
      </h2>
      <div className={profileStyles.managementCard} aria-labelledby="subscription-management-title">
        <div className={profileStyles.cardHeader}>
          <div>
            <p className={dashboardStyles.eyebrow}>{t("Abo verwalten")}</p>
            <h3 id="subscription-management-title">{t("Vertrag & Kündigung")}</h3>
          </div>
          <span className={hasCancellation ? profileStyles.warningChip : profileStyles.statusChip}>{t(hasCancellation ? "Kündigung vorgemerkt" : getBillingStatusLabel(workspace.billing_status))}</span>
        </div>
        {cancelError ? <p className={dashboardStyles.error}>{t(cancelError)}</p> : null}
        {cancelSaved ? <p className={profileStyles.successNotice}>{t(cancelSaved)}</p> : null}
        {capacityManagement && capacityCancellationResult === "unavailable" ? <p role="alert" className={dashboardStyles.error}>{t("Die Abo-Änderung konnte nicht bestätigt werden. Prüfe den Status, bevor du es erneut versuchst.")}</p> : null}
        {capacityManagement && capacityCancellationResult === "scheduled" ? <p role="status">{t("Stripe hat die Kündigung zum Periodenende bestätigt.")}</p> : null}
        {capacityManagement && capacityCancellationResult === "continued" ? <p role="status">{t("Stripe hat die Fortsetzung des Abos bestätigt.")}</p> : null}
        {capacityManagement?.pending || capacityCancellationResult === "withdraw_required" ? <p role="status">{t("Nimm den vorgemerkten Paketwechsel zurück, bevor du die Kündigung änderst.")}</p> : null}
        {cancellationInProgress ? <p role="status">{t("Der Abrechnungsstatus wird abgeglichen. Bis dahin kannst du denselben Auftrag erneut prüfen.")}</p> : null}
        <dl className={profileStyles.subscriptionGrid}>
          <div><dt>{t("Aktuelles Paket")}</dt><dd>{capacityRegistrationPackages(locale).find(plan=>plan.id===capacityManagement?.currentPackage)?.name ?? t(cancellation.currentPackage)}</dd></div>
          <div><dt>{t("Vertragsstatus")}</dt><dd>{t(hasCancellation ? "Kündigung vorgemerkt" : getBillingStatusLabel(workspace.billing_status))}</dd></div>
          <div><dt>{t("Mindestlaufzeit")}</dt><dd>{formatDate(cancellation.minimumTermEndsAt, locale)}</dd></div>
          <div><dt>{t("Nächstes Abrechnungsdatum")}</dt><dd>{formatDate(cancellation.nextBillingAt, locale)}</dd></div>
          <div><dt>{t("Mögliches Kündigungsdatum")}</dt><dd>{formatDate(cancellation.possibleCancellationAt, locale)}</dd></div>
          <div><dt>{t("Wirksames Vertragsende")}</dt><dd>{formatDate(workspace.subscription_effective_end_at ?? cancellation.effectiveEndAt, locale)}</dd></div>
        </dl>
        <p className={profileStyles.headerCopy}>{t("Account und Login bleiben erhalten. Keine sofortige Abschaltung während bezahlter oder gebundener Zeiträume; nach Vertragsende wird der Workspace in einen Archiv-/Lesemodus versetzt.")}</p>
        {withdrawingCancellation ? (
          <form action={capacityManagement ? revokeCapacitySandboxCancellation : revokeCancelAction} className={profileStyles.actionRow}>
            <button type="submit" className={profileStyles.packageButton} disabled={capacityManagement ? !capacityManagement.canCancel : undefined}>{t("Kündigung zurücknehmen")}</button>
          </form>
        ) : (
          <details className={profileStyles.cancelBox}>
            <summary>{t("Zum Vertragsende kündigen")}</summary>
            <p>{t("Bestätigung: FanMind kündigt dieses Abo zum wirksamen Vertragsende")} {formatDate(cancellation.effectiveEndAt, locale)}{t(". Der Account wird nicht gelöscht; DSGVO-Löschung ist ein separater Prozess.")}</p>
            <form action={capacityManagement ? requestCapacitySandboxCancellation : cancelAction}><button type="submit" className={profileStyles.dangerButton} disabled={!(capacityManagement?.canCancel ?? cancellation.canSelfService)}>{t("Zum Vertragsende kündigen")}</button></form>
          </details>
        )}
      </div>

      {capacityManagement ? <CapacityPackageChangeSection management={capacityManagement} result={capacityChangeResult} locale={locale} /> : <>
        <CapacityPackageSelection language={locale} />
        <p className={profileStyles.supportHint}>{t("Dein bestehender Vertrag und seine Kündigungsbedingungen bleiben erhalten. Ein Upgrade oder Downgrade wird durch die Auswahl nicht ausgelöst.")}</p>
      </>}
      <div className={profileStyles.packageCardGrid}>
        {packageCards.map((card) => (
          <article
            className={`${profileStyles.packageCard} ${profileStyles.packageCardCurrent}`}
            key={card.key}
          >
            <div className={profileStyles.packageCardTop}>
              <h3>{t(card.name)}</h3>
              <span className={profileStyles.statusChip}>{t("Aktuell")}</span>
            </div>
            <p className={profileStyles.packagePrice}>{t(card.price)}</p>
            <p className={profileStyles.packageDescription}>
              {t(card.description)}
            </p>
            <ul className={profileStyles.packageFeatureList}>
              {card.features.map((feature) => (
                <li key={feature}>{t(feature)}</li>
              ))}
            </ul>
            {card.canStartCheckout && shouldShowBillingCheckoutAction(workspace) ? (
              <BillingCheckoutButton
                planId={card.planId}
                commercialOption={card.commercialOption}
                label={t(getBillingCheckoutActionLabel(
                  workspace.billing_status,
                ))}
                locale={locale}
                showHint={false}
              />
            ) : (
              <span className={profileStyles.packageButtonDisabled}>
                {t("Aktuell")}
              </span>
            )}
          </article>
        ))}
      </div>

      {addOnCards.length ? <>
      <div className={profileStyles.packageSectionHeader}>
        <div>
          <p className={profileStyles.invoiceLabel}>{t("Zusatzpakete / Add-ons")}</p>
          {hasStarterContract ? (
            <p className={profileStyles.invoiceValue}>
              {t(showUnfinished.plannedAddOns
                ? "Die KI-Erweiterungen gehören ausschließlich zu deinem bestehenden Starter-Vertrag. KI Plus und KI Ultra sind noch nicht buchbar."
                : "Die KI-Erweiterungen gehören ausschließlich zu deinem bestehenden Starter-Vertrag.")}
            </p>
          ) : null}
        </div>
      </div>
      <div className={profileStyles.addOnGrid}>
        {addOnCards.map((addOn) => {
          const showStatusBadge = true;

          return (
            <article className={profileStyles.addOnCard} key={addOn.key}>
              <div className={profileStyles.packageCardTop}>
                <h3>{t(addOn.name)}</h3>
                {showStatusBadge ? (
                  <span className={getAddOnChipClass(addOn.status)}>
                    {t(addOn.status)}
                  </span>
                ) : null}
              </div>
              <p className={profileStyles.packageDescription}>{t(addOn.purpose)}</p>
              {addOn.features ? (
                <ul className={profileStyles.packageFeatureList}>
                  {addOn.features.map((feature) => (
                    <li key={feature}>{t(feature)}</li>
                  ))}
                </ul>
              ) : null}
              <p className={profileStyles.addOnPrice}>{t(addOn.price)}</p>
              {addOn.showComingSoonMark ? (
                <div className={profileStyles.cardMarkSlot}>
                  <ComingSoonMark
                    size="small"
                    className={profileStyles.settingsComingSoonMark}
                  />
                </div>
              ) : null}
              {addOn.status === "Aktiv" || addOn.showComingSoonMark ? null : (
                <a
                  className={profileStyles.packageButton}
                  href={getAddOnRequestHref(workspace, addOn, "add", t)}
                >
                  {t("Anfragen")}
                </a>
              )}
            </article>
          );
        })}
      </div>
      </> : null}
    </section>
  );
}

export function InvoicesSettingsSection({
  invoices,
  invoiceError,
  taxNote,
  locale = "de",
}: {
  locale?: FanMindLanguage;
  invoices: CustomerInvoiceSummary[];
  invoiceError: string | null;
  taxNote: string | null;
}) {
  const t = (text: string) => st(locale, text);
  const hasDemoInvoices = invoices.some((invoice) => invoice.isDemo);

  return (
    <section
      className={profileStyles.invoiceTableSection}
      aria-labelledby="invoice-table-title"
    >
      <h2 id="invoice-table-title" className={profileStyles.visuallyHidden}>
        {t("Rechnungsübersicht")}
      </h2>
      {invoiceError ? (
        <p className={dashboardStyles.error}>{t(invoiceError)}</p>
      ) : null}
      {hasDemoInvoices ? (
        <p className={profileStyles.invoiceDemoNotice}>
          <span className={profileStyles.warningChip}>Demo</span>{" "}
          {t("Beispielrechnung – keine echte Forderung")}
        </p>
      ) : null}
      <div className={profileStyles.invoiceTableWrap}>
        <table className={invoices.length ? profileStyles.invoiceTable : `${profileStyles.invoiceTable} ${profileStyles.invoiceTableEmpty}`}>
          <thead>
            <tr>
              <th scope="col">{t("Datum")}</th>
              <th scope="col">{t("Rechnungsnummer / Stripe Invoice ID")}</th>
              <th scope="col">Status</th>
              <th scope="col">{t("Betrag fällig")}</th>
              <th scope="col">{t("Betrag bezahlt")}</th>
              <th scope="col">{t("Steuer / USt-Hinweis")}</th>
              <th scope="col" className={profileStyles.invoiceActionsHeader}>
                {t("Aktionen")}
              </th>
            </tr>
          </thead>
          <tbody>
            {invoices.length ? (
              invoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td>{formatDate(invoice.created, locale)}</td>
                  <td>
                    <strong>{invoice.isDemo && invoice.number ? t(invoice.number) : invoice.number ?? invoice.id}</strong>
                    {invoice.description ? (
                      <small>{t(invoice.description)}</small>
                    ) : (
                      <small>{invoice.number ? invoice.id : null}</small>
                    )}
                    {invoice.isDemo ? (
                      <span className={profileStyles.invoiceDemoBadge}>
                        Demo
                      </span>
                    ) : null}
                  </td>
                  <td>
                    <span className={profileStyles.softChip}>
                      {t(invoice.status ?? "offen")}
                    </span>
                  </td>
                  <td>{formatMoney(invoice.amountDue, locale)}</td>
                  <td>{formatMoney(invoice.amountPaid, locale)}</td>
                  <td>
                    {formatMoney(invoice.tax, locale)}
                  </td>
                  <td>
                    <div className={profileStyles.invoiceTableActions}>
                      {invoice.hostedInvoiceUrl ? (
                        <a
                          href={invoice.hostedInvoiceUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {t("Ansehen")}
                        </a>
                      ) : (
                        <span
                          title={
                            invoice.isDemo
                              ? t("Demo-Ansicht: keine echte Stripe-Rechnung.")
                              : undefined
                          }
                        >
                          {t("Ansehen")}
                        </span>
                      )}
                      {invoice.invoicePdf ? (
                        <a
                          href={invoice.invoicePdf}
                          target="_blank"
                          rel="noreferrer"
                        >
                          PDF
                        </a>
                      ) : (
                        <span title={invoice.pdfHint ? t(invoice.pdfHint) : undefined}>PDF</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={7} className={profileStyles.invoiceEmptyCell}>
                  {t("Noch keine Rechnungen vorhanden.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {taxNote ? (
        <p className={profileStyles.invoiceFootnote}>{t(taxNote)}</p>
      ) : null}
    </section>
  );
}

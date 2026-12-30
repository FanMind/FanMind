/**
 * The account pages get only these codes through the address, never a finished
 * sentence. The German texts are translated by st() like every other text there.
 */
const errors = new Map([
  ["save_failed", "Die Änderung konnte gerade nicht gespeichert werden. Bitte versuche es erneut."],
  ["workspace_unavailable", "Workspace konnte nicht geladen werden."],
  ["account_email_missing", "Account-E-Mail ist nicht verfügbar."],
  ["workspaceName_required", "Workspace-Name ist erforderlich."],
  ["displayName_too_long", "„Anzeigename / Name“ darf höchstens 120 Zeichen lang sein."],
  ["phone_too_long", "„Telefon“ darf höchstens 40 Zeichen lang sein."],
  ["roleAudience_too_long", "„Rolle / Zielgruppe“ darf höchstens 120 Zeichen lang sein."],
  ["workspaceName_too_long", "„Workspace-Name“ darf höchstens 120 Zeichen lang sein."],
  ["organizationName_too_long", "„Unternehmen / Club / Creator“ darf höchstens 160 Zeichen lang sein."],
  ["streetAddress_too_long", "„Straße / Hausnummer“ darf höchstens 180 Zeichen lang sein."],
  ["postalCode_too_long", "„PLZ“ darf höchstens 24 Zeichen lang sein."],
  ["city_too_long", "„Ort“ darf höchstens 100 Zeichen lang sein."],
  ["country_too_long", "„Land“ darf höchstens 80 Zeichen lang sein."],
  ["vatId_too_long", "„UID / VAT ID“ darf höchstens 40 Zeichen lang sein."],
  ["taxNumber_too_long", "„Steuernummer“ darf höchstens 60 Zeichen lang sein."],
  ["companyRegisterNumber_too_long", "„Firmenbuchnummer“ darf höchstens 80 Zeichen lang sein."],
  ["companyRegisterCourt_too_long", "„Firmenbuchgericht“ darf höchstens 120 Zeichen lang sein."],
  ["owner_only", "Nur Workspace-Inhaber dürfen das Abo verwalten."],
  ["sandbox_subscription", "Verwende die Kündigungsfunktion für dein Monatspaket."],
  ["cancel_not_available", "Dieses Paket kann nicht per Self-Service gekündigt werden."],
  ["subscription_save_failed", "Die Abo-Änderung konnte gerade nicht gespeichert werden. Bitte versuche es erneut."],
  ["cancel_not_requested", "Es ist keine Kündigung vorgemerkt."],
  ["cancel_period_over", "Die Kündigung kann nach Vertragsende nicht zurückgenommen werden."],
]);
const successes = new Map([
  ["cancel_requested", "Kündigung wurde zum Vertragsende vorgemerkt."],
  ["cancel_withdrawn", "Kündigung wurde zurückgenommen."],
]);

type AddressValue = string | string[] | null | undefined;

const find = (texts: Map<string, string>, value: AddressValue) =>
  texts.get([value].flat()[0] ?? "") ?? null;

/** The text for an error code from the address, or null if it is not known. */
export const settingsError = (value: AddressValue) => find(errors, value);

/** The text for a success code from the address, or null if it is not known. */
export const settingsSuccess = (value: AddressValue) => find(successes, value);

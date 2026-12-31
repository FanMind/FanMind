// Bump the version whenever recipient, purpose or data categories change:
// every user is then asked again before the next AI request.
export const AI_CONSENT_VERSION = 1;

export function aiConsentStorageKey(userId) {
  if (typeof userId !== "string" || !/^[A-Za-z0-9-]{1,128}$/u.test(userId)) {
    return null;
  }
  return `fanmind.ai-consent.${userId}`;
}

const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// Own decoder: the app must not depend on a runtime-provided atob. Bytes become
// single characters, which is enough to read the ASCII session_id.
function decodeBase64Url(value) {
  let bits = 0;
  let bitCount = 0;
  let decoded = "";
  for (const character of value.replace(/=+$/u, "")) {
    const index = BASE64URL.indexOf(character);
    if (index < 0) throw new Error("invalid_base64url");
    bits = ((bits << 6) | index) & 0xffff;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      decoded += String.fromCharCode((bits >> bitCount) & 0xff);
    }
  }
  return decoded;
}

// The Supabase access token carries a session_id that survives token refreshes
// and changes with every login. Anything unreadable means "no session".
export function aiConsentSessionId(accessToken) {
  if (typeof accessToken !== "string") return null;
  try {
    const sessionId = JSON.parse(
      decodeBase64Url(accessToken.split(".")[1]),
    )?.session_id;
    return typeof sessionId === "string" && /^[A-Za-z0-9-]{1,128}$/u.test(sessionId)
      ? sessionId
      : null;
  } catch {
    return null;
  }
}

export function createAiConsentRevocation() {
  return JSON.stringify({ version: 0 });
}

export function createAiConsentRecord(sessionId, now = new Date()) {
  return JSON.stringify({
    version: AI_CONSENT_VERSION,
    sessionId,
    grantedAt: now.toISOString(),
  });
}

// Fail closed: anything but a record for the current version and login session
// means "no consent".
export function isValidAiConsentRecord(raw, sessionId) {
  if (typeof raw !== "string" || typeof sessionId !== "string") return false;
  try {
    const record = JSON.parse(raw);
    return (
      record?.version === AI_CONSENT_VERSION &&
      record.sessionId === sessionId &&
      typeof record.grantedAt === "string" &&
      Number.isFinite(Date.parse(record.grantedAt))
    );
  } catch {
    return false;
  }
}

export function preferredAiConsentLanguage(locale) {
  return typeof locale === "string" && !/^de(?:[-_]|$)/iu.test(locale)
    ? "en"
    : "de";
}

export const AI_CONSENT_TEXT = Object.freeze({
  de: Object.freeze({
    title: "Bevor du die KI nutzt",
    intro:
      "Für Antwortvorschläge sendet FanMind personenbezogene Daten über den FanMind-Server an OpenAI, einen externen KI-Anbieter.",
    dataTitle: "Was übermittelt werden kann",
    data: Object.freeze([
      "Kontaktdaten: Anzeigename (kann ein Benutzername sein), technische Kontakt-ID, Plattform, Sprache, Status, Tags, Zusammenfassung",
      "eine begrenzte Auswahl gespeicherter Nachrichten dieses Kontakts, auch aus verbundenen Kanälen wie Facebook, Instagram oder WhatsApp, mit Zeit, Richtung und Kanal",
      "Angaben zu Ton, Sprache und Schreibstil sowie vorhandene Analyseberichte",
      "die eingefügte Nachricht, deine Anweisung, deine Unternehmensvorgaben und dein Antwortprofil",
      "Anzeigename, Nachrichten und andere Texte können Telefonnummern oder E-Mail-Adressen enthalten, die dann mitgesendet werden",
      "falls eingerichtet: Creator-Profil, gespeichertes Wissen über den Kontakt, Gesprächszusammenfassung und Verkaufshinweise aus früheren Käufen und Angeboten",
    ]),
    purpose:
      "Zweck: nur Antwortvorschläge für dich. FanMind sendet nichts automatisch an Kontakte.",
    transfer:
      "OpenAI verarbeitet die Daten auch in den USA. Laut OpenAI werden sie nicht zum Training genutzt und zur Missbrauchskontrolle in der Regel bis zu 30 Tage gespeichert.",
    thirdParties:
      "Die Daten betreffen auch andere Personen. Nutze die KI nur, wenn du diese Daten dafür verwenden darfst. Sende keine sensiblen Daten, etwa zu Gesundheit, Religion oder Sexualleben.",
    revoke:
      "Deine Zustimmung ist freiwillig. Du kannst sie jederzeit unter „Konto“ für die Zukunft widerrufen. Bereits gesendete Daten werden dadurch nicht zurückgeholt. Ohne Zustimmung bleiben alle anderen Funktionen nutzbar. Nach dem Abmelden wird erneut gefragt.",
    controller:
      "Verantwortlich: Brigitte Erika Guggenberger (FanMind), Bahnstraße 11, Stiege 2, Tür 1, 2351 Wiener Neudorf, Österreich, fanmind@fanmind.ch",
    privacy: "Datenschutzerklärung öffnen",
    accept: "Ich stimme zu",
    decline: "Nicht zustimmen",
    switchLanguage: "English",
  }),
  en: Object.freeze({
    title: "Before you use AI",
    intro:
      "To suggest replies, FanMind sends personal data through the FanMind server to OpenAI, a third-party AI provider.",
    dataTitle: "What may be sent",
    data: Object.freeze([
      "Contact details: display name (may be a username), technical contact ID, platform, language, status, tags, summary",
      "a limited selection of stored messages with this contact, including from connected channels such as Facebook, Instagram or WhatsApp, with time, direction and channel",
      "tone, language and writing style information and existing analysis reports",
      "the message you paste, your instruction, your company guidelines and your reply profile",
      "the display name, messages and other texts may contain phone numbers or email addresses, which are then sent too",
      "if set up: creator profile, stored knowledge about the contact, conversation summary and sales guidance based on earlier purchases and offers",
    ]),
    purpose:
      "Purpose: reply suggestions for you only. FanMind never sends anything to contacts automatically.",
    transfer:
      "OpenAI also processes the data in the USA. According to OpenAI, it is not used for training and is usually kept for up to 30 days for abuse monitoring.",
    thirdParties:
      "The data also concerns other people. Only use AI if you are allowed to use their data for this. Do not send sensitive data, for example about health, religion or sex life.",
    revoke:
      "Your consent is voluntary. You can withdraw it at any time under “Konto” (account), effective for the future. Data already sent cannot be recalled. All other features work without it. You will be asked again after signing out.",
    controller:
      "Controller: Brigitte Erika Guggenberger (FanMind), Bahnstraße 11, Stiege 2, Tür 1, 2351 Wiener Neudorf, Austria, fanmind@fanmind.ch",
    privacy: "Open privacy policy (German)",
    accept: "I agree",
    decline: "Do not agree",
    switchLanguage: "Deutsch",
  }),
});

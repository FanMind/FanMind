const MESSAGES = {
  de: {
    credentials:
      "Anmeldung nicht möglich. Bitte prüfe E-Mail, Passwort und ob dein Browser alte gespeicherte Zugangsdaten eingefügt hat. Lösche gespeicherte Zugangsdaten für fanmind.ch oder tippe E-Mail und Passwort einmal manuell ein.",
    unconfirmed:
      "Bitte bestätige zuerst deine E-Mail-Adresse. Öffne dazu den Link in unserer Bestätigungs-E-Mail und schau auch im Spam-Ordner nach.",
    rate: "Zu viele Versuche in kurzer Zeit. Bitte warte ein paar Minuten und versuche es dann erneut.",
    network: "Keine Verbindung zur Anmeldung. Bitte prüfe deine Internetverbindung und versuche es erneut.",
    unavailable:
      "Die Anmeldung klappt gerade nicht. Bitte versuche es in ein paar Minuten erneut. Hilft das nicht, schreib uns an fanmind@fanmind.ch.",
  },
  en: {
    credentials:
      "Login failed. Please check your email, password, and whether your browser inserted old saved credentials. Delete saved credentials for fanmind.ch or type your email and password manually once.",
    unconfirmed:
      "Please confirm your email address first. Open the link in our confirmation email and check your spam folder too.",
    rate: "Too many attempts in a short time. Please wait a few minutes and try again.",
    network: "Could not reach the login. Please check your internet connection and try again.",
    unavailable:
      "Login is not working right now. Please try again in a few minutes. If that does not help, write to fanmind@fanmind.ch.",
  },
};

/**
 * Turns an auth error into a text for visitors. Unknown errors stay generic:
 * raw service messages are not readable and could reveal account details.
 *
 * @param {unknown} error
 * @param {"de" | "en"} [language]
 */
export function loginErrorMessage(error, language = "de") {
  const messages = MESSAGES[language === "en" ? "en" : "de"];
  const { name = "", message = "" } = /** @type {{ name?: unknown; message?: unknown }} */ (error ?? {});
  const text = `${name} ${message}`.toLowerCase();

  if (text.includes("invalid login credentials")) return messages.credentials;
  if (text.includes("email not confirmed")) return messages.unconfirmed;
  if (/rate limit|too many|security purposes/.test(text)) return messages.rate;
  if (/failed to fetch|networkerror|load failed|timeouterror|timed out/.test(text)) return messages.network;
  return messages.unavailable;
}

const DEMO_LIMIT = "The demo limit has been reached. Please use your existing demo or try again later.";
const DEMO_UNAVAILABLE = "The demo could not be started right now. Please try again in a few minutes.";
const DEMO_START_EN = new Map([
  ["public_demo_disabled", "The public temporary demo is currently switched off. Use the demo access you were given or register your own workspace."],
  ["turnstile_failed", "Bot protection could not be confirmed. Please complete the check again."],
  ["demo_already_active", "A temporary demo is already running for this browser. Open it in the original browser window or try again after it has expired."],
  ["demo_capacity_reached", "All public demo places are currently taken. Please try again in a few minutes."],
  ["blocked_ip_short", DEMO_LIMIT],
  ["blocked_ip_day", DEMO_LIMIT],
  ["blocked_browser_day", DEMO_LIMIT],
]);

/**
 * The server describes demo start errors in German only. English visitors get a
 * text chosen by the error code, German visitors the server text as before.
 *
 * @param {{ code?: string; error?: string } | null} payload
 * @param {"de" | "en"} language
 * @param {string} fallback used when the server sent no description
 */
export function demoStartErrorMessage(payload, language, fallback) {
  if (language !== "en") return payload?.error ?? fallback;
  if (!payload?.code && !payload?.error) return fallback;
  return DEMO_START_EN.get(payload.code ?? "") ?? DEMO_UNAVAILABLE;
}

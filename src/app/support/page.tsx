import type { Metadata } from "next";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { FanMindLogo } from "@/components/FanMindLogo";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";
import styles from "../account-deletion/account-deletion.module.css";

export async function generateMetadata({ searchParams }: SupportPageProps): Promise<Metadata> {
  return (await resolveWorkspaceLocale({ lang: (await searchParams)?.lang })) === "en"
    ? { title: "Support", description: "Help, contact and secure support channels for the FanMind web app and the mobile app once available." }
    : { title: "Support", description: "Hilfe, Kontakt und sichere Supportwege für die FanMind Web-App und die Mobile-App, sobald sie verfügbar ist." };
}

type SupportPageProps = {
  searchParams?: Promise<{ lang?: string | string[] }>;
};

const SUPPORT_MAIL =
  "mailto:fanmind@fanmind.ch?subject=FanMind%20App%20Support";

export default async function SupportPage({ searchParams }: SupportPageProps = {}) {
  const language = await resolveWorkspaceLocale({ lang: (await searchParams)?.lang });
  const text = (de: string, en: string) => (language === "en" ? en : de);
  const link = (path: string) => (language === "en" ? `${path}?lang=en` : path);
  return (
    <main className={styles.page}>
      <DocumentLanguage language={language} />
      <div className={styles.shell}>
        <header className={styles.header}>
          <FanMindLogo href={language === "en" ? "/?lang=en" : "/"} ariaLabel={text("FanMind Startseite öffnen", "Open FanMind homepage")} />
          <p className={styles.eyebrow}>FanMind Support</p>
          <h1>{text("Hilfe für Web-App und Mobile-App (sobald verfügbar)", "Help for the web app and the mobile app (once available)")}</h1>
          <p>
            {text("Hier findest du die direkten Wege für technische Fragen, Anmeldeprobleme, Datenschutz und die Löschung deines FanMind-Kontos.", "Direct routes for technical questions, login problems, privacy and deleting your FanMind account.")}
          </p>
        </header>

        <section className={styles.card} aria-labelledby="support-contact-title">
          <h2 id="support-contact-title">{text("Support kontaktieren", "Contact support")}</h2>
          <p>
            {text("Beschreibe kurz, auf welchem Gerät und bei welchem Schritt das Problem auftritt. Sende niemals dein Passwort, einen Recovery-Link, API-Schlüssel oder vollständige Kunden- und Kontaktdaten per E-Mail.", "Briefly describe the device and the step where the problem occurs. Never send your password, a recovery link, API keys or complete customer and contact data by email.")}
          </p>
          <div className={styles.actions}>
            <a className={styles.primary} href={SUPPORT_MAIL}>
              fanmind@fanmind.ch
            </a>
            <a className={styles.secondary} href={link("/login")}>
              {text("Zur Anmeldung", "Log in")}
            </a>
          </div>
        </section>

        <section className={styles.card} aria-labelledby="support-account-title">
          <h2 id="support-account-title">{text("Konto und Datenschutz", "Account and privacy")}</h2>
          <p>
            {text("Die Passwort-Wiederherstellung beginnt bei der Anmeldung. Die vollständige Löschung deines Kontos kannst du im geschützten Webbereich einleiten, in der Mobile-App sobald verfügbar. Die öffentlichen Informationen sind ohne Anmeldung erreichbar.", "Password recovery starts at the login. You can start the complete account deletion in the protected web area, and in the mobile app once available. The public information is available without logging in.")}
          </p>
          <div className={styles.actions}>
            <a className={styles.secondary} href={link("/forgot-password")}>
              {text("Passwort zurücksetzen", "Reset password")}
            </a>
            <a className={styles.secondary} href={link("/account-deletion")}>
              {text("Konto löschen", "Delete account")}
            </a>
            <a className={styles.secondary} href="/datenschutz">
              {text("Datenschutz", "Privacy (German only)")}
            </a>
          </div>
        </section>

        <section className={styles.card} aria-labelledby="support-details-title">
          <h2 id="support-details-title">{text("Hilfreiche Angaben", "Helpful details")}</h2>
          <ul>
            <li>{text("App-Version (falls du die Mobile-App nutzt) und Betriebssystem;", "app version (if you use the mobile app) and operating system;")}</li>
            <li>{text("Android oder iPhone beziehungsweise verwendeter Browser;", "Android or iPhone, or the browser you use;")}</li>
            <li>{text("der letzte sichtbare Schritt vor dem Fehler;", "the last visible step before the error;")}</li>
            <li>{text("eine anonymisierte Fehlermeldung ohne sensible Inhalte.", "an anonymised error message without sensitive content.")}</li>
          </ul>
          <p className={styles.note}>
            {text("FanMind fordert dich im Support niemals zur Übermittlung deines Passworts oder eines vollständigen Recovery-Links auf.", "FanMind support never asks you to send your password or a complete recovery link.")}
          </p>
        </section>
      </div>
    </main>
  );
}

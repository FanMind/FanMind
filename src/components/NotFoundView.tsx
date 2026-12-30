"use client";

import { useLayoutEffect } from "react";
import { FanMindLogo } from "@/components/FanMindLogo";
import { useShownLanguage } from "@/components/useBrowserLanguage";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import styles from "@/app/account-deletion/account-deletion.module.css";

export function NotFoundView({ serverLanguage }: { serverLanguage: FanMindLanguage }) {
  // The account setting shows in the page seen before, not necessarily in the cookie.
  const shown = useShownLanguage();
  const english = (shown ?? serverLanguage) === "en";

  // Not DocumentLanguage: it would store the server language before the browser one is read.
  useLayoutEffect(() => {
    if (!shown) return;
    document.documentElement.lang = shown;
    return () => {
      document.documentElement.lang = "de";
    };
  }, [shown]);

  return (
    <main className={styles.page} lang={english ? "en" : "de"}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <FanMindLogo
            href={english ? "/?lang=en" : "/"}
            ariaLabel={english ? "Open FanMind homepage" : "FanMind Startseite öffnen"}
          />
          <p className={styles.eyebrow}>404</p>
          <h1>{english ? "Page not found" : "Seite nicht gefunden"}</h1>
          <p>
            {english
              ? "This address does not exist or is no longer available."
              : "Diese Adresse gibt es nicht oder nicht mehr."}
          </p>
          <div className={styles.actions}>
            <a className={styles.primary} href={english ? "/?lang=en" : "/"}>
              {english ? "Back to homepage" : "Zur Startseite"}
            </a>
            <a className={styles.secondary} href={english ? "/login?lang=en" : "/login"}>
              {english ? "Log in" : "Anmelden"}
            </a>
          </div>
        </header>
      </div>
    </main>
  );
}

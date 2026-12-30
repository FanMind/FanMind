"use client";

import { useLayoutEffect } from "react";
import type { FanMindLanguage } from "@/lib/fanmindCopy";

/**
 * Reports the language a page is actually written in. The root layout cannot
 * know it and always starts with "de". The inline script covers the time before
 * hydration, the effect covers client navigation. On a page change React runs
 * every cleanup before the new effect, so the next page always wins.
 */
export function DocumentLanguage({ language }: { language: FanMindLanguage }) {
  useLayoutEffect(() => {
    document.documentElement.lang = language;
    // Error views replace the page and get no language from the server.
    try {
      sessionStorage.setItem("fanmind_page_language", language);
    } catch {}
    return () => {
      document.documentElement.lang = "de";
    };
  }, [language]);

  // Fixed text only. Scripts added in the browser never run, so React must not
  // see an executable one there (Next guide: preventing flash before hydration).
  return language === "en" ? (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: 'document.documentElement.lang="en"' }}
    />
  ) : null;
}

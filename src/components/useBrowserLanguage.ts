"use client";

import { useSyncExternalStore } from "react";
import type { FanMindLanguage } from "@/lib/fanmindCopy";

/** For error views and the 404 page: the server does not know the language shown before. */
function readBrowserLanguage(): FanMindLanguage {
  const fromUrl = new URLSearchParams(window.location.search).get("lang");
  if (fromUrl === "en" || fromUrl === "de") return fromUrl;
  // The language of the page shown before the error, which follows the account setting.
  if (document.documentElement.lang === "en") return "en";
  try {
    const shown = sessionStorage.getItem("fanmind_page_language");
    if (shown === "en" || shown === "de") return shown;
  } catch {}
  return /(?:^|;\s*)fanmind_locale=en(?:;|$)/u.test(document.cookie) ? "en" : "de";
}

export function useBrowserLanguage(): FanMindLanguage {
  return useSyncExternalStore<FanMindLanguage>(() => () => {}, readBrowserLanguage, () => "de");
}

/** Null on the server and while hydrating, so a page can keep its server language until then. */
export function useShownLanguage(): FanMindLanguage | null {
  return useSyncExternalStore<FanMindLanguage | null>(() => () => {}, readBrowserLanguage, () => null);
}

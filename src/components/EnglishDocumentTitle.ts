"use client";

import { useEffect } from "react";

// A client page cannot export metadata, and Next writes the layout title again
// after hydration: keep the English title while the page is shown.
export function useEnglishDocumentTitle(english: boolean, title: string) {
  useEffect(() => {
    if (!english) return;
    const apply = () => { if (document.title !== title) document.title = title; };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, [english, title]);
}

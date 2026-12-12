"use client";

import type { MouseEvent } from "react";
import { useRouter } from "next/navigation";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import styles from "./landing-v2.module.css";

function visibleAnchor(link: HTMLAnchorElement) {
  const headerBottom = link.closest("header")?.getBoundingClientRect().bottom ?? 0;
  const currentAnchor = document.getElementById(window.location.hash.slice(1));
  if (currentAnchor && currentAnchor.id !== "top") {
    const { top, bottom } = currentAnchor.getBoundingClientRect();
    if (top < window.innerHeight && bottom >= headerBottom) {
      return currentAnchor.id;
    }
  }

  const sections = document.querySelectorAll("main section[id], main figure[id], footer[id], #kontakt");
  let sectionId = "";
  let largestVisibleHeight = 0;
  for (const section of sections) {
    const { top, bottom } = section.getBoundingClientRect();
    const visibleHeight = Math.min(bottom, window.innerHeight) - Math.max(top, headerBottom);
    if (visibleHeight > largestVisibleHeight) {
      largestVisibleHeight = visibleHeight;
      sectionId = section.id;
    }
  }

  return window.scrollY > 0 ? sectionId : "";
}

export default function LandingLanguageSwitch({ language, switchBase }: {
  language: FanMindLanguage;
  switchBase: string;
}) {
  const router = useRouter();
  function keepSection(event: MouseEvent<HTMLAnchorElement>) {
    const link = event.currentTarget;
    const anchor = visibleAnchor(link);
    link.hash = anchor;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.hasAttribute("aria-current")) return;
    router.push(link.pathname + link.search + link.hash);
  }

  return (
    <div className={styles.languageSwitch} aria-label={language === "en" ? "Language selection" : "Sprachauswahl"}>
      <a onClick={keepSection} className={language === "de" ? styles.languageActive : undefined} href={switchBase} aria-current={language === "de" ? "true" : undefined}>DE</a>
      <span>|</span>
      <a onClick={keepSection} className={language === "en" ? styles.languageActive : undefined} href={`${switchBase}?lang=en`} aria-current={language === "en" ? "true" : undefined}>EN</a>
    </div>
  );
}

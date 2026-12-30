import { PUBLIC_STATUS, type PublicStatus } from "@/config/publicRoadmap";
import type { FanMindLanguage } from "@/lib/fanmindCopy";
import styles from "./StatusPill.module.css";

/** The one status sign on public pages: Verfügbar, In Arbeit, Geplant. */
export function StatusPill({ status, language, className }: { status: PublicStatus; language: FanMindLanguage; className?: string }) {
  return (
    <span className={className ? `${styles.pill} ${className}` : styles.pill} data-status={status}>
      <span aria-hidden="true">{PUBLIC_STATUS[status].icon}</span> {PUBLIC_STATUS[status][language]}
    </span>
  );
}

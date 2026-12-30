import type { FanMindLanguage } from "@/lib/fanmindCopy";
import { showUnfinished } from "@/lib/unfinishedFeatures";
import { wt } from "@/lib/workspaceCopy";
import Image from "next/image";
import { FanMindFunctionIcon, type FanMindFunctionIconKey } from "./FanMindFunctionIcon";
import styles from "../app/dashboard/dashboard.module.css";
import type { FollowupCompletionRate } from "@/lib/workspaceKpiStats";

type KpiTone = "blue" | "green" | "violet" | "orange" | "cyan";

type KpiCardData = {
  label: string;
  value: string;
  valueIsText?: boolean;
  meta: string;
  icon: FanMindFunctionIconKey;
  tone: KpiTone;
  infoLabel: string;
  comingSoon?: boolean;
  hidden?: boolean;
};

type WorkspaceKpiStripProps = {
  contactCount: number;
  openFollowupCount?: number;
  locale?: FanMindLanguage;
  followupCompletionRate?: FollowupCompletionRate | null;
};

function getKpiCards(
  contactCount: number,
  openFollowupCount: number,
  locale: FanMindLanguage,
  followupCompletionRate?: FollowupCompletionRate | null,
): KpiCardData[] {
  return [
    {
      label: wt(locale, "Gesamtfans"),
      value: contactCount.toLocaleString(locale === "en" ? "en-GB" : "de-DE"),
      meta: wt(locale, "Kontakte im Workspace"),
      icon: "contacts",
      tone: "blue",
      infoLabel: wt(
        locale,
        "Anzahl gespeicherter Kontakte im aktuellen Workspace.",
      ),
    },
    {
      label: wt(locale, "Aktive Fans"),
      value: "0",
      meta: wt(locale, "Aktivitätslogik noch nicht aktiv"),
      icon: "activity",
      tone: "green",
      infoLabel: wt(
        locale,
        "Kontakte mit aktueller Aktivität im ausgewählten Zeitraum.",
      ),
      hidden: !showUnfinished.activeFansKpi,
    },
    {
      label: wt(locale, "Offene Follow-ups"),
      value: openFollowupCount.toLocaleString(locale === "en" ? "en-GB" : "de-DE"),
      meta: wt(locale, "Rückmeldungen / Aufgaben"),
      icon: "followups",
      tone: "violet",
      infoLabel: wt(
        locale,
        "Offene Rückmelde-Aufgaben zu Fans oder Kontakten.",
      ),
    },
    {
      label: wt(locale, "Laufende Kampagnen"),
      value: "0",
      meta: wt(locale, "Kampagnen nicht aktiv"),
      icon: "campaigns",
      tone: "blue",
      infoLabel: wt(
        locale,
        "Kampagnenfunktion vorbereitet, aktuell noch nicht aktiv.",
      ),
      comingSoon: true,
      hidden: !showUnfinished.campaignsKpi,
    },
    {
      label: wt(locale, "Reaktivierung"),
      value: "0",
      meta: wt(locale, "Reaktivierung noch nicht aktiv"),
      icon: "reactivation",
      tone: "orange",
      infoLabel: wt(
        locale,
        "Kontakte, die später gezielt wieder angesprochen werden können.",
      ),
      comingSoon: true,
      hidden: !showUnfinished.reactivationKpi,
    },
    {
      label: wt(locale, "Follow-up-Abschlussquote"),
      value: followupCompletionRate
        ? `${followupCompletionRate.percentage} %`
        : wt(locale, "Nicht verfügbar"),
      valueIsText: !followupCompletionRate,
      meta: followupCompletionRate
        ? wt(locale, "Alle Zeiten · erledigt / gesamt")
        : wt(locale, "Noch keine auswertbaren Follow-ups"),
      icon: "completionRate",
      tone: "cyan",
      infoLabel: wt(
        locale,
        "Anteil erledigter Follow-ups an allen offenen und erledigten Follow-ups dieses Workspace, über den gesamten Zeitraum. Keine Conversion- oder Umsatzkennzahl.",
      ),
    },
  ];
}

function ComingSoonImage({
  size = "medium",
}: {
  size?: "small" | "medium" | "large";
}) {
  return (
    <Image
      src="/assets/coming-soon-badge.png"
      alt="Coming Soon"
      width={1536}
      height={1024}
      className={`${styles.comingSoonImage} ${styles[`comingSoon-${size}`]}`}
    />
  );
}

function KpiCard({
  label,
  value,
  valueIsText = false,
  meta,
  tone,
  icon,
  infoLabel,
  comingSoon = false,
}: KpiCardData) {
  const toneClass = `tone-${tone}`;
  const cardClassName = `${styles.kpiCard} ${styles[toneClass]} ${comingSoon ? styles.kpiCardComingSoon : ""}`;

  return (
    <article className={cardClassName}>
      <div className={styles.kpiIcon}>
        <FanMindFunctionIcon name={icon} />
      </div>
      <button
        type="button"
        className={styles.kpiInfo}
        aria-label={infoLabel}
      >
        i
        <span className={styles.kpiInfoTooltip} role="tooltip">
          {infoLabel}
        </span>
      </button>
      <div className={styles.kpiTextBlock}>
        <p className={styles.kpiLabel}>{label}</p>
        <p
          className={`${styles.kpiValue} ${valueIsText ? styles.kpiValueText : ""}`}
        >
          {value}
        </p>
        <p className={styles.kpiMeta}>{meta}</p>
      </div>
      {comingSoon ? <ComingSoonImage size="small" /> : null}
    </article>
  );
}

export function WorkspaceKpiStrip({
  contactCount,
  openFollowupCount = 0,
  locale = "de",
  followupCompletionRate,
}: WorkspaceKpiStripProps) {
  const kpiCards = getKpiCards(
    contactCount,
    openFollowupCount,
    locale,
    followupCompletionRate,
  ).filter((card) => !card.hidden);
  const gridClassName = `${styles.kpiGrid} ${kpiCards.length === 3 ? styles.kpiGridThree : ""}`;

  return (
    <section className={gridClassName} aria-label={wt(locale, "KPI-Karten")}>
      {kpiCards.map((card) => (
        <KpiCard key={card.label} {...card} />
      ))}
    </section>
  );
}

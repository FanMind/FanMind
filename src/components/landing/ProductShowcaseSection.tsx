import Image from "next/image";
import { FanMindFunctionIcon, type FanMindFunctionIconKey } from "@/components/FanMindFunctionIcon";
import FeatureStatusLabel from "@/components/FeatureStatusLabel";
import {
  createFanMindTranslator,
  type FanMindLanguage,
} from "@/lib/fanmindCopy";
import styles from "./ProductShowcaseSection.module.css";

type ShowcaseCard = [icon: FanMindFunctionIconKey, title: string, text: string];

const benefits: ShowcaseCard[] = [
  [
    "knowledge",
    "Persönlicher Kontaktkontext",
    "Interaktionen, Tags und Notizen bleiben sichtbar, bevor du antwortest.",
  ],
  [
    "followups",
    "Geprüfte Aufgaben",
    "Priorisierte Aufgaben zeigen, welcher manuelle Schritt als Nächstes geprüft werden sollte.",
  ],
  [
    "notes",
    "Notizen",
    "Bestehende Kontakte können in den aktuellen Workflow übernommen und ergänzt werden.",
  ],
  [
    "followups",
    "Geprüfte nächste Schritte",
    "Follow-ups und vorbereitete Entwürfe bleiben transparent nachvollziehbar.",
  ],
];

const benefitsEn: ShowcaseCard[] = [
  [
    "knowledge",
    "Personal contact context",
    "Interactions, tags and notes stay visible before you reply.",
  ],
  [
    "followups",
    "Reviewed tasks",
    "Prioritized tasks show which manual step should be reviewed next.",
  ],
  [
    "notes",
    "Notes",
    "Existing contacts can be imported into the current workflow and supplemented.",
  ],
  [
    "followups",
    "Reviewed next steps",
    "Follow-ups and prepared drafts remain transparently traceable.",
  ],
];

const featureCards: ShowcaseCard[] = [
  [
    "knowledge",
    "Kontaktwissen",
    "Speichert Kaufhistorie, Interessen, Notizen und Interaktionsverlauf pro Kontakt.",
  ],
  [
    "ai",
    "KI-Antwortvorschläge",
    "Liefert passende Entwürfe – Mensch prüft, editiert und gibt frei.",
  ],
  [
    "roadmap",
    "Roadmap sauber markiert",
    "Kampagnen, Analytics und externe Kanäle bleiben als Roadmap/Beta getrennt.",
  ],
  [
    "followups",
    "Follow-up-Warteschlange",
    "Bündelt fällige Aktionen nach Priorität, Zuständigkeit und nächstem Schritt.",
  ],
];

const featureCardsEn: ShowcaseCard[] = [
  [
    "knowledge",
    "Contact knowledge",
    "Stores purchase history, interests, notes and interaction history for each contact.",
  ],
  [
    "ai",
    "AI reply suggestions",
    "Provides suitable drafts – a human reviews, edits and approves them.",
  ],
  [
    "roadmap",
    "Clearly marked roadmap",
    "Campaigns, analytics and external channels remain separated as roadmap or beta items.",
  ],
  [
    "followups",
    "Follow-up queue",
    "Groups due actions by priority, owner and next step.",
  ],
];

function ComingSoonImage({ size = "medium" }: { size?: "small" | "medium" }) {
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
function SparkLine({ tone = "blue" }: { tone?: "blue" | "green" | "purple" }) {
  return (
    <svg
      className={styles.sparkLine}
      data-tone={tone}
      viewBox="0 0 180 54"
      aria-hidden="true"
    >
      <path d="M6 39 C28 36 33 21 53 26 C73 31 76 15 96 18 C119 21 121 38 143 30 C158 24 165 13 176 15" />
      <circle cx="96" cy="18" r="3.5" />
      <circle cx="176" cy="15" r="3.5" />
    </svg>
  );
}

export default function ProductShowcaseSection({
  language = "de",
}: {
  language?: FanMindLanguage;
}) {
  const t = createFanMindTranslator(language);
  const localizedBenefits = language === "en" ? benefitsEn : benefits;
  const localizedFeatureCards = language === "en" ? featureCardsEn : featureCards;

  return (
    <section
      id="produkt-showcase"
      className={styles.section}
      aria-labelledby="product-showcase-title"
    >
      <div className={styles.artboard}>
        <div className={styles.glowOne} aria-hidden="true" />
        <div className={styles.glowTwo} aria-hidden="true" />
        <div className={styles.gridVeil} aria-hidden="true" />

        <header className={styles.header}>
          <span className={styles.eyebrow}>{t("03 · Produkt-Showcase")}</span>
          <h2 id="product-showcase-title">
            {t("Produktvorschau für dein")}{" "}
            <span>{t("Fan-Management mit Beispieldaten.")}</span>
          </h2>
          <p>
            {language === "en"
              ? "FanMind brings contacts, contact knowledge, AI suggestions, follow-ups together in a controlled workspace. Campaigns and analytics are currently marked as previews."
              : "FanMind verbindet Kontakte, Kontaktwissen, KI-Vorschläge, Follow-ups in einer kontrollierten Arbeitsfläche. Kampagnen und Analytics sind aktuell als Vorschau markiert."}
          </p>
        </header>

        <div className={styles.stage}>
          <aside
            className={styles.leftColumn}
            aria-label={
              language === "en"
                ? "Contact knowledge, AI suggestions and campaign preview"
                : "Kontaktwissen, KI-Vorschläge und Kampagnenvorschau"
            }
          >
            <article
              id="fan-gedaechtnis"
              className={`${styles.card} ${styles.memoryCard}`}
            >
              <div className={styles.cardTop}>
                <span className={styles.iconBubble}><FanMindFunctionIcon name="knowledge" size={20} /></span>
                <strong>{language === "en" ? "Contact knowledge" : "Kontaktwissen"}</strong>
                <em>{t("Buyer")}</em>
              </div>
              <div className={styles.profileRow}>
                <span className={styles.avatar}>SM</span>
                <div>
                  <b>Sandra M.</b>
                  <small>
                    {language === "en"
                      ? "Contact since 12 March 2025"
                      : "Kontakt seit 12.03.2025"}
                  </small>
                </div>
              </div>
              <div className={styles.tabRow}>
                <span className={styles.activeTab}>{t("Kontext")}</span>
                <span>{t("Käufe")}</span>
                <span>{t("Notizen")}</span>
              </div>
              <div className={styles.tagCloud}>
                <span>buyer</span>
                <span>{t("premium_interessiert")}</span>
                <span>event</span>
                <span>Mia Active Club</span>
              </div>
            </article>

            <article id="ki" className={`${styles.card} ${styles.aiCard}`}>
              <div className={styles.cardTop}>
                <span className={styles.iconBubble}><FanMindFunctionIcon name="ai" size={20} /></span>
                <strong>{t("KI-Antwortvorschläge")}</strong>
                <em>{t("Entwurf")}</em>
              </div>
              <p className={styles.question}>
                {t("Sandra M.: „Gibt es noch Early-Bird Plätze für Member?“")}
              </p>
              <div className={styles.answerBubble}>
                {t(
                  "Ja! Als Mia Active Member erhältst du 10 % Rabatt in den ersten 48 Stunden. Bitte vor manueller Nutzung prüfen.",
                )}
              </div>
              <div className={styles.approvalRow}>
                <span>{t("Freigabe nötig")}</span>
                <button type="button">{t("Vorschlag prüfen")}</button>
              </div>
            </article>

            <article
              className={`${styles.card} ${styles.campaignCard} ${styles.cardWithComingSoon}`}
            >
              <div className={styles.cardTop}>
                <span className={styles.iconBubble}><FanMindFunctionIcon name="campaigns" size={20} /></span>
                <strong>{t("Sommer-Event Early Bird")}</strong>
                <FeatureStatusLabel variant="roadmap">
                  {t("Roadmap")}
                </FeatureStatusLabel>
              </div>
              <div className={styles.campaignStatus}>
                <span>{t("Geplant: VIP + Buyer")}</span>
                <b>{t("Beispieldaten")}</b>
              </div>
              <div className={styles.rateGrid}>
                <span>
                  {t("Roadmap")}
                  <b>{t("In Kürze")}</b>
                </span>
                <span>
                  {t("Freigabe")}
                  <b>{t("Manuell")}</b>
                </span>
                <span>
                  {t("Versand")}
                  <b>{t("Inaktiv")}</b>
                </span>
              </div>
              <SparkLine tone="green" />
              <ComingSoonImage size="medium" />
            </article>
          </aside>

          <div id="follow-ups" className={styles.centerColumn}>
            <div
              className={styles.dashboardShell}
              aria-label={t("FanMind Fan-Dashboard mit Beispieldaten")}
            >
              <Image
                src={`/landing/fans-desktop-${language}.webp`}
                alt={
                  language === "en"
                    ? "FanMind fan list with sample data: channels, tags and next follow-ups"
                    : "FanMind-Fanliste mit Beispieldaten: Kanäle, Tags und nächste Follow-ups"
                }
                width={2250}
                height={1233}
                sizes="(max-width: 768px) calc(100vw - 64px), (max-width: 1180px) calc(100vw - 64px), 880px"
                className={styles.dashboardImage}
              />
            </div>

            <div className={styles.benefitGrid}>
              {localizedBenefits.map(([icon, title, text]) => (
                <article key={title}>
                  <span><FanMindFunctionIcon name={icon} size={20} /></span>
                  <div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>

        <div className={styles.featureStrip}>
          {localizedFeatureCards.map(([icon, title, text]) => {
            const hasComingSoon =
              title.includes("Kampagnen") || title.includes("Analytics");

            return (
              <article
                className={
                  hasComingSoon ? styles.cardWithComingSoon : undefined
                }
                key={title}
              >
                <span><FanMindFunctionIcon name={icon} size={20} /></span>
                <h3>{title}</h3>
                <p>{text}</p>
                {hasComingSoon ? <ComingSoonImage size="small" /> : null}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

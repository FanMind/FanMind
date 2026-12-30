import type { Metadata } from "next";
import Link from "next/link";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { toPublicRoadmapPhase } from "@/config/publicRoadmap";
import { roadmapPhases, type RoadmapPhase } from "@/config/roadmap";
import { getFanMindLanguage, landingPath, localizedPath, type FanMindLanguage } from "@/lib/fanmindCopy";
import styles from "./roadmap.module.css";

type RoadmapPageProps = {
  searchParams: Promise<{ lang?: string | string[] }>;
};

const pageCopy = {
  de: {
    description: "Was FanMind heute kann, woran wir arbeiten und was später geplant ist.",
    heading: "Was ist verfügbar, was kommt später?",
    intro: "Hier siehst du, was du heute schon nutzen kannst, woran wir gerade arbeiten und was später geplant ist.",
    available: "Verfügbar",
    upcoming: "In Arbeit",
    later: "Später geplant",
    integrations: "Integrationen",
    integrationsText: "Direkte Verbindungen zu Plattformen schalten wir erst nach technischer und rechtlicher Prüfung frei. Es werden keine Nachrichten automatisch gesendet.",
    footer: "KI-gestütztes Fan-CRM. Du prüfst und sendest selbst · fanmind@fanmind.ch",
    language: "Sprachauswahl",
    legalNote: "",
    legal: ["Impressum", "Datenschutz", "AGB", "Zahlungsbedingungen"],
    register: "Registrieren",
  },
  en: {
    description: "What FanMind can do today, what we are working on and what is planned for later.",
    heading: "What is available, what comes later?",
    intro: "See what you can already use today, what we are working on and what is planned for later.",
    available: "Available",
    upcoming: "In progress",
    later: "Planned for later",
    integrations: "Integrations",
    integrationsText: "We only activate direct platform connections after technical and legal review. No messages are sent automatically.",
    footer: "AI-powered fan CRM. You review and send yourself · fanmind@fanmind.ch",
    language: "Language selection",
    legalNote: "Legal texts are available in German only.",
    legal: ["Legal notice", "Privacy", "Terms", "Payment terms"],
    register: "Sign up",
  },
} as const;

const legalPaths = ["/impressum", "/datenschutz", "/agb", "/zahlungsbedingungen"];

export async function generateMetadata({ searchParams }: RoadmapPageProps): Promise<Metadata> {
  const language = getFanMindLanguage((await searchParams).lang);
  return { title: "Roadmap", description: pageCopy[language].description };
}

function RoadmapColumn({
  title,
  phases,
  language,
}: {
  title: string;
  phases: RoadmapPhase[];
  language: FanMindLanguage;
}) {
  return (
    <section className={styles.column}>
      <h2>{title}</h2>
      <div className={styles.items}>
        {phases.map((entry) => {
          const phase = toPublicRoadmapPhase(entry, language);
          return (
            <article className={styles.item} data-availability={phase.availability} key={phase.number}>
              <p className={styles.phaseLabel}>{phase.phase}</p>
              <h3>{phase.title}</h3>
              <p>{phase.benefit}</p>
              <p className={styles.phaseStatus}>
                <span aria-hidden="true">{phase.statusIcon}</span> {phase.status}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export default async function RoadmapPage({ searchParams }: RoadmapPageProps) {
  const language = getFanMindLanguage((await searchParams).lang);
  const copy = pageCopy[language];
  const roadmapHref = language === "en" ? "/roadmap?lang=en" : "/roadmap";
  const available = roadmapPhases.filter((phase) => phase.availability === "done");
  const upcoming = roadmapPhases.filter((phase) => phase.availability === "upcoming");
  const later = roadmapPhases.filter((phase) => phase.availability === "later");

  return (
    <main className={styles.page}>
      <DocumentLanguage language={language} />
      <header className={styles.header}>
        <Link href={landingPath(language)}>FanMind</Link>
        <nav aria-label={language === "en" ? "Roadmap navigation" : "Roadmap Navigation"}>
          <Link href="/onboarding">Onboarding</Link>
          <Link href={roadmapHref}>Roadmap</Link>
          <span className={styles.languages} role="group" aria-label={copy.language}>
            <a href="/roadmap" lang="de" aria-current={language === "de" ? "true" : undefined}>DE</a>
            <a href="/roadmap?lang=en" lang="en" aria-current={language === "en" ? "true" : undefined}>EN</a>
          </span>
        </nav>
      </header>

      <div className={styles.contentScroll}>
        <section className={styles.hero}>
          <p>Roadmap</p>
          <h1>{copy.heading}</h1>
          <span>{copy.intro}</span>
        </section>

        <div className={styles.grid}>
          <RoadmapColumn title={copy.available} phases={available} language={language} />
          <RoadmapColumn title={copy.upcoming} phases={upcoming} language={language} />
          <RoadmapColumn title={copy.later} phases={later} language={language} />
        </div>

        <section className={styles.integrationNotice}>
          <h2>{copy.integrations}</h2>
          <p>{copy.integrationsText}</p>
        </section>

        <footer className={styles.siteFooter}>
          <strong>FanMind</strong>
          <p>{copy.footer}</p>
          <nav aria-label={language === "en" ? "Footer navigation" : "Footer Navigation"}>
            {legalPaths.map((path, index) => (
              <Link href={path} key={path}>{copy.legal[index]}</Link>
            ))}
            <Link href={roadmapHref}>Roadmap</Link>
            <Link href={localizedPath("/login", language)}>{language === "en" ? "Log in" : "Anmelden"}</Link>
            <Link href={localizedPath("/register", language)}>{copy.register}</Link>
          </nav>
          {copy.legalNote ? <p>{copy.legalNote}</p> : null}
        </footer>
      </div>
    </main>
  );
}

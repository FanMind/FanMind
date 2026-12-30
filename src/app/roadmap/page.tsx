import type { Metadata } from "next";
import Link from "next/link";
import { DocumentLanguage } from "@/components/DocumentLanguage";
import { FanMindLogo } from "@/components/FanMindLogo";
import { StatusPill } from "@/components/StatusPill";
import { PUBLIC_STATUS, toPublicRoadmap, type PublicRoadmapPhase } from "@/config/publicRoadmap";
import { roadmapPhases } from "@/config/roadmap";
import { getSupabaseServerUser } from "@/lib/supabase/server";
import { getFanMindLanguage, landingPath, localizedPath, type FanMindLanguage } from "@/lib/fanmindCopy";
import styles from "./roadmap.module.css";

type RoadmapPageProps = {
  searchParams: Promise<{ lang?: string | string[] }>;
};

const pageCopy = {
  de: {
    description: "Was FanMind heute kann, woran wir arbeiten und was geplant ist.",
    heading: "Was ist verfügbar, was ist geplant?",
    intro: "Hier siehst du, was du heute schon nutzen kannst, woran wir gerade arbeiten und was geplant ist.",
    integrations: "Integrationen",
    integrationsText: "Direkte Verbindungen zu Plattformen schalten wir erst nach technischer und rechtlicher Prüfung frei. Es werden keine Nachrichten automatisch gesendet.",
    footer: "KI-gestütztes Fan-CRM. Du prüfst und sendest selbst · fanmind@fanmind.ch",
    language: "Sprachauswahl",
    legalNote: "",
    legal: ["Impressum", "Datenschutz", "AGB", "Zahlungsbedingungen"],
    register: "Registrieren",
  },
  en: {
    description: "What FanMind can do today, what we are working on and what is planned.",
    heading: "What is available, what is planned?",
    intro: "See what you can already use today, what we are working on and what is planned.",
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
  phases: PublicRoadmapPhase[];
  language: FanMindLanguage;
}) {
  return (
    <section className={styles.column}>
      <h2>{title}</h2>
      <div className={styles.items}>
        {phases.map((phase) => (
          <article className={styles.item} data-availability={phase.availability} key={phase.number}>
            <p className={styles.phaseLabel}>{phase.phase}</p>
            <h3>{phase.title}</h3>
            <p>{phase.benefit}</p>
            <p className={styles.phaseStatus}>
              <StatusPill status={phase.state} language={language} />
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

export default async function RoadmapPage({ searchParams }: RoadmapPageProps) {
  const language = getFanMindLanguage((await searchParams).lang);
  const copy = pageCopy[language];
  const roadmapHref = language === "en" ? "/roadmap?lang=en" : "/roadmap";
  const phases = toPublicRoadmap(roadmapPhases, language);
  const available = phases.filter((phase) => phase.availability === "done");
  const upcoming = phases.filter((phase) => phase.availability === "upcoming");
  const later = phases.filter((phase) => phase.availability === "later");
  // The onboarding guide belongs to a workspace; guests do not get the link.
  const signedIn = Boolean((await getSupabaseServerUser()).data.user);

  return (
    <main className={styles.page}>
      <DocumentLanguage language={language} />
      <header className={styles.header}>
        <FanMindLogo compact href={landingPath(language)} ariaLabel={language === "en" ? "Open FanMind homepage" : "FanMind Startseite öffnen"} />
        <nav aria-label={language === "en" ? "Roadmap navigation" : "Roadmap Navigation"}>
          {signedIn ? <Link href="/onboarding">Onboarding</Link> : null}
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
          <RoadmapColumn title={PUBLIC_STATUS.available[language]} phases={available} language={language} />
          <RoadmapColumn title={PUBLIC_STATUS.progress[language]} phases={upcoming} language={language} />
          <RoadmapColumn title={PUBLIC_STATUS.planned[language]} phases={later} language={language} />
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

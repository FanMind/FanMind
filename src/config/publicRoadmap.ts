import type { FanMindLanguage } from "@/lib/fanmindCopy";
import type { RoadmapAvailability, RoadmapPhase } from "./roadmap";

/**
 * Customer texts for the public roadmap. The internal details stay in
 * roadmap.ts for the admin area and the checks. The public status is derived
 * from its `availability`, so it can never claim more than that data.
 */
export type PublicRoadmapPhase = Omit<RoadmapPhase, "items"> & {
  benefit: string;
  state: PublicStatus;
  /** Number in roadmap.ts; `number` is the position shown to customers. */
  sourceNumber: string;
};

/** The only three status words on the public pages. */
export type PublicStatus = "available" | "progress" | "planned";

type PublicText = { title: string; benefit: string };

export const PUBLIC_STATUS: Record<PublicStatus, { icon: string } & Record<FanMindLanguage, string>> = {
  available: { icon: "✓", de: "Verfügbar", en: "Available" },
  progress: { icon: "◷", de: "In Arbeit", en: "In progress" },
  planned: { icon: "◇", de: "Geplant", en: "Planned" },
};

const PHASE_STATE: Record<RoadmapAvailability, PublicStatus> = {
  done: "available",
  upcoming: "progress",
  later: "planned",
};

/** Item names in roadmap.ts for the channels shown on the homepage. */
const CHANNEL_ITEMS: Record<string, string> = {
  manual: "Manuelle Fans",
  facebook: "Facebook",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
  x: "X / Twitter",
  discord: "Discord",
  onlyfans: "OnlyFans",
  linkedin: "LinkedIn",
  telegram: "Telegram",
};

/** A channel is only as far as its roadmap item; without one it is planned. */
export function publicChannelStatus(phases: RoadmapPhase[], platform: string): PublicStatus {
  const label = CHANNEL_ITEMS[platform];
  for (const phase of phases) {
    const item = phase.items.find((entry) => entry.label === label);
    if (!item) continue;
    if (item.state === "done" && phase.availability === "done") return "available";
    if (item.state === "progress" && phase.availability !== "later") return "progress";
    return "planned";
  }
  return "planned";
}

export function publicPhaseStatus(phases: RoadmapPhase[], number: string): PublicStatus {
  const phase = phases.find((entry) => entry.number === number);
  return phase ? PHASE_STATE[phase.availability] : "planned";
}

/** Phase 02 and 04 share a symbol in roadmap.ts; customers get one per topic. */
const PUBLIC_ICONS: Record<string, string> = { "04": "invoices" };

const TEXTS: Record<string, Record<FanMindLanguage, PublicText>> = {
  "01": {
    de: {
      title: "Kontakte, Kontaktwissen & KI-Antworten",
      benefit: "Alle Kontakte, Notizen und Follow-ups an einem Ort. Die KI schlägt Antworten vor, du prüfst und sendest selbst.",
    },
    en: {
      title: "Contacts, contact knowledge & AI replies",
      benefit: "All contacts, notes and follow-ups in one place. AI suggests replies, you review and send them yourself.",
    },
  },
  "02": {
    de: {
      title: "Saubere Kontaktdaten",
      benefit: "FanMind zeigt dir mögliche doppelte Kontakte, und du führst sie selbst zusammen. Kontakte kannst du bearbeiten, archivieren und zurückholen.",
    },
    en: {
      title: "Clean contact data",
      benefit: "FanMind points out possible duplicate contacts and you merge them yourself. You can edit contacts, archive them and bring them back.",
    },
  },
  "03": {
    de: {
      title: "Facebook & Instagram",
      benefit: "Gespräche aus deinen Meta-Kanälen in FanMind bearbeiten. Facebook und Instagram sind in Arbeit, WhatsApp ist geplant.",
    },
    en: {
      title: "Facebook & Instagram",
      benefit: "Handle conversations from your Meta channels in FanMind. Facebook and Instagram are in progress, WhatsApp is planned.",
    },
  },
  "04": {
    de: {
      title: "Konto, Paket & Rechnungen",
      benefit: "Profil, Paket und Rechnungen findest du gesammelt in deinem Konto. Die bezahlte Aktivierung wird noch vorbereitet.",
    },
    en: {
      title: "Account, package & invoices",
      benefit: "Find your profile, package and invoices together in your account. Paid activation is still being prepared.",
    },
  },
  "05": {
    de: {
      title: "Zuverlässiger Betrieb",
      benefit: "Wir arbeiten an Datensicherung, Zugriffsschutz und stabilem Betrieb, damit du dich auf deinen Workspace verlassen kannst.",
    },
    en: {
      title: "Reliable operation",
      benefit: "We are working on backups, access protection and stable operation so you can rely on your workspace.",
    },
  },
  "06": {
    de: {
      title: "App für Android & iOS",
      benefit: "Kontakte, Kontaktwissen, KI-Vorschläge und Follow-ups auch unterwegs. Android kommt zuerst, iOS folgt später.",
    },
    en: {
      title: "App for Android & iOS",
      benefit: "Contacts, contact knowledge, AI suggestions and follow-ups on the go. Android comes first, iOS follows later.",
    },
  },
  "07": {
    de: {
      title: "Creator-Profile & weitere Social-Kanäle",
      benefit: "Eigene Creator-Profile für passendere Antwortvorschläge. TikTok und X sind in Arbeit, OnlyFans wird geprüft, Discord ist geplant.",
    },
    en: {
      title: "Creator profiles & more social channels",
      benefit: "Your own creator profiles for better matching reply suggestions. TikTok and X are in progress, OnlyFans is under review, Discord is planned.",
    },
  },
  "08": {
    de: {
      title: "Website-Assistent & weitere Kanäle",
      benefit: "Fragen von deiner Website in FanMind beantworten. Weitere Kanäle wie LinkedIn, YouTube und Telegram sind für später geplant.",
    },
    en: {
      title: "Website assistant & more channels",
      benefit: "Answer questions from your website in FanMind. More channels such as LinkedIn, YouTube and Telegram are planned for later.",
    },
  },
  "09": {
    de: {
      title: "Kampagnen",
      benefit: "Entwürfe und Vorlagen in Ruhe vorbereiten. Du gibst jede Kampagne selbst frei.",
    },
    en: {
      title: "Campaigns",
      benefit: "Prepare drafts and templates in peace. You approve every campaign yourself.",
    },
  },
  "10": {
    de: {
      title: "Auswertungen & Reichweite",
      benefit: "Sehen, über welche Kanäle du deine Fans erreichst und wie sich Interaktionen entwickeln.",
    },
    en: {
      title: "Analytics & reach",
      benefit: "See which channels reach your fans and how interactions develop.",
    },
  },
  "11": {
    de: {
      title: "Team, Rollen & Rechte",
      benefit: "Gemeinsam im selben Workspace arbeiten, mit klaren Rollen und Freigaben.",
    },
    en: {
      title: "Team, roles & permissions",
      benefit: "Work together in the same workspace with clear roles and approvals.",
    },
  },
  "12": {
    de: {
      title: "Mehrere Workspaces für Agenturen",
      benefit: "Mehrere Kunden oder Marken getrennt voneinander verwalten.",
    },
    en: {
      title: "Multiple workspaces for agencies",
      benefit: "Manage several clients or brands separately from each other.",
    },
  },
  "13": {
    de: {
      title: "KI-Qualitätsstufen & Vorlagen",
      benefit: "Schnell, ausgewogen oder besonders gründlich: die KI passend zur Aufgabe wählen und eigene Vorlagen nutzen.",
    },
    en: {
      title: "AI quality levels & templates",
      benefit: "Fast, balanced or especially thorough: choose the AI that fits the task and use your own templates.",
    },
  },
  "14": {
    de: {
      title: "Datenschutz & Kontrolle",
      benefit: "Einwilligungen festhalten, Zugriffe regeln und Änderungen nachvollziehen.",
    },
    en: {
      title: "Privacy & control",
      benefit: "Record consent, manage access and trace changes.",
    },
  },
  "15": {
    de: {
      title: "Segmente & Listen",
      benefit: "Fans mit Filtern und Tags gruppieren und schneller die richtigen Kontakte finden.",
    },
    en: {
      title: "Segments & lists",
      benefit: "Group fans with filters and tags and find the right contacts faster.",
    },
  },
};

export function toPublicRoadmapPhase(phase: RoadmapPhase, language: FanMindLanguage): PublicRoadmapPhase {
  const text = TEXTS[phase.number]?.[language];
  if (!text) throw new Error(`Public roadmap text missing for phase ${phase.number}`);
  const state = PHASE_STATE[phase.availability];
  const status = PUBLIC_STATUS[state];

  return {
    number: phase.number,
    phase: phase.phase,
    icon: PUBLIC_ICONS[phase.number] ?? phase.icon,
    sourceNumber: phase.number,
    state,
    tone: phase.tone,
    availability: phase.availability,
    title: text.title,
    benefit: text.benefit,
    status: status[language],
    statusIcon: status.icon,
  };
}

const ORDER: RoadmapAvailability[] = ["done", "upcoming", "later"];

/** Available first, then in progress, then planned, numbered without gaps. */
export function toPublicRoadmap(phases: RoadmapPhase[], language: FanMindLanguage): PublicRoadmapPhase[] {
  return [...phases]
    .sort((a, b) => ORDER.indexOf(a.availability) - ORDER.indexOf(b.availability))
    .map((phase, index) => ({
      ...toPublicRoadmapPhase(phase, language),
      number: String(index + 1).padStart(2, "0"),
      phase: `Phase ${index + 1}`,
    }));
}

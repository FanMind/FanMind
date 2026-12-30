import type { Metadata } from "next";
import LandingV2 from "./landing-v2/page";
import { PublicSupportAssistant } from "@/components/PublicSupportAssistant";
import { getFanMindLanguage } from "@/lib/fanmindCopy";
import { fanMindOgAltEn, fanMindOgImageEn, fanMindSiteUrl } from "./brandMetadata";

type LandingPageProps = {
  searchParams?: Promise<{ lang?: string | string[] }>;
};

export async function generateMetadata({
  searchParams,
}: LandingPageProps): Promise<Metadata> {
  const params = await searchParams;
  const language = getFanMindLanguage(params?.lang);

  if (language === "en") {
    const title = "FanMind | AI CRM for creators, clubs and events";
    const description =
      "FanMind brings contacts, conversations, contact knowledge and follow-ups together for smarter fan relationships. External integrations remain clearly marked as planned or in progress until technical and legal approval.";
    const images = [
      { url: fanMindOgImageEn, width: 1200, height: 630, alt: fanMindOgAltEn },
    ];

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        url: `${fanMindSiteUrl}/?lang=en`,
        siteName: "FanMind",
        type: "website",
        locale: "en_US",
        images,
      },
      twitter: { card: "summary_large_image", title, description, images },
    };
  }

  return {
    title: "FanMind | KI-CRM für Creator, Clubs und Events",
    description:
      "FanMind bündelt Kontakte, Gespräche, Kontaktwissen und Follow-ups für smarte Fan-Beziehungen; externe Integrationen bleiben bis zur technischen und rechtlichen Freigabe klar als geplant oder in Arbeit markiert.",
  };
}

export default async function LandingPage({ searchParams }: LandingPageProps) {
  const params = await searchParams;
  const language = getFanMindLanguage(params?.lang);

  return (
    <>
      <LandingV2 searchParams={searchParams} />
      <PublicSupportAssistant language={language} />
    </>
  );
}

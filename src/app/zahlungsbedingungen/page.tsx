import { capacityRegistrationPackages, capacityDataPackages } from "@/lib/capacityRegistrationPolicy.mjs";
import type { Metadata } from "next";
import Link from "next/link";
import LegalTopHeader from "@/components/LegalTopHeader";
import type { ReactNode } from "react";
import { getCommercialTerms } from "@/lib/plans";
import { PUBLIC_DAILY_PLAN_PRICE_CENTS, PUBLIC_DAILY_PLAN_SETUP_FEE_CENTS } from "@/lib/publicDailyPlanPolicy.mjs";
import styles from "./zahlungsbedingungen.module.css";
import { getPublicDailyTestPlanEnabled } from "@/lib/runtimeProductSettings";
import { CURRENT_PAYMENT_TERMS_VERSION } from "@/lib/paymentTermsActivationPolicy.mjs";

export const metadata: Metadata = {
  title: "Zahlungsbedingungen / Paket- und Vertragskonditionen",
  description:
    "Preise, Laufzeiten, Zahlungsprozess, Freischaltung und Zahlungsstatus bei FanMind.",
};

const starterFlexTerms = getCommercialTerms("starter_paid_setup");
const starterCommitmentTerms = getCommercialTerms("starter_no_setup_commitment");

function euros(cents: number) {
  return `${cents / 100} €`;
}

type PackageCard = {
  title: string;
  badge: string;
  price: string;
  points: string[];
};

type PaymentSection = {
  title: string;
  content: ReactNode;
};

const trustItems = [
  "Nettopreise · Steuer im Checkout",
  "Keine Bankdaten in FanMind",
  "Zahlung per Kreditkarte",
  "Transparente Zahlungsmodelle",
];

const packageCards: PackageCard[] = [
  ...capacityRegistrationPackages().map(plan => ({
    title: plan.name, badge: "Aktivierung in Vorbereitung", price: plan.price,
    points: [plan.setup, "Monatlich kündbar", "Monatliche KI-Kapazität", "Kostenlose Registrierung ohne Abo", "Gesonderte Bestätigung vor kostenpflichtiger Aktivierung"],
  })),
  {
    title: "Growth / Agency",
    badge: "Geplant",
    price: "Noch nicht buchbar / individuelles Angebot",
    points: [
      "Nicht direkt produktiv buchbar",
      "Roadmap / Vorschau",
      "Technische und rechtliche Freigabe erforderlich",
    ],
  },
];


const sections: PaymentSection[] = [
  { title: "Neue FanMind-Pakete",
    content: <><p>{capacityRegistrationPackages().map(plan => `${plan.name}: ${plan.price}, ${plan.setup}`).join("; ")}. Alle Beträge netto. Registrierung kostenlos, keine automatische Subscription. Die Aktivierung wird vorbereitet und erfordert eine gesonderte Paket- und Vertragsbestätigung.</p><p>Monatliche KI-Kapazität; Schnell, Ausgewogen und Premium nutzen denselben Pool. Inkludierte Kapazität verfällt zum Ende des autoritativen Abrechnungszeitraums. Keine feste Nachrichtenmenge wird aus dem Monatspreis abgeleitet. FanMind 99, FanMind 199 und FanMind 312 sind monatlich zum Ende des bezahlten Monats kündbar.</p><p>{capacityDataPackages().map(plan => `${plan.name}: ${plan.price} einmalig`).join("; ")}. Kein monatliches Abo. Verkauf, Gültigkeitsregel und Zahlungs-/Guthabenzuordnung müssen vor Freischaltung abgenommen sein.</p><p>Die nachfolgenden Starter-/Legacy-Konditionen gelten ausschließlich für bestehende oder ausdrücklich individuell vereinbarte Verträge. Sie sind kein neues öffentliches Angebot. Bestehende Zustimmungen werden nicht auf das neue Preismodell übertragen.</p></> },
  {
    title: "Geltungsbereich",
    content: (
      <>
        <p>Diese Zahlungsbedingungen gelten für bestehende und künftig freigegebene Pakete von FanMind, soweit keine abweichende individuelle Vereinbarung getroffen wurde.</p>
        <p>Sie ergänzen die AGB / Vertragsbedingungen. Bei Widersprüchen gehen individuelle Angebote oder Auftragsbestätigungen vor.</p>
      </>
    ),
  },
  {
    title: "Preise und Umsatzsteuer",
    content: (
      <>
        <p>Die veröffentlichten Beträge sind Nettopreise. Für steuerpflichtige Umsätze in Österreich werden 20 % Umsatzsteuer hinzugerechnet. Bei internationalen Verkäufen wird der anwendbare Steuersatz oder eine Reverse-Charge-Behandlung anhand der Rechnungsadresse und des steuerlichen Kundenstatus ermittelt und in Checkout sowie Rechnung ausgewiesen.</p>
        <p>Growth und Agency sind derzeit geplant oder auf Anfrage und begründen kein verbindliches Leistungs- oder Preisversprechen.</p>
      </>
    ),
  },
  {
    title: "Starter Flex (Bestandsvertrag)",
    content: <p>Starter Flex wird nicht mehr angeboten. Für bestehende Verträge gilt: Starter Flex kostet {euros(starterFlexTerms.monthlyFeeCents)}/Monat ohne Einrichtungsgebühr. Es kann jederzeit gekündigt werden; die Kündigung wirkt zum Ende des laufenden, bereits bezahlten Abrechnungsmonats. Angefangene Monate werden vollständig verrechnet. Das Paket umfasst einen produktiven MVP-Workspace für ein Profil. Externe Integrationen bleiben Roadmap/Preview, soweit sie nicht ausdrücklich produktiv freigegeben und verbunden sind.</p>,
  },
  {
    title: "Starter 12 Monate (Bestandsvertrag)",
    content: <p>Starter 12 Monate wird nicht mehr angeboten. Für bestehende Verträge gilt: Starter 12 Monate kostet {euros(starterCommitmentTerms.monthlyFeeCents)}/Monat ohne Einrichtungsgebühr. Die Mindestlaufzeit beträgt {starterCommitmentTerms.commitmentMonths} Monate. Danach verlängert sich der Vertrag jeweils um einen Monat, sofern er nicht gekündigt wird.</p>,
  },
  {
    title: "Daily",
    content: <p>Daily kostet {euros(PUBLIC_DAILY_PLAN_SETUP_FEE_CENTS)} Setup plus {euros(PUBLIC_DAILY_PLAN_PRICE_CENTS)} pro Tag. Der Tarif wird täglich abgerechnet und ist täglich zum Ende des laufenden, bereits bezahlten Abrechnungstags kündbar. Daily ist während der manuell freigegebenen internen Beta ein kostenpflichtiges Zahlungsmodell und kein kostenloser Demo-Zugang. Die Registrierung startet kein Abo; ein Vertrag und eine Zahlung setzen die gesonderte Paketbestätigung und den freigegebenen Zahlungsprozess voraus.</p>,
  },
  {
    title: "Legacy-KI-Stufen (Bestandsverträge)",
    content: <p>KI Standard ist in der Starter-Grundgebühr von 312 €/Monat enthalten. KI Plus kostet zusätzlich 100 €/Monat, KI Ultra zusätzlich 200 €/Monat.</p>,
  },
  {
    title: "Growth und Agency",
    content: <p>Growth und Agency sind derzeit geplant (Roadmap) oder als individuelles Angebot möglich. Sie sind nicht direkt produktiv buchbar, solange sie nicht ausdrücklich freigeschaltet sind. Preise, Laufzeiten, Leistungsumfang, Nutzer-/Profilgrenzen, Rollen, Integrationen und Analytics werden individuell oder später produktseitig festgelegt. Keine Aussage auf dieser Seite stellt Growth/Agency als bereits aktiv verfügbares Paket dar.</p>,
  },
  {
    title: "Registrierung und Zahlungsstart",
    content: <p>Die Registrierung erstellt ein kostenloses Anmeldekonto und löst keine Zahlung aus. Nach der E-Mail-Bestätigung werden das gewählte öffentlich verfügbare Paket und die aktuellen Zahlungsbedingungen gesondert bestätigt. Erst danach kann der Workspace eingerichtet und der freigegebene Zahlungsprozess aktiv fortgesetzt werden. Demo-User und temporäre Demo-Workspaces können keinen Checkout starten.</p>,
  },
  {
    title: "Zahlungsabwicklung über Stripe",
    content: <p>Soweit der Zahlungsprozess produktiv aktiviert ist, setzt FanMind Stripe für die Zahlungsabwicklung ein. Die Zahlung ist derzeit nur mit Kreditkarte möglich. Für Starter wird ein Subscription-Modell verwendet. FanMind speichert keine vollständigen Karten- oder Bankdaten und keine IBAN in der Anwendung. Der Checkout ist nur verfügbar, wenn Schlüssel, Webhook, Preise und Stripe Tax vollständig bestätigt sind.</p>,
  },
  {
    title: "Freischaltung und Zahlungsstatus",
    content: (
      <>
        <p>Nach erfolgreicher Zahlung oder Zahlungsbestätigung kann der Workspace freigeschaltet werden. Bei ausstehenden Zahlungen bleibt der Status offen oder in Bearbeitung.</p>
        <ul className={styles.statusList}>
          <li>Zahlung offen</li><li>aktiv</li><li>überfällig</li><li>Zahlung fehlgeschlagen</li><li>gesperrt</li><li>gekündigt</li><li>abgelaufen</li>
        </ul>
      </>
    ),
  },
  {
    title: "Fehlgeschlagene Zahlungen und Sperrung",
    content: <p>Wenn Zahlungen fehlschlagen, ausbleiben oder zurückgegeben werden, kann FanMind den Kunden informieren und eine erneute Zahlung verlangen. FanMind kann den Zugang bis zur Klärung einschränken oder sperren, soweit dies vertraglich und gesetzlich zulässig ist. Offene Zahlungsansprüche bleiben bestehen. Eine manuelle Sperrung kann bei Missbrauch, Sicherheitsrisiken oder ungeklärten Zahlungsvorgängen erfolgen.</p>,
  },
  {
    title: "Kündigung",
    content: <p>FanMind 99, FanMind 199 und FanMind 312 sind monatlich zum Ende des bezahlten Monats kündbar. Starter Flex kann jederzeit zum Ende des laufenden, vollständig zu bezahlenden Abrechnungsmonats gekündigt werden. Starter 12 Monate hat eine Mindestlaufzeit von zwölf Monaten und verlängert sich danach jeweils um einen Monat. Kündigungen müssen in Textform erfolgen, sofern kein anderer Kündigungsprozess bereitgestellt wird. Kündigung an: <a href="mailto:fanmind@fanmind.ch">fanmind@fanmind.ch</a>. Individuelle Angebote können abweichende Kündigungsregeln enthalten.</p>,
  },
  {
    title: "Rückerstattung und Gutschriften",
    content: <p>Rückerstattungen erfolgen nur, soweit gesetzlich vorgeschrieben oder individuell vereinbart. Bereits bereitgestellte Leistungen und bezahlte Abrechnungszeiträume werden nicht erstattet, soweit gesetzlich zulässig. Kulanzregelungen bleiben möglich. Bei fehlerhaften Abbuchungen oder Doppelzahlungen soll der Kunde FanMind unter <a href="mailto:fanmind@fanmind.ch">fanmind@fanmind.ch</a> kontaktieren.</p>,
  },
  {
    title: "Rechnungen und Aufbewahrung",
    content: <p>Rechnungen werden elektronisch oder über den Zahlungs-/Rechnungsprozess bereitgestellt. Kunden sind für richtige Rechnungsdaten verantwortlich. Rechnungs- und Buchhaltungsdaten werden entsprechend gesetzlichen Aufbewahrungspflichten gespeichert. Steuer-ID, UID oder Rechnungsadresse können im Zahlungsprozess abgefragt werden. FanMind darf Rechnungs- und Zahlungsinformationen zur Erfüllung gesetzlicher Pflichten speichern.</p>,
  },
  {
    title: "B2B-Hinweis",
    content: <p>FanMind richtet sich ausschließlich an Unternehmer, Unternehmen, Creator-Teams, Clubs, Vereine, Agenturen, Organisationen und selbstständig beruflich Tätige. Ein Vertragsabschluss durch Verbraucher ist nicht vorgesehen.</p>,
  },
  {
    title: "Änderungen von Preisen und Paketen",
    content: <p>FanMind kann Preise, Pakete und Leistungsumfänge für die Zukunft ändern. Bestehende individuelle Vereinbarungen bleiben nach Maßgabe der jeweiligen Vereinbarung unberührt. Änderungen werden rechtzeitig kommuniziert, soweit sie bestehende Verträge betreffen. Als „In Arbeit“, „Geplant“, „Coming Soon“ oder „Roadmap“ gekennzeichnete Funktionen begründen keinen Anspruch auf bestimmte Preise oder Termine.</p>,
  },
  {
    title: "Verhältnis zu AGB und Datenschutz",
    content: <p>Die <Link href="/agb">AGB</Link> regeln die allgemeinen Vertragsbedingungen. Die <Link href="/datenschutz">Datenschutzerklärung</Link> informiert über Datenverarbeitung. Soweit FanMind personenbezogene Daten im Auftrag eines Kunden verarbeitet, wird die Auftragsverarbeitung bei Bedarf individuell vertraglich geregelt. Ergänzende Anbieterangaben stehen im <Link href="/impressum">Impressum</Link>. Die Zahlungsbedingungen ergänzen diese Dokumente.</p>,
  },
  {
    title: "Kontakt",
    content: <p>Fragen zu Zahlungen, Rechnungen, Paketwechsel, Kündigung oder Freischaltung bitte an: <a href="mailto:fanmind@fanmind.ch">fanmind@fanmind.ch</a>.</p>,
  },
];

function sectionId(index: number) {
  return `abschnitt-${index + 1}`;
}

export default async function ZahlungsbedingungenPage() {
  const dailyAdmissionEnabled = await getPublicDailyTestPlanEnabled();
  const visibleSections = sections.filter(
    (section) => dailyAdmissionEnabled || section.title !== "Daily",
  );
  return (
    <main id="top" className={styles.page}>
      <div className={styles.shapeOne} aria-hidden="true" />
      <div className={styles.shapeTwo} aria-hidden="true" />
      <div className={styles.dotPattern} aria-hidden="true" />
      <LegalTopHeader active="zahlungsbedingungen" />
      <div className={styles.shell}>
        <header className={styles.hero}>
          <h1>ZAHLUNGSBEDINGUNGEN</h1>
          <p className={styles.subtitle}>Preise, Laufzeiten, Zahlungsprozess und Freischaltung bei FanMind</p>
          <p className={styles.stand}>Stand: 30. Dezember 2026 · Version {CURRENT_PAYMENT_TERMS_VERSION} · Transparente Zahlungsmodelle</p>
          <p className={styles.intro}>Diese Zahlungsbedingungen ergänzen die AGB / Vertragsbedingungen und beschreiben Preise, Pakete, Laufzeiten, Zahlungsabläufe, Freischaltung und Zahlungsstatus bei FanMind. Abweichende individuelle Angebote, Auftragsbestätigungen oder Vereinbarungen gehen diesen Zahlungsbedingungen vor.</p>
          <div className={styles.trustBox} aria-label="Wichtige Zahlungs-Hinweise">
            {trustItems.map((item) => <span key={item}>✓ {item}</span>)}
          </div>
        </header>

        <section className={styles.packageGrid} aria-label="Paketübersicht">
          {packageCards.map((card) => (
            <article className={styles.packageCard} key={card.title}>
              <span className={styles.cardBadge}>{card.badge}</span>
              <h2>{card.title}</h2>
              <p className={styles.cardPrice}>{card.price}</p>
              <ul>{card.points.map((point) => <li key={point}>{point}</li>)}</ul>
            </article>
          ))}
        </section>

        <article className={styles.document} aria-label="Paket- und Zahlungsbedingungen für FanMind">
          {visibleSections.map((section, index) => (
            <section className={styles.section} id={sectionId(index)} key={section.title}>
              <div className={styles.number} aria-hidden="true">{index + 1}</div>
              <div className={styles.sectionBody}>
                <h2>{section.title}</h2>
                {section.content}
              </div>
            </section>
          ))}
        </article>
      </div>
      <a className={styles.backToTop} href="#top" aria-label="Zurück nach oben">↑</a>
    </main>
  );
}

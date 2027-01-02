import Link from "next/link";
import styles from "./adminNavigation.module.css";

export type AdminTabKey =
  | "overview"
  | "customers"
  | "packages"
  | "payments"
  | "start-codes"
  | "ai-usage"
  | "referrals"
  | "roadmap"
  | "support"
  | "open-questions"
  | "inquiries"
  | "assets"
  | "operations"
  | "settings"
  | "features";

/** Five areas; an area with several pages shows them in a second row. */
const areas: Array<{ label: string; pages: Array<{ key: AdminTabKey; label: string; href: string }> }> = [
  { label: "Übersicht", pages: [{ key: "overview", label: "Übersicht", href: "/admin/billing" }] },
  {
    label: "Kunden",
    pages: [
      { key: "customers", label: "Kundenliste", href: "/admin/billing?tab=customers" },
      { key: "inquiries", label: "Anfragen", href: "/admin/inquiries" },
      { key: "open-questions", label: "Offene Fragen", href: "/admin/open-questions" },
      { key: "support", label: "KI-Support", href: "/admin/support" },
    ],
  },
  {
    label: "Geld",
    pages: [
      { key: "payments", label: "Zahlungen", href: "/admin/billing?tab=payments" },
      { key: "packages", label: "Pakete", href: "/admin/billing?tab=packages" },
      { key: "start-codes", label: "Gutscheine", href: "/admin/gutscheine" },
      { key: "ai-usage", label: "KI-Kosten", href: "/admin/ai-usage" },
      { key: "referrals", label: "Empfehlungen", href: "/admin/referrals" },
    ],
  },
  {
    label: "Einstellungen",
    pages: [
      { key: "settings", label: "Einstellungen", href: "/admin/settings" },
      { key: "features", label: "Funktionen", href: "/admin/funktionen" },
    ],
  },
  {
    label: "Technik",
    pages: [
      { key: "operations", label: "Betrieb & Sicherung", href: "/admin/operations" },
      { key: "assets", label: "Bilder", href: "/admin/assets" },
      { key: "roadmap", label: "Roadmap", href: "/admin/roadmap" },
    ],
  },
];

export function AdminTabs({ activeTab }: { activeTab: AdminTabKey }) {
  const activeArea = areas.find((area) => area.pages.some((page) => page.key === activeTab));

  return (
    <div className={styles.navigation}>
      <nav className={styles.areas} aria-label="Adminbereiche">
        {areas.map((area) => (
          <Link key={area.label} href={area.pages[0].href} data-active={area === activeArea || undefined} aria-current={area === activeArea ? "true" : undefined}>
            {area.label}
          </Link>
        ))}
      </nav>
      {activeArea && activeArea.pages.length > 1 ? (
        <nav className={styles.pages} aria-label={`Seiten im Bereich ${activeArea.label}`}>
          {activeArea.pages.map((page) => (
            <Link key={page.key} href={page.href} aria-current={page.key === activeTab ? "page" : undefined}>
              {page.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}

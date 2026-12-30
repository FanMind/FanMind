import { AI_TIER_CONFIG } from "@/config/aiTiers.mjs";

function aiName(name: string) {
  return name.replace(/^KI\s+/, "AI ");
}

function germanMonthlyPrice(cents: number) {
  return `${cents / 100} €/Monat`;
}

function englishMonthlyPrice(cents: number) {
  return `€${cents / 100}/month`;
}

const plus = AI_TIER_CONFIG.plus;
const ultra = AI_TIER_CONFIG.ultra;
const standard = AI_TIER_CONFIG.standard;

const combinedAiPriceGerman = `${plus.name} +${germanMonthlyPrice(plus.monthlyAddOnCents)} · ${ultra.name} +${germanMonthlyPrice(ultra.monthlyAddOnCents)}`;
const combinedAiPriceEnglish = `${aiName(plus.name)} +${englishMonthlyPrice(plus.monthlyAddOnCents)} · ${aiName(ultra.name)} +${englishMonthlyPrice(ultra.monthlyAddOnCents)}`;

export const landingEnglishCopySupplement: Record<string, string> = {
  "Daily": "Daily plan",
  "Täglich kündbar": "Cancel daily",
  "Für einen flexiblen Einstieg mit täglicher Abrechnung.": "For a flexible start with daily billing.",
  "Zahlung separat nach Kontoerstellung": "Payment separately after account creation",
  NEU: "NEW",
  "Kontrolle & Sicherheit": "Control & security",
  "ohne Versandautomatik.": "without automated sending.",
  "Quelle: Website-Formular, E-Mail-Postfach, WhatsApp Chat":
    "Source: website form, email inbox, WhatsApp chat",
  "Details anzeigen": "View details",
  "Kaufhistorie: 2 Upsells gekauft": "Purchase history: 2 upsells purchased",
  "Hi Sandra! Der Vorverkauf startet am 18. Mai um 10:00 Uhr.":
    "Hi Sandra! Presale starts on May 18 at 10:00.",
  "Alle Follow-ups anzeigen": "View all follow-ups",
  "Zielgruppe: 1.260": "Target audience: 1,260",
  "Besseres Timing": "Better timing",
  "Aus Anfrage wird": "An inquiry becomes",
  "hohes Kaufinteresse": "high purchase interest",
  "hohe Relevanz": "high relevance",
  "Demo-Signal": "demo signal",
  "Social-Kontext als Roadmap-Erweiterung.":
    "Social context as a roadmap extension.",
  "Mitgliedschaften als geplanter CRM-Kontext.":
    "Memberships as planned CRM context.",
  "Supporter-Profile als vorbereiteter Eingang.":
    "Supporter profiles as a prepared input.",
  "Video-Community als internationaler Roadmap-Kanal.":
    "Video community as an international roadmap channel.",
  "Kurzvideo-Community als Roadmap-Kanal.":
    "Short-video community as a roadmap channel.",
  "Chat-Anfragen als vorbereiteter Eingangskanal.":
    "Chat inquiries as a prepared input channel.",
  "Server-Kontext bleibt klar vorbereitet.":
    "Server context remains clearly prepared.",
  "Profil-Anfragen als geplanter Business-Kanal.":
    "Profile inquiries as a planned business channel.",
  "Reviews / Bewertungen": "Reviews / ratings",
  "Feedback-Quellen als ehrlicher Roadmap-Block.":
    "Feedback sources as a transparent roadmap block.",
  "Store-Feedback als geplanter Eingang.":
    "Store feedback as a planned input.",
  "Shop-Interaktionen als geplanter Kanal.":
    "Shop interactions as a planned channel.",
  "Internationaler Messaging-Kanal auf der Roadmap.":
    "International messaging channel on the roadmap.",
  "Community-Commerce-Kontext als Roadmap-Thema.":
    "Community commerce context as a roadmap topic.",
  "Messaging-Kontext als Roadmap-Erweiterung.":
    "Messaging context as a roadmap extension.",
  "Beta / vorbereitet": "Beta / prepared",
  "Manueller Workflow": "Manual workflow",
  "Dashboard & Fans": "Dashboard & fans",
  "Erledigt / Basis steht": "Done / foundation established",
  "Fan-Mapping": "Fan mapping",
  "Meta-Vorbereitung": "Meta preparation",
  "Beta / in Vorbereitung": "Beta / in preparation",
  Pflicht: "Required",
  "Verkaufsstart vorbereitet": "Sales launch prepared",
  "Produktions- & Billing-Basis": "Production & billing foundation",
  "Technisch abgeschlossen": "Technically complete",
  "Finaler Smoke-Test": "Final smoke test",
  "Stripe-Grundeinrichtung": "Basic Stripe setup",
  "Preise und Statusmeldungen eingerichtet · Zahlungsabnahme offen": "Prices and status notifications set up · payment acceptance pending",
  Erledigt: "Done",
  "Admin-Bereich für Abrechnung": "Admin area for billing",
  "Ansichten vorhanden": "Views available",
  "Erledigt / Feinschliff": "Done / fine-tuning",
  "Seiten für Profil, Paket und Rechnungen": "Profile, plan and invoice pages",
  "Im Konto vorhanden": "Available in the account",
  "Sales-Unterlagen": "Sales materials",
  "Veröffentlichung auf fanmind.ch": "Release on fanmind.ch",
  "Seite ist online": "Site is online",
  "Öffentlicher Go-Live-Smoke-Test": "Public go-live smoke test",
  "18 Lese-Prüfungen bestanden (06.12.2026)": "18 read-only checks passed (6 Dec 2026)",
  "Versand nur durch dich": "Only you send",
  "Produktion & Testumgebung": "Production & test environment",
  Gestartet: "Started",
  "Technisch abgesichert": "Technically safeguarded",
  "Staging vorhanden · weitere Abnahmen offen": "Staging available · further acceptance pending",
  "Getrenntes Staging abgenommen": "Separate staging accepted",
  "Vollständiger Restore-Test": "Complete restore test",
  "Datenbank geprüft · Storage und Abschluss offen": "Database verified · storage and closeout pending",
  "Echte Registrierung vollständig abnehmen": "Complete real registration acceptance",
  "E-Mail, Workspace und Vertragsfreigabe offen": "Email, workspace and contract approval pending",
  "KI-/Billing-Gesamtabnahme": "Full AI and billing acceptance",
  "Technische Nachweise vorhanden · Gesamtabnahme offen": "Technical evidence available · full acceptance pending",
  "Security- und Meta-Abnahme": "Security and Meta acceptance",
  "Externe Nachweise offen": "External evidence pending",
  "Trigger/Passwortschutz aktiv · Gesamtabnahme offen": "Trigger/password protection active · full acceptance pending",
  "Operations-Grundlage": "Operations foundation",
  "Produktiv aktiv": "Active in production",
  "Produktions- und Testdaten trennen": "Separate production and test data",
  "Policy aktiv · Staging offen": "Policy active · staging pending",
  "Technik fertig · externe Ressourcen offen":
    "Technical package complete · external resources pending",
  "Release-Checks": "Release checks",
  "Automatisch aktiv": "Automatically active",
  "Umgebungs-Governance": "Environment governance",
  "Fail-closed aktiv · Staging offen": "Fail-closed active · staging pending",
  "Fail-closed aktiv": "Fail-closed active",
  "Mobile-App für Android & iOS": "Mobile app for Android & iOS",
  "App-Kern vorhanden · interne Builds offen": "App core available · internal builds pending",
  "Android-Build vorhanden · Geräteabnahme offen": "Android build available · device acceptance pending",
  "Signiert · Geräteabnahme separat": "Signed · device acceptance separate",
  "Google-Play-Test & Geräteabnahme": "Google Play testing & device acceptance",
  "Testveröffentlichung dokumentiert · Geräteabnahme offen": "Test release documented · device acceptance pending",
  "Eigenständiger Expo-/React-Native-App-Kern": "Independent Expo/React Native app core",
  Vorhanden: "Available",
  "Login, Dashboard, Kontakte, Kontaktwissen, KI und Follow-ups": "Login, dashboard, contacts, contact knowledge, AI and follow-ups",
  "Phase A erledigt": "Phase A complete",
  "Web-/Mobile-Follow-up-Status synchronisiert": "Web/mobile follow-up status synchronized",
  "completed + Legacy done": "completed + legacy done",
  "Signierter interner Android-Build": "Signed internal Android build",
  "EAS-/Signing-Einrichtung offen": "EAS/signing setup pending",
  "iOS-TestFlight": "iOS TestFlight",
  "Apple-Konto und Signing offen": "Apple account and signing pending",
  "Passwort-Reset und Kontaktbearbeitung": "Password reset and contact editing",
  "Im App-Kern vorhanden": "Available in the app core",
  "Antwort kopieren und nativ teilen": "Copy and natively share replies",
  "Nur gewählter Text · Versand manuell": "Selected text only · manual sending",
  "Verschlüsselte Offline-Kontaktübersicht": "Encrypted offline contact overview",
  "24 h · maximal 50 · nur lesen": "24 h · up to 50 · read-only",
  "Push für Follow-up-Erinnerungen": "Push for follow-up reminders",
  "Nächste Mobile-Phase": "Next mobile phase",
  "Konfiguration und Routing fertig · Zustellung offen":
    "Configuration and routing ready · Delivery pending",
  "Creator und Social jetzt · Android danach": "Creator and social work now · Android afterwards",
  "Profilanmeldung in Arbeit · Nachrichtenzugang separat": "Profile sign-in in progress · messaging access is separate",
  "Kontoanmeldung und DM-Lesevorschau in Arbeit": "Account sign-in and DM read preview in progress",
  "Phase 7b · jetzt in Arbeit": "Phase 7b · work started now",
  "Ein Creator · ein eigener Account und Workspace": "One creator · one dedicated account and workspace",
  "Strukturierte Profile · Umsetzung begonnen": "Structured profiles · implementation started",
  "Creator-Entwicklung aktiv · externe Freigaben zurückgestellt": "Creator development active · external approvals deferred",
  "Angebote und Verkaufspausen vorhanden · gemeinsamer Preisschutz synthetisch geprüft · Zielabnahme offen": "Offers and sales holds implemented · shared price guard tested synthetically · target acceptance pending",
  "Angebotsregeln und Gesprächszustände in Arbeit": "Offer rules and conversation states in development",
  "Datenmodell begonnen · Lernschleife folgt": "Data model started · learning loop follows",
  "Anbindung und Abnahme in Arbeit": "Connection and acceptance in progress",
  "Provider-Freigaben weiterhin erforderlich": "Provider approvals still required",
  "Manuelle Übergabe · direkte Anbindung in Prüfung": "Manual handoff · direct connection under review",
  "Android-Abschluss nach Creator- und Social-Ausbau": "Android completion after creator and social work",
  "Antwortentwürfe und manuelle Übergabe in Arbeit": "Reply drafts and manual handoff in progress",
  "Social-Kanäle & Creator Intelligence": "Social channels & Creator Intelligence",
  "Kanäle · Verkaufsübergabe · Creator-Ausbau":
    "Channels · sales handoff · Creator expansion",
  Verkaufsübergabe: "Sales handoff",
  "Nach Abnahme der Kanäle in Phase 3 + 7":
    "After acceptance of the channels in Phases 3 + 7",
  "Creator Intelligence & Sales Assistance": "Creator intelligence and sales assistance",
  "Nach Verkaufsübergabe · vor Phase 8": "After sales handoff · before Phase 8",
  "Creator-Profile & getrenntes Fanwissen": "Creator profiles & separate fan knowledge",
  "Eigene Creator-Stimmen & automatischer Creator-Kontext":
    "Distinct Creator voices & automatic Creator context",
  "Sales Playbooks & Gesprächssteuerung": "Sales playbooks & conversation guidance",
  "Kaufdaten & Lernen aus bestätigten Chats": "Purchase data & learning from confirmed chats",
  "Phase 7b · geplant": "Phase 7b · planned",
  "Website-KI, iOS & weitere Kanäle": "Website AI, iOS & additional channels",
  "Website-KI begonnen · übrige Anbindungen später":
    "Website AI started · remaining integrations later",
  "Einbettbarer Website-KI-Assistent": "Embeddable website AI assistant",
  "Sicherheits-, Widget- und Nachrichtenbasis vorbereitet":
    "Security, widget and messaging foundation prepared",
  "Gesprächsverlauf in FanMind": "Conversation history in FanMind",
  "Eingehende Nachrichten und Inbox-Zuordnung vorbereitet":
    "Incoming messages and inbox routing prepared",
  "KI-Antworten und Übergabe an den Nutzer": "AI replies and handoff to the user",
  "KI-Dialog und Eskalation noch umzusetzen":
    "AI dialogue and escalation still to be implemented",
  "E-Mail-Rückkanal für Besucher": "Email return channel for visitors",
  "E-Mail-Erfassung, Einwilligung und Antwortzustellung noch umzusetzen":
    "Email capture, consent and reply delivery still to be implemented",
  "Weitere Phase-8-Arbeit nach Creator Intelligence in Phase 7":
    "Further Phase 8 work after Creator Intelligence in Phase 7",
  "Website-KI-Grundlage bereits begonnen": "Website AI foundation already started",
  "Segmente & Listen": "Segments & lists",
  "Segment-Ansichten": "Segment views",
  Vorbereitet: "Prepared",
  Listenlogik: "List logic",
  "Filter & Tags": "Filters & tags",
  "Analytics & Reichweitenerkennung": "Analytics & reach detection",
  "Später geplant": "Planned for later",
  "Read-only KI-Analyse und Dashboard-Erklärungen":
    "Read-only AI analysis and dashboard explanations",
  "Später · abhängig von kanonischen Analytics-Daten, Tenant/AuthZ, Datenminimierung, Audit, Capacity/Kosten und Providerfreigaben":
    "Later · dependent on canonical analytics data, tenant isolation and authorization, data minimization, auditability, capacity and cost controls, and provider approvals",
  "Performance-Signale": "Performance signals",
  "Fan-/Kanal-Reichweite erkennen": "Detect fan/channel reach",
  Ehrlich: "Transparent",
  "Team & Rollen/Rechte": "Team & roles/permissions",
  "Rollen/Rechte": "Roles/permissions",
  "Auditierbare Freigaben": "Auditable approvals",
  "Mehrere Workspaces": "Multiple workspaces",
  "Agency-Ansichten": "Agency views",
  "Workspace-Grenzen": "Workspace boundaries",
  "Kostenpflichtige KI-Erweiterungen": "Paid AI extensions",
  [plus.name]: aiName(plus.name),
  "bezahlte Erweiterung": "paid add-on",
  [ultra.name]: aiName(ultra.name),
  "Premium-Erweiterung": "Premium add-on",
  "Prompt-Bibliothek": "Prompt library",
  "Fan-spezifische Prompts": "Fan-specific prompts",
  "Datenschutz & Kontrolle": "Privacy & control",
  "DSGVO-orientierte Einwilligungen": "GDPR-oriented consents",
  "Audit-Log": "Audit log",
  "Do-not-push-Regeln": "Do-not-push rules",
  Kontrollprinzip: "Control principle",
  "EU-Datenfokus": "EU data focus",
  Produktprinzip: "Product principle",
  "✓ Roadmap klar gekennzeichnet": "✓ Roadmap clearly marked",
  "Ein produktiver Workspace": "One productive workspace",
  [`${standard.name} enthalten`]: `${aiName(standard.name)} included`,
  "Setup inklusive": "Setup included",
  "Externe Integrationen nur Beta/Roadmap":
    "External integrations only beta/roadmap",
  "Coming Soon · noch nicht produktiv buchbar":
    "Coming soon · not yet bookable in production",
  "Mehrere Profile als Ausbaupfad geplant":
    "Multiple profiles planned as an expansion path",
  "Kundenfeedback bestimmt den Ausbau": "Customer feedback guides expansion",
  "Noch nicht kaufbar dargestellt": "Not shown as purchasable",
  "Auf Anfrage": "On request",
  "Multi-Workspace / Agency-Ansichten geplant":
    "Multi-workspace / agency views planned",
  "Analytics & Reichweite nicht als Live-Suite":
    "Analytics & reach not presented as a live suite",
  "KI bleibt Assistenz": "AI remains an assistant",
  "Sicherer Zahlungsprozess": "Secure payment process",
  "Transparente Nachvollziehbarkeit": "Transparent traceability",
  "Wichtige Schritte werden klar sichtbar eingeordnet.":
    "Important steps are clearly classified.",
  "Alles an einem Ort": "Everything in one place",
  "KI, die versteht": "AI that understands",
  "Intelligent & kontextbasiert": "Intelligent & context-aware",
  "Sicher & DSGVO-orientiert": "Secure & GDPR-oriented",
  "Vertrauen & Transparenz": "Trust & transparency",
  "Messbar mehr Wirkung": "Measurably greater impact",
  "Mehr Impact, weniger Aufwand": "More impact, less effort",
  "Bestehende Nutzer gelangen direkt in ihren FanMind-Workspace.":
    "Existing users go directly to their FanMind workspace.",
  Rechtliches: "Legal (German only)",
  "Referral-Bedingungen": "Referral terms",
  "Alle Rechte vorbehalten.": "All rights reserved.",
  [combinedAiPriceGerman]: combinedAiPriceEnglish,
  "Neue Kontakte aus Formularen, E-Mails oder Chats selbst erfassen und zentral ablegen.":
    "Add new contacts from forms, emails or chats yourself and keep them in one place.",
  "Quelle: Website-Formular, manuell erfasst": "Source: website form, added manually",
  "Anfragen und Gesprächsnotizen erfasst du selbst und hast sie zentral im Blick.":
    "You add inquiries and conversation notes yourself and see them all in one place.",
  "Sandra zeigt Interesse am Sommer-Event. Du erfasst ihre Nachricht in FanMind.":
    "Sandra is interested in the summer event. You add her message to FanMind.",
  "Formularanfragen vorerst selbst erfassen; Anbindung geplant.":
    "Add form inquiries yourself for now; a connection is planned.",
  "Kanal": "Channel",
  "Chat": "Chat",
  "Relevantes Kontaktwissen auf einen Blick.": "Relevant contact knowledge at a glance.",
  "Follow-up": "Follow-up",
  "Geplant": "Planned",
  "Antwort": "Reply",
  "Geprüft": "Reviewed",
  "Versand": "Sending",
  "Durch dich": "By you",
  "Auswertungen für später geplant": "Insights planned for later",
  "Alles im Blick": "Everything in view",
  "Kontakte und Follow-ups helfen dir, nichts zu übersehen.":
    "Contacts and follow-ups help you not to miss anything.",
  "Mehr Überblick, weniger Aufwand": "More clarity, less effort",
  "schwer nachzuverfolgen.": "hard to keep track of.",
  "Die KI liefert passende Antwortvorschläge zum Kontext – du prüfst und gibst frei.":
    "The AI provides suitable reply suggestions for the context – you review and approve.",
  "Derselbe Stand auf allen Geräten – vom großen Screen bis zum Smartphone.":
    "The same state on every device – from the big screen to the smartphone.",
  "Einwilligungen und Opt-outs sollen transparent dokumentiert und für dich nachvollziehbar bleiben.":
    "Consents and opt-outs should be documented transparently and remain traceable for you.",
  "KI-Vorschläge bleiben Vorschläge. Du prüfst bewusst, bevor etwas an Fans geht.":
    "AI suggestions remain suggestions. You review them deliberately before anything is sent to contacts.",
  "Sichere Workflows": "Secure workflows",
  "Klare Prozesse, definierte Regeln und bewusste Freigaben.":
    "Clear processes, defined rules and deliberate approvals.",
  "FanMind bereitet passende Vorschläge vor – du prüfst und entscheidest.":
    "FanMind prepares suitable suggestions – you review and decide.",
  "FanMind ist für Creator, Clubs, Agenturen und Brands gedacht, die Fan-Kommunikation professionell verwalten und strukturieren wollen – vom produktiven Start bis zur wachsenden Community.":
    "FanMind is for creators, clubs, agencies and brands that want to manage and structure fan communication professionally – from the first productive start to a growing community.",
  "Nein. FanMind bereitet KI-Vorschläge vor, aber du prüfst Inhalte bewusst und gibst Kommunikation selbst frei. Es gibt keinen ungeprüften automatischen Versand.":
    "No. FanMind prepares AI suggestions, but you review the content deliberately and release messages yourself. There is no unreviewed automatic sending.",
  "Mehrere Profile und Kunden sind vor allem für Growth- und Agency-Workflows vorgesehen. In einer Beratung klären wir gemeinsam, welche Struktur für dich sinnvoll ist.":
    "Multiple profiles and clients are mainly intended for Growth and Agency workflows. In a consultation, we work out together which structure makes sense for you.",
  "Ja. Du kannst kostenlos eine Demo mit Beispieldaten starten. Sie läuft eine Stunde und braucht keine Kreditkarte. Wenn du FanMind für deinen konkreten Use Case einordnen möchtest, kannst du zusätzlich eine Beratung anfragen.":
    "Yes. You can start a free demo with sample data. It runs for one hour and needs no credit card. If you want to assess FanMind for your specific use case, you can also request a consultation.",
  "Anmeldung für bestehende Nutzer": "Log in for existing users",
  "Anmelden": "Log in",
  "FanMind ist für alle Bildschirmgrößen gestaltet: volle Übersicht am Desktop, schnelle Aktionen unterwegs und auf jedem Gerät derselbe Stand.":
    "FanMind is designed for every screen size: full overview on the desktop, quick actions on the go and the same state on every device.",
  "FanMind unterstützt dich mit KI – während du die Kontrolle über Versand, Berechtigungen und Compliance jederzeit bewusst behältst.":
    "FanMind supports you with AI – while you deliberately keep control of sending, permissions and compliance at all times.",
  "FanMind ist ein KI-gestützter Antwort- und Kontaktwissen-Assistent für Creator, Clubs und Agenturen. Dieses Produkt konzentriert sich auf Kontakte, KI-Antwortvorschläge, Kontaktwissen und Follow-ups.":
    "FanMind is an AI-assisted reply and contact knowledge assistant for creators, clubs and agencies. It focuses on contacts, AI reply suggestions, contact knowledge and follow-ups.",
  "Antworten rund um wachsende Communities.": "Answers about growing communities.",
  "Antworten auf die häufigsten Fragen von Creators, Clubs, Agenturen und Brands – klar, ehrlich und auf den Punkt.":
    "Answers to the most common questions from creators, clubs, agencies and brands – clear, honest and to the point.",
  "Schreib uns an fanmind@fanmind.ch.": "Write to us at fanmind@fanmind.ch.",
  "Noch nicht buchbar": "Not yet bookable",
  "Keine erfundenen Live-Kennzahlen": "No invented live metrics",
  "Die intelligente Fan-Management-Plattform": "The intelligent fan management platform",
  "kürzer": "shorter",
  "Ja, als Mitglied bekommst du Early-Bird-Zugang und 10 % Rabatt. Wenn du möchtest, sende ich dir gleich alle Details zum Start.":
    "Yes, as a member you get early-bird access and a 10% discount. If you like, I can send you all the launch details.",
  "Schutz aktiv": "Protection active",
  "Abgeglichen": "Synchronized",
  "Aktivierung in Vorbereitung": "Activation in preparation",
  "Qualitätsstufen – Schnell / Ausgewogen / Premium": "Quality levels – Fast / Balanced / Premium",
};

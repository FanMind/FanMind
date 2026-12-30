import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import ts from "typescript";

const pagePath = "src/app/landing-v2/page.tsx";
const roadmapShowcasePath = "src/app/landing-v2/RoadmapShowcase.tsx";
const rootPagePath = "src/app/page.tsx";
const footerFormPath = "src/components/landing/FooterInquiryForm.tsx";
const wrapperPath = "src/lib/fanmindCopyComplete.ts";
const translationPath = "src/lib/landingEnglishCopy.ts";
const supplementPath = "src/lib/landingEnglishCopySupplement.ts";
const tsconfigPath = "tsconfig.json";

async function read(path) {
  return readFile(path, "utf8");
}

test("English landing uses the complete translation wrapper", async () => {
  const [wrapper, translations, supplement, tsconfig] = await Promise.all([
    read(wrapperPath),
    read(translationPath),
    read(supplementPath),
    read(tsconfigPath),
  ]);

  assert.match(wrapper, /landingEnglishCopySupplement\[text\]/);
  assert.match(wrapper, /landingEnglishCopy\[text\]/);
  assert.match(wrapper, /baseTranslate\(text\)/);
  assert.ok(
    wrapper.indexOf("landingEnglishCopySupplement[text]") <
      wrapper.indexOf("landingEnglishCopy[text]"),
    "The supplement must take precedence over the base landing copy",
  );
  assert.match(
    tsconfig,
    /"@\/lib\/fanmindCopy"\s*:\s*\[\s*"\.\/src\/lib\/fanmindCopyComplete\.ts"/,
  );

  const requiredTranslations = [
    '"Dein KI-gestütztes": "Your AI-powered"',
    '"Fan-CRM für Nachrichten, Erinnerungen": "Fan CRM for messages, reminders"',
    '"ein nächster Schritt.": "a next step."',
    '"Kostenlos testen": "Try for free"',
    '"Hilfe & Support": "Help & support"',
    '"Persönliche Anfrage statt automatischem Newsletter.": "A personal inquiry instead of an automated newsletter."',
  ];

  for (const translation of requiredTranslations) {
    assert.ok(
      translations.includes(translation),
      `Missing translation: ${translation}`,
    );
  }

  assert.match(supplement, /AI_TIER_CONFIG/);
  assert.match(supplement, /combinedAiPriceGerman/);
  assert.match(supplement, /combinedAiPriceEnglish/);
  for (const roadmapTranslation of [
    '"Creator-Entwicklung aktiv · externe Freigaben zurückgestellt": "Creator development active · external approvals deferred"',
    '"Angebote und Verkaufspausen vorhanden · gemeinsamer Preisschutz synthetisch geprüft · Zielabnahme offen": "Offers and sales holds implemented · shared price guard tested synthetically · target acceptance pending"',
    '"Passwort-Reset und Kontaktbearbeitung": "Password reset and contact editing"',
    '"Im App-Kern vorhanden": "Available in the app core"',
    '"Antwort kopieren und nativ teilen": "Copy and natively share replies"',
    '"Nur gewählter Text · Versand manuell": "Selected text only · manual sending"',
    '"Verschlüsselte Offline-Kontaktübersicht": "Encrypted offline contact overview"',
    '"24 h · maximal 50 · nur lesen": "24 h · up to 50 · read-only"',
    '"Push für Follow-up-Erinnerungen": "Push for follow-up reminders"',
    '"Produktions- & Billing-Basis": "Production & billing foundation"',
    '"Technisch abgeschlossen": "Technically complete"',
    '"Kanäle · Verkaufsübergabe · Creator-Ausbau":',
    '"Channels · sales handoff · Creator expansion"',
    'Verkaufsübergabe: "Sales handoff"',
    '"Nach Abnahme der Kanäle in Phase 3 + 7":',
    '"After acceptance of the channels in Phases 3 + 7"',
    '"Später geplant": "Planned for later"',
    '"Read-only KI-Analyse und Dashboard-Erklärungen":',
    '"Read-only AI analysis and dashboard explanations"',
    '"Später · abhängig von kanonischen Analytics-Daten, Tenant/AuthZ, Datenminimierung, Audit, Capacity/Kosten und Providerfreigaben":',
    '"Later · dependent on canonical analytics data, tenant isolation and authorization, data minimization, auditability, capacity and cost controls, and provider approvals"',
  ]) {
    assert.ok(
      supplement.includes(roadmapTranslation),
      `Missing roadmap translation: ${roadmapTranslation}`,
    );
  }
  assert.doesNotMatch(
    supplement,
    /Erledigt \/ Verkaufsstart freigegeben/u,
    "The obsolete sales-launch approval wording must not remain in landing translations",
  );
  assert.doesNotMatch(
    supplement,
    /AI Plus \+€100\/month · AI Ultra \+€200\/month/,
    "AI add-on prices must be derived from the canonical tier configuration",
  );
});

test("every phase 4 roadmap text has its reviewed English version", async () => {
  const [roadmap, supplement] = await Promise.all([
    read("src/config/roadmap.ts"),
    read(supplementPath),
  ]);
  const phase4 = roadmap.slice(
    roadmap.indexOf('number: "04"'),
    roadmap.indexOf('number: "05"'),
  );
  const entries = new Map(
    [...supplement.matchAll(/^\s*(?:"([^"]+)"|([\p{L}]+)):\s*"([^"]*)",\r?$/gmu)].map(
      ([, quoted, bare, english]) => [quoted ?? bare, english],
    ),
  );

  for (const [german, english] of [
    ["Stripe-Grundeinrichtung", "Basic Stripe setup"],
    [
      "Preise und Statusmeldungen eingerichtet · Zahlungsabnahme offen",
      "Prices and status notifications set up · payment acceptance pending",
    ],
    ["Admin-Bereich für Abrechnung", "Admin area for billing"],
    ["Ansichten vorhanden", "Views available"],
    ["Seiten für Profil, Paket und Rechnungen", "Profile, plan and invoice pages"],
    ["Im Konto vorhanden", "Available in the account"],
    ["Seite ist online", "Site is online"],
  ]) {
    assert.ok(phase4.includes(`"${german}"`), `Not used in phase 4: ${german}`);
    assert.equal(entries.get(german), english);
  }

  const items = [...phase4.matchAll(/label: "([^"]+)", state: "[^"]+", status: "([^"]+)"/gu)];
  assert.equal(items.length, 6);
  for (const text of items.flatMap(([, label, status]) => [label, status])) {
    assert.ok(entries.has(text), `Phase 4 text without English version: ${text}`);
    // language-runtime-guard rejects visible text that is identical in both languages.
    assert.notEqual(entries.get(text), text, `Phase 4 text identical in German and English: ${text}`);
  }

  assert.doesNotMatch(
    supplement,
    /Stripe live steps|Billing & admin foundation|Profile\/package\/invoices/u,
  );
});

test("remaining static landing copy is passed through the translator", async () => {
  const [page, roadmapShowcase, footerForm, rootPage] = await Promise.all([
    read(pagePath),
    read(roadmapShowcasePath),
    read(footerFormPath),
    read(rootPagePath),
  ]);

  assert.match(page, /t\("Fan-CRM für Nachrichten, Erinnerungen"\)/);
  assert.match(page, /t\("ein nächster Schritt\."\)/);
  assert.match(
    page,
    /`\$\{localizedChannel\.title\} is planned\. There is no connection yet\.`/,
  );
  assert.doesNotMatch(
    page,
    /`\$\{channel\.title\} is planned\. There is no connection yet\.`/,
  );
  // Prepared channels carry no status word of their own.
  assert.doesNotMatch(page, /Vorbereitet, noch nicht aktiv/u);
  assert.match(
    page,
    /t\("Beispieldaten zeigen den manuellen Workflow: Antwort vorbereiten, Follow-up planen und final selbst senden\."\)/,
  );
  assert.match(page, /<FooterInquiryForm language=\{language\} \/>/);
  assert.doesNotMatch(page, /<FooterInquiryForm \/>/);
  assert.match(
    roadmapShowcase,
    /const contentFitPhase = \["03", "04", "05", "06", "07", "08", "10"\]\.includes\(phase\.sourceNumber\)/u,
  );
  assert.match(
    roadmapShowcase,
    /<StatusPill status=\{phase\.state\} language=\{language\} \/>/u,
  );
  assert.doesNotMatch(
    roadmapShowcase,
    /phase\.availability === "done" \? null : <ComingSoonMark/u,
  );

  assert.match(footerForm, /language === "en"/);
  assert.match(footerForm, /Request consultation/);
  assert.match(
    footerForm,
    /A personal inquiry instead of an automated newsletter/,
  );

  assert.match(rootPage, /export async function generateMetadata/);
  assert.match(rootPage, /FanMind \| AI CRM for creators, clubs and events/);
});

test("landing describes reply suggestions as based on the conversation history", async () => {
  const [page, translations] = await Promise.all([
    read(pagePath),
    read(translationPath),
  ]);

  const draftText =
    "FanMind erstellt passende Entwürfe aus dem Gesprächsverlauf. Du prüfst, kopierst und sendest selbst.";
  const sandraText = "Antwortvorschläge nutzen Sandras Gesprächsverlauf.";
  assert.ok(page.includes(`text: "${draftText}"`));
  assert.ok(page.includes(`t("${sandraText}")`));
  assert.ok(
    translations.includes(
      `"${draftText}": "FanMind creates suitable drafts from the conversation history. You review, copy and send them yourself."`,
    ),
  );
  assert.ok(
    translations.includes(
      `"${sandraText}": "Reply suggestions use Sandra's conversation history."`,
    ),
  );

  for (const oldText of [
    "FanMind erstellt passende Entwürfe aus Kontext und Kontaktwissen.",
    "Jede Antwort nutzt Sandras Kontext und Kontaktwissen.",
    "FanMind creates suitable drafts from context and contact knowledge.",
    "Every reply uses Sandra's context and contact knowledge.",
  ]) {
    assert.ok(!page.includes(oldText), `Obsolete landing copy: ${oldText}`);
    assert.ok(
      !translations.includes(oldText),
      `Obsolete landing translation: ${oldText}`,
    );
  }
});


// Renders the real start page. Child components and styles are stubbed; the
// copy, the config and every link built by the page itself are the real code.
async function renderLandingLinks(language) {
  const require = createRequire(import.meta.url);
  const capacity = await import("../src/lib/capacityRegistrationPolicy.mjs");
  const cache = new Map();
  const load = (file) => {
    if (cache.has(file)) return cache.get(file).exports;
    const compiled = { exports: {} };
    cache.set(file, compiled);
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    const resolve = (name) => {
      if (name.endsWith(".css")) return { __esModule: true, default: {} };
      if (name.endsWith("capacityRegistrationPolicy.mjs")) return capacity;
      if (name.startsWith("react")) return require(name);
      if (name === "next/image") return { __esModule: true, default: () => null };
      if (name.startsWith("@/components/") || /^\.\/[A-Z]/u.test(name)) {
        return new Proxy({ __esModule: true }, { get: (target, key) => target[key] ?? (key === "resolveFanMindFunctionIcon" ? () => "ai" : () => null) });
      }
      const base = name === "@/lib/fanmindCopy" ? "src/lib/fanmindCopyComplete"
        : name.startsWith("@/") ? `src/${name.slice(2)}`
        : join(dirname(file), name);
      const found = [base, `${base}.ts`, `${base}.tsx`].find((path) => existsSync(path) && statSync(path).isFile());
      assert.ok(found, `unresolved import ${name} in ${file}`);
      return found.endsWith(".mjs") ? require(`../${found.replaceAll("\\", "/")}`) : load(found);
    };
    new Function("require", "module", "exports", outputText)(resolve, compiled, compiled.exports);
    return compiled.exports;
  };
  const page = load(pagePath).default;
  const html = require("react-dom/server").renderToStaticMarkup(await page({ searchParams: Promise.resolve({ lang: language }) }));
  return [...html.matchAll(/href="([^"]*)"/gu)].map(([, href]) => href.replaceAll("&amp;", "&"));
}

test("start page links keep the chosen language", async () => {
  const [german, english] = await Promise.all([renderLandingLinks("de"), renderLandingLinks("en")]);
  const registrations = (links) => links.filter((href) => href.startsWith("/register?plan="));
  const { capacityRegistrationPackages } = await import("../src/lib/capacityRegistrationPolicy.mjs");
  const plans = capacityRegistrationPackages().map(({ id }) => id);

  assert.ok(english.includes("/support?lang=en"));
  assert.ok(!english.includes("/support"));
  assert.ok(german.includes("/support"));

  assert.deepEqual([...new Set(registrations(german))], plans.map((plan) => `/register?plan=${plan}`));
  assert.deepEqual([...new Set(registrations(english))], plans.map((plan) => `/register?plan=${plan}&lang=en`));

  const mails = (links) => [...new Set(links.filter((href) => href.startsWith("mailto:") && href.includes("subject=")))];
  assert.deepEqual(mails(german), ["mailto:fanmind@fanmind.ch?subject=Beratung%20anfragen"]);
  assert.deepEqual(mails(english), ["mailto:fanmind@fanmind.ch?subject=Request%20consultation"]);
});

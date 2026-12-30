import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFile(path, "utf8");

async function loadTypeScript(path) {
  const { outputText } = ts.transpileModule(await read(path), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

async function publicPhases(language) {
  assert.ok(existsSync("src/config/publicRoadmap.ts"), "the public roadmap needs its own customer texts");
  const [{ roadmapPhases }, { toPublicRoadmapPhase }] = await Promise.all([
    loadTypeScript("src/config/roadmap.ts"),
    loadTypeScript("src/config/publicRoadmap.ts"),
  ]);
  return roadmapPhases.map((phase) => ({ source: phase, shown: toPublicRoadmapPhase(phase, language) }));
}

test("the six steps are real text, not images of text", async () => {
  const [page, css] = await Promise.all([
    read("src/app/landing-v2/page.tsx"),
    read("src/app/landing-v2/six-steps.module.css").catch(() => ""),
  ]);
  // landing-v2-six-steps-refine.css paints images over these class names and hides their text.
  assert.doesNotMatch(page, /styles\.(?:processTrack|processStep|stepExampleCard|stepCardTitle|stepRows)\b/u);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//gu, ""), /processTrack|processStep|stepExampleCard|url\(/u);
  const sizes = [...css.matchAll(/font-size:\s*(\d+)px/gu)].map(([, size]) => Number(size));
  assert.ok(sizes.length > 0 && Math.min(...sizes) >= 14, "step texts must stay readable");
});

for (const language of ["de", "en"]) {
  test(`the public roadmap shows only customer texts (${language})`, async () => {
    const status = {
      de: { done: "Verfügbar", upcoming: "In Arbeit", later: "Geplant" },
      en: { done: "Available", upcoming: "In progress", later: "Planned" },
    }[language];
    const phases = await publicPhases(language);
    assert.equal(phases.length, 15);
    for (const { source, shown } of phases) {
      assert.equal(shown.status, status[source.availability], `phase ${source.number}`);
      assert.equal("items" in shown, false, "internal items must not reach the browser");
      assert.ok(shown.benefit.length >= 30 && shown.benefit.length <= 160, `phase ${source.number}`);
      assert.doesNotMatch(
        `${shown.title} ${shown.benefit}`,
        /Abnahme|Nachweis|Smoke|Staging|Restore|Governance|Billing|Webhook|Trigger|Tenant|AuthZ|Audit|synthetisch|Repository|Expo|Phase \d|#\d|\d{2}\.\d{2}\.\d{4}|acceptance|evidence/iu,
        `phase ${source.number}`,
      );
    }
  });
}

test("both public roadmaps use the customer texts and offer both languages", async () => {
  const [landing, showcase, page] = await Promise.all([
    read("src/app/landing-v2/page.tsx"),
    read("src/app/landing-v2/RoadmapShowcase.tsx"),
    read("src/app/roadmap/page.tsx"),
  ]);
  assert.match(landing, /toPublicRoadmap\(roadmapPhases, language\)/u);
  assert.match(page, /toPublicRoadmap\(roadmapPhases, language\)/u);
  assert.match(page, /<DocumentLanguage language=\{language\} \/>/u);
  assert.doesNotMatch(showcase + page, /phase\.items/u);
  assert.doesNotMatch(page, /Adminbereich|Phase-8|zentrale Roadmap/u);
});

test("packages are a fixed grid, only unavailable ones are marked Coming Soon", async () => {
  const [page, css] = await Promise.all([
    read("src/app/landing-v2/page.tsx"),
    read("src/app/landing-v2/landing-v2.module.css"),
  ]);
  const pricing = page.slice(page.indexOf('id="preise"'), page.indexOf('id="datenschutz-kontrolle"'));
  assert.doesNotMatch(css, /pricingMarquee/u);
  assert.match(pricing, /\{localizedPricingPlans\.map\(\(plan\) =>/u);
  assert.doesNotMatch(pricing, /\[\.\.\.localizedPricingPlans/u, "no duplicated cards");
  assert.match(page, /capacityLandingPlans\(language\)\.map\(\(plan\) => \(\{\s*\.\.\.plan,[^}]*?state: undefined as PublicStatus \| undefined,/u);
  // The activation note itself must stay visible as text.
  const { capacityLandingPlans } = await import("../src/lib/capacityRegistrationPolicy.mjs");
  for (const plan of capacityLandingPlans("de")) {
    assert.ok(plan.features.includes("Bezahlte Aktivierung in Vorbereitung"));
  }
  assert.match(pricing, /<caption>[\s\S]*<th scope="col">[\s\S]*<th scope="row">\{plan\.name\}<\/th>\s*<td>\{plan\.price\}<\/td>/u);
});

test("login errors are readable and never show the raw service message", async () => {
  assert.ok(existsSync("src/app/login/loginErrorMessage.mjs"));
  const { loginErrorMessage } = await import("../src/app/login/loginErrorMessage.mjs");
  const cases = [
    ["Invalid login credentials", /^Anmeldung nicht möglich/u, /^Login failed/u],
    ["Email not confirmed", /bestätige zuerst deine E-Mail-Adresse/u, /confirm your email address first/u],
    ["Request rate limit reached", /^Zu viele Versuche/u, /^Too many attempts/u],
    ["Failed to fetch", /^Keine Verbindung/u, /^Could not reach/u],
    ["Database error querying schema", /^Die Anmeldung klappt gerade nicht/u, /^Login is not working/u],
  ];
  for (const [raw, german, english] of cases) {
    assert.match(loginErrorMessage(new Error(raw), "de"), german);
    assert.match(loginErrorMessage(new Error(raw), "en"), english);
    assert.ok(!loginErrorMessage(new Error(raw), "de").includes(raw));
  }
  assert.match(loginErrorMessage(new DOMException("signal timed out", "TimeoutError"), "de"), /^Keine Verbindung/u);
  // Messages that would confirm an account stay generic.
  for (const raw of ["User not found", "User is banned", "Email address not authorized"]) {
    assert.equal(loginErrorMessage(new Error(raw), "de"), loginErrorMessage(null, "de"));
  }
  const page = await read("src/app/login/page.tsx");
  assert.doesNotMatch(page, /authError\.message|Supabase-Fehler|Supabase error/u);
  assert.doesNotMatch(page, /styles\.(?:orbit|lockShield)/u, "the placeholder graphic must not return");
});

test("registration lists only the bookable packages, old preview links keep working", async () => {
  const register = await read("src/app/register/RegisterClient.tsx");
  assert.match(register, /const PREVIEW_PACKAGES_VISIBLE: boolean = false;/u);
  assert.match(
    register,
    /\.filter\(\(plan\) => PREVIEW_PACKAGES_VISIBLE \|\| isPreviewPlan\(selectedPlanId\) \|\| !\/plan=\(\?:growth\|agency\)\\b\/u\.test\(plan\.href\)\)/u,
  );
  // Hidden, not deleted: the preview behind ?plan=growth and ?plan=agency stays.
  assert.equal(register.match(/planId: "(?:growth|agency)", referralCode/gu).length, 4);
  assert.match(register, /No productive Growth\/Agency activation, no payment/u);
});

test("the privacy settings button never floats over content and speaks the page language", async () => {
  const [manager, css] = await Promise.all([
    read("src/components/marketing/MarketingConsentManager.tsx"),
    read("src/components/marketing/marketing-consent.module.css"),
  ]);
  for (const [, body] of css.matchAll(/\.preferences(?:Bar|Button)\s*\{([^}]*)\}/gu)) {
    assert.doesNotMatch(body, /position:\s*(?:fixed|absolute|sticky)/u);
  }
  assert.match(manager, /searchParams\.get\("lang"\)/u);
  assert.match(manager, /settings: "Privacy settings"/u);
});

test("channel cards use customer language without phase numbers", async () => {
  const landing = await read("src/app/landing-v2/page.tsx");
  assert.doesNotMatch(landing, /["'`][^"'`\n]*(?:Phase[ -]\d|assigned to Phase|zugeordnet)/u);
  assert.match(landing, /publicChannelStatus\(roadmapPhases, channel\.platform\)/u);
});

test("no public page shows more than the roadmap data: three words, channels never early", async () => {
  const [{ roadmapPhases }, roadmap] = await Promise.all([
    loadTypeScript("src/config/roadmap.ts"),
    loadTypeScript("src/config/publicRoadmap.ts"),
  ]);
  assert.deepEqual(Object.values(roadmap.PUBLIC_STATUS).map(({ de, en }) => [de, en]), [
    ["Verfügbar", "Available"], ["In Arbeit", "In progress"], ["Geplant", "Planned"],
  ]);
  const available = ["manual", "facebook", "instagram", "whatsapp", "tiktok", "x", "youtube", "discord", "onlyfans", "linkedin", "telegram", "webform", "email", "reddit", "snapchat"]
    .filter((platform) => roadmap.publicChannelStatus(roadmapPhases, platform) === "available");
  assert.deepEqual(available, ["manual"]);
  assert.deepEqual(roadmap.toPublicRoadmap(roadmapPhases, "de").map(({ phase }) => phase),
    roadmapPhases.map((_, index) => `Phase ${index + 1}`));
});

test("sample contacts on the start page use reserved, undialable data", async () => {
  const landing = await read("src/app/landing-v2/page.tsx");
  const addresses = [...landing.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu)].map(([address]) => address);
  assert.ok(addresses.includes("sandra@example.com"));
  for (const address of addresses) assert.match(address, /@(?:example\.com|fanmind\.ch)$/u);
  assert.doesNotMatch(landing, /\+\d{2}(?:[ /-]?\d){6,}/u);
});

test("demo start errors are English for English visitors, whatever the server says", async () => {
  const { demoStartErrorMessage } = await import("../src/app/login/loginErrorMessage.mjs");
  const route = await read("src/app/api/demo/start/route.ts");
  const codes = [...new Set([
    ...[...route.matchAll(/code: "([a-z_]+)"/gu)].map(([, code]) => code),
    ...[...route.matchAll(/claim\.decision === "(blocked_[a-z_]+)"/gu)].map(([, code]) => code),
  ])];
  assert.ok(codes.length >= 15 && codes.includes("turnstile_failed") && codes.includes("blocked_ip_day"));
  const german = "Der Demo-Start wurde abgebrochen.";
  for (const code of [...codes, "something_new", undefined]) {
    const text = demoStartErrorMessage({ code, error: german }, "en", "Fallback");
    assert.match(text, /\b(?:demo|protection)\b/u, String(code));
    assert.doesNotMatch(text, /[äöüß]|\b(?:der|die|das|bitte|nicht)\b/iu, String(code));
    assert.equal(demoStartErrorMessage({ code, error: german }, "de", "Fallback"), german);
  }
  assert.match(demoStartErrorMessage({ code: "demo_capacity_reached" }, "en", ""), /places are currently taken/u);
  assert.match(demoStartErrorMessage({ code: "blocked_ip_day" }, "en", ""), /limit has been reached/u);
  for (const language of ["de", "en"]) assert.equal(demoStartErrorMessage(null, language, "Fallback"), "Fallback");
  assert.match(await read("src/app/login/page.tsx"), /setError\(demoStartErrorMessage\(payload, language, demoStartFallbackMessage\)\)/u);
});

test("product pictures on the start page are current captures in both languages", async () => {
  const landing = await read("src/app/landing-v2/page.tsx");
  const showcase = await read("src/components/landing/ProductShowcaseSection.tsx");
  // Old pictures: retired package price, invented AI picture, German-only claims.
  assert.doesNotMatch(landing + showcase, /Landingpage-|08-responsive-devices/u);
  const used = [...(landing + showcase).matchAll(/src=\{`\/landing\/([a-z-]+)-\$\{language\}\.webp`\}[\s\S]*?width=\{(\d+)\}\s*height=\{(\d+)\}/gu)];
  assert.deepEqual([...new Set(used.map(([, name]) => name))].sort(), ["dashboard-desktop", "dashboard-phone", "fans-desktop"]);
  for (const [, name, width, height] of used) {
    for (const language of ["de", "en"]) {
      const file = await readFile(`public/landing/${name}-${language}.webp`);
      assert.equal(file.toString("latin1", 12, 16), "VP8 ", name);
      assert.deepEqual([file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff], [Number(width), Number(height)], name);
      assert.ok(file.length < 200_000, `${name}-${language} must stay small`);
    }
  }
  assert.doesNotMatch(landing.slice(landing.indexOf("visualStyles.aiFlow"), landing.indexOf("privacyControlGrid")), /EU-Speicherung|Audit-Log|Rollen & Rechte/u);
});

test("the start page uses the app icon of each term", async () => {
  const landing = await read("src/app/landing-v2/page.tsx");
  const showcase = await read("src/components/landing/ProductShowcaseSection.tsx");
  const signs = new Map([...landing.matchAll(/icon: "([a-zA-Z]+)",\s+title: "([^"]+)"/gu)].map(([, icon, title]) => [title, icon]));
  for (const [icon, titles] of Object.entries({
    contacts: ["Alle Kontakte", "1. Kontakte", "Stärkere Beziehungen", "Alles an einem Ort"],
    knowledge: ["Zu wenig Gedächtnis", "Kontext & Historie", "2. Kontaktwissen"],
    ai: ["KI-Vorschläge & Abläufe", "3. KI-Antworten", "KI, die versteht", "KI bleibt Assistenz"],
    followups: ["Zu wenig Timing", "Klare nächste Schritte", "4. Follow-ups", "Besseres Timing", "Follow-ups"],
    campaigns: ["5. Kampagnen", "Kampagnen"],
    analytics: ["6. Analytics", "Analytics"],
    segments: ["Segmente"],
    channels: ["Zu viele Kanäle"],
    roadmap: ["Geplant", "Roadmap klar gekennzeichnet"],
    dashboard: ["Alles im Blick"],
    security: ["Volle Kontrolle", "Manueller Workflow", "DSGVO-orientierte Einwilligungen", "Do-not-push-Regeln", "EU-Datenfokus", "Sichere Workflows", "Sicher & DSGVO-orientiert", "Sicherer Zahlungsprozess"],
  })) for (const title of titles) assert.equal(signs.get(title), icon, title);
  const steps = [...landing.matchAll(/cardTitle: "[^"]+",\s+icon: "([a-zA-Z]+)"/gu)].map(([, icon]) => icon);
  assert.deepEqual(steps, ["contacts", "knowledge", "ai", "followups", "campaigns", "analytics"]);

  // The first row still passes through the resolver, so its result is checked in both languages.
  const source = await read("src/components/FanMindFunctionIcon.tsx");
  const from = source.indexOf("function normalized");
  const to = source.indexOf("function IconBase");
  const { outputText } = ts.transpileModule(source.slice(from, to), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  const { resolveFanMindFunctionIcon } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
  const features = landing.slice(landing.indexOf("const features = ["), landing.indexOf("const problemCards"));
  const copy = (await Promise.all(["fanmindCopy", "landingEnglishCopy", "landingEnglishCopySupplement", "landingEnglishCopyFinal"].map((name) => read(`src/lib/${name}.ts`)))).join("\n");
  const expected = ["contacts", "ai", "knowledge", "followups", "roadmap", "security"];
  const entries = [...features.matchAll(/icon: "([^"]+)",\s+title: "([^"]+)"/gu)];
  assert.equal(entries.length, expected.length);
  for (const [index, [, icon, title]] of entries.entries()) {
    assert.equal(resolveFanMindFunctionIcon(icon, title), expected[index], title);
    for (const [, english] of copy.matchAll(new RegExp(`"${title}":\\s*"([^"]+)"`, "gu"))) assert.equal(resolveFanMindFunctionIcon(icon, english), expected[index], english);
  }

  // Own signs for terms that have an app icon, and stars (reserved for top fans), must not return.
  assert.doesNotMatch(landing + showcase, /[♙🧠✦✧☑📣⌁⌬♢🛡🔒◇▥☆★⌘⬟▱🚀]/u);
  assert.doesNotMatch(await read("src/app/landing-v2/landing-v2.module.css"), /content:\s*"[☆★]"/u);
  assert.equal((landing.match(/resolveFanMindFunctionIcon\(/gu) ?? []).length, 1);
});

test("preview plans and the campaign card use the roadmap status words", async () => {
  const [register, landing, copy] = await Promise.all([
    read("src/app/register/RegisterClient.tsx"),
    read("src/app/landing-v2/page.tsx"),
    read("src/lib/fanmindCopy.ts"),
  ]);
  assert.doesNotMatch(register, /Coming Soon|ComingSoonMark/u);
  assert.match(register, /<StatusPill status="planned" language=\{language\} \/>/u);
  assert.match(landing, /"Segmente in Arbeit, Kampagnen geplant"/u);
  assert.match(copy, /"Segmente in Arbeit, Kampagnen geplant": "Segments in progress, campaigns planned"/u);
});

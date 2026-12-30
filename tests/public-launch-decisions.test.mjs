import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

// Owner decisions of 2026-12-29 for the public pages before launch.
const read = (path) => readFile(path, "utf8");
const landingPath = "src/app/landing-v2/page.tsx";
const agbPath = "src/app/agb/page.tsx";
const termsPath = "src/app/zahlungsbedingungen/page.tsx";
const privacyPath = "src/app/datenschutz/page.tsx";
const billingStartPath = "src/app/billing/start/page.tsx";
const registerPath = "src/app/register/RegisterClient.tsx";

test("no setup fee of 990 and no SEPA or bank debit on public pages", async () => {
  for (const path of [landingPath, agbPath, termsPath, privacyPath, billingStartPath, registerPath]) {
    const source = await read(path);
    assert.doesNotMatch(source, /990\s*€|einmalige Einrichtungsgebühr/u, path);
    assert.doesNotMatch(source, /SEPA|Lastschrift|Bankeinzug|Bankzahlart/u, path);
  }
});

test("the three FanMind packages can be cancelled monthly in both legal texts", async () => {
  for (const path of [agbPath, termsPath]) {
    const source = await read(path);
    assert.match(source, /FanMind 99, FanMind 199 und FanMind 312 sind monatlich zum Ende des bezahlten Monats kündbar\./u, path);
    assert.doesNotMatch(source, /Kündigungsbedingungen (?:werden nicht|müssen vor Aktivierung)/u, path);
  }
});

test("Daily is not advertised and stays reachable through the direct link", async () => {
  const [landing, terms, register] = await Promise.all([read(landingPath), read(termsPath), read(registerPath)]);
  assert.doesNotMatch(landing, /Daily|plan=daily/u);
  assert.doesNotMatch(terms, /title: "Daily",\s*badge:/u);
  assert.match(register, /getPlanSelectionCopy\(\s*language,[^)]*?isDailyTestPlanSelected,\s*referralCodeFromUrl,\s*\)/u);
});

test("the referral programme is hidden without deleting it", async () => {
  const [landing, terms, register, referralPage] = await Promise.all([
    read(landingPath), read(termsPath), read(registerPath), read("src/app/referral-bedingungen/page.tsx"),
  ]);
  assert.doesNotMatch(landing, /referral/iu);
  assert.doesNotMatch(terms, /Referral-Rabatt/u);
  assert.match(register, /const REFERRAL_PROGRAM_VISIBLE: boolean = false;/u);
  assert.match(register, /\{REFERRAL_PROGRAM_VISIBLE && <label/u);
  assert.match(referralPage, /Referral/u);
});

test("the landing page does not claim metrics, scores or automatic intake", async () => {
  const landing = await read(landingPath);
  assert.doesNotMatch(landing, /Öffnungsrate|Antwortquote|Fan Score|Sandra M\. 92/u);
  assert.doesNotMatch(landing, /E-Mail-Postfach, WhatsApp Chat|werden zentral gebündelt|landet im zentralen Posteingang/u);
  assert.doesNotMatch(landing, /dein Team|Dein Team/u);
  assert.match(landing, /platform: "webform"[^\n]*Anbindung geplant/u);
  // Channel status comes from the roadmap data, never from the page.
  assert.match(landing, /publicChannelStatus\(roadmapPhases, channel\.platform\)/u);
});

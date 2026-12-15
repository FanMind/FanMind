import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

test("contact import has no route, parser or server action", () => {
  for (const file of ["page.tsx", "CsvImportClient.tsx", "csv.ts"]) {
    assert.equal(existsSync(`src/app/fans/import/${file}`), false);
  }
  const actions = readFileSync("src/app/fans/actions.ts", "utf8");
  assert.doesNotMatch(actions, /importCsvContacts|parseCsvContacts|csv_text/);
  assert.match(actions, /export async function createFan\(/);
});

test("active product screens and plan offers omit contact import", () => {
  for (const file of [
    "src/app/fans/page.tsx",
    "src/app/onboarding/page.tsx",
    "src/components/onboarding/OnboardingMaster.tsx",
    "src/app/reach/page.tsx",
    "src/lib/dashboardFeatures.ts",
    "src/config/plans.ts",
    "src/app/landing-v2/page.tsx",
    "src/components/landing/ProductShowcaseSection.tsx",
    "src/lib/publicSupportPolicy.mjs",
  ]) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /\/fans\/import|csv_import|CSV[- ]Import/i, file);
  }
  const platformLogo = readFileSync("src/components/PlatformLogo.tsx", "utf8");
  assert.doesNotMatch(platformLogo, /\/channel-logos\/csv\.svg/u);
  assert.equal(existsSync("public/channel-logos/csv.svg"), false);
  assert.equal(existsSync("public/channel-logos/manual.svg"), true);
});

import { replyLabels } from "../apps/mobile/src/lib/replyLabels.mjs";
import { createPushReminderStore, EMPTY_PUSH_REMINDER_STATE } from "../apps/mobile/src/lib/pushReminderStore.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import {
  createReplyShareContent,
  ReplySharePolicyError,
} from "../apps/mobile/src/lib/replySharePolicy.mjs";

const root = new URL("../", import.meta.url);
const mobileRoot = new URL("../apps/mobile/", import.meta.url);
const rootPath = fileURLToPath(root);
const mobileRootPath = fileURLToPath(mobileRoot);
const require = createRequire(import.meta.url);
const packageJson = JSON.parse(await readFile(new URL("package.json", mobileRoot), "utf8"));
const appConfig = JSON.parse(await readFile(new URL("app.json", mobileRoot), "utf8"));
const dynamicAppConfig = require(fileURLToPath(new URL("app.config.js", mobileRoot)));
const mobileCi = await readFile(new URL("../.github/workflows/ci-mobile.yml", import.meta.url), "utf8");
const mobileReadme = await readFile(new URL("README.md", mobileRoot), "utf8");
const mobileBetaRelease = await readFile(
  new URL("../docs/mobile/BETA_RELEASE.md", import.meta.url),
  "utf8",
);
const mobileStoreListing = await readFile(
  new URL("../docs/mobile/STORE_LISTING.md", import.meta.url),
  "utf8",
);
const webTsconfig = await readFile(new URL("../tsconfig.json", import.meta.url), "utf8");
const webEslint = await readFile(new URL("../eslint.config.mjs", import.meta.url), "utf8");
const approvedProjectId = "df30aeb2-79d3-42bc-9fc1-e2d3f7e5666f";

async function pngHeader(relativePath) {
  const image = await readFile(new URL(relativePath, mobileRoot));
  assert.deepEqual(
    [...image.subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
    `${relativePath} must be a PNG`,
  );
  assert.equal(image.subarray(12, 16).toString("ascii"), "IHDR");
  return {
    width: image.readUInt32BE(16),
    height: image.readUInt32BE(20),
    bitDepth: image[24],
    colorType: image[25],
  };
}

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const output = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory() && entry.name !== "node_modules") {
      output.push(...await sourceFiles(path));
    }
    else if (/\.(?:ts|tsx|js|json)$/.test(entry.name)) output.push(path);
  }
  return output;
}

const files = await sourceFiles(mobileRootPath);
const runtimeFiles = files.filter((file) => /[\\/](?:app|src)[\\/]/.test(file));
const runtimeSource = await Promise.all(runtimeFiles.map(async (file) => ({
  file: relative(rootPath, file),
  content: await readFile(file, "utf8"),
})));

test("mobile is a separate Expo package and not a Next application", () => {
  assert.equal(packageJson.name, "@fanmind/mobile");
  assert.equal(packageJson.main, "expo-router/entry");
  assert.match(packageJson.dependencies.expo, /^~58\./);
  assert.equal(packageJson.dependencies.next, undefined);
  assert.equal(packageJson.dependencies["react-dom"], packageJson.dependencies.react);
  assert.equal(packageJson.engines.node, ">=22.13.0");
});

test("Android, iOS and deep-link identities are independent and explicit", () => {
  assert.equal(appConfig.expo.scheme, "fanmind");
  assert.equal(appConfig.expo.ios.bundleIdentifier, "ch.fanmind.app");
  assert.equal(appConfig.expo.ios.supportsTablet, false);
  assert.equal(appConfig.expo.android.package, "ch.fanmind.app");
  assert.equal(appConfig.expo.userInterfaceStyle, "dark");
});

test("runtime Expo config always exposes the approved EAS project id", () => {
  const config = dynamicAppConfig({
    config: { extra: { product: "FanMind Mobile" } },
    environment: {},
  });

  assert.equal(config.extra.eas.projectId, approvedProjectId);
  assert.equal(config.owner, undefined);
});

test("protected release binding can still provide the reviewed owner and project id", () => {
  const config = dynamicAppConfig({
    config: { extra: { product: "FanMind Mobile" } },
    environment: {
      FANMIND_MOBILE_EXPECTED_EAS_OWNER: "bernds-tech",
      FANMIND_MOBILE_EXPECTED_EAS_PROJECT_ID: approvedProjectId,
    },
  });

  assert.equal(config.owner, "bernds-tech");
  assert.equal(config.extra.eas.projectId, approvedProjectId);
});

test("mobile uses the square FM-over-wordmark splash and dedicated high-resolution app icons", async () => {
  const splashPlugin = appConfig.expo.plugins.find(
    (plugin) => Array.isArray(plugin) && plugin[0] === "expo-splash-screen",
  );

  assert.ok(splashPlugin);
  assert.ok(Object.hasOwn(packageJson.dependencies, "expo-splash-screen"));
  assert.equal(splashPlugin[1].image, "./assets/branding/fanmind-splash.png");
  assert.equal(splashPlugin[1].dark, undefined);
  assert.equal(splashPlugin[1].resizeMode, "contain");
  assert.equal(splashPlugin[1].imageWidth, 280);
  assert.equal(
    appConfig.expo.icon,
    "./assets/branding/fanmind-app-icon.png",
  );
  assert.equal(
    appConfig.expo.android.adaptiveIcon.foregroundImage,
    "./assets/branding/fanmind-adaptive-icon.png",
  );
  assert.equal(appConfig.expo.android.adaptiveIcon.backgroundColor, "#06142c");

  assert.deepEqual(
    await pngHeader("assets/branding/fanmind-splash.png"),
    { width: 1024, height: 1024, bitDepth: 8, colorType: 6 },
  );
  const splashSource = await readFile(
    new URL("assets/branding/fanmind-splash-source.svg", mobileRoot),
    "utf8",
  );
  assert.match(splashSource, /aria-label="FM"/u);
  assert.match(splashSource, /aria-label="FANMIND"/u);
  assert.deepEqual(
    await pngHeader("assets/branding/fanmind-app-icon.png"),
    { width: 1024, height: 1024, bitDepth: 8, colorType: 2 },
  );
  assert.deepEqual(
    await pngHeader("assets/branding/fanmind-adaptive-icon.png"),
    { width: 1024, height: 1024, bitDepth: 8, colorType: 6 },
  );
  assert.match(mobileBetaRelease, /eigenständige 1024 × 1024 Pixel große Icon-Quelle/u);
  assert.match(mobileStoreListing, /finale FanMind-App-Icon ist vorbereitet/u);
});

test("store metadata remains human-controlled and contains no integration promise", () => {
  assert.match(mobileStoreListing, /Du prüfst jeden Vorschlag selbst/u);
  assert.match(mobileStoreListing, /not an auto-sending bot/u);
  assert.match(mobileStoreListing, /https:\/\/fanmind\.ch\/datenschutz/u);
  assert.match(mobileStoreListing, /https:\/\/fanmind\.ch\/account-deletion/u);
  assert.doesNotMatch(
    mobileStoreListing,
    /aktive (?:Instagram|TikTok|WhatsApp|Facebook|Discord)-Integration/iu,
  );
  assert.match(
    mobileStoreListing,
    /im ersten\s+iOS-Release ausschließlich iPhone/iu,
  );
  assert.doesNotMatch(mobileStoreListing, /Tablet-Screenshots werden nur erstellt/iu);
});

test("mobile runtime never imports Website, Next.js, CSS modules or WebView", () => {
  for (const { file, content } of runtimeSource) {
    assert.doesNotMatch(content, /from\s+["'][^"']*src\/(?:app|components)/, file);
    assert.doesNotMatch(content, /from\s+["']next(?:\/|["'])/, file);
    assert.doesNotMatch(content, /\.module\.css|WebView|react-native-webview/, file);
  }
});

test("mobile runtime contains no server-side secret identifiers", async () => {
  for (const { file, content } of runtimeSource) {
    assert.doesNotMatch(
      content,
      /SUPABASE_SERVICE_ROLE_KEY|OPENAI_API_KEY|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|sk_live_|sk_test_/,
      file,
    );
  }
  const envExample = await readFile(new URL(".env.example", mobileRoot), "utf8");
  assert.match(envExample, /EXPO_PUBLIC_SUPABASE_ANON_KEY/);
  assert.doesNotMatch(envExample, /SERVICE_ROLE|OPENAI_API_KEY|STRIPE_SECRET_KEY/);
});

test("mobile session uses SecureStore and AI uses server Bearer authentication", async () => {
  const secureStorage = await readFile(new URL("src/lib/secureStorage.ts", mobileRoot), "utf8");
  const api = await readFile(new URL("src/lib/api.ts", mobileRoot), "utf8");
  assert.match(secureStorage, /expo-secure-store/);
  assert.match(secureStorage, /WHEN_UNLOCKED_THIS_DEVICE_ONLY/);
  assert.match(secureStorage, /CHUNK_SIZE/);
  assert.match(api, /Authorization: `Bearer \$\{input\.accessToken\}`/);
  assert.match(api, /\/api\/ai\/reply-suggestions/);
  assert.match(api, /\/api\/ai\/fan-analysis/);
  assert.doesNotMatch(api, /OPENAI_API_KEY/);
});

test("no automatic sending is present in the mobile product", () => {
  const allSource = runtimeSource.map(({ content }) => content).join("\n");
  assert.match(allSource, /Keine automatische Sendefunktion/);
  assert.doesNotMatch(allSource, /sendMessage\(|\/send-message|automatisch senden/i);
});

test("native reply sharing exposes only the selected text and remains user-controlled", async () => {
  assert.deepEqual(createReplyShareContent("  Hallo Sandra!  "), {
    message: "Hallo Sandra!",
  });
  assert.throws(
    () => createReplyShareContent("   "),
    (error) =>
      error instanceof ReplySharePolicyError && error.code === "empty_reply",
  );
  assert.throws(
    () => createReplyShareContent({ message: "unsafe" }),
    (error) =>
      error instanceof ReplySharePolicyError && error.code === "invalid_reply",
  );

  const detail = await readFile(
    new URL("app/(app)/contacts/[id].tsx", mobileRoot),
    "utf8",
  );
  const sharePolicy = await readFile(
    new URL("src/lib/replySharePolicy.mjs", mobileRoot),
    "utf8",
  );

  assert.match(detail, /Share\.share\(createReplyShareContent\(text\)/u);
  assert.match(detail, /Du wählst und sendest final selbst/u);
  assert.match(detail, /"Teilen…" : "Teilen"/u);
  assert.doesNotMatch(
    sharePolicy,
    /contact|workspace|handle|memory|note|token|url|title|subject/iu,
  );
});

test("mobile uses completed as canonical follow-up status and still hides legacy done rows", async () => {
  const data = await readFile(new URL("src/lib/data.ts", mobileRoot), "utf8");
  const statusPolicy = await readFile(
    new URL("src/lib/followupStatus.ts", mobileRoot),
    "utf8",
  );

  assert.match(statusPolicy, /CANONICAL_COMPLETED_FOLLOWUP_STATUS = "completed"/u);
  assert.match(statusPolicy, /LEGACY_COMPLETED_FOLLOWUP_STATUS = "done"/u);
  assert.match(
    statusPolicy,
    /OPEN_FOLLOWUP_FILTER[\s\S]*status\.is\.null,status\.not\.in\.\$\{COMPLETED_FOLLOWUP_FILTER\}/u,
  );
  assert.match(data, /\.or\(OPEN_FOLLOWUP_FILTER\)/u);
  assert.match(data, /update\(\{ status: CANONICAL_COMPLETED_FOLLOWUP_STATUS \}\)/u);
  assert.doesNotMatch(data, /\.neq\("status", "done"\)/u);
  assert.doesNotMatch(data, /update\(\{ status: "done" \}\)/u);
});

test("Mobile is an explicit active product stream and TestFlight is Phase 8", async () => {
  const [readme, sourceOfTruth, agents, roadmap] = await Promise.all([
    readFile(new URL("../README.md", import.meta.url), "utf8"),
    readFile(new URL("../docs/SOURCE_OF_TRUTH.md", import.meta.url), "utf8"),
    readFile(new URL("../AGENTS.md", import.meta.url), "utf8"),
    readFile(new URL("../src/config/roadmap.ts", import.meta.url), "utf8"),
  ]);

  assert.match(readme, /## Mobile-App/u);
  assert.match(readme, /Signierte Builds und Store-Verteilung bleiben separat abzunehmen/u);
  assert.match(sourceOfTruth, /## 3\. Eigenständige Mobile-App/u);
  assert.match(sourceOfTruth, /kanonischen Status `completed`/u);
  assert.match(agents, /## Mobile product boundary/u);
  assert.match(agents, /canonical completed follow-up status is `completed`/u);
  assert.match(roadmap, /title: "Mobile-App für Android & iOS"/u);
  assert.match(roadmap, /Signierter interner Android-Build/u);

  const phase6Start = roadmap.indexOf('phase: "Phase 6"');
  const phase7Start = roadmap.indexOf('phase: "Phase 7"');
  const phase8Start = roadmap.indexOf('phase: "Phase 8"');
  const phase9Start = roadmap.indexOf('phase: "Phase 9"');
  assert.ok(phase6Start >= 0 && phase7Start > phase6Start);
  assert.ok(phase8Start > phase7Start && phase9Start > phase8Start);
  assert.doesNotMatch(roadmap.slice(phase6Start, phase7Start), /iOS-TestFlight/u);
  assert.match(roadmap.slice(phase8Start, phase9Start), /iOS-TestFlight/u);
  assert.match(roadmap.slice(phase8Start, phase9Start), /Aus Phase 6 verschoben · Phase 8/u);
});

test("Web and Mobile have separate compiler and CI boundaries", () => {
  assert.match(webTsconfig, /"apps\/mobile"/);
  assert.match(webEslint, /apps\/mobile\/\*\*/);
  assert.match(mobileCi, /FanMind Mobile CI/);
  assert.match(mobileCi, /working-directory: apps\/mobile/);
  assert.match(mobileCi, /Build Android JavaScript bundle/);
  assert.match(mobileCi, /Build iOS JavaScript bundle/);
  assert.match(mobileCi, /Verify Android and iOS native prebuild/);
  assert.match(mobileReadme, /keine umverpackte Website/i);
  assert.match(mobileReadme, /eigene Releases/i);
});

test("the tab bar and every screen leave room for the Android navigation buttons", async () => {
  const layout = await readFile(new URL("../apps/mobile/app/(app)/_layout.tsx", import.meta.url), "utf8");
  const ui = await readFile(new URL("../apps/mobile/src/components/ui.tsx", import.meta.url), "utf8");
  assert.match(layout, /height: TAB_BAR_HEIGHT \+ bottom/u);
  assert.match(layout, /paddingBottom: 10 \+ bottom/u);
  assert.match(ui, /paddingBottom: TAB_BAR_HEIGHT \+ 36 \+ \(tabBar \? bottom : 0\)/u);
  // A translucent bar lets the scrolled text shine through its labels.
  assert.match(layout, /backgroundColor: "rgb\(5, 20, 43\)"/u);
});

test("the reminder card only offers what the server can confirm", async () => {
  const settings = await readFile(new URL("../apps/mobile/app/(app)/settings.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(settings, /Unbekannt/u);
  // The privacy sentence and the button to opt in depend on the same status.
  assert.match(settings, /\{push\.status \? \(\s*<Text[^>]*>\s*Du kannst es schon jetzt dafür vormerken\.[\s\S]{0,160}verschlüsselte Kennung/u);
  assert.match(settings, /\) : push\.status \? \(\s*<PrimaryButton/u);
  assert.match(settings, /\) : push\.unavailable \? \(\s*<SecondaryButton/u);
});

function reminderHarness() {
  const pending = { load: [], enable: [], disable: [] };
  const call = (name) => (accessToken) =>
    new Promise((resolve) => pending[name].push({ accessToken, resolve }));
  let state = EMPTY_PUSH_REMINDER_STATE;
  const store = createPushReminderStore({
    load: call("load"),
    enable: call("enable"),
    disable: call("disable"),
    onChange: (next) => { state = next; },
  });
  return { store, pending, state: () => state };
}
const reminder = (enabled) => ({
  status: { enabled, platform: "android", expiresAt: null, deliveryEnabled: false },
  error: null,
});
const reminderFailure = (error) => ({ status: null, error });

test("a late status reply never overwrites switching reminders on or off", async () => {
  for (const [action, before, after] of [["disable", true, false], ["enable", false, true]]) {
    const { store, pending, state } = reminderHarness();
    const first = store.refresh("user-a", "token");
    pending.load[0].resolve(reminder(before));
    await first;
    const late = store.refresh("user-a", "token");
    const run = store[action]("user-a", "token");
    assert.equal(state().busy, true);
    // Focusing the tab while the action runs must not start a competing check.
    await store.refresh("user-a", "token");
    assert.equal(pending.load.length, 2);
    pending[action][0].resolve(reminder(after));
    await run;
    pending.load[1].resolve(reminder(before));
    await late;
    assert.equal(state().status.enabled, after);
    assert.equal(state().busy, false);
  }
});

test("a reminder check keeps the error and the last confirmed status", async () => {
  const { store, pending, state } = reminderHarness();
  const first = store.refresh("user-a", "token");
  pending.load[0].resolve(reminder(true));
  await first;
  const run = store.disable("user-a", "token");
  pending.disable[0].resolve(reminderFailure("Nicht erreichbar."));
  await run;
  const second = store.refresh("user-a", "token-2");
  pending.load[1].resolve(reminderFailure("Nicht erreichbar."));
  await second;
  assert.equal(state().error, "Nicht erreichbar.");
  assert.equal(state().status.enabled, true);
});

test("a failed first reminder check can be repeated", async () => {
  const { store, pending, state } = reminderHarness();
  const first = store.refresh("user-a", "token");
  pending.load[0].resolve(reminderFailure("Nicht erreichbar."));
  await first;
  assert.equal(state().unavailable, true);
  assert.equal(state().status, null);
  const second = store.refresh("user-a", "token");
  pending.load[1].resolve(reminder(true));
  await second;
  assert.equal(state().unavailable, false);
  assert.equal(state().status.enabled, true);
});

test("switching the account drops the reminder state and late replies", async () => {
  const { store, pending, state } = reminderHarness();
  const first = store.refresh("user-a", "token-a");
  pending.load[0].resolve(reminder(true));
  await first;
  const oldAction = store.disable("user-a", "token-a");
  const next = store.refresh("user-b", "token-b");
  assert.equal(state().status, null);
  assert.equal(state().busy, false);
  pending.disable[0].resolve(reminder(false));
  await oldAction;
  assert.equal(state().status, null);
  pending.load[1].resolve(reminderFailure("Nicht erreichbar."));
  await next;
  assert.equal(state().status, null);
  assert.equal(state().unavailable, true);
});

test("the mobile app does not show developer wording", () => {
  for (const { file, content } of runtimeSource) {
    assert.doesNotMatch(
      content,
      /Service-Role|OpenAI-Key|RLS-|aus SecureStore|Supabase-Sitzung|EAS-Projekt|signierter|Datenbankvertrag|Harte Grenzen|inkonsistente|noch nicht verifiziert|serverseitig|Datenbereinigung|destruktiv|Nativ teilen|Sitzungstokens/u,
      file,
    );
  }
});

test("reply suggestions carry German labels in the mobile app", async () => {
  assert.deepEqual(replyLabels({ label: "Kurz & direkt", tone: "friendly" }), { label: "Kurz & direkt", tone: "freundlich" });
  assert.deepEqual(replyLabels({ label: "Nächster Schritt", tone: " Helpful " }), { label: "Nächster Schritt", tone: "hilfreich" });
  for (const [label, german] of [["Recommended", "Empfohlen"], ["Softer", "Sanfter"], ["Stronger", "Direkter"]]) {
    assert.deepEqual(replyLabels({ label, tone: label.toLowerCase() }), { label: german, tone: null });
  }
  assert.deepEqual(replyLabels({ label: "", tone: "charmant" }), { label: "Vorschlag", tone: "charmant" });
  const contact = await readFile(new URL("../apps/mobile/app/(app)/contacts/[id].tsx", import.meta.url), "utf8");
  assert.doesNotMatch(contact, /<StatusPill>\{option\.tone\}/u);
  const route = await readFile(new URL("../src/app/api/ai/reply-suggestions/route.ts", import.meta.url), "utf8");
  assert.match(route, /label und tone sind Bezeichnungen für den Nutzer und immer kurz auf Deutsch/u);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");
const rgb = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const over = (top, alpha, below) => top.map((value, index) => value * alpha + below[index] * (1 - alpha));
const luminance = (color) =>
  color
    .map((value) => value / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (one, two) => {
  const [low, high] = [luminance(one), luminance(two)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
};
/** The same layer globals.css puts over the page for a brightness from 50 to 120. */
const dimmed = (color, brightness) =>
  over([0, 0, 0], Math.max(0, 80 - brightness) * 0.009333, over([255, 255, 255], Math.max(0, (brightness - 80) / 40) * 0.035, color));

/** Text rule, opacity of the text and the lightest background pixel seen in the browser at each brightness. */
const levels = [50, 80, 100, 120];
const texts = [
  ["dashboard/dashboard.module.css", ".searchBox input::placeholder", 1, "#040817", "#060b20", "#182234", "#2e3a4d"],
  ["inbox/inbox.module.css", ".searchForm input::placeholder", 1, "#050917", "#070c1f", "#182234", "#2e3a4d"],
  ["dashboard/dashboard.module.css", ".referralHeader p:last-child", 1, "#09101e", "#0d162a", "#1e2b3d", "#344558"],
  ["settings/AccountTabs.module.css", ".accountTab small", 1, "#091626", "#0c1f35", "#102338", "#16273c"],
  ["dashboard/dashboard.module.css", ".tone-blue", 0.9, "#081224", "#0b1932", "#0f1d34", "#142139"],
  ["fans/[id]/fan-detail.module.css", ".topFanBadge", 1, "#26201d", "#342d28", "#37322c", "#3c3731"],
  // Backgrounds measured at 50, 80 and 120; the lighter one of 120 also stands in for 100.
  ["fans/fans.module.css", ".topFanBadge", 1, "#25201d", "#332c28", "#3b3732", "#3b3732"],
  ["dashboard/dashboard.module.css", ".kpiInfo", 1, "#060c19", "#091123", "#12192b", "#12192b"],
  ["dashboard/dashboard.module.css", ".kpiLabel", 1, "#09152b", "#0d1e3b", "#152642", "#152642"],
  ["dashboard/dashboard.module.css", ".tone-violet", 0.9, "#081326", "#0b1a34", "#13223c", "#13223c"],
  ["fans/[id]/fan-detail.module.css", ".manualActionForm textarea::placeholder", 1, "#0a1629", "#0e1f39", "#172942", "#172942"],
  ["settings/ai-usage/AiPromptSettings.module.css", ".field textarea::placeholder", 1, "#050c19", "#061123", "#0e1b2d", "#0e1b2d"],
];

for (const [file, selector, opacity, ...backgrounds] of texts) {
  test(`${selector} is readable at every brightness`, async () => {
    const css = await read(`src/app/${file}`);
    const start = css.indexOf(`\n${selector} {`);
    assert.notEqual(start, -1, "the rule exists");
    const rule = css.slice(start).match(/\{([^}]*)\}/u)[1];
    const [, hex] = rule.match(/(?:--kpi-text|\n {2}color): (#[0-9a-f]{6});/u) ?? [];
    assert.ok(hex, "a fixed text color");
    levels.forEach((brightness, index) => {
      const background = rgb(backgrounds[index]);
      const value = contrast(over(dimmed(rgb(hex), brightness), opacity, background), background);
      assert.ok(value >= 4.5, `${selector} at ${brightness}: ${value.toFixed(2)}`);
    });
  });
}

test("the blue KPI line uses its own text color, icon and line keep the accent", async () => {
  const css = await read("src/app/dashboard/dashboard.module.css");
  assert.match(css, /\n\.kpiMeta \{[^}]*color: var\(--kpi-text, var\(--kpi-accent, #4ade80\)\);/u);
  assert.match(css, /\.tone-blue \{\n {2}--kpi-accent: #3b82f6;/u);
});

test("small grey text is readable in the sidebar and in the table heads", async () => {
  const soft = (await read("src/app/globals.css")).match(/--fanmind-shell-soft: (#[0-9a-f]{6});/u)[1];
  for (const [brightness, ...backgrounds] of [[50, "#0b111e", "#0c1020"], [80, "#0f172a", "#10162d"]]) {
    for (const background of backgrounds.map(rgb)) {
      assert.ok(contrast(dimmed(rgb(soft), brightness), background) >= 4.5, `${soft} at ${brightness}`);
    }
  }
  // The greys that were too dark on these pages do not come back as a text color.
  for (const file of ["dashboard/dashboard", "fans/fans", "inbox/inbox", "settings/profile/profile", "settings/ai-usage/ai-usage"]) {
    assert.doesNotMatch(await read(`src/app/${file}.module.css`), /\n\s+color: #(?:94a3b8|64748b)/u, file);
  }
});

test("the channel dialog sets its own text color, its close button its own surface", async () => {
  const css = await read("src/app/channels/channels.module.css");
  const rule = (selector) => css.slice(css.indexOf(`\n${selector} {`)).match(/\{([^}]*)\}/u)[1];
  const color = rule(".modal").match(/\n {2}color: (#[0-9a-f]{6});/u)?.[1];
  assert.ok(color && contrast(rgb(color), rgb("#0f172a")) >= 4.5, "not the color of the body");
  assert.match(rule(".modalActions .secondaryModalButton"), /background: rgba\(15, 23, 42, 0\.72\);/u);
});

test("a long name wraps in the page heading", async () => {
  const css = await read("src/app/dashboard/dashboard.module.css");
  assert.ok([...css.matchAll(/\n\.titleCluster h1 \{([^}]*)\}/gu)].some(([, body]) => /overflow-wrap: anywhere;/u.test(body)));
});

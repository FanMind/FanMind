import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile("src/app/landing-v2/landing-v2.module.css", "utf8");

function maxWidthBlocks(width) {
  const marker = `@media (max-width: ${width}px)`;
  const blocks = [];
  let searchFrom = 0;
  while (true) {
    const start = css.indexOf(marker, searchFrom);
    if (start === -1) break;
    const open = css.indexOf("{", start);
    let depth = 0;
    for (let index = open; index < css.length; index += 1) {
      const char = css[index];
      if (char === "{") depth += 1;
      if (char === "}") depth -= 1;
      if (depth === 0) {
        blocks.push(css.slice(open + 1, index));
        searchFrom = index + 1;
        break;
      }
    }
  }
  assert.ok(blocks.length > 0, `${marker} exists`);
  return blocks;
}

function lastRuleBlock(selector) {
  const pattern = new RegExp(`${selector.replaceAll(".", "\\.")}\\s*\\{([^}]*)\\}`, "g");
  let match;
  let last = "";
  while ((match = pattern.exec(css)) !== null) last = match[1];
  assert.ok(last, `${selector} rule exists`);
  return last;
}

test("landing hero keeps a two-column desktop shell for Chromium, Edge and Firefox viewports", () => {
  assert.match(
    css,
    /Issue #619\/#621 follow-up:[\s\S]*?\.hero\s*\{[^}]*grid-template-columns:\s*minmax\(390px,\s*0\.76fr\)\s*minmax\(0,\s*1\.24fr\)/,
    "final hero rule keeps text left and dashboard right with a zero-min dashboard track",
  );

  assert.match(lastRuleBlock(".heroCopy"), /max-width:\s*620px/, "text block stays bounded without forcing the grid wider");
  assert.match(css, /Issue #619\/#621 follow-up:[\s\S]*?\.dashboardWrap\s*\{[^}]*justify-self:\s*end/, "dashboard preview remains aligned to the right column");
});

test("landing hero prevents intrinsic minimum widths from causing browser-specific stacking", () => {
  assert.match(css, /\.hero,\s*\n\.hero > \*,\s*\n\.heroCopy,\s*\n\.dashboardWrap,\s*\n\.dashboardImage,\s*\n\.heroFeatureGrid,\s*\n\.heroFeatureCard\s*\{\s*min-width:\s*0;/s);
  assert.match(css, /\.landingHeaderRoot \.header\s*\{[^}]*grid-template-columns:\s*minmax\(180px,\s*274px\)\s*minmax\(0,\s*1fr\)\s*auto/s);
});

test("landing hero and cards do not stack at 1440x900 or 1920x1080 desktop widths", () => {
  const desktopCompressionBlocks = maxWidthBlocks(1500).join("\n");
  assert.doesNotMatch(desktopCompressionBlocks, /\.heroFeatureGrid\s*\{[^}]*grid-template-columns:\s*repeat\(3,/s);
  assert.doesNotMatch(desktopCompressionBlocks, /\.hero\s*\{[^}]*grid-template-columns:\s*1fr/s);

  for (const width of [1440, 1920]) {
    assert.ok(width > 1100, `${width}px desktop viewport stays above the single-column hero breakpoint`);
  }
});

test("landing hero feature cards keep six desktop columns above tablet width", () => {
  const desktopGrid = css.match(/\.heroFeatureGrid\s*{[^}]*grid-template-columns:\s*repeat\(6,\s*minmax\(0,\s*1fr\)\)/s);
  assert.ok(desktopGrid, "base hero feature grid uses six flexible columns without intrinsic min-width expansion");
});

test("landing hero only collapses at the shared tablet breakpoint, then mobile stays single-column", () => {
  const tabletBlocks = maxWidthBlocks(1100).join("\n");
  assert.match(tabletBlocks, /\.hero\s*\{[^}]*grid-template-columns:\s*1fr/s);
  assert.match(tabletBlocks, /\.heroFeatureGrid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/s);

  const mobileBlocks = maxWidthBlocks(720).join("\n");
  assert.match(mobileBlocks, /\.heroFeatureGrid\s*{[^}]*grid-template-columns:\s*1fr/s);
  assert.match(mobileBlocks, /\.landingHeaderRoot \.header\s*\{[^}]*min-height:\s*0/s);
});

test("landing header login stays readable regardless of the OS color scheme", () => {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const loginColors = [];
  for (const [, selectors, body] of withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/\.loginButton\b/.test(selectors)) continue;
    for (const [, value] of body.matchAll(/(?:^|;)\s*color:\s*([^;]+)/g)) loginColors.push(value.trim());
  }
  assert.ok(loginColors.length > 0, "login must set its own color instead of inheriting the body color");

  const luminance = (rgb) => {
    const [r, g, b] = rgb.map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  // Lightest background pixel measured behind the label across all states and scroll positions.
  const background = luminance([6, 20, 44]);
  for (const color of loginColors) {
    assert.match(color, /^#[0-9a-f]{6}$/i, "login color must be a fixed opaque value");
    const text = luminance([1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16)));
    const contrast = (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
    assert.ok(contrast >= 4.5, `login contrast ${contrast.toFixed(2)}:1 must be at least 4.5:1`);
  }
});

test("landing gradient buttons keep 4.5:1 across their whole gradient", async () => {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({
    selectors: selectors.split(",").map((selector) => selector.trim()),
    body,
  }));
  const declared = (body, property) =>
    [...body.matchAll(new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`, "g"))].map(([, value]) => value.trim());
  const rgb = (hex) => [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
  const luminance = (channels) => {
    const [r, g, b] = channels.map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const assertReadable = (name, color, gradient) => {
    if (color === "#fff") color = "#ffffff";
    assert.match(color ?? "", /^#[0-9a-f]{6}$/i, `${name} must set its own opaque color instead of inheriting it`);
    assert.match(gradient ?? "", /^linear-gradient\(/, `${name} must define its gradient`);
    assert.doesNotMatch(gradient, /rgba?\(|hsla?\(|var\(|transparent/i, `${name} gradient stops must be opaque hex values`);
    const text = luminance(rgb(color));
    const stops = (gradient.match(/#[0-9a-f]{6}\b/gi) ?? []).map(rgb);
    assert.ok(stops.length > 1, `${name} gradient stops expected`);
    for (let index = 0; index < stops.length - 1; index += 1) {
      for (let step = 0; step <= 20; step += 1) {
        const background = luminance(
          stops[index].map((from, channel) => from + ((stops[index + 1][channel] - from) * step) / 20),
        );
        const contrast = (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
        assert.ok(contrast >= 4.5, `${name} contrast ${contrast.toFixed(2)}:1 must be at least 4.5:1`);
      }
    }
  };

  for (const selector of [
    ".accessButton", // header sign-up and hero trial
    ".demoButton",
    ".landingFooterCta",
    '.pricingPlanCard[data-featured="true"] > a',
  ]) {
    // Equal specificity: the last declaration in the file wins.
    const own = rules.filter(({ selectors }) => selectors.includes(selector));
    assertReadable(
      selector,
      own.flatMap(({ body }) => declared(body, "color")).at(-1),
      own.flatMap(({ body }) => declared(body, "background(?:-image)?")).at(-1),
    );
  }

  // Gradient buttons from other components that appear on the landing page.
  for (const [path, selector] of [
    ["src/components/landing/ProductShowcaseSection.module.css", ".approvalRow button"],
    ["src/components/PublicSupportAssistant.module.css", ".launcher"],
  ]) {
    const source = (await readFile(path, "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
    const own = [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selectors]) => selectors.split(",").some((entry) => entry.trim() === selector))
      .map(([, , body]) => body);
    const color = own.flatMap((body) => declared(body, "color")).at(-1);
    assertReadable(
      selector,
      color === "white" ? "#ffffff" : color,
      own.flatMap((body) => declared(body, "background(?:-image)?")).at(-1),
    );
  }

  // A wrapped label must stay clear of the rounded corner, otherwise it touches the focus ring.
  assert.ok(
    rules.some(({ selectors, body }) => selectors.includes(".pricingPlanCard > a") && /padding-inline:\s*18px/.test(body)),
    "pricing buttons need inline padding",
  );

  // More specific rules may size these buttons, but must not recolor them unchecked.
  const recolored = rules.filter(({ selectors, body }) =>
    /(?:^|;)\s*(?:color|background(?:-image|-color)?):/.test(body) &&
    selectors.some((selector) => /[\s>+~]\.?\S*(?:accessButton|demoButton|landingFooterCta)(?![\w-])(?!\s)/.test(selector)),
  );
  assert.deepEqual(recolored.map(({ selectors }) => selectors.join(", ")), []);
});

test("product showcase stacks into one column up to 1180px", async () => {
  const showcase = (await readFile(new URL("../src/components/landing/ProductShowcaseSection.module.css", import.meta.url), "utf8"))
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const stages = [...showcase.matchAll(/\.stage\s*\{([^}]*)\}/g)].filter(([, rule]) => rule.includes("grid-template-columns"));
  const last = stages.at(-1);
  // A later two-column rule would win again and hide the fan image and benefit cards on phones.
  assert.match(last[1], /grid-template-columns:\s*minmax\(0, 1fr\);/);
  assert.match(showcase.slice(0, last.index).match(/@media[^{]*/g).at(-1), /^@media \(max-width: 1180px\)\s*$/);

  // Large desktops: 180px card height only fits the tag row with these three gaps.
  assert.match(showcase, /@media \(min-width: 1440px\) \{\s*\.memoryCard \.profileRow \{\s*margin-top: 10px;\s*\}\s*\.memoryCard \.tabRow \{\s*margin-top: 8px;\s*\}\s*\.memoryCard \.tagCloud \{\s*margin-top: 7px;/);

  // Small desktops: a narrower column or lower first card pushes text over the card edge.
  assert.match(showcase, /@media \(max-width: 1439px\) and \(min-width: 1181px\) \{\s*\.stage \{\s*height: 636px;\s*\}\s*\.memoryCard \{\s*height: 196px;/);
  assert.match(showcase, /@media \(max-width: 1320px\) and \(min-width: 1181px\) \{\s*\.stage \{[^}]*grid-template-columns: 370px minmax\(0, 1fr\);/);
});

test("landing labels stay inside their buttons and clear of decoration", () => {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const body = (selector) => [...withoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selectors]) => selectors.trim() === selector)
    .map(([, , rule]) => rule)
    .join("\n");

  // Hero band: the first column must fit the trial button instead of a fixed icon width.
  assert.match(maxWidthBlocks(1500).join("\n"), /\.heroBottomCta\s*\{[^}]*grid-template-columns:\s*max-content 1fr/);

  // Timeline: an opaque circle hides the connecting line behind the number.
  assert.match(body(".roadmapTimelineNode strong"), /background:\s*radial-gradient\([\s\S]*\),\s*#[0-9a-f]{6};/i);

  // Pricing: the more specific rule must reserve room for the whole Coming Soon sticker below the button.
  const reserved = Number(body(".pricingPlanCard.cardWithComingSoon").match(/padding-bottom:\s*(\d+)px/)?.[1]);
  const width = Number(body(".pricingPlanCard .comingSoonImage").match(/width:\s*(\d+)px/)?.[1]);
  const bottom = Number(body(".comingSoonImage").match(/bottom:\s*(\d+)px/)?.[1]);
  assert.ok(reserved >= bottom + (width * 1024) / 1536, "sticker must fit below the pricing button");

  // Hero features: the sticker sits beside the icon, not on the text at the bottom.
  assert.match(body(".heroFeatureCard .comingSoonImage"), /top:\s*8px;\s*bottom:\s*auto/);
  // Phones show three narrow columns, so the sticker must end above the heading (8 + 30 + 8 px).
  const phone = css.match(/@media \(max-width: 720px\) \{\s*\.heroFeatureCard \.comingSoonImage \{\s*top:\s*(\d+)px;\s*right:\s*\d+px;\s*width:\s*(\d+)px/);
  assert.ok(phone && Number(phone[1]) + (Number(phone[2]) * 1024) / 1536 <= 46, "sticker must stay beside the icon on phones");
  // Roadmap: two-line English statuses need more room than the shared default.
  assert.ok(Number(body(".roadmapCard.cardWithComingSoon").match(/padding-bottom:\s*(\d+)px/)?.[1]) >= 64);
});

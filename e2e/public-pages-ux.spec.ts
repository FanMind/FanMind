import { expect, test } from "@playwright/test";

const WIDTHS = [320, 390, 768, 1440];

test.beforeEach(async ({ context }) => {
  await context.addCookies([
    { name: "fanmind_marketing_consent", value: "denied", url: "http://127.0.0.1:3100", sameSite: "Lax" },
  ]);
});

for (const [language, query, trial, help] of [
  ["de", "", "Kostenlos testen", "Hilfe & Support"],
  ["en", "?lang=en", "Try for free", "Help & Support"],
]) {
  test(`start page keeps trial, steps and prices readable at every width (${language})`, async ({ page }) => {
    test.setTimeout(90_000);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`/${query}`);

      const button = page.locator("#top").getByRole("link", { name: trial }).first();
      await expect(button, `${width}px`).toBeInViewport({ ratio: 1 });
      const badge = await page.locator('#top a[href="#produkt-showcase"]').first().boundingBox();
      expect(badge!.y, `${width}px: no empty band below the header`).toBeLessThan(170);

      if (width <= 430) {
        const header = await page.locator('[data-landing-header="root"] > header').boundingBox();
        const launcher = await page.getByRole("button", { name: help, exact: true }).boundingBox();
        expect(launcher!.y + launcher!.height, `${width}px: help stays inside the header`).toBeLessThanOrEqual(
          header!.y + header!.height,
        );
        for (const link of await page.locator('[data-landing-header="root"] a:visible').all()) {
          const box = (await link.boundingBox())!;
          const overlaps =
            box.x < launcher!.x + launcher!.width && launcher!.x < box.x + box.width &&
            box.y < launcher!.y + launcher!.height && launcher!.y < box.y + box.height;
          expect(overlaps, `${width}px: ${await link.textContent()}`).toBe(false);
        }
      }

      const steps = page.locator("#six-steps ol > li");
      await expect(steps).toHaveCount(6);
      for (const step of await steps.all()) {
        const state = await step.evaluate((element) => ({
          cut: element.scrollWidth > element.clientWidth + 1,
          image: [element, ...element.querySelectorAll("*")].some((node) =>
            getComputedStyle(node).backgroundImage.includes("url("),
          ),
          smallest: Math.min(
            ...[...element.querySelectorAll("ul li, p, h3")].map((node) => parseFloat(getComputedStyle(node).fontSize)),
          ),
        }));
        expect(state.cut, `${width}px`).toBe(false);
        expect(state.image, `${width}px`).toBe(false);
        expect(state.smallest, `${width}px`).toBeGreaterThanOrEqual(14);
        await expect(step.locator("ul li").first()).toBeVisible();
      }

      const cards = page.locator("#preise article:has(ul)");
      await expect(cards).toHaveCount(6);
      const boxes = await Promise.all((await cards.all()).map((card) => card.boundingBox()));
      expect(Math.max(...boxes.map((box) => box!.width)) - Math.min(...boxes.map((box) => box!.width))).toBeLessThan(2);
      for (let index = 0; index < 3; index += 1) {
        await expect(cards.nth(index).getByAltText("Coming Soon")).toHaveCount(0);
      }
      await expect(page.locator("#preise").getByRole("columnheader")).toHaveCount(2);
      await expect(page.locator("#preise").getByRole("rowheader")).toHaveCount(4);

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
        `${width}px`,
      ).toBeLessThanOrEqual(1);
    }
  });
}

for (const [language, query, settings] of [
  ["de", "", "Datenschutz-Einstellungen"],
  ["en", "?lang=en", "Privacy settings"],
]) {
  test(`privacy settings sit below the content and stay usable (${language})`, async ({ page }) => {
    test.setTimeout(120_000);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ["/", "/login", "/register", "/roadmap", "/forgot-password", "/datenschutz"]) {
        const where = `${path} ${width}px`;
        await page.goto(`${path}${query}`);
        const button = page.getByRole("button", { name: settings, exact: true });
        await expect(button, where).toHaveCount(1);
        await button.scrollIntoViewIfNeeded();
        const state = await button.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const main = document.querySelector("main")!.getBoundingClientRect();
          const hits = [[box.left + 8, box.top + box.height / 2], [box.right - 8, box.top + box.height / 2]].map(
            ([x, y]) => element.contains(document.elementFromPoint(x, y)),
          );
          return { below: box.top >= main.bottom - 1, hits, height: box.height,
            overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
        expect(state.below, `${where}: not on top of content`).toBe(true);
        expect(state.hits, `${where}: not covered itself`).toEqual([true, true]);
        expect(state.height, where).toBeGreaterThanOrEqual(44);
        expect(state.overflow, where).toBeLessThanOrEqual(1);
      }
    }
    await page.getByRole("button", { name: settings, exact: true }).click();
    await expect(page.getByRole("region", { name: settings })).toBeInViewport();
  });

  test(`registration offers three packages, preview links still open their preview (${language})`, async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      for (const plan of ["", "plan=capacity_312"]) {
        await page.goto(`/register?${plan}&lang=${language}`);
        await expect(page.getByRole("radio")).toHaveCount(3);
        await expect(page.getByRole("heading", { name: /^(Growth|Agency)$/u })).toHaveCount(0);
        await expect(page.getByAltText("Coming Soon")).toHaveCount(0);
      }
    }
    for (const plan of ["growth", "agency"]) {
      const response = await page.goto(`/register?plan=${plan}&lang=${language}`);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: new RegExp(`^${plan}$`, "iu") })).toBeVisible();
      await expect(page.locator("form")).toHaveCount(0);
      await expect(page.getByText(language === "en" ? /^◇ Planned$/u : /^◇ Geplant$/u)).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/Coming Soon/iu);
      await expect(page.getByAltText("Coming Soon")).toHaveCount(0);
    }
  });

  test(`channel cards show no phase numbers (${language})`, async ({ page }) => {
    await page.goto(`/${query}`);
    const channels = page.locator("#integrationen");
    await expect(channels).toContainText(
      language === "en" ? "YouTube is planned." : "YouTube ist geplant.",
    );
    await expect(channels).not.toContainText(/Phase[ -]?\d/u);
  });

  test(`demo start errors use the page language (${language})`, async ({ page }) => {
    const german = "Demo-User konnte nicht erstellt werden.";
    let code = "";
    await page.route("**/api/demo/start", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: german, code }) }),
    );
    await page.goto(`/login${query}`);
    for (const [next, english] of [
      ["demo_capacity_reached", /^All public demo places are currently taken/u],
      ["auth_user_create_failed", /^The demo could not be started right now/u],
    ] as const) {
      code = next;
      await page.getByRole("button", { name: language === "en" ? "Try for free" : "Kostenlos testen", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: language === "en" ? "Start demo" : "Demo starten", exact: true }).click();
      await expect(page.locator("form [role=alert]")).toHaveText(language === "en" ? english : german);
      await page.keyboard.press("Escape");
    }
  });
}

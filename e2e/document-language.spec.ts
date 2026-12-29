import { expect, test, type Page } from "@playwright/test";

const documentLanguage = (page: Page) => page.evaluate(() => document.documentElement.lang);

const SWITCHING_PAGES = [
  "/",
  "/landing-v2",
  "/login",
  "/forgot-password",
  "/reset-password",
  "/register",
  "/register/confirm",
];

function collectHydrationErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (/hydrat|react\.dev\/errors/iu.test(message.text())) errors.push(message.text());
  });
  return errors;
}

async function setLocaleCookie(page: Page, baseURL: string | undefined, value: string) {
  await page.context().addCookies([
    { name: "fanmind_locale", value, url: baseURL, sameSite: "Lax" },
  ]);
}

for (const cookie of ["de", "en"]) {
  test(`pages report the language they are written in with a ${cookie} cookie`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    const errors = collectHydrationErrors(page);
    await setLocaleCookie(page, baseURL, cookie);
    for (const path of SWITCHING_PAGES) {
      await page.goto(path, { waitUntil: "networkidle" });
      expect(await documentLanguage(page), path).toBe("de");
      await page.goto(`${path}?lang=en`, { waitUntil: "networkidle" });
      expect(await documentLanguage(page), `${path} in English`).toBe("en");
    }
    for (const path of ["/datenschutz", "/roadmap"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      expect(await documentLanguage(page), path).toBe("de");
    }
    expect(errors).toEqual([]);
  });
}

test("the language is right before React runs", async ({ page, baseURL }) => {
  await page.route("**/_next/static/**/*.js*", (route) => route.abort());
  for (const cookie of ["de", "en"]) {
    await setLocaleCookie(page, baseURL, cookie);
    for (const path of ["/", "/login", "/register"]) {
      await page.goto(path);
      expect(await documentLanguage(page), path).toBe("de");
      await page.goto(`${path}?lang=en`);
      expect(await documentLanguage(page), `${path} in English`).toBe("en");
    }
  }
});

test("switching on the landing page and going back keeps the language right", async ({ page }) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const switchTo = (label: "DE" | "EN") =>
    page.locator("header").getByRole("link", { name: label, exact: true }).click();

  await switchTo("EN");
  await expect(page).toHaveURL(/\?lang=en/u);
  await expect.poll(() => documentLanguage(page)).toBe("en");
  await switchTo("DE");
  await expect(page).not.toHaveURL(/\?lang=en/u);
  await expect.poll(() => documentLanguage(page)).toBe("de");
  await page.goBack();
  await expect.poll(() => documentLanguage(page)).toBe("en");
  await page.goBack();
  await expect.poll(() => documentLanguage(page)).toBe("de");
});

import { expect, test, type Page } from "@playwright/test";

const APP_ORIGIN = "http://localhost:3100";
const FIXTURE_ORIGIN = "http://127.0.0.1:54321";
const FIXTURE_CONTROL_HEADERS = {
  Authorization: "Bearer fanmind-local-core-flow-service-role-key",
};
const CONTACT_PATH = "/fans/30000000-0000-4000-8000-000000000001";

const LABELS = {
  de: ["Notizen", "Kontaktwissen", "Follow-ups"],
  en: ["Notes", "Contact knowledge", "Follow-ups"],
} as const;

const tab = (page: Page, locale: "de" | "en", index: number) =>
  page.getByRole("tab", { name: LABELS[locale][index], exact: true });

for (const locale of ["de", "en"] as const) {
  test(`drafts survive a tab change and are saved once (${locale})`, async ({
    context,
    page,
    request,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const reset = await request.post(`${FIXTURE_ORIGIN}/__reset`, {
      headers: FIXTURE_CONTROL_HEADERS,
    });
    expect(reset.ok()).toBe(true);
    const setCookie = (name: string, value: string) =>
      context.addCookies([{ name, value, url: APP_ORIGIN, sameSite: "Lax" }]);
    await setCookie("fanmind_marketing_consent", "denied");
    await page.goto("/login");
    await page
      .getByRole("textbox", { name: /E-?Mail/iu })
      .first()
      .fill("gerhard-core-flow@synthetic.invalid");
    await page.locator('input[name="password"]').fill("FanMind-Local-Core-Flow-2026!");
    await Promise.all([
      page.waitForURL(/\/dashboard/u),
      page.locator('form:has(input[name="password"]) button[type="submit"]').click(),
    ]);

    // Signing in stores the language of the login page.
    await setCookie("fanmind_locale", locale);

    // The address opens its tab without a hydration error.
    await page.goto(`${CONTACT_PATH}#followups`, { waitUntil: "networkidle" });
    await expect(tab(page, locale, 2)).toHaveAttribute("aria-selected", "true");
    expect(errors).toEqual([]);

    const panel = page.getByRole("tabpanel");
    await panel.locator("summary").first().click();
    await panel.locator('input[name="reason"]').fill("Entwurf Follow-up");
    await panel.locator('input[name="due_date"]').fill("2027-02-03");
    await panel.locator('select[name="priority"]').selectOption("high");

    await tab(page, locale, 0).click();
    await panel.locator('textarea[name="internal_notes"]').fill("Entwurf Notiz");

    await tab(page, locale, 1).click();
    await panel.locator("summary").first().click();
    await panel.locator('textarea[name="content"]').fill("Entwurf Wissen");
    await panel.locator('select[name="type"]').selectOption("promise");

    await tab(page, locale, 0).click();
    await expect(panel).toHaveCount(1);
    await expect(panel.locator('textarea[name="internal_notes"]')).toHaveValue("Entwurf Notiz");

    await tab(page, locale, 2).click();
    await expect(panel.locator('input[name="reason"]')).toBeVisible();
    await expect(panel.locator('input[name="reason"]')).toHaveValue("Entwurf Follow-up");
    await expect(panel.locator('input[name="due_date"]')).toHaveValue("2027-02-03");
    await expect(panel.locator('select[name="priority"]')).toHaveValue("high");

    await tab(page, locale, 1).click();
    await expect(panel.locator('textarea[name="content"]')).toBeVisible();
    await expect(panel.locator('textarea[name="content"]')).toHaveValue("Entwurf Wissen");
    await expect(panel.locator('select[name="type"]')).toHaveValue("promise");

    // Leaving the tab while saving still creates exactly one entry.
    await panel.locator('button[type="submit"]').first().dblclick();
    await tab(page, locale, 2).click();
    await tab(page, locale, 1).click();
    await expect(panel.locator("article article")).toHaveCount(1);
    await expect(panel.locator('textarea[name="content"]').first()).toHaveValue("");

    const state = await request.get(`${FIXTURE_ORIGIN}/__state`, {
      headers: FIXTURE_CONTROL_HEADERS,
    });
    expect((await state.json()).counts).toMatchObject({ memories: 1, followups: 0 });

    await tab(page, locale, 2).click();
    await expect(panel.locator('input[name="reason"]')).toHaveValue("Entwurf Follow-up");
    expect(errors).toEqual([]);
  });
}

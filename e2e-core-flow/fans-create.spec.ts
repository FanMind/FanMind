import { expect, test, type Page } from "@playwright/test";

const APP_ORIGIN = "http://localhost:3100";
const FIXTURE_ORIGIN = "http://127.0.0.1:54321";
const FIXTURE_CONTROL_HEADERS = {
  Authorization: "Bearer fanmind-local-core-flow-service-role-key",
};
const LIST_URL = `${APP_ORIGIN}/fans?notice=fan_created#fans-list`;

const modal = (page: Page) => page.locator("#new-fan-modal");
const nameField = (page: Page) => modal(page).locator('input[name="display_name"]');

async function signIn(page: Page) {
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
}

for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test(`a user without fans opens the form and adds three in a row (${viewport.name})`, async ({
    context,
    page,
    request,
  }) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const reset = await request.post(`${FIXTURE_ORIGIN}/__reset?scenario=no-fans`, {
      headers: FIXTURE_CONTROL_HEADERS,
    });
    expect(reset.ok()).toBe(true);
    await context.addCookies([
      { name: "fanmind_marketing_consent", value: "denied", url: APP_ORIGIN, sameSite: "Lax" },
    ]);
    await signIn(page);

    // Onboarding leads to the open form.
    await page.goto("/onboarding");
    await page.locator('a[href="/fans#new-fan-modal"]').first().click();
    await expect(nameField(page)).toBeVisible();

    // So does the button of the empty list.
    await page.goto("/fans");
    await expect(nameField(page)).toBeHidden();
    await page.getByRole("link", { name: "Ersten Fan anlegen" }).click();
    await expect(nameField(page)).toBeVisible();

    const names = ["Anna Synthetic", "Berta Synthetic", "Clara Synthetic"];
    for (const [index, name] of names.entries()) {
      // From the second fan on the page is not reloaded.
      if (index > 0) {
        await page.locator('a[href="#new-fan-modal"]:visible').first().click();
        await expect(nameField(page)).toBeVisible();
        await expect(nameField(page)).toHaveValue("");
      } else {
        await modal(page).locator('input[name="source_platforms"][value="instagram"]').check();
        await modal(page).locator('input[name="source_platforms"][value="facebook"]').check();
      }
      await nameField(page).fill(name);
      await modal(page).locator('button[type="submit"]').click();

      await expect(page).toHaveURL(LIST_URL);
      const list = page.locator("#fans-list");
      for (const saved of names.slice(0, index + 1)) {
        await expect(list.getByText(saved, { exact: true }).first()).toBeVisible();
      }
      await expect(list.getByText("Fan wurde angelegt.")).toBeVisible();
      await expect(nameField(page)).toBeHidden();
      await expect(nameField(page)).toHaveValue("");
    }

    const state = await request.get(`${FIXTURE_ORIGIN}/__state`, {
      headers: FIXTURE_CONTROL_HEADERS,
    });
    // The first fan has three channel entries, the others one each.
    expect((await state.json()).counts).toMatchObject({ contacts: 5 });
    expect(errors).toEqual([]);
  });
}

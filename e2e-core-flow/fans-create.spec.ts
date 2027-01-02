import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// CI also runs this file on a build with NEXT_DEPLOYMENT_ID and a server without it,
// as in a release. Only then an unchanged address with a hash keeps the old page.
const APP_ORIGIN = "http://localhost:3100";
const FIXTURE_ORIGIN = "http://127.0.0.1:54321";
const FIXTURE_CONTROL_HEADERS = {
  Authorization: "Bearer fanmind-local-core-flow-service-role-key",
};
const listUrl = (notice: string) =>
  new RegExp(`^${APP_ORIGIN}/fans\\?notice=${notice}&r=[0-9a-f]{8}#fans-list$`, "u");
const RELEASE_BUILD = Boolean(
  JSON.parse(readFileSync(".next/required-server-files.json", "utf8")).config.deploymentId,
);
const NAMES = ["Anna Synthetic", "Berta Synthetic", "Clara Synthetic"];

const modal = (page: Page) => page.locator("#new-fan-modal");
const nameField = (page: Page) => modal(page).locator('input[name="display_name"]');
const fanList = (page: Page) => page.locator("#fans-list");
// The figure on the "Gesamtfans" card.
const totalFans = (page: Page) =>
  page.getByText("Gesamtfans", { exact: true }).locator("xpath=following-sibling::p[1]");

async function reset(request: APIRequestContext, scenario: string) {
  const response = await request.post(`${FIXTURE_ORIGIN}/__reset?scenario=${scenario}`, {
    headers: FIXTURE_CONTROL_HEADERS,
  });
  expect(response.ok()).toBe(true);
}

async function signIn(context: BrowserContext, page: Page) {
  await context.addCookies([
    { name: "fanmind_marketing_consent", value: "denied", url: APP_ORIGIN, sameSite: "Lax" },
  ]);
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

async function addFan(page: Page, name: string) {
  await page.locator('a[href="#new-fan-modal"]:visible').first().click();
  await expect(nameField(page)).toBeVisible();
  await expect(nameField(page)).toHaveValue("");
  await nameField(page).fill(name);
  await modal(page).locator('button[type="submit"]').click();
}

async function openEdit(page: Page, name: string) {
  await page.getByRole("link", { name: `Fan bearbeiten: ${name}`, exact: true }).click();
  await expect(page.getByRole("dialog", { name })).toBeVisible();
}

async function archiveFan(page: Page, name: string) {
  await openEdit(page, name);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Fan archivieren" }).click();
}

for (const viewport of [
  { name: "desktop", width: 1280, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test(`fans are added and archived in a row without reloading by hand (${viewport.name})`, async ({
    context,
    page,
    request,
  }) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await reset(request, "no-fans");
    await signIn(context, page);

    // The dashboard shows the first step and its button opens the form.
    await expect(page.getByRole("heading", { name: "So funktioniert FanMind" })).toBeVisible();
    await expect(page.getByText("0 von 3 erledigt")).toBeVisible();
    await page.getByRole("link", { name: "Neuen Fan anlegen" }).click();
    await expect(nameField(page)).toBeVisible();

    // Onboarding leads to the open form.
    await page.goto("/onboarding");
    await page.locator('a[href="/fans#new-fan-modal"]').first().click();
    await expect(nameField(page)).toBeVisible();

    // So does the button of the empty list.
    await page.goto("/fans");
    await expect(nameField(page)).toBeHidden();
    await page.getByRole("link", { name: "Ersten Fan anlegen" }).click();
    await expect(nameField(page)).toBeVisible();
    await modal(page).locator('a[href="#fans-list"]').first().click();

    for (const [index, name] of NAMES.entries()) {
      await addFan(page, name);
      await expect(page).toHaveURL(listUrl("fan_created"));
      for (const saved of NAMES.slice(0, index + 1)) {
        await expect(fanList(page).getByText(saved, { exact: true }).first()).toBeVisible();
      }
      await expect(fanList(page).getByText("Fan wurde angelegt.")).toBeVisible();
      await expect(totalFans(page)).toHaveText(String(index + 1));
      await expect(nameField(page)).toBeHidden();
      await expect(nameField(page)).toHaveValue("");
    }

    // The second archiving starts on the address the first one ended on.
    for (const [index, name] of NAMES.slice(0, 2).entries()) {
      await archiveFan(page, name);
      await expect(page).toHaveURL(listUrl("contact_archived"));
      await expect(fanList(page).getByText(name, { exact: true })).toHaveCount(0);
      await expect(totalFans(page)).toHaveText(String(NAMES.length - index - 1));
    }
    // The next step follows right on the fan list.
    await expect(page.getByText("1 von 3 erledigt")).toBeVisible();

    // Cancelling the question changes nothing.
    await openEdit(page, NAMES[2]);
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.getByRole("button", { name: "Fan archivieren" }).click();
    const dialog = page.getByRole("dialog", { name: NAMES[2] });
    await dialog.locator('input[name="display_name"]').fill("Clara Edited");
    await dialog.getByRole("button", { name: "Änderungen speichern" }).click();
    await expect(page).toHaveURL(/notice=fan_updated/u);
    await expect(fanList(page).getByText("Clara Edited", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Clara Edited" })).toHaveCount(0);

    // An archived fan can be brought back.
    await page.getByRole("link", { name: "Archivierte Fans ansehen" }).click();
    await page
      .getByRole("listitem")
      .filter({ hasText: NAMES[0] })
      .getByRole("button", { name: "Zurückholen" })
      .click();
    await expect(page).toHaveURL(listUrl("fan_restored"));
    await expect(fanList(page).getByText(NAMES[0], { exact: true }).first()).toBeVisible();

    // Two fans of the same name stay two fans and are pointed out, with the merge prepared.
    await page.locator('a[href="#new-fan-modal"]:visible').first().click();
    await nameField(page).fill(NAMES[0]);
    await modal(page).locator('select[name="status"]').selectOption("paused");
    await modal(page).locator('button[type="submit"]').click();
    await expect(page).toHaveURL(listUrl("fan_created"));
    await expect(totalFans(page)).toHaveText("3");
    await page.getByText("Mögliche Doppelte (1)").click();
    await page.getByRole("link", { name: "Prüfen und zusammenführen" }).click();
    await expect(page.getByRole("dialog", { name: NAMES[0] })).toBeVisible();
    await expect(page.locator('select[name="target_contact_id"]')).not.toHaveValue("");

    // The open form has the focus, keeps it, and Escape closes it.
    const editor = page.getByRole("dialog", { name: NAMES[0] });
    await expect(editor).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(editor.getByRole("button", { name: "Fan archivieren" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(editor.getByRole("link", { name: "Modal schließen" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);

    // The merge is really sent: one of the two fans stays.
    const fansBefore = Number(await totalFans(page).textContent());
    // The hint is still open unless closing the form has loaded the page anew.
    const review = page.getByRole("link", { name: "Prüfen und zusammenführen" });
    if (!(await review.isVisible())) await page.getByText("Mögliche Doppelte (1)").click();
    await review.click();
    // The two differ in their status: nothing is sent before one is chosen.
    await editor.getByRole("button", { name: "Zusammenführen bestätigen" }).click();
    await expect(editor.locator('input[name="merge_status"]:invalid')).toHaveCount(2);
    await editor.getByRole("radio", { name: /^Pausiert/u }).check();
    expect(await editor.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    page.once("dialog", (question) => question.accept());
    await editor.getByRole("button", { name: "Zusammenführen bestätigen" }).click();
    await expect(page).toHaveURL(listUrl("contacts_merged"));
    await expect(totalFans(page)).toHaveText(String(fansBefore - 1));
    await expect(fanList(page).getByText("Pausiert", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/^Mögliche Doppelte/u)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("onboarding opens the fan form while another step comes first", async ({
  context,
  page,
  request,
}) => {
  await reset(request, "no-fans-no-package");
  await signIn(context, page);
  await page.goto("/onboarding");
  await expect(page.locator('a[href="#onboarding-pakete"]')).toBeVisible();
  await page.getByRole("link", { name: "Neuen Fan anlegen" }).click();
  await expect(nameField(page)).toBeVisible();
});

test("after signing out through /logout, going back shows no fan data", async ({
  context,
  page,
  request,
}) => {
  // Without the release mismatch the app keeps pages in the browser, and this does not hold yet.
  test.skip(!RELEASE_BUILD, "Only a release-like build protects this today.");
  await reset(request, "no-fans");
  await signIn(context, page);
  await page.goto("/fans");
  await addFan(page, NAMES[0]);
  await expect(fanList(page).getByText(NAMES[0], { exact: true }).first()).toBeVisible();

  // The payment fails: the next click inside the app (a next/link) ends on the page that
  // offers the sign-out link, without the test loading a page itself.
  await reset(request, "payment-failed");
  await fanList(page).getByRole("link", { name: NAMES[0] }).first().click();
  await page.waitForURL(/\/billing\//u);
  await page.locator('a[href="/logout"]').click();
  await page.waitForURL(`${APP_ORIGIN}/`);

  for (let step = 0; step < 3; step += 1) {
    await page.goBack();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(NAMES[0], { exact: true })).toHaveCount(0);
  }
});

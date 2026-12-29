import { expect, test, type Page } from "@playwright/test";

const STORAGE_KEY = "fanmind_sidebar_collapsed";
const PREVIEW_PATH = "/sidebar-preview-e2e";
const PHONE = { width: 390, height: 844 };
const TABLET = { width: 768, height: 1024 };
const DESKTOP = { width: 1440, height: 1000 };
/** On phones the closed sidebar is a bar above the content at full width. */
const PHONE_BAR = {
  sidebarWidth: PHONE.width,
  sidebarHeight: 56,
  contentLeft: 0,
  contentTop: 56,
  contentWidth: PHONE.width,
  titleCovered: false,
};

function collectBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (/hydrat|react\.dev\/errors/iu.test(message.text())) errors.push(message.text());
  });
  return errors;
}

async function sidebarView(page: Page) {
  return page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>("[data-sidebar-state]");
    const sidebar = shell?.querySelector("aside");
    const content = shell?.children.item(1);
    const title = content?.querySelector("h1");
    if (!shell || !sidebar || !content || !title) throw new Error("sidebar_missing");
    const rect = title.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + 4, rect.top + rect.height / 2);
    return {
      sidebarWidth: Math.round(sidebar.getBoundingClientRect().width),
      sidebarHeight: Math.round(sidebar.getBoundingClientRect().height),
      contentLeft: Math.round(content.getBoundingClientRect().left),
      contentTop: Math.round(content.getBoundingClientRect().top),
      contentWidth: Math.round(content.getBoundingClientRect().width),
      titleCovered: sidebar.contains(hit),
    };
  });
}

async function expectSidebar(page: Page, state: "collapsed" | "expanded", phone = false) {
  const collapsed = state === "collapsed";
  const toggle = page.locator('button[aria-controls="fanmind-workspace-navigation"]');
  const avatarLink = page.locator('aside a[title="FanMind"]');

  await expect(page.locator(`[data-sidebar-state="${state}"]`)).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", String(!collapsed));
  await expect(toggle).toHaveAccessibleName(
    phone
      ? collapsed ? "Menü, Follow-ups: 3" : "Menü schließen"
      : collapsed ? "Sidebar ausklappen" : "Sidebar einklappen",
  );
  await expect(avatarLink).toHaveAttribute("aria-hidden", String(!collapsed));
  if (collapsed) await expect(avatarLink).not.toHaveAttribute("tabindex", "-1");
  else await expect(avatarLink).toHaveAttribute("tabindex", "-1");
}

const savedValue = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);

test.describe("FanMind workspace sidebar on phones", () => {
  test.use({ viewport: PHONE });

  test.describe("before hydration", () => {
    test.use({ javaScriptEnabled: false });

    test("keeps the content free and hides the inactive toggle", async ({ page }) => {
      await page.goto(PREVIEW_PATH);
      expect(await sidebarView(page)).toEqual(PHONE_BAR);
      await expect(
        page.locator('button[aria-controls="fanmind-workspace-navigation"]'),
      ).toBeHidden();
      await expect(page.getByRole("link", { name: "FanMind Dashboard" })).toBeVisible();
    });
  });

  for (const saved of [null, "true", "false"]) {
    test(`starts free and toggles by keyboard with saved value ${saved}`, async ({ page }) => {
      const errors = collectBrowserErrors(page);
      await page.addInitScript(
        ([key, value]) => {
          if (value === null) localStorage.removeItem(key as string);
          else localStorage.setItem(key as string, value);

          const places: string[] = [];
          Object.assign(window, { sidebarPlaces: places });
          const record = () => {
            const sidebar = document.querySelector("[data-sidebar-state] > aside");
            const content = sidebar?.nextElementSibling;
            if (sidebar && content) {
              const bar = sidebar.getBoundingClientRect();
              const box = content.getBoundingClientRect();
              places.push([bar.width, bar.height, box.left, box.top, box.width].map(Math.round).join(" "));
            }
            requestAnimationFrame(record);
          };
          record();
        },
        [STORAGE_KEY, saved] as const,
      );
      await page.goto(PREVIEW_PATH, { waitUntil: "networkidle" });

      await expectSidebar(page, "collapsed", true);
      expect(await sidebarView(page)).toEqual(PHONE_BAR);
      const places = await page.evaluate(
        () => (window as unknown as { sidebarPlaces: string[] }).sidebarPlaces,
      );
      expect([...new Set(places)], "nothing moves while the page loads").toEqual([
        `${PHONE.width} 56 0 56 ${PHONE.width}`,
      ]);

      const toggle = page.locator('button[aria-controls="fanmind-workspace-navigation"]');
      await page.keyboard.press("Tab");
      await expect(page.locator('aside a[title="FanMind"]')).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(toggle).toBeFocused();

      const buttonPlace = await toggle.evaluate((button) => button.getBoundingClientRect().top);
      await page.keyboard.press("Enter");
      await expectSidebar(page, "expanded", true);
      await expect(toggle).toBeFocused();
      expect(await toggle.evaluate((button) => button.getBoundingClientRect().top)).toBe(buttonPlace);
      expect((await sidebarView(page)).sidebarHeight).toBe(PHONE.height);
      expect((await sidebarView(page)).contentTop, "the content stays in place").toBe(56);

      // Every entry has its text, and the focus never reaches the page behind the menu.
      for (const name of ["Dashboard", "Fans", "Follow-ups", "Kanäle", "Profil & Konto", "Top-Fans"]) {
        await expect(page.locator("[data-sidebar-link]").getByText(name, { exact: true })).toBeVisible();
      }
      await expect(page.locator('[data-badge-kind="count"]').filter({ hasText: "3" })).toBeVisible();
      for (let step = 0; step < 15; step += 1) {
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() =>
          document.activeElement === document.body || Boolean(document.activeElement?.closest("aside")),
        )).toBe(true);
      }

      await page.keyboard.press("Escape");
      await expectSidebar(page, "collapsed", true);
      await expect(toggle).toBeFocused();
      expect(await sidebarView(page)).toEqual(PHONE_BAR);

      await page.keyboard.press("Space");
      await expectSidebar(page, "expanded", true);
      await page.keyboard.press("Space");
      await expectSidebar(page, "collapsed", true);
      await expect(toggle).toBeFocused();

      await toggle.click();
      await expectSidebar(page, "expanded", true);
      expect(await savedValue(page)).toBe(saved);

      await page.reload({ waitUntil: "networkidle" });
      await expectSidebar(page, "collapsed", true);
      expect(errors).toEqual([]);
    });
  }
});

test.describe("FanMind workspace sidebar on tablets", () => {
  test.use({ viewport: TABLET });

  test("keeps the rail beside the content and closes with Escape", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    await page.goto(PREVIEW_PATH, { waitUntil: "networkidle" });
    await expectSidebar(page, "collapsed");
    const closed = { sidebarWidth: 76, contentLeft: 76, contentTop: 0, titleCovered: false };
    expect(await sidebarView(page)).toMatchObject(closed);

    const toggle = page.locator('button[aria-controls="fanmind-workspace-navigation"]');
    await toggle.click();
    await expectSidebar(page, "expanded");
    await expect.poll(async () => (await sidebarView(page)).sidebarWidth).toBe(320);
    await page.keyboard.press("Escape");
    await expectSidebar(page, "collapsed");
    await expect(toggle).toBeFocused();
    await expect.poll(async () => (await sidebarView(page)).sidebarWidth).toBe(76);
    expect(await sidebarView(page)).toMatchObject(closed);
    expect(errors).toEqual([]);
  });
});

test.describe("FanMind workspace sidebar on desktops", () => {
  test.use({ viewport: DESKTOP });

  test("applies and saves the choice without a hydration error", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    await page.goto(PREVIEW_PATH, { waitUntil: "networkidle" });
    await expectSidebar(page, "expanded");
    expect((await sidebarView(page)).sidebarWidth).toBe(236);

    await page.getByRole("button", { name: "Sidebar einklappen" }).click();
    await expectSidebar(page, "collapsed");
    expect(await savedValue(page)).toBe("true");

    await page.reload({ waitUntil: "networkidle" });
    await expectSidebar(page, "collapsed");
    expect(await sidebarView(page)).toMatchObject({ sidebarWidth: 76, contentLeft: 76 });

    await page.getByRole("button", { name: "Sidebar ausklappen" }).click();
    await expectSidebar(page, "expanded");
    expect(await savedValue(page)).toBe("false");
    expect(errors).toEqual([]);
  });
});

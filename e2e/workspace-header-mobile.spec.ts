import { expect, test, type Page } from "@playwright/test";

const PREVIEW_PATH = "/sidebar-preview-e2e";

/**
 * The content column clips overflow, so scrollWidth never shows a cut header.
 * Every control is therefore checked against its clipping ancestors and by hit test.
 */
async function hiddenHeaderControls(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector("[data-sidebar-state] header");
    const controls = [...(header?.querySelectorAll("form, input, button, a") ?? [])];
    if (!header || controls.length < 3) throw new Error("header_missing");

    return controls.flatMap((control) => {
      const rect = control.getBoundingClientRect();
      let left = 0;
      let right = window.innerWidth;
      let bottom = window.innerHeight;
      for (let box = control.parentElement; box; box = box.parentElement) {
        if (getComputedStyle(box).overflowX === "visible") continue;
        const clip = box.getBoundingClientRect();
        left = Math.max(left, clip.left);
        right = Math.min(right, clip.right);
        bottom = Math.min(bottom, clip.bottom);
      }
      const inside =
        rect.width > 0 &&
        rect.left >= left - 0.5 &&
        rect.right <= right + 0.5 &&
        rect.bottom <= bottom + 0.5;
      const reachable = [rect.left + 8, rect.left + rect.width / 2, rect.right - 8].every((x) =>
        control.contains(document.elementFromPoint(x, rect.top + rect.height / 2)),
      );
      return inside && reachable
        ? []
        : [`${control.tagName} ${control.textContent || "input"} ${Math.round(rect.left)}-${Math.round(rect.right)}`];
    });
  });
}

for (const width of [320, 360, 390, 768, 860, 960, 1440]) {
  test(`every control of the workspace header is reachable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(PREVIEW_PATH, { waitUntil: "networkidle" });
    await expect(page.getByRole("link", { name: "Vorschau", exact: true })).toBeAttached();

    expect(await hiddenHeaderControls(page)).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
}

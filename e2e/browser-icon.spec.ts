import { expect, test } from "@playwright/test";

const revision = "fanmind-zeichen-a-20261229";

test("serves the cache-busted Zeichen A files as browser and Apple icons", async ({
  page,
  request,
}) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const iconHrefs = await page
    .locator('link[rel~="icon"], link[rel="apple-touch-icon"]')
    .evaluateAll((links) =>
      links
        .map((link) => link.getAttribute("href"))
        .filter((href): href is string => Boolean(href)),
    );

  for (const [file, type] of [
    ["favicon.ico", "image/"],
    ["favicon.svg", "image/svg+xml"],
    ["favicon-32.png", "image/png"],
    ["apple-touch-icon.png", "image/png"],
  ]) {
    const href = iconHrefs.find((value) => value === `/${file}?v=${revision}`);
    expect(href, file).toBeDefined();
    const response = await request.get(new URL(href!, page.url()).toString());
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain(type);
  }

  const response = await request.get(
    new URL(`/favicon-32.png?v=${revision}`, page.url()).toString(),
  );
  const png = await response.body();
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(png.readUInt32BE(16)).toBe(32);
  expect(png.readUInt32BE(20)).toBe(32);

  const samples = await page.evaluate(async (source) => {
    const image = new Image();
    image.src = source;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("browser_icon_failed_to_load"));
    });

    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("browser_icon_canvas_context_missing");
    context.drawImage(image, 0, 0);

    const alphaAt = (x: number, y: number) => context.getImageData(x, y, 1, 1).data[3];
    return {
      topLeft: alphaAt(0, 0),
      topRight: alphaAt(canvas.width - 1, 0),
      bottomLeft: alphaAt(0, canvas.height - 1),
      bottomRight: alphaAt(canvas.width - 1, canvas.height - 1),
      center: alphaAt(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2)),
      upperRing: alphaAt(Math.floor(canvas.width / 2), 2),
    };
  }, `data:image/png;base64,${png.toString("base64")}`);

  expect(samples.topLeft).toBeLessThanOrEqual(8);
  expect(samples.topRight).toBeLessThanOrEqual(8);
  expect(samples.bottomLeft).toBeLessThanOrEqual(8);
  expect(samples.bottomRight).toBeLessThanOrEqual(8);
  expect(samples.center).toBeGreaterThanOrEqual(245);
  expect(samples.upperRing).toBeGreaterThanOrEqual(180);
});

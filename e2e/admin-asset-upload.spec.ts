import { expect, test } from "@playwright/test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

// Mount the production form at its normal path with a local router and intercepted requests.
let bundle: string;
test.beforeAll(async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "asset-form-"));
  const root = process.cwd();
  const load = createRequire(path.join(root, "package.json"));
  try {
    await writeFile(path.join(dir, "loader.cjs"), `
      const ts = require(${JSON.stringify(load.resolve("typescript"))});
      module.exports = source => ts.transpileModule(source, { compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022
      }}).outputText;
    `);
    await writeFile(path.join(dir, "router.js"), "export const useRouter = () => ({refresh: () => window.dispatchEvent(new Event('fixture-refresh'))});");
    await writeFile(path.join(dir, "styles.js"), "export default {};");
    await writeFile(path.join(dir, "entry.js"), `
      import {createElement} from 'react';
      import {createRoot} from 'react-dom/client';
      import {AdminAssetUploadForm} from '@/app/admin/assets/AdminAssetUploadForm';
      createRoot(document.querySelector('main')).render(createElement(AdminAssetUploadForm));
    `);
    const webpack = load("next/dist/compiled/webpack/webpack").webpack;
    const compiler = webpack({
      mode: "development", devtool: false, entry: path.join(dir, "entry.js"),
      output: { path: dir, filename: "bundle.js" },
      resolve: {
        modules: [path.join(root, "node_modules")], extensions: [".tsx", ".ts", ".js"],
        alias: { "@": path.join(root, "src"), "next/navigation$": path.join(dir, "router.js"),
          "../billing/adminBilling.module.css$": path.join(dir, "styles.js") },
      },
      module: { rules: [{ test: /\.tsx?$/, use: path.join(dir, "loader.cjs") }] },
    });
    await new Promise<void>((resolve, reject) => {
      compiler.run((err: Error | null, stats: {hasErrors(): boolean; toString(): string}) =>
        compiler.close(() => err ? reject(err) : stats.hasErrors() ? reject(new Error(stats.toString())) : resolve()));
    });
    bundle = await readFile(path.join(dir, "bundle.js"), "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

for (const scenario of ["network", "http", "success"] as const) {
  test(`admin upload form: ${scenario}`, async ({ page }) => {
    let posts = 0;
    let refreshes = 0;
    await page.exposeFunction("recordRefresh", () => { refreshes++; });
    await page.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === "http://fixture.local" && url.pathname === "/admin/assets")
        return route.fulfill({ contentType: "text/html", body: "<main></main>" });
      if (url.origin !== "http://fixture.local" || url.pathname !== "/api/admin/assets/upload" || req.method() !== "POST")
        return route.abort();
      posts++;
      expect(req.postData()).toContain("fixture.png");
      expect(req.postData()).toContain("Screenshot");
      if (posts === 1 && scenario === "network") return route.abort("connectionfailed");
      if (posts === 1 && scenario === "http") return route.fulfill({ status: 503, json: { error: "Speicher vorübergehend nicht verfügbar." } });
      return route.fulfill({ json: {} });
    });
    await page.goto("http://fixture.local/admin/assets");
    await page.evaluate(() => window.addEventListener("fixture-refresh", () => Reflect.get(window, "recordRefresh")()));
    await page.clock.install();
    await page.addScriptTag({ content: bundle });
    const category = page.getByLabel("Kategorie");
    const file = page.getByLabel("Bilddatei");
    await category.selectOption("Screenshot");
    await file.setInputFiles({ name: "fixture.png", mimeType: "image/png", buffer: Buffer.from("synthetic") });
    await page.getByRole("button", { name: "Asset hochladen" }).click();
    if (scenario !== "success") {
      await expect(page.getByRole("alert")).toBeVisible({ timeout: 2000 });
      await expect(page.getByRole("alert")).toContainText(scenario === "http"
        ? "Speicher vorübergehend nicht verfügbar." : "Bitte prüfe deine Verbindung.");
      const retry = page.getByRole("button", { name: "Erneut hochladen" });
      await expect(retry).toBeEnabled();
      await expect(category).toHaveValue("Screenshot");
      await expect(file).toHaveValue(/fixture\.png$/);
      await page.clock.fastForward(60_000);
      expect(posts).toBe(1);
      expect(refreshes).toBe(0);
      await retry.click();
    }
    await expect(page.getByText("Asset wurde hochgeladen und ist jetzt in der Liste sichtbar.")).toBeVisible();
    await expect(category).toHaveValue("Logo");
    await expect(file).toHaveValue("");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect.poll(() => refreshes).toBe(1);
    expect(posts).toBe(scenario === "success" ? 1 : 2);
  });
}

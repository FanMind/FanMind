import { createRequire } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import ts from "typescript";
import { chromium, expect } from "@playwright/test";
import webpack from "next/dist/compiled/webpack/webpack.js";

test("ReferralCopyButton in Chromium", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "referral-copy-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const source = await fs.readFile("src/app/settings/ReferralCopyButton.tsx", "utf8");
  const entry = ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022
  }}).outputText;
  await fs.writeFile(path.join(dir, "button.js"), entry);
  await fs.writeFile(path.join(dir, "fixture.js"), `
    import { createRoot } from "react-dom/client";
    import { createElement } from "react";
    import { ReferralCopyButton } from "./button";
    createRoot(document.body.appendChild(document.createElement("main")))
      .render(createElement(ReferralCopyButton, {value: window.fixtureValue, label: "Link kopieren"}));
  `);
  await new Promise((resolve, reject) => webpack.webpack({
    mode: "production", entry: path.join(dir, "fixture.js"), optimization: { minimize: false },
    resolve: { modules: [path.dirname(path.dirname(createRequire(import.meta.url).resolve("react/package.json")))],
      alias: { "../dashboard/dashboard.module.css": false } },
    output: { path: dir, filename: "bundle.js" }
  }, (error, stats) => error || stats.hasErrors() ? reject(error || Error(stats.toString())) : resolve()));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  t.after(() => browser.close());
  const url = "https://example.invalid/referral/synthetic";
  for (const mode of ["success", "missing", "denied", "empty"]) {
    await t.test(mode, async () => {
      const page = await browser.newPage();
      try {
        await page.route("**/*", route => route.abort());
        await page.evaluate(({ mode, url }) => {
          window.fixtureValue = mode === "empty" ? " " : url;
          window.writes = [];
          Object.defineProperty(navigator, "clipboard", { value: mode === "missing" ? undefined : {
            writeText(value) {
              window.writes.push(value);
              if (mode === "denied") return Promise.reject(new DOMException("Denied", "NotAllowedError"));
              return new Promise(resolve => { window.finishCopy = resolve; });
            }
          } });
        }, { mode, url });
        await page.addScriptTag({ path: path.join(dir, "bundle.js") });
        const button = page.getByRole("button");
        const status = page.getByRole("status");
        if (mode === "empty") {
          await expect(button).toBeDisabled();
        } else {
          await button.focus();
          await page.keyboard.press("Enter");
          if (mode === "success") {
            await expect(button).toHaveText("Link kopieren");
            assert.doesNotMatch(await page.locator("body").innerText(), /Kopiert/);
            await page.evaluate(() => window.finishCopy());
            await expect(status).toContainText("Kopiert", { timeout: 2000 });
          } else {
            await expect(status).toContainText(/manuell/i, { timeout: 2000 });
            await page.keyboard.press("Tab");
            const field = page.getByRole("textbox", { name: /manuell/i });
            await expect(field).toBeFocused();
            await page.keyboard.press("Control+a");
            assert.equal(await field.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), url);
            await expect(button).toHaveText("Link kopieren");
          }
        }
        assert.deepEqual(await page.evaluate(() => window.writes), ["success", "denied"].includes(mode) ? [url] : []);
      } finally { await page.close(); }
    });
  }
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replace(/\r\n/gu, "\n");

/** Runs the real component with a small stand-in for React and the document. */
async function loadComponent({ inBrowser }) {
  const effects = [];
  const document = { documentElement: { lang: "de" } };
  const jsx = (type, props) => ({ type, props });
  const exports = {};
  runInNewContext(
    ts.transpileModule(await read("src/components/DocumentLanguage.tsx"), {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      document,
      exports,
      require: (name) =>
        name === "react" ? { useLayoutEffect: (effect) => effects.push(effect) } : { jsx },
      ...(inBrowser ? { window: {} } : {}),
    },
  );
  return { DocumentLanguage: exports.DocumentLanguage, document, effects };
}

test("the next English page wins over the cleanup of the previous one", async () => {
  const { DocumentLanguage, document, effects } = await loadComponent({ inBrowser: true });
  DocumentLanguage({ language: "en" });
  const cleanUp = effects.pop()();
  assert.equal(document.documentElement.lang, "en");

  DocumentLanguage({ language: "en" });
  cleanUp();
  const leave = effects.pop()();
  assert.equal(document.documentElement.lang, "en");

  leave();
  assert.equal(document.documentElement.lang, "de");
});

test("only the server sends an executable script, and it holds fixed text", async () => {
  const server = await loadComponent({ inBrowser: false });
  const { type, props } = server.DocumentLanguage({ language: "en" });
  assert.equal(type, "script");
  assert.equal(props.type, "text/javascript");
  assert.equal(props.suppressHydrationWarning, true);
  assert.equal(props.dangerouslySetInnerHTML.__html, 'document.documentElement.lang="en"');
  assert.equal(server.DocumentLanguage({ language: "de" }), null);
  assert.equal(server.DocumentLanguage({ language: '"><script>' }), null);

  const browser = await loadComponent({ inBrowser: true });
  assert.equal(browser.DocumentLanguage({ language: "en" }).props.type, "text/plain");
});

test("the layout starts in German and nothing else sets the document language", async () => {
  const layout = await read("src/app/layout.tsx");
  assert.match(layout, /<html lang="de" /u);
  assert.doesNotMatch(layout, /documentElement\.lang|fanmind_locale/u);
  assert.match(layout, /localStorage\.getItem\("fanmind_brightness"\)/u);
  assert.doesNotMatch(
    await read("src/components/UserPreferenceFallback.tsx"),
    /documentElement\.lang/u,
  );
});

test("every page that switches its language reports it", async () => {
  const pages = {
    "src/components/WorkspaceShell.tsx": "locale",
    "src/app/landing-v2/page.tsx": "language",
    "src/app/login/page.tsx": "language",
    "src/app/forgot-password/page.tsx": "language",
    "src/app/reset-password/page.tsx": "language",
    "src/app/register/RegisterClient.tsx": "language",
    "src/app/register/confirm/page.tsx": "language",
    "src/app/billing/cancel/page.tsx": "locale",
    "src/app/workspace/setup/page.tsx": "locale",
  };
  for (const [path, name] of Object.entries(pages)) {
    assert.equal(
      (await read(path)).split(`<DocumentLanguage language={${name}} />`).length,
      2,
      path,
    );
  }
  // Signed-in and signed-out visitors get two different views here.
  assert.equal(
    (await read("src/app/billing/success/page.tsx")).split(
      "<DocumentLanguage language={locale} />",
    ).length,
    3,
  );
});

test("the consent banner states its own language", async () => {
  const banner = await read("src/components/marketing/MarketingConsentManager.tsx");
  assert.match(banner, /className=\{styles\.banner\}\n\s+lang=\{locale\}/u);
  assert.match(banner, /className=\{styles\.preferencesButton\}\n\s+lang=\{locale\}/u);
});

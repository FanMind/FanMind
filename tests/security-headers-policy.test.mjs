import "./public-redirect-origin.cases.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const nextConfigPath = "next.config.ts";

async function source() {
  return readFile(nextConfigPath, "utf8");
}

test("FanMind enforces the low-risk CSP baseline on every route", async () => {
  const config = await source();

  assert.match(config, /key:\s*"Content-Security-Policy"/u);
  assert.match(config, /frame-ancestors 'none'/u);
  assert.match(config, /base-uri 'self'/u);
  assert.match(config, /object-src 'none'/u);
  assert.match(config, /form-action 'self'/u);
  assert.doesNotMatch(config, /Content-Security-Policy-Report-Only/u);
});

test("existing browser and transport security headers remain configured", async () => {
  const config = await source();

  assert.match(config, /X-Content-Type-Options[^\n]*nosniff/u);
  assert.match(config, /Referrer-Policy[^\n]*strict-origin-when-cross-origin/u);
  assert.match(config, /X-Frame-Options[^\n]*DENY/u);
  assert.match(config, /Permissions-Policy[^\n]*camera=\(\), microphone=\(\), geolocation=\(\)/u);
  assert.match(config, /Cross-Origin-Opener-Policy[^\n]*same-origin/u);
  assert.match(config, /Strict-Transport-Security[^\n]*max-age=31536000; includeSubDomains/u);
  assert.match(config, /source:\s*"\/:path\*"/u);
});

test("the in-app help flag is fixed at build time so server and client agree", async () => {
  const name = "NEXT_PUBLIC_FANMIND_INAPP_HELP_ENABLED";
  const previous = process.env[name];
  const { outputText } = ts.transpileModule(await source(), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const moduleUrl = `data:text/javascript,${encodeURIComponent(outputText)}`;

  try {
    for (const [input, expected] of [[undefined, "false"], ["", "false"], ["true", "true"]]) {
      if (input === undefined) delete process.env[name];
      else process.env[name] = input;
      const { default: config } = await import(`${moduleUrl}#${expected}-${input}`);
      assert.equal(config.env?.[name], expected);
    }
  } finally {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  }
});

test("the Codespaces origin is trusted only in development", async () => {
  const code = ts.transpileModule(await source(), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  for (const [mode, trusted] of [["development", true], ["production", false], [undefined, false]]) {
    const exports = {};
    new Function("exports", "process", code)(exports, { env: { NODE_ENV: mode } });
    for (const list of [exports.default.allowedDevOrigins, exports.default.experimental.serverActions.allowedOrigins]) {
      assert.equal(list.includes("*.app.github.dev"), trusted);
      assert.ok(list.includes("localhost:3000"));
    }
  }
});

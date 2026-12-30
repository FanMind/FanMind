// Keeps passwords and session tokens of the Staging write specs out of failure
// output. Checks stay untouched: a failing test still fails with the same
// assertion, only call logs, page snapshots and secret values are removed.
import { test as base } from "@playwright/test";
import { redactRecordedErrors } from "./redact-secrets.mjs";

// An accessibility snapshot of the login form contains the typed password, and
// Playwright writes it to error-context.md after all hooks have finished.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1";

export { registerSecret } from "./redact-secrets.mjs";

export const test = base.extend({
  // Automatic fixtures are set up before the hooks and the test body.
  redactedFailures: [
    async ({}, run, testInfo) => {
      redactRecordedErrors(testInfo.errors);
      await run();
    },
    { auto: true },
  ],
});

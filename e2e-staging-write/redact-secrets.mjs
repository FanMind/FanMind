// Pure redaction of Playwright error records, without a Playwright dependency so
// that the contract tests can load it.
import { stripVTControlCharacters } from "node:util";

const REDACTED = "[redacted]";
const PASSWORD_VARIABLES = [
  "FANMIND_E2E_STAGING_PASSWORD",
  "FANMIND_E2E_STAGING_MEMBER_PASSWORD",
  "FANMIND_E2E_STAGING_SECONDARY_PASSWORD",
  "FANMIND_E2E_STAGING_ADMIN_PASSWORD",
];
const runtimeSecrets = new Set();

export function registerSecret(value) {
  if (value) runtimeSecrets.add(value);
}

function secretForms(value) {
  return [
    value,
    encodeURIComponent(value),
    new URLSearchParams({ v: value }).toString().slice(2),
    JSON.stringify(value).slice(1, -1),
  ];
}

export function redactText(text, secrets) {
  // Call logs repeat fill values, visited URLs and request headers
  // (Authorization, cookie), partly shortened, so they are dropped as a whole.
  let clean = stripVTControlCharacters(text).replace(
    /^[ \t]*Call log:[\s\S]*?(?=^[ \t]+at .*:\d+:\d+\)?$|(?![\s\S]))/gmu,
    "Call log: [removed]\n",
  );
  const forms = secrets
    .filter(Boolean)
    .flatMap(secretForms)
    .sort((left, right) => right.length - left.length);
  for (const form of forms) clean = clean.replaceAll(form, REDACTED);
  return clean
    .replace(/\b(Bearer\s+)[\w.~+/=-]+/giu, `$1${REDACTED}`)
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/gu, REDACTED)
    .replace(
      /([?&#](?:password|access_token|refresh_token)=)[^&#\s"']*/giu,
      `$1${REDACTED}`,
    );
}

export function redactError(error, secrets) {
  if (!error) return;
  for (const key of ["message", "stack", "value"]) {
    if (typeof error[key] === "string") {
      error[key] = redactText(error[key], secrets);
    }
  }
  // Aria snapshot attached by locator assertions; it can show input values.
  delete error.errorContext;
  redactError(error.cause, secrets);
}

// Redacts each error at the moment Playwright records it. A fixture teardown
// would be too late for an action still pending when the test times out: its
// error, including the call log, arrives after all test fixtures are gone.
export function redactRecordedErrors(errors) {
  const redact = (error) => {
    redactError(error, [
      ...PASSWORD_VARIABLES.map((name) => process.env[name]),
      ...runtimeSecrets,
    ]);
    return error;
  };
  errors.forEach(redact);
  Object.defineProperty(errors, "push", {
    value: (...added) => Array.prototype.push.apply(errors, added.map(redact)),
  });
}

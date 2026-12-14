import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Deliver ChatAdmin provider keys from the GitHub staging environment into
// the staging host app env file, the same secure channel the previous
// provider key used (provisioning wrote OPENAI_API_KEY into this file).
// Values are read from process env only and are never printed; the log
// reports configured/skipped per key name. Missing keys leave the file
// untouched for that key (later providers stay inactive until provided).
const KEY_NAMES = Object.freeze(["VENICE_API_KEY", "OPENROUTER_API_KEY", "MISTRAL_API_KEY"]);
// Non-secret staging settings delivered through the same channel (GitHub
// staging variables, never secrets). Only plain integer values are accepted,
// so a malformed variable can never corrupt the host env file.
const SETTING_NAMES = Object.freeze(["FANMIND_CHAT_ADMIN_REPLY_RATE_LIMIT_MAX"]);
const SETTING_VALUE_PATTERN = /^\d{1,4}$/u;
export const STAGING_SETTING_NAMES = SETTING_NAMES;
const DEFAULT_FILE = "/var/www/fanmind-staging/.env.production";

export function upsertProviderEnv(content, entries) {
  let text = typeof content === "string" ? content : "";
  for (const [name, value] of Object.entries(entries)) {
    const line = `${name}=${JSON.stringify(value)}`;
    const pattern = new RegExp(`^${name}=.*$`, "mu");
    text = pattern.test(text) ? text.replace(pattern, line) : `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}${line}\n`;
  }
  return text;
}

export async function deliverProviderKeys({ file = process.env.STAGING_PROVIDER_ENV_FILE || DEFAULT_FILE, env = process.env, log = console.log } = {}) {
  const statuses = {};
  const present = {};
  for (const name of KEY_NAMES) {
    const value = env?.[name];
    if (typeof value === "string" && value !== "") { statuses[name] = "configured"; present[name] = value; }
    else statuses[name] = "skipped";
  }
  if (Object.keys(present).length > 0) {
    const current = existsSync(file) ? readFileSync(file, "utf8") : "";
    const next = upsertProviderEnv(current, present);
    if (next !== current) {
      const temporary = `${file}.provider-tmp`;
      writeFileSync(temporary, next, { mode: 0o600 });
      renameSync(temporary, file);
    }
  }
  for (const name of KEY_NAMES) log(`STAGING_PROVIDER_KEY_${name}=${statuses[name]}`);
  return statuses;
}

export async function deliverStagingSettings({ file = process.env.STAGING_PROVIDER_ENV_FILE || DEFAULT_FILE, env = process.env, log = console.log } = {}) {
  const statuses = {};
  const present = {};
  for (const name of SETTING_NAMES) {
    const value = env?.[name];
    if (typeof value === "string" && SETTING_VALUE_PATTERN.test(value)) { statuses[name] = "configured"; present[name] = value; }
    else if (typeof value === "string" && value !== "") statuses[name] = "invalid";
    else statuses[name] = "skipped";
  }
  if (Object.keys(present).length > 0) {
    const current = existsSync(file) ? readFileSync(file, "utf8") : "";
    const next = upsertProviderEnv(current, present);
    if (next !== current) {
      const temporary = `${file}.provider-tmp`;
      writeFileSync(temporary, next, { mode: 0o600 });
      renameSync(temporary, file);
    }
  }
  for (const name of SETTING_NAMES) log(`STAGING_SETTING_${name}=${statuses[name]}`);
  return statuses;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await deliverProviderKeys({});
  await deliverStagingSettings({});
}

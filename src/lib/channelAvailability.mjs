// Which Meta channels may take new connections and replies. Server only.
// A channel is released for Production once its test with a real message passed.
// WhatsApp has its own switch, see whatsappCloudSendPolicy.mjs.

const SWITCHES = Object.freeze({
  facebook: "FANMIND_FACEBOOK_ENABLED",
  instagram: "FANMIND_INSTAGRAM_ENABLED",
});
// Test systems stay usable without a new setting. Everything else, including a
// missing runtime name, counts as Production and is off.
const TEST_RUNTIMES = new Set(["staging", "test", "development"]);

export function isMetaChannelEnabled(environment = {}, channel) {
  if (!Object.hasOwn(SWITCHES, channel)) return false;
  const value = String(environment[SWITCHES[channel]] ?? "").trim();
  if (value) return value === "true";
  return TEST_RUNTIMES.has(
    String(environment.FANMIND_RUNTIME_ENVIRONMENT ?? "").trim().toLowerCase(),
  );
}

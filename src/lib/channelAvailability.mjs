// Which Meta channels may take new connections and replies. Server only.
// A channel is released for Production once its test with a real message passed.
// WhatsApp has its own switch, see whatsappCloudSendPolicy.mjs.
// FANMIND_INSTAGRAM_WORKSPACE_ID names who may use Instagram: one workspace or
// the explicit state "all". In Production a missing value admits nobody.

const SWITCHES = Object.freeze({
  facebook: "FANMIND_FACEBOOK_ENABLED",
  instagram: "FANMIND_INSTAGRAM_ENABLED",
});
// Test systems stay usable without a new setting. Everything else, including a
// missing runtime name, counts as Production and is off.
const TEST_RUNTIMES = new Set(["staging", "test", "development"]);
const WORKSPACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

function isTestRuntime(environment) {
  return TEST_RUNTIMES.has(
    String(environment.FANMIND_RUNTIME_ENVIRONMENT ?? "").trim().toLowerCase(),
  );
}

export function isMetaChannelEnabled(environment = {}, channel) {
  if (!Object.hasOwn(SWITCHES, channel)) return false;
  const value = String(environment[SWITCHES[channel]] ?? "").trim();
  if (value) return value === "true";
  return isTestRuntime(environment);
}

/** The only value that opens Instagram to every workspace, exactly so. */
export const INSTAGRAM_ALL_WORKSPACES = "all";

/**
 * Only the workspace limit, not the channel switch. Without the setting test
 * systems admit every workspace and Production admits nobody. A set but
 * unusable value (also empty) lets nobody pass anywhere.
 */
export function isInstagramWorkspaceAllowed(environment = {}, workspaceId) {
  const only = environment.FANMIND_INSTAGRAM_WORKSPACE_ID;
  if (only === undefined) return isTestRuntime(environment);
  // Compared as stored: another spelling, spaces or a list admit nobody.
  if (only === INSTAGRAM_ALL_WORKSPACES) return Boolean(workspaceId);
  const value = String(only).trim().toLowerCase();
  return WORKSPACE_ID.test(value) && value === String(workspaceId ?? "").toLowerCase();
}

/** Channel switch and, for Instagram, the workspace limit. */
export function isMetaChannelEnabledForWorkspace(environment = {}, channel, workspaceId) {
  return isMetaChannelEnabled(environment, channel) &&
    (channel !== "instagram" || isInstagramWorkspaceAllowed(environment, workspaceId));
}

/**
 * Comments are subscribed on test systems only. Production subscribes direct
 * messages alone, so the comment approval is not offered there.
 */
export function isInstagramCommentsOffered(environment = {}) {
  return isTestRuntime(environment);
}

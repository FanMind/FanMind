// Which Meta channels may take new connections and replies. Server only.
// A channel is released for Production once its test with a real message passed.
// WhatsApp has its own switch, see whatsappCloudSendPolicy.mjs.
// FANMIND_INSTAGRAM_WORKSPACE_ID names who may use Instagram: one workspace or
// the explicit state "all". In Production a missing value admits nobody.
// FANMIND_FACEBOOK_WORKSPACE_ID names the one workspace that may use Facebook in
// Production. There is no "all" and no review access. Test systems ignore it.

const SWITCHES = Object.freeze({
  facebook: "FANMIND_FACEBOOK_ENABLED",
  instagram: "FANMIND_INSTAGRAM_ENABLED",
});
// Test systems stay usable without a new setting. Everything else, including a
// missing runtime name, counts as Production and is off.
const TEST_RUNTIMES = new Set(["staging", "test", "development"]);
const WORKSPACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** Staging, test or development. Anything else, also no name, is Production. */
export function isTestRuntime(environment = {}) {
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

/** How far ahead the end of the review access may lie. */
export const INSTAGRAM_REVIEW_MAX_DAYS = 60;
const DAY_MILLISECONDS = 86_400_000;

// One extra workspace while Meta reviews the app, through the named UTC day.
// It needs a switched-on channel and a limit to one other valid workspace.
function isInstagramReviewWorkspace(environment, ownId, workspaceId, now) {
  if (!isMetaChannelEnabled(environment, "instagram")) return false;
  return isReviewAccess(environment.FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID,
    environment.FANMIND_INSTAGRAM_REVIEW_UNTIL, ownId, workspaceId, now);
}

/**
 * One extra workspace through the named UTC day, at most 60 days ahead. The
 * caller has already checked the switch and the own workspace.
 */
export function isReviewAccess(extraSetting, untilSetting, ownId, workspaceId, now) {
  const extra = String(extraSetting ?? "").trim().toLowerCase();
  if (!WORKSPACE_ID.test(extra) || extra === ownId || extra !== workspaceId) return false;
  const until = String(untilSetting ?? "").trim();
  const end = /^\d{4}-\d{2}-\d{2}$/u.test(until) ? Date.parse(`${until}T00:00:00Z`) : NaN;
  // A date that does not exist, such as 30 February, admits nobody.
  if (!Number.isFinite(end) || new Date(end).toISOString().slice(0, 10) !== until) return false;
  const days = (end - Math.floor(now / DAY_MILLISECONDS) * DAY_MILLISECONDS) / DAY_MILLISECONDS;
  return days >= 0 && days <= INSTAGRAM_REVIEW_MAX_DAYS;
}

/**
 * Only the workspace limit, not the channel switch. Without the setting test
 * systems admit every workspace and Production admits nobody. A set but
 * unusable value (also empty) lets nobody pass anywhere.
 */
export function isInstagramWorkspaceAllowed(environment = {}, workspaceId, now = Date.now()) {
  const only = environment.FANMIND_INSTAGRAM_WORKSPACE_ID;
  if (only === undefined) return isTestRuntime(environment);
  // Compared as stored: another spelling, spaces or a list admit nobody.
  if (only === INSTAGRAM_ALL_WORKSPACES) return Boolean(workspaceId);
  const value = String(only).trim().toLowerCase();
  if (!WORKSPACE_ID.test(value)) return false;
  const asked = String(workspaceId ?? "").toLowerCase();
  return value === asked || isInstagramReviewWorkspace(environment, value, asked, now);
}

/** True only if the stored setting is one valid workspace ID and it is this one. */
export function isOnlyWorkspace(setting, workspaceId) {
  const value = String(setting ?? "").trim().toLowerCase();
  return WORKSPACE_ID.test(value) && value === String(workspaceId ?? "").toLowerCase();
}

/**
 * Only the workspace limit, not the channel switch. Production admits exactly the
 * configured workspace and nobody without a valid one. Test systems admit all.
 */
export function isFacebookWorkspaceAllowed(environment = {}, workspaceId) {
  return isTestRuntime(environment) ||
    isOnlyWorkspace(environment.FANMIND_FACEBOOK_WORKSPACE_ID, workspaceId);
}

/** Channel switch and the workspace limit of the channel. */
export function isMetaChannelEnabledForWorkspace(environment = {}, channel, workspaceId) {
  if (!isMetaChannelEnabled(environment, channel)) return false;
  return channel === "instagram"
    ? isInstagramWorkspaceAllowed(environment, workspaceId)
    : isFacebookWorkspaceAllowed(environment, workspaceId);
}

/**
 * Whether Facebook data may be read or stored: in Production only with the
 * switch on and for the one workspace. On test systems reading and receiving
 * were never bound to the switch and stay that way.
 */
export function isFacebookDataAccessAllowed(environment = {}, workspaceId) {
  return isTestRuntime(environment) ||
    isMetaChannelEnabledForWorkspace(environment, "facebook", workspaceId);
}

/** False if no workspace at all could receive, so nothing is even looked up. */
export function isFacebookReceptionConfigured(environment = {}) {
  const only = String(environment.FANMIND_FACEBOOK_WORKSPACE_ID ?? "").trim().toLowerCase();
  return isFacebookDataAccessAllowed(environment, only);
}

/**
 * Facebook comments exist on test systems only. Production receives messages
 * alone: no approval, no fetch, no "feed" subscription, no stored comment.
 */
export function isFacebookCommentsOffered(environment = {}) {
  return isTestRuntime(environment);
}

/**
 * Comments are subscribed on test systems only. Production subscribes direct
 * messages alone, so the comment approval is not offered there.
 */
export function isInstagramCommentsOffered(environment = {}) {
  return isTestRuntime(environment);
}

// Pure rules for the Instagram Login and WhatsApp server settings.
// No file, network or process access. Errors are fixed codes, never values.
import { parseEnv } from 'node:util';

export const INSTAGRAM_LOGIN_FIELDS = ['INSTAGRAM_APP_ID','INSTAGRAM_APP_SECRET','INSTAGRAM_REDIRECT_URI'];
const UNIFIED_FIELDS = ['INSTAGRAM_LOGIN_MODE','INSTAGRAM_UNIFIED_CONFIG_ID'];
export const WHATSAPP_FIELDS = ['FANMIND_WHATSAPP_ENABLED','FANMIND_WHATSAPP_WORKSPACE_ID','WHATSAPP_CLOUD_APP_SECRET','WHATSAPP_CLOUD_WEBHOOK_VERIFY_TOKEN'];
export const CHANNEL_ACTIONS = ['configure-instagram-login','remove-instagram-login','configure-whatsapp','disable-whatsapp'];
export const INSTAGRAM_CHANNEL_FIELDS = ['FANMIND_INSTAGRAM_ENABLED','FANMIND_INSTAGRAM_WORKSPACE_ID'];
// Production only: on Staging the channel is on without a setting.
export const INSTAGRAM_SWITCH_ACTIONS = ['enable-instagram','disable-instagram','open-instagram-for-all','limit-instagram-to-one-workspace','allow-instagram-review-workspace','remove-instagram-review-workspace'];
export const FACEBOOK_CHANNEL_FIELDS = ['FANMIND_FACEBOOK_ENABLED','FANMIND_FACEBOOK_WORKSPACE_ID'];
// Production only, always one workspace: Facebook has no "all" and no review access.
export const FACEBOOK_SWITCH_ACTIONS = ['enable-facebook','disable-facebook'];
export const INSTAGRAM_REVIEW_FIELDS = ['FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID','FANMIND_INSTAGRAM_REVIEW_UNTIL'];
export const INSTAGRAM_REVIEW_MAX_DAYS = 60;
const STAGING_UNIFIED_APP = '1547928503809961';
const APP_ID = /^\d{5,32}$/u, SECRET = /^[a-f0-9]{32}$/iu, TOKEN = /^[A-Za-z0-9_-]{32,128}$/u;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const fail = code => { throw new Error(code); };
const callbackFor = origin => origin + '/api/integrations/instagram/callback';

export function instagramReadiness(values, origin) {
  return { appId: APP_ID.test(values.INSTAGRAM_APP_ID ?? ''),
    appSecret: SECRET.test(values.INSTAGRAM_APP_SECRET ?? ''),
    callback: values.INSTAGRAM_REDIRECT_URI === callbackFor(origin),
    loginMode: !values.INSTAGRAM_LOGIN_MODE };
}
export function whatsappReadiness(values) {
  return { enabled: values.FANMIND_WHATSAPP_ENABLED === 'true',
    workspace: UUID.test(values.FANMIND_WHATSAPP_WORKSPACE_ID ?? ''),
    appSecret: SECRET.test(values.WHATSAPP_CLOUD_APP_SECRET ?? ''),
    webhook: TOKEN.test(values.WHATSAPP_CLOUD_WEBHOOK_VERIFY_TOKEN ?? '') };
}

export function facebookLoginReadiness(values, origin) {
  return { appId: APP_ID.test(values.FACEBOOK_APP_ID ?? ''),
    appSecret: SECRET.test(values.FACEBOOK_APP_SECRET ?? ''),
    callback: values.FACEBOOK_REDIRECT_URI === origin + '/api/integrations/facebook/callback',
    webhook: TOKEN.test(values.FACEBOOK_WEBHOOK_VERIFY_TOKEN ?? '') };
}
export function facebookChannelReadiness(values) {
  return { enabled: values.FANMIND_FACEBOOK_ENABLED === 'true',
    workspace: UUID.test(values.FANMIND_FACEBOOK_WORKSPACE_ID ?? '') };
}

// Same rule as src/lib/channelAvailability.mjs; a test keeps both together.
export function instagramReviewState(values, now = Date.now()) {
  const id = values.FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID, until = values.FANMIND_INSTAGRAM_REVIEW_UNTIL;
  if (id === undefined && until === undefined) return 'none';
  const own = String(values.FANMIND_INSTAGRAM_WORKSPACE_ID ?? '').trim().toLowerCase();
  return reviewPeriodState(id, until, own, values.FANMIND_INSTAGRAM_ENABLED === 'true', now);
}
// State of one review entry: at most INSTAGRAM_REVIEW_MAX_DAYS through the named UTC day.
function reviewPeriodState(id, until, own, switchedOn, now) {
  const extra = String(id ?? '').trim().toLowerCase(), date = String(until ?? '').trim();
  const end = /^\d{4}-\d{2}-\d{2}$/u.test(date) ? Date.parse(date + 'T00:00:00Z') : NaN;
  if (!UUID.test(extra) || extra === own || !Number.isFinite(end) || new Date(end).toISOString().slice(0, 10) !== date) return 'invalid';
  const days = (end - Math.floor(now / 86_400_000) * 86_400_000) / 86_400_000;
  if (days < 0) return 'expired';
  if (days > INSTAGRAM_REVIEW_MAX_DAYS) return 'invalid';
  // Without a switched-on channel limited to one workspace it has no effect.
  return switchedOn && UUID.test(own) ? 'active' : 'none';
}
// Only stored review names are cleared, so other plans stay as they were.
const clearedReview = values => Object.fromEntries(INSTAGRAM_REVIEW_FIELDS.filter(n => values[n] !== undefined).map(n => [n, undefined]));

export function instagramChannelReadiness(values) {
  return { enabled: values.FANMIND_INSTAGRAM_ENABLED === 'true',
    workspace: UUID.test(values.FANMIND_INSTAGRAM_WORKSPACE_ID ?? ''),
    ...(values.FANMIND_INSTAGRAM_WORKSPACE_ID === 'all' ? { allWorkspaces: true } : {}),
    ...(instagramReviewState(values) !== 'none' ? { reviewWorkspace: instagramReviewState(values) } : {}) };
}

// Replying switched on without one valid workspace reaches every workspace that
// can receive (src/lib/metaReplyPolicy.mjs), so receiving must not be widened then.
const replyUnlimited = values => String(values.FANMIND_META_REPLY_ENABLED ?? '').trim() === 'true' &&
  !UUID.test(String(values.FANMIND_META_REPLY_WORKSPACE_ID ?? '').trim());

// Returns the managed names and their target values (undefined means "remove").
export function channelPlan(action, values, input, { origin, replaceUnified = false, encryptionValid, now = Date.now() }) {
  if (action === 'disable-whatsapp') return Object.fromEntries(WHATSAPP_FIELDS.map(n => [n, undefined]));
  // Switching off needs no prerequisite. Login settings and connections stay.
  if (action === 'disable-instagram') return { ...Object.fromEntries(INSTAGRAM_CHANNEL_FIELDS.map(n => [n, undefined])), ...clearedReview(values) };
  if (action === 'disable-facebook') return Object.fromEntries(FACEBOOK_CHANNEL_FIELDS.map(n => [n, undefined]));
  if (action === 'remove-instagram-review-workspace') return Object.fromEntries(INSTAGRAM_REVIEW_FIELDS.map(n => [n, undefined]));
  // The way back from "all" only narrows, so it needs no key or login setting.
  // It never switches the channel on and never replaces another workspace.
  if (action === 'limit-instagram-to-one-workspace') {
    if (values.FANMIND_INSTAGRAM_ENABLED !== 'true') fail('instagram_not_enabled');
    if (!UUID.test(input.instagramWorkspaceId ?? '')) fail('channel_input_invalid');
    const stored = values.FANMIND_INSTAGRAM_WORKSPACE_ID;
    if (![undefined, 'all', input.instagramWorkspaceId].includes(stored)) fail('instagram_channel_configuration_conflict');
    // "Back to one workspace" means one: a review entry never comes back by itself.
    return { FANMIND_INSTAGRAM_ENABLED: 'true', FANMIND_INSTAGRAM_WORKSPACE_ID: input.instagramWorkspaceId, ...clearedReview(values) };
  }
  if (action === 'remove-instagram-login') {
    // The reviewed Unified setup is not touched by this action.
    if (values.INSTAGRAM_LOGIN_MODE) fail('instagram_unified_active');
    return Object.fromEntries(INSTAGRAM_LOGIN_FIELDS.map(n => [n, undefined]));
  }
  if (![...CHANNEL_ACTIONS, ...INSTAGRAM_SWITCH_ACTIONS, ...FACEBOOK_SWITCH_ACTIONS].includes(action)) fail('channel_action_invalid');
  // Both channels store encrypted tokens. Never generate or replace the key here.
  if (encryptionValid !== true) fail('encryption_key_missing');
  if (!values.SUPABASE_SERVICE_ROLE_KEY) fail('service_key_missing');
  let desired;
  if (action === 'enable-facebook') {
    if (!Object.values(facebookLoginReadiness(values, origin)).every(Boolean)) fail('facebook_login_incomplete');
    if (!UUID.test(input.facebookWorkspaceId ?? '')) fail('channel_input_invalid');
    // Always exactly one workspace; another stored one is never replaced.
    desired = { FANMIND_FACEBOOK_ENABLED: 'true', FANMIND_FACEBOOK_WORKSPACE_ID: input.facebookWorkspaceId };
    if (values.FANMIND_FACEBOOK_WORKSPACE_ID && values.FANMIND_FACEBOOK_WORKSPACE_ID !== input.facebookWorkspaceId) fail('facebook_channel_configuration_conflict');
  } else if (action === 'enable-instagram') {
    if (values.INSTAGRAM_LOGIN_MODE) fail('instagram_unified_active');
    if (!Object.values(instagramReadiness(values, origin)).every(Boolean)) fail('instagram_login_incomplete');
    if (!UUID.test(input.instagramWorkspaceId ?? '')) fail('channel_input_invalid');
    // Always exactly one workspace; another stored one is never replaced.
    desired = { FANMIND_INSTAGRAM_ENABLED: 'true', FANMIND_INSTAGRAM_WORKSPACE_ID: input.instagramWorkspaceId };
    if (values.FANMIND_INSTAGRAM_WORKSPACE_ID && values.FANMIND_INSTAGRAM_WORKSPACE_ID !== input.instagramWorkspaceId) fail('instagram_channel_configuration_conflict');
    // Switching on never revives a left-over review entry.
    if (values.FANMIND_INSTAGRAM_ENABLED !== 'true') Object.assign(desired, clearedReview(values));
  } else if (action === 'allow-instagram-review-workspace') {
    if (values.INSTAGRAM_LOGIN_MODE) fail('instagram_unified_active');
    if (!Object.values(instagramReadiness(values, origin)).every(Boolean)) fail('instagram_login_incomplete');
    const own = String(values.FANMIND_INSTAGRAM_WORKSPACE_ID ?? '');
    if (values.FANMIND_INSTAGRAM_ENABLED !== 'true' || !UUID.test(own)) fail('instagram_not_limited_to_one_workspace');
    if (replyUnlimited(values)) fail('instagram_review_reply_not_limited');
    const id = input.instagramReviewWorkspaceId ?? '', until = input.instagramReviewUntil ?? '';
    if (!UUID.test(id)) fail('channel_input_invalid');
    if (id.toLowerCase() === own.toLowerCase()) fail('instagram_review_workspace_is_own');
    desired = { FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID: id, FANMIND_INSTAGRAM_REVIEW_UNTIL: until };
    if (instagramReviewState({ ...values, ...desired }, now) !== 'active') fail('instagram_review_until_invalid');
    // The date of the same workspace may change; another one has to be removed first.
    const stored = values.FANMIND_INSTAGRAM_REVIEW_WORKSPACE_ID;
    if (stored && stored !== id) fail('instagram_review_configuration_conflict');
  } else if (action === 'open-instagram-for-all') {
    if (values.INSTAGRAM_LOGIN_MODE) fail('instagram_unified_active');
    if (!Object.values(instagramReadiness(values, origin)).every(Boolean)) fail('instagram_login_incomplete');
    // Only from the tested state: switched on for exactly one workspace.
    if (values.FANMIND_INSTAGRAM_ENABLED !== 'true' || !UUID.test(values.FANMIND_INSTAGRAM_WORKSPACE_ID ?? '')) fail('instagram_not_limited_to_one_workspace');
    if (replyUnlimited(values)) fail('instagram_open_reply_not_limited');
    desired = { FANMIND_INSTAGRAM_ENABLED: 'true', FANMIND_INSTAGRAM_WORKSPACE_ID: 'all', ...clearedReview(values) };
  } else if (action === 'configure-instagram-login') {
    if (!APP_ID.test(input.instagramAppId ?? '') || !SECRET.test(input.instagramAppSecret ?? '')) fail('channel_input_invalid');
    desired = { INSTAGRAM_APP_ID: input.instagramAppId, INSTAGRAM_APP_SECRET: input.instagramAppSecret,
      INSTAGRAM_REDIRECT_URI: callbackFor(origin), INSTAGRAM_LOGIN_MODE: undefined, INSTAGRAM_UNIFIED_CONFIG_ID: undefined };
    const unified = replaceUnified && values.INSTAGRAM_LOGIN_MODE === 'unified' && values.INSTAGRAM_APP_ID === STAGING_UNIFIED_APP;
    if (!unified) {
      if (UNIFIED_FIELDS.some(n => values[n])) fail('instagram_existing_configuration_conflict');
      if (INSTAGRAM_LOGIN_FIELDS.some(n => values[n] && values[n] !== desired[n])) fail('instagram_existing_configuration_conflict');
    }
  } else {
    // The WhatsApp use case belongs to the same Meta app as Facebook.
    if (!SECRET.test(values.FACEBOOK_APP_SECRET ?? '')) fail('facebook_app_secret_missing');
    if (!TOKEN.test(input.whatsappVerifyToken ?? '') || !UUID.test(input.whatsappWorkspaceId ?? '')) fail('channel_input_invalid');
    desired = { FANMIND_WHATSAPP_ENABLED: 'true', FANMIND_WHATSAPP_WORKSPACE_ID: input.whatsappWorkspaceId,
      WHATSAPP_CLOUD_APP_SECRET: values.FACEBOOK_APP_SECRET, WHATSAPP_CLOUD_WEBHOOK_VERIFY_TOKEN: input.whatsappVerifyToken };
    if (WHATSAPP_FIELDS.some(n => n !== 'FANMIND_WHATSAPP_ENABLED' && values[n] && values[n] !== desired[n])) fail('whatsapp_existing_configuration_conflict');
  }
  return desired;
}

export function renderChannelConfiguration(original, overrides, plan) {
  let after = original;
  for (const [name, value] of Object.entries(plan)) {
    const pattern = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=.*(?:\\n|$)`, 'gm');
    const found = [...after.matchAll(pattern)].length;
    if (found > 1) fail('ambiguous_configuration');
    for (const override of overrides) {
      const inherited = parseEnv(override)[name];
      if (inherited !== undefined && inherited !== value) fail('override_conflict');
    }
    if (value === undefined) after = after.replace(pattern, '');
    else {
      const line = `${name}=${JSON.stringify(value)}\n`;
      after = found ? after.replace(pattern, () => line) : after + (after === '' || after.endsWith('\n') ? '' : '\n') + line;
    }
  }
  return after;
}

// Threads is Staging-only, so these actions are deliberately not in
// CHANNEL_ACTIONS, which Production shares.
export const THREADS_ACTIONS = ['configure-threads','disable-threads'];
const TOKEN_KEY = /^[a-f0-9]{64}$/iu;
const workspaces = values => (values.FANMIND_SOCIAL_PILOT_WORKSPACE_IDS ?? '').split(',').map(v => v.trim()).filter(Boolean);
export function threadsReadiness(values, { origin, project }) {
  return { enabled: values.FANMIND_SOCIAL_PILOT_ENABLED === 'true' && values.FANMIND_THREADS_PILOT_APPROVED === 'true',
    workspace: workspaces(values).length > 0 && workspaces(values).every(id => UUID.test(id)),
    appId: APP_ID.test(values.FANMIND_THREADS_CLIENT_ID ?? ''), appSecret: SECRET.test(values.FANMIND_THREADS_CLIENT_SECRET ?? ''),
    tokenKey: TOKEN_KEY.test(values.FANMIND_SOCIAL_TOKEN_KEY ?? ''),
    target: values.FANMIND_APP_URL === origin && values.FANMIND_SOCIAL_STAGING_PROJECT_REF === project };
}
export function threadsPlan(action, values, input, { origin, project, connectionsPresent = true, generateKey }) {
  // Only the approval goes. The app secret and the token key stay, so that
  // disconnecting and Meta's signed deletion requests keep working.
  if (action === 'disable-threads') return { FANMIND_THREADS_PILOT_APPROVED: undefined };
  if (action !== 'configure-threads') fail('channel_action_invalid');
  if (!values.SUPABASE_SERVICE_ROLE_KEY) fail('service_key_missing');
  if (!APP_ID.test(input.threadsAppId ?? '') || !SECRET.test(input.threadsAppSecret ?? '') || !UUID.test(input.threadsWorkspaceId ?? '')) fail('channel_input_invalid');
  // Meta gives Threads its own ID and secret beside those of the app.
  if ([values.FACEBOOK_APP_ID, values.INSTAGRAM_APP_ID].includes(input.threadsAppId) ||
      [values.FACEBOOK_APP_SECRET, values.INSTAGRAM_APP_SECRET].includes(input.threadsAppSecret)) fail('threads_identity_invalid');
  // The shared switch must not wake an older X or TikTok approval with it.
  if (values.FANMIND_SOCIAL_PILOT_ENABLED !== 'true' &&
      [values.FANMIND_X_PILOT_APPROVED, values.FANMIND_TIKTOK_PILOT_APPROVED].includes('true')) fail('threads_other_pilot_dormant');
  let key = values.FANMIND_SOCIAL_TOKEN_KEY;
  if (!key) {
    if (connectionsPresent !== false) fail('existing_tokens_require_key_recovery');
    key = generateKey();
  }
  if (!TOKEN_KEY.test(key)) fail('threads_token_key_invalid');
  const allowed = workspaces(values);
  const desired = { FANMIND_APP_URL: origin, FANMIND_SOCIAL_STAGING_PROJECT_REF: project,
    FANMIND_SOCIAL_PILOT_WORKSPACE_IDS: allowed.includes(input.threadsWorkspaceId) ? values.FANMIND_SOCIAL_PILOT_WORKSPACE_IDS : input.threadsWorkspaceId,
    FANMIND_THREADS_CLIENT_ID: input.threadsAppId };
  if (Object.entries(desired).some(([name, value]) => values[name] && values[name] !== value)) fail('threads_existing_configuration_conflict');
  // A renewed secret of the same Threads app may replace the old one.
  return { ...desired, FANMIND_THREADS_CLIENT_SECRET: input.threadsAppSecret, FANMIND_SOCIAL_TOKEN_KEY: key,
    FANMIND_SOCIAL_PILOT_ENABLED: 'true', FANMIND_THREADS_PILOT_APPROVED: 'true' };
}

// Replying by click, Staging only and always limited to one workspace.
export const META_REPLY_ACTIONS = ['enable-meta-reply','disable-meta-reply'];
export const META_REPLY_FIELDS = ['FANMIND_META_REPLY_ENABLED','FANMIND_META_REPLY_WORKSPACE_ID'];
// Production only: one further workspace while Meta reviews the app.
export const META_REPLY_REVIEW_ACTIONS = ['allow-meta-reply-review-workspace','remove-meta-reply-review-workspace'];
export const META_REPLY_REVIEW_FIELDS = ['FANMIND_META_REPLY_REVIEW_WORKSPACE_ID','FANMIND_META_REPLY_REVIEW_UNTIL'];
// Same rule as src/lib/metaReplyPolicy.mjs; a test keeps both together.
export function metaReplyReviewState(values, now = Date.now()) {
  const id = values.FANMIND_META_REPLY_REVIEW_WORKSPACE_ID, until = values.FANMIND_META_REPLY_REVIEW_UNTIL;
  if (id === undefined && until === undefined) return 'none';
  const own = String(values.FANMIND_META_REPLY_WORKSPACE_ID ?? '').trim().toLowerCase();
  return reviewPeriodState(id, until, own, String(values.FANMIND_META_REPLY_ENABLED ?? '').trim() === 'true', now);
}
const clearedReplyReview = values => Object.fromEntries(META_REPLY_REVIEW_FIELDS.filter(n => values[n] !== undefined).map(n => [n, undefined]));
export function metaReplyReadiness(values) {
  return { enabled: values.FANMIND_META_REPLY_ENABLED === 'true',
    workspace: UUID.test(values.FANMIND_META_REPLY_WORKSPACE_ID ?? ''),
    ...(metaReplyReviewState(values) !== 'none' ? { reviewWorkspace: metaReplyReviewState(values) } : {}) };
}
export function metaReplyPlan(action, values, input, { encryptionValid, now = Date.now() } = {}) {
  // Switching off needs no prerequisite. The send log and connections stay.
  if (action === 'disable-meta-reply') return { ...Object.fromEntries(META_REPLY_FIELDS.map(n => [n, undefined])), ...clearedReplyReview(values) };
  if (action === 'remove-meta-reply-review-workspace') return Object.fromEntries(META_REPLY_REVIEW_FIELDS.map(n => [n, undefined]));
  if (action !== 'enable-meta-reply' && action !== 'allow-meta-reply-review-workspace') fail('channel_action_invalid');
  // Replies read the stored, encrypted tokens. Never generate a key here.
  if (encryptionValid !== true) fail('encryption_key_missing');
  if (!values.SUPABASE_SERVICE_ROLE_KEY) fail('service_key_missing');
  if (action === 'allow-meta-reply-review-workspace') {
    const own = String(values.FANMIND_META_REPLY_WORKSPACE_ID ?? '');
    if (values.FANMIND_META_REPLY_ENABLED !== 'true' || !UUID.test(own)) fail('meta_reply_not_limited_to_one_workspace');
    const id = input.metaReplyReviewWorkspaceId ?? '', until = input.metaReplyReviewUntil ?? '';
    if (!UUID.test(id)) fail('channel_input_invalid');
    if (id.toLowerCase() === own.toLowerCase()) fail('meta_reply_review_workspace_is_own');
    const desired = { FANMIND_META_REPLY_REVIEW_WORKSPACE_ID: id, FANMIND_META_REPLY_REVIEW_UNTIL: until };
    if (metaReplyReviewState({ ...values, ...desired }, now) !== 'active') fail('meta_reply_review_until_invalid');
    // The date of the same workspace may change; another one has to be removed first.
    const stored = values.FANMIND_META_REPLY_REVIEW_WORKSPACE_ID;
    if (stored && stored !== id) fail('meta_reply_review_configuration_conflict');
    return desired;
  }
  const workspace = input.metaReplyWorkspaceId;
  // Without a workspace the application would allow every workspace.
  if (!UUID.test(workspace ?? '')) fail('channel_input_invalid');
  if (values.FANMIND_META_REPLY_WORKSPACE_ID && values.FANMIND_META_REPLY_WORKSPACE_ID !== workspace) fail('meta_reply_configuration_conflict');
  // Switching on never revives a left-over review entry.
  return { FANMIND_META_REPLY_ENABLED: 'true', FANMIND_META_REPLY_WORKSPACE_ID: workspace,
    ...(values.FANMIND_META_REPLY_ENABLED !== 'true' ? clearedReplyReview(values) : {}) };
}

export function channelInput(control) {
  return { instagramAppId: control.CHANNEL_INSTAGRAM_APP_ID, instagramAppSecret: control.CHANNEL_INSTAGRAM_APP_SECRET,
    instagramWorkspaceId: control.CHANNEL_INSTAGRAM_WORKSPACE_ID,
    facebookWorkspaceId: control.CHANNEL_FACEBOOK_WORKSPACE_ID,
    instagramReviewWorkspaceId: control.CHANNEL_INSTAGRAM_REVIEW_WORKSPACE_ID,
    instagramReviewUntil: control.CHANNEL_INSTAGRAM_REVIEW_UNTIL,
    whatsappVerifyToken: control.CHANNEL_WHATSAPP_VERIFY_TOKEN, whatsappWorkspaceId: control.CHANNEL_WHATSAPP_WORKSPACE_ID,
    threadsAppId: control.CHANNEL_THREADS_APP_ID, threadsAppSecret: control.CHANNEL_THREADS_APP_SECRET, threadsWorkspaceId: control.CHANNEL_THREADS_WORKSPACE_ID,
    metaReplyWorkspaceId: control.CHANNEL_META_REPLY_WORKSPACE_ID,
    metaReplyReviewWorkspaceId: control.CHANNEL_META_REPLY_REVIEW_WORKSPACE_ID,
    metaReplyReviewUntil: control.CHANNEL_META_REPLY_REVIEW_UNTIL };
}

// Meta sends the verify token in the query string. Every HTTPS server block of
// the host must keep the webhook route out of the nginx logs.
export const nginxWhatsappLogBoundary = (configuration, host) => nginxRouteLogBoundary(configuration, host, '/api/webhooks/whatsapp');
export const nginxMetaLogBoundary = (configuration, host) => nginxRouteLogBoundary(configuration, host, '/api/webhooks/meta');

function nginxRouteLogBoundary(configuration, host, route) {
  const text = configuration.replace(/#[^\n]*/gu, '');
  const block = start => {
    let depth = 0;
    for (let i = text.indexOf('{', start); i >= 0 && i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}' && --depth === 0) return text.slice(start, i + 1);
    }
    return '';
  };
  const servers = [...text.matchAll(/(?<![\w$])server\s*\{/gu)].map(m => block(m.index)).filter(server =>
    /\blisten\s+[^;]*\b443\b/u.test(server) &&
    [...server.matchAll(/\bserver_name\s+([^;]+);/gu)].some(m => m[1].trim().split(/\s+/u).includes(host)));
  return servers.length > 0 && servers.every(server => {
    const location = server.match(new RegExp(`location\\s*=\\s*${route}\\s*\\{[^{}]*\\}`, 'u'))?.[0] ?? '';
    return /\baccess_log\s+off\s*;/u.test(location) && /\berror_log\s+\/dev\/null\s+crit\s*;/u.test(location);
  });
}

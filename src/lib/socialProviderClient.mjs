import { providerPolicy, SocialProviderError } from "./socialProviderPolicy.mjs";

// Fixed provider endpoints, no redirects, bounded response/timeout, no raw diagnostics.
// `classify` may turn a bounded error body into a fixed code; its text never leaves this module.
export async function boundedProviderJson(url, init, fetcher = fetch, classify = null) {
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetcher(url, { ...init, cache: "no-store", redirect: "error", signal: controller.signal });
    if (!response.ok && !classify) throw new SocialProviderError(response.status === 429 ? "rate_limited" : response.status === 401 ? "reconnect_required" : response.status === 402 || response.status === 403 ? "provider_access_required" : "provider_failed");
    if (!response.body) throw new SocialProviderError("provider_invalid");
    const reader = response.body.getReader(); const chunks = []; let bytes = 0;
    try {
      for (;;) { const { done, value } = await reader.read(); if (done) break;
        bytes += value.byteLength; if (bytes > 256000) throw new SocialProviderError("provider_invalid"); chunks.push(value); }
    } finally { await reader.cancel().catch(() => {}); }
    const text = Buffer.concat(chunks).toString("utf8");
    if (!response.ok) { let body = null; try { body = JSON.parse(text); } catch {} throw new SocialProviderError(classify(response.status, body)); }
    const value = text ? JSON.parse(text) : {};
    if (!value || typeof value !== "object" || Array.isArray(value) || value.error && value.error.code !== "ok" || value.errors?.length) throw new SocialProviderError("provider_invalid");
    return value;
  } catch (error) { if (error instanceof SocialProviderError) throw error; throw new SocialProviderError("provider_failed"); }
  finally { clearTimeout(timer); }
}
function tokenForm(config, params) {
  const body = new URLSearchParams(params);
  const headers = { "Content-Type": "application/x-www-form-urlencoded" };
  if (config.provider === "x") headers.Authorization = `Basic ${Buffer.from(`${encodeURIComponent(config.clientId)}:${encodeURIComponent(config.clientSecret)}`).toString("base64")}`;
  else { body.set("client_key", config.clientId); body.set("client_secret", config.clientSecret); }
  return { method: "POST", headers, body: body.toString() };
}
export async function exchangeSocialToken(config, code, verifier, fetcher = fetch) {
  if (typeof code !== "string" || !code || code.length > 4096) throw new SocialProviderError("oauth_invalid");
  if (config.provider === "threads") return exchangeThreadsToken(config, code, fetcher);
  const params = { grant_type: "authorization_code", code, redirect_uri: config.redirectUri };
  if (config.provider === "x") params.code_verifier = verifier;
  const value = await boundedProviderJson(providerPolicy(config.provider).token, tokenForm(config, params), fetcher);
  return normalizeOrRevoke(config, value, fetcher);
}
export async function refreshSocialToken(config, token, fetcher = fetch) {
  if (config.provider === "threads") {
    // Meta cannot refresh an expired token; only a new login helps then.
    if (Date.parse(token.expiresAt) <= Date.now()) throw new SocialProviderError("reconnect_required");
    const url = new URL("https://graph.threads.com/refresh_access_token");
    url.searchParams.set("grant_type", "th_refresh_token"); url.searchParams.set("access_token", token.accessToken);
    return normalizeThreadsToken(await boundedProviderJson(url, {}, fetcher, threadsErrorCode));
  }
  if (!token.refreshToken || token.refreshExpiresAt && Date.parse(token.refreshExpiresAt) <= Date.now()) throw new SocialProviderError("reconnect_required");
  const value = await boundedProviderJson(providerPolicy(config.provider).token, tokenForm(config, { grant_type: "refresh_token", refresh_token: token.refreshToken }), fetcher);
  // Do not guess scope, identity or refresh rotation after an incomplete response.
  return normalizeOrRevoke(config, value, fetcher);
}
async function normalizeOrRevoke(config, value, fetcher) {
  try { return normalizeToken(config.provider, value); }
  catch (error) {
    if (typeof value.access_token !== "string" || !value.access_token || value.access_token.length > 8192) throw new SocialProviderError("provider_cleanup_required");
    try { await revokeSocialToken(config, { accessToken: value.access_token }, fetcher); }
    catch { throw new SocialProviderError("provider_cleanup_required"); }
    throw error;
  }
}
function normalizeToken(provider, value) {
  const scopes = typeof value.scope === "string" ? value.scope.split(/[ ,]+/).filter(Boolean) : [];
  if (typeof value.access_token !== "string" || !value.access_token || value.access_token.length > 8192
    || typeof value.refresh_token !== "string" || !value.refresh_token || value.refresh_token.length > 8192
    || value.token_type?.toLowerCase() !== "bearer" || !Number.isInteger(value.expires_in) || value.expires_in < 60 || value.expires_in > 31622400
    || !providerPolicy(provider).scopes.every(scope => scopes.includes(scope))
    || scopes.some(scope => !providerPolicy(provider).scopes.includes(scope))
    || provider === "tiktok" && (typeof value.open_id !== "string" || !value.open_id || !Number.isInteger(value.refresh_expires_in) || value.refresh_expires_in <= 0)) throw new SocialProviderError("provider_scope_invalid");
  return { accessToken: value.access_token, refreshToken: value.refresh_token, scopes, openId: value.open_id ?? null,
    expiresAt: new Date(Date.now() + value.expires_in * 1000).toISOString(),
    refreshExpiresAt: value.refresh_expires_in ? new Date(Date.now() + value.refresh_expires_in * 1000).toISOString() : null };
}
export async function readSocialProfile(config, token, fetcher = fetch) {
  const tiktok = config.provider === "tiktok";
  const result = await boundedProviderJson(providerPolicy(config.provider).profile, { headers: { Authorization: `Bearer ${token.accessToken}` } }, fetcher,
    config.provider === "threads" ? threadsErrorCode : null);
  const user = config.provider === "threads" ? result : config.provider === "x" ? result.data : result.data?.user;
  const id = tiktok ? user?.open_id : user?.id;
  const name = tiktok ? user?.display_name : user?.username;
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) || typeof name !== "string" || !name || name.length > 200
    || config.provider === "threads" && !/^[0-9]{1,32}$/.test(id)
    || tiktok && id !== token.openId) throw new SocialProviderError("provider_identity_invalid");
  return { id, name };
}
export async function revokeSocialToken(config, token, fetcher = fetch) {
  // Never claim a revocation the provider does not offer. The user removes the app on the platform.
  if (!providerPolicy(config.provider).revoke) throw new SocialProviderError("provider_cleanup_required");
  await boundedProviderJson(providerPolicy(config.provider).revoke, tokenForm(config, { token: token.accessToken }), fetcher);
}
export async function readXDirectMessages(token, ownId, fetcher = fetch) {
  if (typeof ownId !== "string" || !/^[0-9]{1,32}$/.test(ownId)) throw new SocialProviderError("provider_identity_invalid");
  const url = new URL("https://api.x.com/2/dm_events");
  url.searchParams.set("max_results", "20"); url.searchParams.set("event_types", "MessageCreate");
  url.searchParams.set("dm_event.fields", "id,text,event_type,created_at,dm_conversation_id,sender_id");
  const value = await boundedProviderJson(url, { headers: { Authorization: `Bearer ${token.accessToken}` } }, fetcher);
  if (value.data !== undefined && !Array.isArray(value.data) || (value.data?.length ?? 0) > 20) throw new SocialProviderError("provider_invalid");
  const messages = []; let skipped = 0;
  for (const event of value.data ?? []) {
    // Never mix group participants or provider-observed outbound text into Creator learning.
    // X's integration guide defines one-to-one IDs as smaller-user-id/larger-user-id
    // joined by a hyphen. participant_ids belongs to membership events, not normal DMs.
    const pair = typeof event.dm_conversation_id === "string" ? /^([0-9]{1,32})-([0-9]{1,32})$/.exec(event.dm_conversation_id) : null;
    const participants = pair ? pair.slice(1) : [];
    if (event.event_type !== "MessageCreate" || !pair || BigInt(participants[0]) >= BigInt(participants[1])
      || !participants.includes(ownId) || !participants.includes(event.sender_id) || event.sender_id === ownId
      || event.participant_ids !== undefined && (!Array.isArray(event.participant_ids) || event.participant_ids.length !== 2 || !participants.every(id => event.participant_ids.includes(id)))
      || ![event.id, event.sender_id, event.dm_conversation_id].every(id => typeof id === "string" && /^[0-9-]{1,128}$/.test(id))
      || typeof event.text !== "string" || !event.text.trim() || event.text.length > 10000
      || typeof event.created_at !== "string" || !Number.isFinite(Date.parse(event.created_at))) { skipped++; continue; }
    if (messages.some(message => message.id === event.id)) { skipped++; continue; }
    messages.push({ id: event.id, senderId: event.sender_id, conversationId: event.dm_conversation_id,
      text: event.text, receivedAt: event.created_at, openUrl: "https://x.com/messages" });
  }
  return { messages, skipped, hasMore: Boolean(value.meta?.next_token) };
}

// Threads (Meta): graph error codes arrive with HTTP 400/403, so the status alone is ambiguous.
function threadsErrorCode(status, body) {
  const code = body?.error?.code;
  if (status === 429 || [4, 17, 32, 613].includes(code)) return "rate_limited";
  if (status === 401 || code === 190) return "reconnect_required";
  if (status === 403 || code === 10 || Number.isInteger(code) && code >= 200 && code <= 299) return "provider_access_required";
  return "provider_failed";
}
function normalizeThreadsToken(value) {
  if (typeof value.access_token !== "string" || !value.access_token || value.access_token.length > 8192
    || value.token_type !== undefined && String(value.token_type).toLowerCase() !== "bearer"
    || !Number.isInteger(value.expires_in) || value.expires_in < 60 || value.expires_in > 31622400) throw new SocialProviderError("provider_cleanup_required");
  // Meta does not return the granted scopes here. A missing one shows up as a denied read, not as a guess.
  return { accessToken: value.access_token, refreshToken: null, scopes: null, openId: null,
    expiresAt: new Date(Date.now() + value.expires_in * 1000).toISOString(), refreshExpiresAt: null };
}
async function exchangeThreadsToken(config, code, fetcher) {
  const body = new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, grant_type: "authorization_code",
    redirect_uri: config.redirectUri, code: code.replace(/#_$/, "") });
  const short = await boundedProviderJson(providerPolicy("threads").token, { method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() }, fetcher, threadsErrorCode);
  // From here on the approval exists at Meta and cannot be withdrawn by FanMind.
  if (typeof short.access_token !== "string" || !short.access_token || short.access_token.length > 8192) throw new SocialProviderError("provider_cleanup_required");
  const url = new URL("https://graph.threads.com/access_token");
  url.searchParams.set("grant_type", "th_exchange_token"); url.searchParams.set("client_secret", config.clientSecret);
  url.searchParams.set("access_token", short.access_token);
  try { return normalizeThreadsToken(await boundedProviderJson(url, {}, fetcher, threadsErrorCode)); }
  catch { throw new SocialProviderError("provider_cleanup_required"); }
}
const THREADS_POSTS = 5, THREADS_ITEMS = 20;
function threadsPermalink(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && ["www.threads.com", "threads.com", "www.threads.net", "threads.net"].includes(url.hostname)
      && !url.port && !url.username && !url.password) return url.href;
  } catch {}
  return null;
}
// Replies below the five latest own posts plus mentions. One bounded pass, no paging, no writes.
export async function readThreadsReplies(token, ownId, ownName, fetcher = fetch) {
  if (typeof ownId !== "string" || !/^[0-9]{1,32}$/.test(ownId)) throw new SocialProviderError("provider_identity_invalid");
  const get = async (path, params) => {
    const url = new URL(`https://graph.threads.com/v1.0/${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    const value = await boundedProviderJson(url, { headers: { Authorization: `Bearer ${token.accessToken}` } }, fetcher, threadsErrorCode);
    if (!Array.isArray(value.data)) throw new SocialProviderError("provider_invalid");
    return { data: value.data, more: Boolean(value.paging?.next) };
  };
  const posts = await get(`${ownId}/threads`, { fields: "id", limit: String(THREADS_POSTS) });
  const postIds = posts.data.slice(0, THREADS_POSTS).map(post => post?.id);
  if (!postIds.every(id => typeof id === "string" && /^[0-9]{1,32}$/.test(id))) throw new SocialProviderError("provider_invalid");
  const fields = "id,text,username,permalink,timestamp";
  const [mentions, ...conversations] = await Promise.all([
    // Mentions need their own approval; replies stay readable without it.
    get(`${ownId}/mentions`, { fields }).catch(error => { if (error.code === "provider_access_required") return null; throw error; }),
    ...postIds.map(id => get(`${id}/conversation`, { fields: `${fields},is_reply_owned_by_me,hide_status`, reverse: "true" })),
  ]);
  const found = new Map(); let skipped = 0;
  const own = String(ownName ?? "").toLowerCase();
  const collect = (entries, kind) => {
    for (const entry of entries) {
      if (found.has(entry?.id)) continue;
      const time = typeof entry?.timestamp === "string" ? Date.parse(entry.timestamp) : NaN;
      if (typeof entry?.id !== "string" || !/^[0-9]{1,32}$/.test(entry.id) || entry.is_reply_owned_by_me === true
        || typeof entry.username !== "string" || !/^[A-Za-z0-9._]{1,64}$/.test(entry.username) || entry.username.toLowerCase() === own
        || entry.hide_status !== undefined && !["NOT_HUSHED", "UNHUSHED"].includes(entry.hide_status)
        || typeof entry.text !== "string" || !entry.text.trim() || entry.text.length > 10000 || !Number.isFinite(time)) { skipped++; continue; }
      found.set(entry.id, { id: entry.id, kind, senderId: entry.username, text: entry.text, receivedAt: new Date(time).toISOString(),
        openUrl: threadsPermalink(entry.permalink) ?? "https://www.threads.com/" });
    }
  };
  for (const conversation of conversations) collect(conversation.data, "reply");
  collect(mentions?.data ?? [], "mention");
  const all = [...found.values()].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  return { messages: all.slice(0, THREADS_ITEMS), skipped, mentionsAvailable: mentions !== null,
    hasMore: all.length > THREADS_ITEMS || posts.more || [mentions, ...conversations].some(page => page?.more) };
}

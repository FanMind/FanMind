import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as crypto from 'node:crypto';
import ts from 'typescript';
import { stagingInstagramOAuthContinuation } from '../src/lib/instagramUnifiedPolicy.mjs';
import { OPERATOR_USER, OPERATOR_WORKSPACE, STAGING_ORIGIN, STAGING_AUTH_ORIGIN } from '../src/lib/stagingOperatorIdentity.mjs';

// Instagram Login (Production path, not Unified). Synthetic provider responses only.
const env = { INSTAGRAM_APP_ID: '12345678', INSTAGRAM_APP_SECRET: 'a'.repeat(32), INSTAGRAM_REDIRECT_URI: 'https://fanmind.ch/api/integrations/instagram/callback' };
const output = ts.transpileModule(readFileSync('src/lib/instagramIntegration.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function integration(fetchImpl, unified = false, extra = {}) {
  const exports = {};
  const deps = {
    'node:crypto': crypto,
    '@/lib/instagramUnifiedPolicy.mjs': { instagramUnifiedEnabled: () => unified },
    '@/lib/metaIntegrationPolicy.mjs': { META_GRAPH_API_VERSION: 'v25.0' },
    '@/lib/metaRuntimeConfigPolicy.mjs': { isUsableMetaAppId: x => Boolean(x), isUsableMetaAppSecret: x => Boolean(x), normalizeMetaRuntimeValue: x => x, normalizeMetaCallbackUrl: x => x },
    '@/lib/metaProviderErrorPolicy.mjs': { sanitizeMetaProviderError: () => ({}) },
    ...extra,
  };
  runInNewContext(output, { exports, require: n => deps[n] ?? {}, process: { env }, fetch: fetchImpl, URL, URLSearchParams, Response, AbortSignal, Buffer, console: { error() {} } });
  return exports;
}
const profile = { id: '555', user_id: '17840000000000001', username: 'synthetic' };

test('Instagram Login accepts the documented and the flat code-exchange response', async () => {
  for (const body of [{ data: [{ access_token: 'synthetic', user_id: '1020' }] }, { access_token: 'synthetic', user_id: '1020' }]) {
    const token = await integration(async () => Response.json(body)).exchangeInstagramCode('code');
    assert.equal(token.accessToken, 'synthetic');
    assert.equal(token.userId, '1020');
  }
});
test('Instagram Login stores the professional account ID although the token ID is app-scoped', async () => {
  const api = integration(async () => Response.json(profile));
  const result = await api.fetchInstagramProfile({ accessToken: 'synthetic', userId: '1020', expiresIn: null });
  assert.equal(result.userId, '17840000000000001');
});
test('Instagram Login still refuses error, empty and incomplete responses', async () => {
  for (const [body, status] of [[{ data: [] }, 200], [{ error: { code: 100 } }, 400], [null, 200]]) {
    const api = integration(async () => Response.json(body, { status }));
    await assert.rejects(api.exchangeInstagramCode('code'));
    await assert.rejects(api.fetchInstagramProfile({ accessToken: 'synthetic', userId: '1020', expiresIn: null }));
  }
});
const token = { accessToken: 'synthetic', userId: '1020', expiresIn: null };

test('Instagram Login reads /me in the documented data form and in the flat form', async () => {
  for (const body of [{ data: [profile] }, profile]) {
    const result = await integration(async () => Response.json(body)).fetchInstagramProfile(token);
    assert.equal(result.userId, '17840000000000001');
    assert.equal(result.username, 'synthetic');
  }
});
test('Instagram Login never stores the app-scoped id when user_id is missing', async () => {
  const incomplete = { id: '1020', username: 'synthetic' };
  for (const body of [incomplete, { data: [incomplete] }]) {
    const api = integration(async () => Response.json(body));
    await assert.rejects(api.fetchInstagramProfile(token));
  }
});
test('Unified still requires the assigned account ID and username', async () => {
  const assigned = { accessToken: 'synthetic', userId: '12345678', expiresIn: null };
  const own = { id: '12345678', username: 'fanmind.crm' };
  const read = body => integration(async () => Response.json(body), true).fetchInstagramProfile(assigned);
  assert.equal((await read(own)).userId, '12345678');
  await assert.rejects(read({ ...own, id: '87654321' }));
  await assert.rejects(read({ ...own, username: 'foreign' }));
});

// Operator test site: session cookies are SameSite=Strict, so the return from
// instagram.com arrives without them and needs the same-origin continuation.
const staging = { FANMIND_RUNTIME_ENVIRONMENT: 'staging', NEXT_PUBLIC_APP_URL: STAGING_ORIGIN, NEXT_PUBLIC_SUPABASE_URL: STAGING_AUTH_ORIGIN, FANMIND_STAGING_OPERATOR_SESSION_ENABLED: 'true', INSTAGRAM_APP_ID: '12345678', INSTAGRAM_APP_SECRET: 'a'.repeat(32), INSTAGRAM_REDIRECT_URI: STAGING_ORIGIN + '/api/integrations/instagram/callback' };
const operatorState = { userId: OPERATOR_USER, workspaceId: OPERATOR_WORKSPACE, connectionType: 'instagram_messages' };
const callback = (query = 'code=synthetic&state=signed') => new Request(staging.INSTAGRAM_REDIRECT_URI + '?' + query);

test('Instagram Login renders the continuation only for the Operator test callback', async () => {
  const response = stagingInstagramOAuthContinuation(callback('code=%22%3E%3Cscript%3E&state=signed'), staging, operatorState);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('cache-control'), 'no-store, private');
  assert.match(response.headers.get('content-security-policy'), /form-action 'self'/);
  const html = await response.text();
  assert.doesNotMatch(html, /<script\b/iu);
  assert.match(html, /name="same_site_continue" value="1"/);
  for (const patch of [{ FANMIND_RUNTIME_ENVIRONMENT: 'production' }, { NEXT_PUBLIC_APP_URL: 'https://fanmind.ch' }, { FANMIND_STAGING_OPERATOR_SESSION_ENABLED: 'false' }, { INSTAGRAM_REDIRECT_URI: 'https://fanmind.ch/api/integrations/instagram/callback' }, { INSTAGRAM_LOGIN_MODE: 'unified' }, { INSTAGRAM_LOGIN_MODE: 'other' }]) {
    assert.equal(stagingInstagramOAuthContinuation(callback(), { ...staging, ...patch }, operatorState), null);
  }
  for (const state of [null, { ...operatorState, userId: 'foreign' }, { ...operatorState, workspaceId: 'foreign' }]) {
    assert.equal(stagingInstagramOAuthContinuation(callback(), staging, state), null);
  }
  for (const query of ['code=x', 'state=y', 'code=x&state=y&same_site_continue=1']) {
    assert.equal(stagingInstagramOAuthContinuation(callback(query), staging, operatorState), null);
  }
});

test('Instagram callback exchanges nothing without a session and rechecks user and workspace afterwards', async () => {
  let user = null, workspace = OPERATOR_WORKSPACE, role = 'owner', signed = operatorState, exchanges = 0;
  const exports = {};
  const deps = {
    '@/lib/instagramUnifiedPolicy.mjs': { stagingInstagramOAuthContinuation, instagramUnifiedEnabled: () => false },
    'next/navigation': { redirect: () => { throw Error('login'); } },
    '@/lib/demoMode': { areDemoConnectionsDisabled: () => false },
    '@/lib/channelAvailability.mjs': { isMetaChannelEnabled: () => true, isMetaChannelEnabledForWorkspace: () => true },
    '@/lib/metaIntegrationPolicy.mjs': { canManageMetaConnections: value => value === 'owner' },
    '@/lib/supabase/server': { getSupabaseServerUser: async () => ({ data: { user } }) },
    '@/lib/workspaceAuthorization': { requireActiveAuthorizedWorkspace: async () => ({ user, workspace: { id: workspace, role } }) },
    '@/lib/instagramIntegration': { verifyInstagramOAuthState: () => signed, exchangeInstagramCode: async () => { exchanges++; throw Error('synthetic stop'); } },
  };
  const source = readFileSync('src/app/api/integrations/instagram/callback/route.ts', 'utf8');
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: name => deps[name] ?? {}, process: { env: staging }, URL, Response, console: { error() {} } });
  const location = async query => (await exports.GET(callback(query))).headers.get('location');
  const continued = 'code=synthetic&state=signed&same_site_continue=1';

  assert.equal((await exports.GET(callback())).status, 200);
  await assert.rejects(exports.GET(callback(continued)), /login/);
  signed = null;
  await assert.rejects(exports.GET(callback()), /login/);
  user = { id: OPERATOR_USER };
  assert.match(await location(continued), /instagram_error=oauth/);
  signed = operatorState; user = { id: 'foreign' };
  assert.match(await location(continued), /instagram_error=oauth/);
  user = { id: OPERATOR_USER }; workspace = 'foreign';
  assert.match(await location(continued), /instagram_error=workspace/);
  workspace = OPERATOR_WORKSPACE; role = 'member';
  assert.match(await location(continued), /instagram_error=role/);
  assert.equal(exchanges, 0);
  role = 'owner';
  assert.match(await location(continued), /instagram_error=callback/);
  assert.equal(exchanges, 1);
});

// The callback passes on only the scopes of the latest request. Merging them with
// the stored ones happens in upsertMetaSocialConnection, so both real functions
// run together here; only the provider and the database are synthetic.
function connectFlow(rows) {
  const compile = code => ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const requested = [], context = { type: 'instagram_messages', subscribed: [], account: profile.user_id };
  const providerFetch = async (input, options) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/access_token')) return Response.json({ access_token: 'synthetic', user_id: '1020', expires_in: 60 });
    if (url.pathname.endsWith('/me')) return Response.json({ ...profile, user_id: context.account });
    assert.ok(url.pathname.endsWith('/subscribed_apps'), `Unexpected provider call: ${url.pathname}`);
    if (options.method === 'POST') { context.subscribed = url.searchParams.get('subscribed_fields').split(','); return Response.json({ success: true }); }
    return Response.json({ data: [{ subscribed_fields: context.subscribed }] });
  };
  const scopes = {};
  runInNewContext(compile(readFileSync('src/lib/instagramScopes.ts', 'utf8')), { exports: scopes });
  const api = integration(providerFetch, false, { '@/lib/instagramScopes': scopes });

  const source = ts.createSourceFile('server.ts', readFileSync('src/lib/supabase/server.ts', 'utf8'), ts.ScriptTarget.Latest, true);
  const names = new Set(['upsertInstagramSocialConnection', 'upsertMetaSocialConnection', 'socialConnectionError', 'normalizeOptionalText', 'normalizeIsoTimestamp']);
  const server = {};
  const matching = filters => rows.filter(row => filters.every(([name, value]) => row[name] === value));
  runInNewContext(compile(source.statements.filter(node => ts.isFunctionDeclaration(node) && names.has(node.name?.text)).map(node => node.getText(source)).join('\n')), {
    exports: server, SOCIAL_CONNECTION_SECRET_COLUMNS: '*', getServiceAccessToken: () => 'synthetic-service-key',
    postgrestSelect: async (table, key, columns, filters, limit, single) => ({ data: single ? matching(filters)[0] ?? null : matching(filters), error: null }),
    postgrestUpdate: async (table, values, key, filters) => ({ data: Object.assign(matching(filters)[0], values), error: null }),
    postgrestRequest: async (table, method, values) => { rows.push({ id: `connection-${rows.length + 1}`, ...values }); return { data: rows.at(-1), error: null }; },
  });

  const route = {}, user = { id: 'user-1' };
  const deps = {
    '@/lib/instagramUnifiedPolicy.mjs': { instagramUnifiedEnabled: () => false },
    'next/cache': { revalidatePath() {} },
    '@/lib/demoMode': { areDemoConnectionsDisabled: () => false },
    '@/lib/channelAvailability.mjs': { isMetaChannelEnabled: () => true, isMetaChannelEnabledForWorkspace: () => true },
    '@/lib/metaIntegrationPolicy.mjs': { canManageMetaConnections: () => true },
    '@/lib/metaInitialImport': { runMetaInitialImport: async () => 'not_needed' },
    '@/lib/facebookIntegration': { encryptToken: () => 'encrypted', isTokenEncryptionConfigured: () => true, tokenLastFour: () => 'fake' },
    '@/lib/workspaceAuthorization': { requireActiveAuthorizedWorkspace: async () => ({ user, workspace: { id: 'workspace-1', role: 'owner' } }) },
    '@/lib/instagramIntegration': { ...api, instagramStoredToken: token => token.accessToken, verifyInstagramOAuthState: () => ({ userId: user.id, workspaceId: 'workspace-1', connectionType: context.type }) },
    '@/lib/supabase/server': {
      getSupabaseServerUser: async () => ({ data: { user } }), updateInstagramWebhookSubscribed: async () => ({}),
      upsertInstagramSocialConnection: input => { requested.push([...input.scopes]); return server.upsertInstagramSocialConnection(input); },
    },
  };
  runInNewContext(compile(readFileSync('src/app/api/integrations/instagram/callback/route.ts', 'utf8')),
    { exports: route, require: name => deps[name] ?? {}, process: { env }, URL, Response, console: { error() {} } });
  return { context, requested, connect: async (type, account = profile.user_id) => {
    Object.assign(context, { type, account });
    return (await route.GET(new Request(env.INSTAGRAM_REDIRECT_URI + '?code=synthetic&state=signed'))).headers.get('location');
  } };
}
const basicScope = 'instagram_business_basic', messagesScope = 'instagram_business_manage_messages', commentsScope = 'instagram_business_manage_comments';

test('approving Instagram comments after messages keeps the stored message permission, in either order', async () => {
  for (const [first, second] of [['instagram_messages', 'instagram_comments'], ['instagram_comments', 'instagram_messages']]) {
    const rows = [], flow = connectFlow(rows);
    assert.match(await flow.connect(first), new RegExp(`connected=${first}`));
    assert.match(await flow.connect(second), new RegExp(`connected=${second}`));
    // The second callback alone knows only its own two scopes.
    assert.equal(flow.requested[1].length, 2);
    assert.equal(rows.length, 1);
    assert.deepEqual([...rows[0].scopes], [basicScope, commentsScope, messagesScope]);
    assert.deepEqual([...flow.context.subscribed].sort(), ['comments', 'messages']);
  }
});
test('Instagram permissions of another account or workspace are never merged', async () => {
  const foreign = { id: 'foreign', workspace_id: 'workspace-2', platform: 'instagram', page_id: '17840000000000002', external_account_id: '17840000000000002', status: 'connected', scopes: [messagesScope] };
  const former = { ...foreign, id: 'former', workspace_id: 'workspace-1', page_id: '17840000000000003', external_account_id: '17840000000000003', status: 'disconnected' };
  // Same account, other workspace: only the workspace filter keeps this row apart.
  const sameAccount = { ...foreign, id: 'same-account', page_id: profile.user_id, external_account_id: profile.user_id, status: 'disconnected' };
  const rows = [foreign, former, sameAccount], before = structuredClone(rows);
  assert.match(await connectFlow(rows).connect('instagram_comments'), /connected=instagram_comments/);
  assert.deepEqual(rows.slice(0, 3), before);
  assert.equal(rows.length, 4);
  assert.equal(rows[3].workspace_id, 'workspace-1');
  assert.deepEqual([...rows[3].scopes], [basicScope, commentsScope]);
});

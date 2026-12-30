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
function integration(fetchImpl, unified = false) {
  const exports = {};
  const deps = {
    'node:crypto': crypto,
    '@/lib/instagramUnifiedPolicy.mjs': { instagramUnifiedEnabled: () => unified },
    '@/lib/metaIntegrationPolicy.mjs': { META_GRAPH_API_VERSION: 'v25.0' },
    '@/lib/metaRuntimeConfigPolicy.mjs': { isUsableMetaAppId: x => Boolean(x), isUsableMetaAppSecret: x => Boolean(x), normalizeMetaRuntimeValue: x => x, normalizeMetaCallbackUrl: x => x },
    '@/lib/metaProviderErrorPolicy.mjs': { sanitizeMetaProviderError: () => ({}) },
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

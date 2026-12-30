// WhatsApp app subscription of the Production app. Synthetic values only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP, assertProductionMetaTarget, subscribeProductionWhatsAppWebhook } from '../scripts/operations/production-meta-runtime.mjs';

const secret = 'a'.repeat(32), token = 'w'.repeat(48);
const values = { FACEBOOK_APP_ID: APP, FACEBOOK_APP_SECRET: secret, FANMIND_WHATSAPP_ENABLED: 'true',
  FANMIND_WHATSAPP_WORKSPACE_ID: '00000000-0000-4000-8000-000000000000',
  WHATSAPP_CLOUD_APP_SECRET: secret, WHATSAPP_CLOUD_WEBHOOK_VERIFY_TOKEN: token };
const nginx = 'server { listen 443 ssl; server_name fanmind.ch; location = /api/webhooks/whatsapp { access_log off; error_log /dev/null crit; } }';
const subscription = (object, names, path = 'meta') => ({ object, callback_url: `https://fanmind.ch/api/webhooks/${path}`, active: true, fields: names.map(name => ({ name, version: 'v25.0' })) });
const page = subscription('page', ['messages', 'feed']);
const instagram = subscription('instagram', ['messages', 'comments']);
const item = subscription('whatsapp_business_account', ['messages'], 'whatsapp');
// Confirms the app identity, then answers with the given inventories in order.
const provider = (...inventories) => {
  const calls = [], events = [];
  const request = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('?fields=id')) return Response.json({ id: APP });
    events.push(options.method ?? 'GET');
    return Response.json(options.method === 'POST' ? { success: true } : { data: inventories.shift() });
  };
  return { calls, events, request, saveSnapshot: inventory => events.push('snapshot:' + JSON.stringify(inventory)), writes: () => calls.filter(call => call.options.method === 'POST') };
};
const run = (mock, patch = {}, configuration = nginx) => subscribeProductionWhatsAppWebhook({ ...values, ...patch }, configuration, mock.request, { saveSnapshot: mock.saveSnapshot });

test('Production WhatsApp subscription snapshots first, writes only messages and reads back', async () => {
  const reordered = [item, { ...instagram, fields: [...instagram.fields].reverse() }, page];
  const mock = provider([page, instagram], reordered);
  await run(mock);
  assert.deepEqual(mock.events, ['GET', 'snapshot:' + JSON.stringify({ data: [page, instagram] }), 'POST', 'GET']);
  for (const call of mock.calls.slice(1)) {
    assert.equal(call.url, `https://graph.facebook.com/v25.0/2214477125984114/subscriptions`);
    assert.equal(call.options.redirect, 'error');
  }
  assert.deepEqual(Object.fromEntries(mock.writes()[0].options.body),
    { object: 'whatsapp_business_account', callback_url: 'https://fanmind.ch/api/webhooks/whatsapp', verify_token: token, fields: 'messages' });
});

test('an already correct Production WhatsApp subscription causes no write and no snapshot', async () => {
  const mock = provider([page, item]);
  await run(mock);
  assert.deepEqual(mock.events, ['GET']);
});

test('Production WhatsApp subscription stops before any provider call unless app, settings, secrets and log boundary match', async () => {
  for (const [patch, configuration, code] of [
    [{ FACEBOOK_APP_ID: '1547928503809961' }, nginx, /subscription_identity_invalid/],
    [{ FACEBOOK_APP_SECRET: '' }, nginx, /subscription_identity_invalid/],
    [{ FANMIND_WHATSAPP_ENABLED: 'false' }, nginx, /whatsapp_readiness_incomplete/],
    [{ FANMIND_WHATSAPP_WORKSPACE_ID: '' }, nginx, /whatsapp_readiness_incomplete/],
    [{ WHATSAPP_CLOUD_APP_SECRET: '' }, nginx, /whatsapp_readiness_incomplete/],
    [{ WHATSAPP_CLOUD_WEBHOOK_VERIFY_TOKEN: 'short' }, nginx, /whatsapp_readiness_incomplete/],
    [{ WHATSAPP_CLOUD_APP_SECRET: 'b'.repeat(32) }, nginx, /whatsapp_identity_invalid/],
    [{}, nginx.replace('access_log off;', ''), /nginx_log_boundary_missing/],
    [{}, nginx.replace('server_name fanmind.ch', 'server_name staging.fanmind.ch'), /nginx_log_boundary_missing/],
    [{}, '', /nginx_log_boundary_missing/],
  ]) {
    const mock = provider([]);
    await assert.rejects(run(mock, patch, configuration), code);
    assert.equal(mock.calls.length, 0);
  }
});

test('Production WhatsApp subscription never overwrites a foreign or deviating subscription', async () => {
  for (const [inventory, code] of [
    [[{ ...item, callback_url: 'https://staging.fanmind.ch/api/webhooks/whatsapp' }], /subscription_conflict/],
    [[{ ...item, callback_url: page.callback_url, active: false }], /subscription_conflict/],
    [[subscription('whatsapp_business_account', ['messages', 'account_update'], 'whatsapp')], /subscription_conflict/],
    [[item, item], /subscription_inventory_invalid/],
  ]) {
    const mock = provider(inventory);
    await assert.rejects(run(mock), code);
    assert.deepEqual(mock.events, ['GET']);
  }
});

test('Production WhatsApp subscription fails closed without snapshot or on a bad readback', async () => {
  const mock = provider([page]);
  await assert.rejects(subscribeProductionWhatsAppWebhook(values, nginx, mock.request), /subscription_snapshot_required/);
  assert.equal(mock.writes().length, 0);
  const failing = provider([page]);
  await assert.rejects(subscribeProductionWhatsAppWebhook(values, nginx, failing.request, { saveSnapshot: () => { throw Error('snapshot_failed'); } }), /snapshot_failed/);
  assert.equal(failing.writes().length, 0);
  for (const after of [[page], [item], [page, { ...item, active: false }], [{ ...page, active: false }, item]]) {
    await assert.rejects(run(provider([page], after)), /^Error: subscription_readback_failed$/u);
  }
});

test('Production WhatsApp action needs its own confirmation and takes the verify token from the server file only', () => {
  const file = { NEXT_PUBLIC_APP_URL: 'https://fanmind.ch', NEXT_PUBLIC_SUPABASE_URL: 'https://drqkpdvtbbrrdwmtrodz.supabase.co', FANMIND_RUNTIME_ENVIRONMENT: 'production' };
  const sha = 'c'.repeat(40);
  const control = { GITHUB_REPOSITORY: 'FanMind/FanMind', GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_ACTOR_ID: '270165082',
    GITHUB_SHA: sha, REVIEWED_COMMIT: sha, LIVE_COMMIT: 'd'.repeat(40), CONFIRMATION: 'production-meta-subscribe-whatsapp-webhook', META_SETUP_APP_ID: APP, GITHUB_RUN_ID: '1' };
  assertProductionMetaTarget(file, control, 'subscribe-whatsapp-webhook');
  assert.throws(() => assertProductionMetaTarget(file, { ...control, CONFIRMATION: 'staging-meta-subscribe-whatsapp-webhook' }, 'subscribe-whatsapp-webhook'), /control_binding/);
  const workflow = readFileSync('.github/workflows/production-meta-runtime.yml', 'utf8');
  assert.match(workflow, /options: \[[^\]]*\bsubscribe-whatsapp-webhook\b/u);
  assert.match(workflow, /case "\$ACTION" in [^\n]*\|subscribe-whatsapp-webhook\|/u);
  const controller = readFileSync('scripts/operations/production-meta-runtime.mjs', 'utf8');
  assert.match(controller, /subscribeProductionWhatsAppWebhook\(values,nginxConfiguration\(\)/u);
});

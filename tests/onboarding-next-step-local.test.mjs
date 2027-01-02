import * as jsxRuntime from 'react/jsx-runtime';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { renderToStaticMarkup } from 'react-dom/server';
import { isWorkspaceActivatedForFirstSteps } from '../apps/mobile/src/lib/firstStepsAccessPolicy.mjs';
import { resolveAdminCrmAccessTransition } from '../src/lib/adminCrmAccessPolicy.mjs';
import * as manualEntry from '../src/lib/manualEntry.mjs';
import { evaluateWorkspaceProcessingEntitlement } from '../src/lib/workspaceProcessingPolicy.mjs';

const root = join(import.meta.dirname, '..');
function load(path, modules) {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(join(root, path), 'utf8'), { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText, { exports, require(name) {
    assert.ok(Object.hasOwn(modules, name), name);
    return modules[name];
  } });
  return exports;
}
const styles = { default: new Proxy({}, { get: (_, key) => key }) };
const firstSteps = load('src/lib/firstSteps.ts', { '@/lib/manualEntry.mjs': manualEntry });
const components = load('src/components/FirstSteps.tsx', {
  'react/jsx-runtime': jsxRuntime,
  'next/link': { default: 'a' },
  '@/app/dashboard/dashboard.module.css': styles,
  '@/lib/firstSteps': firstSteps,
  '@/lib/workspaceCopy': { wt: (_, text) => text },
});
const none = { messageContactId: null, hasMessage: false, hasReply: false };
const fan = { id: 'test-fan', source_platform: 'manual' };

async function render({ plan = 'starter', contacts = [], signals = none } = {}) {
  const workspace = { id: 'fixture', name: 'Fixture', plan_id: plan };
  const page = load('src/app/onboarding/page.tsx', {
    'react/jsx-runtime': jsxRuntime,
    'next/link': { default: 'a' },
    'next/navigation': {},
    '@/components/FirstSteps': components,
    '@/lib/firstSteps': firstSteps,
    '@/components/WorkspaceShell': { WorkspaceShell: ({ children }) => children },
    '@/components/BillingCheckoutButton': {},
    '@/components/CapacityPackageSelection': { CapacityPackageSelection: () => null },
    '@/lib/preActivation': { getPreActivationRedirect: () => null },
    '@/lib/billing': { isWorkspaceManuallyLocked: () => false, shouldShowBillingCheckoutAction: () => false },
    '@/lib/dashboardFeatures': Object.fromEntries(
      ['getCustomerOptionLabel', 'getWorkspacePlanLabel', 'getWorkspacePlanStatus'].map(key => [key, () => 'Fixture'])
    ),
    '@/lib/workspaceNavigation': { getWorkspaceNavigationForUser: () => ({}) },
    '@/lib/workspaceKpiStats': { getWorkspaceKpiStatsFromContacts: () => ({ totalFans: contacts.length }), getWorkspaceFollowupKpis: () => ({ openFollowupCount: 0, followupCompletionRate: null }) },
    '@/lib/supabase/server': {
      getSupabaseServerUser: () => ({ data: { user: {} } }),
      getUserWorkspaceDashboard: () => ({ workspace }),
      getWorkspaceContacts: () => ({ contacts }),
      getWorkspaceFirstStepSignals: () => signals,
    },
    '@/lib/workspaceCopy': { wt: (_, text) => text, wtError: (_, message) => message },
    '@/lib/settingsCopy': { st: (_, text) => text },
    '@/lib/workspaceLocale': { resolveWorkspaceLocale: async () => 'de' },
    '../settings/accountMetadata': { generateAccountMetadata: async () => ({}) },
    '../dashboard/dashboard.module.css': styles,
  });
  return renderToStaticMarkup(await page.default());
}
const rows = (html) => html.match(/<li\b[^>]*>[\s\S]*?<\/li>/g) || [];
const current = (html) => rows(html).filter(row => row.includes('aria-current="step"'));
const primary = (html) => html.match(/<a class="primaryButton" href="[^"]+"/g) || [];

test('Ohne Paket kommt zuerst das Paket, der Fan bleibt erreichbar', async () => {
  const html = await render({ plan: null });
  assert.equal(current(html).length, 0);
  assert.match(html, /class="primaryButton" href="#onboarding-pakete"/);
  assert.match(html, /id="onboarding-pakete"/);
  assert.match(html, /class="secondaryButton" href="\/fans#new-fan-modal"/);
});

test('Jeder Stand hat genau einen nächsten Schritt mit einer Hauptaktion', async () => {
  const message = { ...none, hasMessage: true, messageContactId: 'test-fan' };
  for (const [state, title, href] of [
    [{}, 'Fan anlegen', '/fans#new-fan-modal'],
    [{ contacts: [fan] }, 'Nachricht eintragen', '/fans/test-fan'],
    [{ contacts: [{ ...fan, id: 'other' }, fan], signals: message }, 'Antwort vorschlagen lassen', '/fans/test-fan'],
    // The fan of the newest message is no longer in the list.
    [{ contacts: [{ ...fan, id: 'other' }], signals: message }, 'Antwort vorschlagen lassen', '/fans/other'],
  ]) {
    const [next, ...more] = current(await render(state));
    assert.equal(more.length, 0);
    assert.ok(next.includes(title));
    assert.deepEqual(primary(next), [`<a class="primaryButton" href="${href}"`]);
  }
});

test('Spätere Schritte sind sichtbar, aber ohne Fan nicht anklickbar', async () => {
  for (const row of rows(await render()).slice(1)) {
    assert.match(row, /Danach/);
    assert.doesNotMatch(row, /<a\b|<button\b|Erledigt/);
  }
});

test('Alles erledigt zeigt keinen nächsten Schritt', async () => {
  const html = await render({ contacts: [fan], signals: { messageContactId: 'test-fan', hasMessage: true, hasReply: true } });
  assert.match(html, /3\/3/);
  assert.match(html, /Alles ausprobiert/);
  assert.equal(current(html).length, 0);
});

test('Ein unbekannter Stand wird als Fehler gezeigt, nicht als erledigt', async () => {
  const html = await render({ contacts: [fan], signals: null });
  assert.match(html, /Fortschritt konnte nicht geladen werden/);
  assert.match(html, /1\/3/);
});

test('Der Einstieg verspricht keine Kanäle und fragt nicht nach echten Daten', async () => {
  const html = await render();
  assert.match(html, /erfundenen Namen/);
  assert.match(html, /verschickt nichts von selbst/);
  assert.doesNotMatch(html, /Facebook|Instagram|WhatsApp|\bcsv\b|\/fans\/import/i);
});

test('Die Karte verschwindet, wenn alles erledigt ist, und erscheint nur neuen Inhabern', () => {
  const card = (signals) => renderToStaticMarkup(components.FirstStepsCard({ contacts: [fan], signals, locale: 'de' }));
  assert.match(card(none), /1 von 3 erledigt/);
  assert.equal(card({ messageContactId: 'test-fan', hasMessage: true, hasReply: true }), '');
  assert.equal(firstSteps.mayShowFirstSteps('owner', 0), true);
  assert.equal(firstSteps.mayShowFirstSteps('owner', 5), true);
  assert.equal(firstSteps.mayShowFirstSteps('owner', 6), false);
  assert.equal(firstSteps.mayShowFirstSteps('member', 0), false);
  assert.equal(firstSteps.mayShowFirstSteps(undefined, 0), false);
});

test('Schritt 2 führt nur zu einem Fan, bei dem sich eine Nachricht eintragen lässt', async () => {
  const facebook = { id: 'facebook-fan', source_platform: 'facebook' };
  const mixed = current(await render({ contacts: [facebook, fan] }))[0];
  assert.deepEqual(primary(mixed), ['<a class="primaryButton" href="/fans/test-fan"']);
  const channelOnly = current(await render({ contacts: [facebook] }))[0];
  assert.match(channelOnly, /Nachricht eintragen[\s\S]*Manuell \/ Sonstiges/);
  assert.deepEqual(primary(channelOnly), ['<a class="primaryButton" href="/fans#new-fan-modal"']);
});

test('Die App zeigt die Karte nur freigeschalteten Inhabern, nie öfter als der Server es erlaubt', () => {
  const now = new Date('2027-01-01T12:00:00Z');
  const base = { workspace_access_mode: 'active', billing_status: 'active', billing_suspended_at: null, billing_manual_override: false, subscription_effective_end_at: null, test_access_flags: null };
  const access = (input) => resolveAdminCrmAccessTransition(input, now).values;
  for (const [expected, workspace] of [
    [true, base],
    [true, { ...base, ...access({ mode: 'permanent' }) }],
    [true, { ...base, ...access({ mode: 'temporary', expiresAt: '2027-02-01' }) }],
    [false, { ...base, ...access({ mode: 'temporary', expiresAt: '2027-01-02' }), test_access_flags: { temporary_processing_access: true, temporary_processing_access_expires_at: '2026-12-31T00:00:00Z' } }],
    [false, { ...base, ...access({ mode: 'blocked' }) }],
    [false, { ...base, billing_status: 'pending_payment_setup' }],
    [false, { ...base, billing_status: 'demo_free' }],
    [false, { ...base, workspace_access_mode: 'archived_readonly' }],
    [false, { ...base, subscription_effective_end_at: '2026-12-31T00:00:00Z' }],
  ]) {
    assert.equal(isWorkspaceActivatedForFirstSteps(workspace, now), expected);
    assert.equal(evaluateWorkspaceProcessingEntitlement(workspace, now).allowed, expected);
  }
  assert.equal(isWorkspaceActivatedForFirstSteps(null, now), false);
});

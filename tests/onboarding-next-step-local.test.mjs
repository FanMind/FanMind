import * as jsxRuntime from 'react/jsx-runtime';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { renderToStaticMarkup } from 'react-dom/server';
import * as billingOpenPolicy from '../src/lib/billingOpenPolicy.mjs';

const filename = join(import.meta.dirname, '../src/app/onboarding/page.tsx');
const source = readFileSync(filename, 'utf8');
async function render({ plan = 'starter', contacts = [], completedFixture = false, open = true, unpaidAccount = false, checkoutAction = false, locale = 'de' } = {}) {
  const workspace = { id: 'fixture', name: 'Fixture', plan_id: plan };
  const modules = {
    'react/jsx-runtime': jsxRuntime,
    'next/link': { default: 'a' },
    'next/navigation': {},
    '@/components/WorkspaceShell': { WorkspaceShell: ({ children }) => children },
    '@/components/BillingCheckoutButton': { BillingCheckoutButton: () => 'CHECKOUT' },
    '@/lib/billingOpenPolicy.mjs': { ...billingOpenPolicy, isBillingOpen: () => open },
    '@/lib/accountWorkspace': { isUnpaidAccountWorkspace: () => unpaidAccount },
    '@/components/CapacityPackageSelection': { CapacityPackageSelection: () => null },
    '@/lib/billing': { shouldShowBillingCheckoutAction: () => checkoutAction, getBillingCheckoutActionLabel: () => 'Zahlung starten' },
    '@/lib/dashboardFeatures': Object.fromEntries(
      ['getCustomerOptionLabel', 'getWorkspacePlanLabel', 'getWorkspacePlanStatus'].map(key => [key, () => 'Fixture'])
    ),
    '@/lib/workspaceNavigation': { getWorkspaceNavigationForUser: () => ({}) },
    '@/lib/workspaceKpiStats': { getWorkspaceKpiStatsFromContacts: () => ({ totalFans: contacts.length }), getWorkspaceFollowupKpis: () => ({ openFollowupCount: 0, followupCompletionRate: null }) },
    '@/lib/supabase/server': {
      getSupabaseServerUser: () => ({ data: { user: {} } }),
      getUserWorkspaceDashboard: () => ({ workspace }),
      getWorkspaceContacts: () => ({ contacts }),
    },
    '@/lib/workspaceCopy': { wt: (_, text) => text, wtError: (_, message) => message },
    '@/lib/settingsCopy': { st: (_, text) => text },
    '@/lib/workspaceLocale': { resolveWorkspaceLocale: async () => locale },
    '../settings/accountMetadata': { generateAccountMetadata: async () => ({}) },
    '../dashboard/dashboard.module.css': { default: new Proxy({}, { get: (_, key) => key }) },
  };
  const exports = {};
  // Main has no workspace values that complete every recommended step.
  // Exercise the same renderer with one explicit completed contract fixture.
  const fixture = completedFixture ? source.replace('function getOnboardingSteps(', 'function getOnboardingSteps() { return [{title:"Fixture erledigt", description:"", status:"done", statusLabel:"Erledigt"}]; } function originalSteps(') : source;
  runInNewContext(ts.transpileModule(fixture, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText, { exports, require(name) {
    assert.ok(Object.hasOwn(modules, name), name);
    return modules[name];
  } });
  return renderToStaticMarkup(await exports.default());
}
function rows(html) {
  return html.match(/<li\b[^>]*>[\s\S]*?<\/li>/g) || [];
}
test('Offenes Paket vor Fan, genau ein nächster Schritt', async () => {
  const list = rows(await render({ plan: null }));
  const next = list.filter(row => row.includes('Nächster Schritt'));
  assert.equal(next.length, 1);
  assert.match(next[0], /Paket bestätigt/);
});
test('Erster Fan erhält die konkrete Hauptaktion', async () => {
  const row = rows(await render()).find(row => row.includes('Ersten Fan anlegen'));
  assert.equal((row.match(/<a\b/g) || []).length, 1);
  assert.match(row, /class="primaryButton" href="\/fans#new-fan-modal"/);
});
test('Chat und KI bleiben sichtbar und gesperrt', async () => {
  const list = rows(await render());
  for (const title of ['Chatverlauf manuell einfügen', 'KI-Vorschläge testen']) {
    const row = list.find(row => row.includes(title));
    assert.match(row, /Nach erstem Fan/);
    assert.doesNotMatch(row, /<a\b|<button\b|Erledigt/);
  }
});
test('Mit Kontakt ist genau der Chat als nächster Schritt verfügbar', async () => {
  const list = rows(await render({ contacts: [{ id: 'test-fan' }] }));
  const next = list.filter(row => row.includes('Nächster Schritt'));
  assert.equal(next.length, 1);
  assert.match(next[0], /Chatverlauf manuell einfügen/);
  assert.match(next[0], /class="primaryButton" href="\/fans\/test-fan"/);
});
test('Kontakt und Nachricht fordern keine echten Daten', async () => {
  const list = rows(await render());
  const contact = list.find(row => row.includes('Ersten Fan anlegen'));
  const message = list.find(row => row.includes('Chatverlauf manuell einfügen'));
  assert.match(contact, /Im Test nur erfundene Angaben\./);
  assert.match(message, /Im Test nur erfundene Nachrichten\./);
  assert.doesNotMatch(contact + message, /echten|WhatsApp/);
});
test('Vollständig erledigte Vertragsliste ohne nächsten Schritt', async () => {
  const html = await render({ completedFixture: true });
  assert.match(html, /1\/1/);
  assert.doesNotMatch(html, /nächster sinnvoller Schritt|Nächster Schritt|als nächstes/i);
});

test('Offene Zustände zeigen genau eine gültige Hauptaktion und keinen CSV-Einstieg', async () => {
  for (const [state, href] of [
    [{ plan: null }, '#onboarding-pakete'],
    [{}, '/fans#new-fan-modal'],
    [{ contacts: [{ id: 'test-fan' }] }, '/fans/test-fan'],
  ]) {
    const html = await render(state);
    assert.doesNotMatch(html, /\bcsv\b|\/fans\/import/i);
    const current = rows(html).filter(row => row.includes('aria-current="step"'));
    assert.equal(current.length, 1);
    const actions = current[0].match(/<a class="primaryButton" href="[^"]+"/g) || [];
    assert.deepEqual(actions, ['<a class="primaryButton" href="' + href + '"']);
    if (href.startsWith('#')) assert.ok(html.includes('id="' + href.slice(1) + '"'));
    if (state.contacts) {
      const ai = rows(html).find(row => row.includes('KI-Vorschläge testen'));
      assert.match(ai, /href="\/fans\/test-fan"/);
    }
  }
});
test('Geschlossene Bezahlung zeigt den Wartehinweis statt eines Zahlungsknopfs', async () => {
  for (const locale of ['de', 'en']) {
    const message = billingOpenPolicy.billingClosedMessage(locale);
    for (const state of [{ checkoutAction: true }, { unpaidAccount: true }]) {
      const html = await render({ ...state, open: false, locale });
      assert.ok(html.includes(message));
      assert.doesNotMatch(html, /CHECKOUT|\/billing\/start/);
    }
    assert.ok(!(await render({ open: false, locale })).includes(message), 'active access needs no notice');
  }
  const open = await render({ checkoutAction: true });
  assert.match(open, /CHECKOUT/);
  assert.ok(!open.includes(billingOpenPolicy.billingClosedMessage('de')));
});

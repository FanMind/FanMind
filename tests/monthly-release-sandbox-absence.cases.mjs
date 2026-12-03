import assert from 'node:assert/strict';
import test from 'node:test';
import {collectMonthlySql, monthlySqlQueries, sqlAdapter} from '../scripts/operations/monthly-release-sql-verify.mjs';

const id = 'sandbox_customer_chain_absent';
const base = 'a'.repeat(40);
const candidate = 'b'.repeat(40);
const tree = 'c'.repeat(40);
const project = 'drqkpdvtbbrrdwmtrodz';
const request = () => ({
  GITHUB_REPOSITORY: 'FanMind/FanMind',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_SHA: candidate,
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_ACTOR_ID: '270165082',
  MONTHLY_SQL_ADAPTER: id,
  MONTHLY_SQL_ACTION: 'verify',
  MONTHLY_SQL_CONFIRMATION: 'verify-monthly-sql-only',
  MONTHLY_SQL_CANDIDATE: candidate,
  MONTHLY_SQL_BASE: base,
  MONTHLY_SQL_LIVE: base,
  MONTHLY_SQL_TREE: tree,
  MONTHLY_SQL_SHA256: sqlAdapter(id).sqlSha256,
  FANMIND_RUNTIME_ENVIRONMENT: 'production',
  NEXT_PUBLIC_APP_URL: 'https://fanmind.ch',
  NEXT_PUBLIC_SUPABASE_URL: `https://${project}.supabase.co`,
  FANMIND_BACKUP_DB_HOST: `db.${project}.supabase.co`,
  FANMIND_BACKUP_DB_USER: 'postgres',
  FANMIND_BACKUP_DB_NAME: 'postgres',
  FANMIND_BACKUP_PGPASSFILE: '/etc/fanmind-backup/pgpass',
  FANMIND_ADMIN_EMAILS: 'owner@example.test',
});

test('sandbox verifier binds a separate absence result to the protected Production snapshot', async () => {
  const [check] = monthlySqlQueries(id);
  const calls = [];
  const out = await collectMonthlySql(request(), {
    assertSource: () => { calls.push('source'); },
    assertLive: live => { assert.equal(live, base); calls.push('live'); },
    assertSandboxRuntime: () => { calls.push('runtime'); },
    readSnapshot: (queries, target) => {
      assert.deepEqual(queries, [check.query]);
      assert.equal(target.host, `db.${project}.supabase.co`);
      calls.push('database');
      return ['t'];
    },
  });
  assert.deepEqual(calls, ['source', 'live', 'runtime', 'database', 'live', 'source', 'runtime']);
  assert.deepEqual(out, {
    ADAPTER: id, PATH: 'supabase/controlled/ai_capacity_sandbox_customer_chain.sql',
    SHA256: '716842339c4e09d0cb2cd0a2b70914524623d5a17d80cc0131bdb65c5ad3710e',
    TARGET: 'production', PROJECT: project, BASE: base, LIVE: base, CANDIDATE: candidate,
    TREE: tree, ACTION: 'verify', STATE: 'ABSENT', RESULT: 'verified',
  });
});

test('sandbox verifier fails closed on enabled configuration, drift, and missing evidence', async () => {
  const deps = {
    assertSource: () => {}, assertLive: () => {}, assertSandboxRuntime: () => {},
    readSnapshot: () => ['t'],
  };
  for (const key of ['FANMIND_STAGING_CAPACITY_CHECKOUT_READY', 'FANMIND_STAGING_CAPACITY_CUSTOMER_CHAIN_ENABLED']) {
    for (const value of ['true', 'True', 'unrecognized']) {
      await assert.rejects(collectMonthlySql({...request(), [key]: value}, deps));
    }
    await collectMonthlySql({...request(), [key]: 'false'}, deps);
  }
  for (const result of [[], ['f'], [''], ['EXACT'], ['t', 't']]) {
    await assert.rejects(collectMonthlySql(request(), {...deps, readSnapshot: () => result}));
  }
  await assert.rejects(collectMonthlySql({...request(), MONTHLY_SQL_SHA256: 'd'.repeat(64)}, deps));
  await assert.rejects(collectMonthlySql({...request(), FANMIND_RUNTIME_ENVIRONMENT: 'staging'}, deps));
  for (const phase of [1, 2]) {
    let attempts = 0;
    await assert.rejects(collectMonthlySql(request(), {
      ...deps, assertSandboxRuntime: () => { if (++attempts === phase) throw Error('runtime_not_proved'); },
    }), /runtime_not_proved/u);
  }
});

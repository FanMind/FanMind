// Read-only report of why the Meta message fetch fails on Staging. The journal
// holds other data, so nothing is copied from it: every output line is rebuilt
// from a fixed title, numbers, flags and the provider error type pattern.
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createMetaConversationSyncCounts } from '../../src/lib/metaConversationPaginationPolicy.mjs';
import { sanitizeMetaProviderError } from '../../src/lib/metaProviderErrorPolicy.mjs';

export const COUNTS_TITLE = 'Meta conversation sync counts';
export const ERROR_TITLES = [
  'Instagram OAuth code exchange failed',
  'Instagram long-lived token exchange failed',
  'Instagram profile fetch failed',
  'Instagram webhook subscription failed',
  'Instagram conversations fetch failed',
  'Instagram conversation messages fetch failed',
  'Facebook permissions fetch failed',
  'Facebook Messenger conversations fetch failed',
  'Facebook Messenger conversation messages fetch failed',
  'Facebook debug_token fetch failed',
  'Facebook direct page fetch failed',
  'Facebook page discovery failed',
  'Facebook Page subscribed_apps check failed',
  'Facebook Page-Feed mit Kommentaren konnte nicht geladen werden.',
  'Facebook Page-Feed konnte nicht geladen werden.',
  'Facebook-Kommentare konnten nicht vollständig paginiert werden.',
];
const TITLES = [COUNTS_TITLE, ...ERROR_TITLES];
const HOURS = ['1', '3', '24'];
const MAX_ENTRIES = 100;
const MAX_ENTRY_LINES = 20;
const MAX_JOURNAL_LINES = 100_000;

export function assertReportBoundary(env) {
  if (env.GITHUB_REPOSITORY !== 'FanMind/FanMind' || env.GITHUB_REF !== 'refs/heads/main' ||
      env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_ACTOR_ID !== '270165082' ||
      env.GITHUB_RUN_ATTEMPT !== '1' || !/^[0-9a-f]{40}$/u.test(env.GITHUB_SHA ?? '') ||
      env.REVIEWED_COMMIT !== env.GITHUB_SHA || env.CONFIRMATION !== 'report-staging-meta-sync' ||
      !HOURS.includes(env.REPORT_HOURS)) throw Error('report_boundary');
}

// Node prints an object either on one line or as one line per property, and the
// journal stores every line as its own record. Records of one process are joined.
function journalEntries(journal) {
  const open = new Map();
  const entries = [];
  let records = 0;
  for (const raw of journal.split('\n')) {
    let record;
    try { record = JSON.parse(raw); } catch { continue; }
    const micros = Number(record?.__REALTIME_TIMESTAMP);
    if (!Number.isSafeInteger(micros) || micros <= 0 || micros > 4e15) continue;
    records += 1;
    const pid = String(record._PID);
    // Binary or oversized messages are not strings and are dropped.
    if (typeof record.MESSAGE !== 'string') { open.delete(pid); continue; }
    const line = record.MESSAGE.replace(/\r$/u, '');
    const title = TITLES.find(candidate => line.startsWith(`${candidate} {`));
    if (title) {
      open.delete(pid);
      const rest = line.slice(title.length + 2);
      const time = new Date(micros / 1000).toISOString();
      if (rest.endsWith('}')) entries.push({ time, title, parts: rest.slice(0, -1).split(',') });
      else if (rest === '') open.set(pid, { time, title, parts: [], lines: 0 });
      continue;
    }
    const pending = open.get(pid);
    if (!pending) continue;
    if (line === '}') { open.delete(pid); entries.push(pending); }
    else if (line.startsWith('  ') && (pending.lines += 1) <= MAX_ENTRY_LINES) pending.parts.push(...line.split(','));
    else open.delete(pid);
  }
  return { entries, records };
}

function properties(parts) {
  const found = new Map();
  for (const part of parts) {
    const match = part.trim().match(/^([A-Za-z]{1,40}): (.{1,80})$/u);
    if (match) found.set(match[1], match[2]);
  }
  return found;
}

function countsLine(found) {
  const channel = found.get('channel')?.match(/^'(facebook|instagram)'$/u)?.[1];
  if (!channel) return null;
  const output = [`channel=${channel}`];
  for (const [name, initial] of Object.entries(createMetaConversationSyncCounts(channel))) {
    if (name === 'channel') continue;
    const value = found.get(name);
    const pattern = typeof initial === 'boolean' ? /^(?:true|false)$/u : /^[0-9]{1,9}$/u;
    if (value !== undefined && pattern.test(value)) output.push(`${name}=${value}`);
  }
  return output.join(' ');
}

function errorLine(title, found) {
  const code = found.get('code');
  const diagnostic = sanitizeMetaProviderError({
    code: /^[0-9]{1,6}$/u.test(code ?? '') ? Number(code) : null,
    type: found.get('type')?.match(/^'([^']*)'$/u)?.[1],
  });
  return `title="${title}" code=${diagnostic.code} type=${diagnostic.type}`;
}

export function stagingMetaSyncReport(journal) {
  const { entries, records } = journalEntries(journal);
  // An unreadable journal also yields no record; that is not "no errors".
  if (records === 0) return ['JOURNAL=empty_or_not_readable'];
  const lines = [];
  for (const { time, title, parts } of entries) {
    const found = properties(parts);
    const detail = title === COUNTS_TITLE ? countsLine(found) : errorLine(title, found);
    if (detail) lines.push(`${time} ${title === COUNTS_TITLE ? 'counts' : 'error'} ${detail}`);
  }
  const output = lines.slice(-MAX_ENTRIES);
  if (records >= MAX_JOURNAL_LINES) output.unshift('JOURNAL=truncated_to_newest_lines');
  if (lines.length > MAX_ENTRIES) output.unshift(`OMITTED_OLDER_ENTRIES=${lines.length - MAX_ENTRIES}`);
  output.push(lines.length ? `ENTRIES=${Math.min(lines.length, MAX_ENTRIES)}` : 'RESULT=no_matching_entries');
  return output;
}

function main() {
  assertReportBoundary(process.env);
  const result = spawnSync('/usr/bin/journalctl', ['--unit=fanmind-staging.service', `--since=-${process.env.REPORT_HOURS} hours`,
    '--no-pager', '--quiet', '--output=json', '--output-fields=MESSAGE,_PID', `--lines=${MAX_JOURNAL_LINES}`],
  { encoding: 'utf8', timeout: 120_000, maxBuffer: 128 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  if (result.error || result.status !== 0) {
    console.log('JOURNAL=blocked');
    process.exitCode = 1;
    return;
  }
  console.log(stagingMetaSyncReport(result.stdout).join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

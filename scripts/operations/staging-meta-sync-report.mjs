// Read-only report of why the Meta message fetch fails on Staging. The journal
// holds other data, so nothing is copied from it: every output line is rebuilt
// from a fixed title, numbers, flags and a fixed list of provider error types.
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createMetaConversationSyncCounts } from '../../src/lib/metaConversationPaginationPolicy.mjs';

export const COUNTS_TITLE = 'Meta conversation sync counts';
export const ERROR_TITLES = [
  'Facebook OAuth code exchange failed',
  'Facebook Page subscribe failed',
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
// A type is only ever named from this list: the value itself could be a secret.
const ERROR_TYPES = ['OAuthException', 'IGApiException', 'GraphMethodException', 'instagram_provider_error'];
// The exact object both integration log helpers print.
const ERROR_BODY = /^\{ code: ([0-9]{1,6}|null), type: (?:null|'([A-Za-z][A-Za-z0-9_.-]{0,63})') \}$/u;
const ERROR_FIELDS = 2;
const COUNT_FIELDS = Object.entries(createMetaConversationSyncCounts('facebook'));
const COUNTS_BODY = new RegExp(`^\\{ ${COUNT_FIELDS.map(([name, initial]) => `${name}: (${name === 'channel'
  ? "'(?:facebook|instagram)'" : typeof initial === 'boolean' ? 'true|false' : '[0-9]{1,9}'})`).join(', ')} \\}$`, 'u');
const HOURS = ['1', '3', '24'];
const MAX_ENTRIES = 100;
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
// An entry keeps a body only if it has exactly that shape with one indent level;
// any other line of the process in between leaves the entry without a body.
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
    const pid = typeof record._PID === 'string' ? record._PID : '';
    // Binary or oversized messages are not strings and are dropped.
    if (typeof record.MESSAGE !== 'string') { open.delete(pid); continue; }
    const line = record.MESSAGE.replace(/\r$/u, '');
    const title = TITLES.find(candidate => line.startsWith(`${candidate} {`));
    if (title) {
      open.delete(pid);
      const entry = { time: new Date(micros / 1000).toISOString(), title, body: null };
      entries.push(entry);
      const rest = line.slice(title.length + 1);
      if (rest === '{') open.set(pid, { entry, lines: [] });
      else entry.body = rest;
      continue;
    }
    const pending = open.get(pid);
    if (!pending) continue;
    const fields = pending.entry.title === COUNTS_TITLE ? COUNT_FIELDS.length : ERROR_FIELDS;
    if (line === '}' && pending.lines.length === fields) pending.entry.body = `{ ${pending.lines.join(' ')} }`;
    else if (/^ {2}[^ ]/u.test(line) && pending.lines.length < fields) { pending.lines.push(line.slice(2)); continue; }
    open.delete(pid);
  }
  return { entries, records };
}

function countsDetail(body) {
  const match = body?.match(COUNTS_BODY);
  if (!match) return 'values=unparsed';
  return COUNT_FIELDS.map(([name], index) => `${name}=${match[index + 1].replaceAll("'", '')}`).join(' ');
}

function errorDetail(title, body) {
  const match = body?.match(ERROR_BODY);
  if (!match) return `title="${title}" code=unparsed`;
  const [, code, type] = match;
  const known = type === undefined ? 'none' : ERROR_TYPES.includes(type) ? type : 'other';
  return `title="${title}" code=${code} type=${known}`;
}

export function stagingMetaSyncReport(journal) {
  const { entries, records } = journalEntries(journal);
  // An unreadable journal also yields no record; that is not "no errors".
  if (records === 0) return ['JOURNAL=empty_or_not_readable'];
  const lines = [];
  for (const { time, title, body } of entries) {
    lines.push(title === COUNTS_TITLE ? `${time} counts ${countsDetail(body)}` : `${time} error ${errorDetail(title, body)}`);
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

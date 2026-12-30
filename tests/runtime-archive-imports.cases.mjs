// Some protected workflows run a controller from a partial `git archive`. Every
// module the controller imports, directly or indirectly, must be in that list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

const text = path => readFileSync(path, 'utf8').replace(/\r\n/gu, '\n');

// Workflows that archive named paths only. A `git archive` without paths packs
// the whole tree and cannot miss a module.
function partialArchives() {
  return readdirSync('.github/workflows').flatMap(file => {
    const source = text(`.github/workflows/${file}`).replace(/\\\n/gu, ' ');
    return [...source.matchAll(/\bgit(?: -C \S+)? archive\b([^\n|]*)/gu)].flatMap(match => {
      const paths = match[1].trim().split(/\s+/u).filter(word => !word.startsWith('-')).slice(1);
      if (!paths.some(path => path.endsWith('.mjs'))) return [];
      const entries = [...source.slice(match.index).matchAll(/\/usr\/bin\/node\b[^\n]*?(scripts\/[\w./-]+\.mjs)/gu)].map(m => m[1]);
      return [{ file, paths, entries: [...new Set(entries)] }];
    });
  });
}

function importChain(entry) {
  const seen = new Set(), unsupported = [], queue = [entry];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = text(file);
    const specifiers = [...source.matchAll(/(?<![\w$.])(?:(?:import|export)\b[^'"();]*?\bfrom\s*|import\s*\(\s*|import\s*)(['"])([^'"\n]+)\1/gu)].map(m => m[2]);
    // Computed imports and require() cannot be followed, so they are refused.
    if (/(?<![\w$.])(?:import\s*\(\s*[^'"\s)]|require\s*\(|createRequire\b)/u.test(source)) unsupported.push(`${file}: computed import or require`);
    for (const specifier of specifiers) {
      if (specifier.startsWith('.')) queue.push(posix.join(posix.dirname(file), specifier));
      // The archive holds no node_modules.
      else if (!specifier.startsWith('node:')) unsupported.push(`${file}: ${specifier}`);
    }
  }
  return { files: [...seen].sort(), unsupported };
}

const archives = partialArchives();

test('partial runtime archives are discovered with their start script', () => {
  const found = archives.map(archive => archive.file);
  for (const file of ['production-meta-runtime.yml', 'support-ai-consent-production.yml', 'support-production-control.yml']) assert.ok(found.includes(file), file);
  for (const archive of archives) assert.equal(archive.entries.length, 1, archive.file);
});

for (const { file, paths, entries: [entry] } of archives) {
  test(`${file}: the archive list holds the whole import chain of its start script`, () => {
    const { files, unsupported } = importChain(entry);
    assert.deepEqual(unsupported, []);
    const listed = name => paths.some(path => name === path || name.startsWith(path + '/'));
    assert.deepEqual(files.filter(name => !listed(name)), [], `missing in ${file}`);
  });

  test(`${file}: the start script loads from exactly the archived files without running an action`, () => {
    const root = mkdtempSync(join(tmpdir(), 'fanmind-archive-'));
    for (const path of paths) {
      assert.ok(existsSync(path), path);
      mkdirSync(dirname(join(root, path)), { recursive: true });
      copyFileSync(path, join(root, path));
    }
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(join(root, entry)).href)});console.log('ARCHIVE_LOAD=PASS');`],
      { cwd: root, env: {}, encoding: 'utf8', timeout: 30000 });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'ARCHIVE_LOAD=PASS');
    assert.equal(result.stderr, '');
  });
}

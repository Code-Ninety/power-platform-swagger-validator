// Checks the connectors Microsoft has published and compares with test/cases/published.json.
// They are fetched from GitHub (MIT licence, about 40 MB, git checks every byte) and stay in published/, which git ignores.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { check, RULES } from '../src/index.ts';

interface Expected {
  commit: string;
  definitions: number;
  notJson: string[];
  findings: Record<string, Record<string, number>>;
}

const expected = JSON.parse(readFileSync('test/cases/published.json', 'utf8')) as Expected;
const folder = 'published';
const git = (...args: string[]) => execFileSync('git', ['-C', folder, ...args], { stdio: 'pipe' });

if (!existsSync(`${folder}/LICENSE`)) {
  mkdirSync(folder, { recursive: true });
  git('init', '--quiet');
  git('config', 'core.longpaths', 'true');
  git('config', 'gc.auto', '0');
  git('sparse-checkout', 'set', '--no-cone', '*.[Ss]wagger.json', '/LICENSE');
  const source = 'https://github.com/microsoft/PowerPlatformConnectors';
  git('fetch', '--quiet', '--depth=1', '--filter=blob:none', source, expected.commit);
  git('config', 'remote.origin.url', source);
  git('config', 'remote.origin.promisor', 'true');
  git('config', 'remote.origin.partialclonefilter', 'blob:none');
  git('checkout', '--quiet', expected.commit);
}
assert.equal(git('rev-parse', 'HEAD').toString().trim(), expected.commit);

const names = new Set(RULES.map(({ name }) => name));
// One of them is called apiDefinition.Swagger.json; only a Mac and Windows overlook the capital.
const files = globSync('**/*.[Ss]wagger.json', { cwd: folder })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => !file.startsWith('templates/'))
  .sort();
const found: Expected = { ...expected, definitions: files.length, notJson: [], findings: {} };
let slowest = 0;
for (const file of files) {
  const text = utf8(readFileSync(`${folder}/${file}`));
  if (text === undefined) {
    found.notJson.push(file);
    continue;
  }
  const start = performance.now();
  const findings = check(text);
  slowest = Math.max(slowest, performance.now() - start);
  if (findings.some(({ rule }) => rule === 'json-syntax')) {
    found.notJson.push(file);
    continue;
  }
  const counts: Record<string, number> = {};
  for (const { rule } of findings) if (names.has(rule)) counts[rule] = (counts[rule] ?? 0) + 1;
  if (Object.keys(counts).length > 0) found.findings[file] = counts;
}

if (process.argv.includes('--write')) {
  writeFileSync('test/cases/published.json', `${JSON.stringify(found, undefined, 1)}\n`);
}
for (const file of files) {
  const [want, got] = [expected.findings[file] ?? {}, found.findings[file] ?? {}];
  for (const rule of new Set([...Object.keys(want), ...Object.keys(got)])) {
    if (want[rule] !== got[rule]) {
      console.log(`${file}: ${rule} expected ${want[rule] ?? 0}, found ${got[rule] ?? 0}`);
    }
  }
}
const errors = new Set(
  RULES.flatMap((rule) => ('level' in rule && rule.level === 'error' ? [rule.name] : [])),
);
const failing = Object.values(found.findings).filter((counts) =>
  Object.keys(counts).some((rule) => errors.has(rule)),
);
console.log(
  `${files.length} published connectors: ${found.notJson.length} not strict JSON in UTF-8, ${failing.length} with an error, slowest ${Math.round(slowest)} ms`,
);
assert.deepEqual(found, expected);

function utf8(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

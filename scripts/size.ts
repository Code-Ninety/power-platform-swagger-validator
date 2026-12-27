// Fails when the package or the page grows past size-budget.json, or brings a dependency.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { npm } from './npm.ts';

const budget = JSON.parse(readFileSync('size-budget.json', 'utf8')) as Record<string, number>;
const { dependencies = {} } = JSON.parse(readFileSync('package.json', 'utf8')) as {
  dependencies?: Record<string, string>;
};
const [packed] = JSON.parse(
  npm(['pack', '--dry-run', '--json', '--ignore-scripts', '--loglevel=error']),
) as { size: number; unpackedSize: number }[];
if (packed === undefined) throw new Error('npm pack reported nothing.');

const sizes: Record<string, number> = {
  package: packed.size,
  unpacked: packed.unpackedSize,
  page: gzipSync(readFileSync('dist-page/index.html')).length,
};
for (const [name, size] of Object.entries(sizes)) {
  const limit = budget[name] ?? 0;
  console.log(`${name}: ${size} of ${limit} bytes`);
  if (size > limit) process.exitCode = 1;
}
const count = Object.keys(dependencies).length;
console.log(`runtime dependencies: ${count} of ${budget['dependencies'] ?? 0}`);
if (count > (budget['dependencies'] ?? 0)) process.exitCode = 1;

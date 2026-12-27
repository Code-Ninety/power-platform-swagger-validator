// Installs the packed package in an empty folder and uses it the ways a stranger would.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { npm } from './npm.ts';

const { name, version } = JSON.parse(readFileSync('package.json', 'utf8')) as {
  name: string;
  version: string;
};
const tsc = resolve('node_modules/typescript/bin/tsc');
const folder = mkdtempSync(join(tmpdir(), 'smoke-'));
try {
  const [packed] = JSON.parse(
    npm(['pack', '--json', '--ignore-scripts', '--loglevel=error', '--pack-destination', folder]),
  ) as { filename: string }[];
  assert(packed);
  writeFileSync(join(folder, 'package.json'), '{ "private": true, "type": "module" }');
  npm(['install', '--ignore-scripts', '--no-audit', '--no-fund', `./${packed.filename}`], folder);

  // Library, and its types as a strict user sees them.
  writeFileSync(
    join(folder, 'use.ts'),
    `import { check } from '${name}';\nconst rule: string | undefined = check('[]')[0]?.rule;\nif (rule !== 'not-a-connector') throw new Error('wrong answer');\n`,
  );
  const strict = ['--strict', '--module', 'nodenext', '--target', 'es2023', '--types', ''];
  execFileSync(process.execPath, [tsc, ...strict, 'use.ts'], { cwd: folder, stdio: 'inherit' });
  execFileSync(process.execPath, ['use.js'], { cwd: folder, stdio: 'inherit' });

  // Command: exit codes, output, standard input.
  const right = readFileSync('test/cases/connector.json', 'utf8');
  const [clean, dirty] = [command(['-'], right), command(['-'], right.replace('"/v1"', '"v1"'))];
  assert.equal(clean.status, 0);
  assert.match(clean.stdout, /^0 errors, 0 warnings in 1 file\./);
  assert.equal(dirty.status, 1);
  assert.match(dirty.stdout, /^-:\d+:3: error BasePathNotValid: /);
  assert.equal(command(['--version']).stdout, `${version}\n`);
  assert.equal(command(['no-such-file']).status, 2);
  assert.equal(command(['--page']).stdout, readFileSync('dist-page/index.html', 'utf8'));

  // MCP server: one request in, one answer out, and it ends when its input closes.
  const _meta = {
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientCapabilities': {},
  };
  const request = { jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta } };
  const mcp = command(['mcp'], `${JSON.stringify(request)}\n`);
  assert.equal(mcp.status, 0);
  assert.deepEqual(JSON.parse(mcp.stdout).result.supportedVersions, ['2026-07-28']);

  console.log(`${packed.filename}: library, types, command, page and MCP server work`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}

function command(args: string[], input = '') {
  const cli = process.env['npm_execpath'] ?? '';
  const all = [cli, 'exec', '--offline', '--no', '--', name, ...args];
  return spawnSync(process.execPath, all, {
    cwd: folder,
    input,
    encoding: 'utf8',
    timeout: 30_000,
  });
}

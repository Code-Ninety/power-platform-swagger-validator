import { describe, expect, test } from 'vitest';
import { HELP, run } from '../src/command.ts';
import { RULES } from '../src/index.ts';
import { readText } from '../src/read.ts';
import { build } from './cases/build.ts';

const FINDING = /^wrong\.json:\d+:3: error BasePathNotValid: .*"v1".*\.$/;
const FIX = /^ {2}fix: .*"\/v1".*\.$/;
const SUMMARY = "138 of Microsoft's 174 rules are checked; --rules names the others.\n";
const files: Record<string, string> = {
  'clean.json': build(),
  'wrong.json': build({ set: { '/basePath': 'v1' } }),
  'warned.json': build({ remove: ['/parameters/ParcelId/x-ms-url-encoding'] }),
};
files['-'] = files['wrong.json'] ?? '';

async function command(...args: string[]) {
  let [out, err, served] = ['', '', false];
  const code = await run(args, {
    version: '1.2.3',
    read: async (path) => {
      const text = files[path];
      if (text === undefined) throw new Error(`No such file: ${path}`);
      return text;
    },
    out: (text) => {
      out += text;
    },
    err: (text) => {
      err += text;
    },
    serve: async () => {
      served = true;
    },
  });
  return { code, out, err, served };
}

describe('command', () => {
  test('a right file', async () => {
    expect(await command('clean.json')).toEqual({
      code: 0,
      out: `0 errors, 0 warnings in 1 file. ${SUMMARY}`,
      err: '',
      served: false,
    });
  });

  test('a wrong file: the place, the rule and the repair', async () => {
    const { code, out } = await command('wrong.json');
    const [finding, fix, summary] = out.split('\n');
    expect(code).toBe(1);
    expect(finding).toMatch(FINDING);
    expect(fix).toMatch(FIX);
    expect(`${summary}\n`).toBe(`1 error, 0 warnings in 1 file. ${SUMMARY}`);
  });

  test('a warning alone is no failure, unless --strict', async () => {
    const { code, out } = await command('warned.json');
    expect(code).toBe(0);
    expect(out).toContain(': warning PathParameterMissingEncoding: ');
    expect(out).toContain('0 errors, 1 warning in 1 file.');
    expect((await command('--strict', 'warned.json')).code).toBe(1);
    expect((await command('--strict', 'clean.json')).code).toBe(0);
  });

  test('several files, and standard input', async () => {
    const { code, out } = await command('clean.json', 'warned.json', '-');
    expect(code).toBe(1);
    expect(out).toContain('\n-:');
    expect(out).toContain('1 error, 1 warning in 3 files.');
  });

  test('leaves rules out', async () => {
    const { code } = await command('--ignore', 'BasePathNotValid', '--ignore=TagRedefined', '-');
    expect(code).toBe(0);
  });

  test('prints JSON', async () => {
    const { code, out } = await command('--json', 'clean.json', 'wrong.json');
    const finding = { rule: 'BasePathNotValid', level: 'error', pointer: '/basePath' };
    expect(code).toBe(1);
    expect(JSON.parse(out)).toMatchObject([
      { path: 'clean.json', findings: [] },
      { path: 'wrong.json', findings: [finding] },
    ]);
  });

  test('lists every rule', async () => {
    const { code, out } = await command('--rules');
    const lines = out.trimEnd().split('\n');
    expect(code).toBe(0);
    expect(lines).toHaveLength(RULES.length);
    expect(lines).toContain('error        BasePathNotValid');
    expect(lines).toContain('warning      PathParameterMissingEncoding');
    expect(lines).toContain('not checked  SchemaTooDeep: The page does not give the limit.');
  });

  test.each([
    ['--help', HELP],
    ['--version', '1.2.3\n'],
  ])('%s', async (option, expected) => {
    expect(await command(option)).toMatchObject({ code: 0, out: expected });
  });

  test.each([
    [[], 'Usage:'],
    [['gone.json'], 'power-platform-swagger-validator: No such file: gone.json'],
    [['--wrong'], "power-platform-swagger-validator: Unknown option '--wrong'"],
    [['--ignore', 'Base', 'clean.json'], 'There is no rule "Base".'],
  ])('answers 2 for %j', async (args, expected) => {
    const { code, out, err } = await command(...args);
    expect([code, out]).toEqual([2, '']);
    expect(err).toContain(expected);
  });

  test('starts the server', async () => {
    expect(await command('mcp')).toMatchObject({ code: 0, out: '', served: true });
  });
});

describe('readText', () => {
  async function* chunks(...parts: number[][]) {
    for (const part of parts) yield Uint8Array.from(part);
  }

  test('joins characters that are cut in two', async () => {
    expect(await readText(chunks([0xc3], [0xa9]), 2)).toBe('é');
  });

  test('refuses too much, and bytes that are not UTF-8', async () => {
    await expect(readText(chunks([0x61], [0x61]), 1)).rejects.toThrow('larger than 1 bytes');
    await expect(readText(chunks([0xff]), 1)).rejects.toThrow('not UTF-8');
  });
});

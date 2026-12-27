import { describe, expect, test } from 'vitest';
import { HELP, run } from '../src/command.ts';
import { readText } from '../src/read.ts';

const files: Record<string, string> = { 'clean.txt': 'a\n', 'dirty.txt': 'a \n' };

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
  test('answers 0 when nothing is found', async () => {
    expect(await command('clean.txt')).toMatchObject({ code: 0, out: '', err: '' });
  });

  test('answers 1 and names the place', async () => {
    const { code, out } = await command('clean.txt', 'dirty.txt');
    expect([code, out]).toEqual([1, 'dirty.txt:1:2: Blank at line end\n']);
  });

  test('prints JSON', async () => {
    const { code, out } = await command('--json', 'dirty.txt');
    const findings = [{ line: 1, column: 2, message: 'Blank at line end' }];
    expect([code, JSON.parse(out)]).toEqual([1, [{ path: 'dirty.txt', findings }]]);
  });

  test.each([
    ['--help', HELP],
    ['--version', '1.2.3\n'],
  ])('%s', async (option, expected) => {
    expect(await command(option)).toMatchObject({ code: 0, out: expected });
  });

  test.each([
    [[], 'Usage:'],
    [['gone.txt'], 'power-platform-swagger-validator: No such file: gone.txt'],
    [['--wrong'], "power-platform-swagger-validator: Unknown option '--wrong'"],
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

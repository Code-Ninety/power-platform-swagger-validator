import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { JsonError, type JsonNode, lineCounter, parseJson, pointerOf } from '../src/core/json.ts';

const plain = (node: JsonNode): unknown => {
  if (node.kind === 'scalar') return node.value;
  if (node.kind === 'array') return node.items.map(plain);
  return new Map([...node.members].map(([name, member]) => [name, plain(member)]));
};
const mapped = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(mapped);
  if (value === null || typeof value !== 'object') return value;
  return new Map(Object.entries(value).map(([name, member]) => [name, mapped(member)]));
};
const errorOf = (text: string) => {
  try {
    parseJson(text);
  } catch (error) {
    if (error instanceof JsonError) return [error.rule, error.offset, error.message];
    throw error;
  }
  return undefined;
};
const all = (node: JsonNode): JsonNode[] => {
  const inside = node.kind === 'object' ? [...node.members.values()] : [];
  return [node, ...(node.kind === 'array' ? node.items : inside).flatMap(all)];
};

const tooDeep = (offset: number) => [
  'too-deep',
  offset,
  'More than 100 lists and objects inside each other.',
];

describe('parseJson', () => {
  test('gives the values of JSON.parse', async () => {
    await fc.assert(
      fc.property(fc.json({ maxDepth: 5 }), fc.constantFrom(0, 1, '\t'), (json, indent) => {
        const value: unknown = JSON.parse(json);
        const text = JSON.stringify(value, undefined, indent);
        expect(plain(parseJson(text).root)).toEqual(mapped(value));
      }),
      { numRuns: 500 },
    );
  });

  test('takes and refuses the same texts as JSON.parse', async () => {
    const parts = ['{', '}', '[', ']', ',', ':', '"a"', '"', '\\', '\\u00', '1', '-', '0', '.5'];
    const more = ['e+', '1e3', 'true', 'nul', 'null', ' ', '\n', '\u00a0', '\u0001', '//', "'"];
    const texts = fc.array(fc.constantFrom(...parts, ...more), { maxLength: 8 });
    await fc.assert(
      fc.property(texts, (some) => {
        const text = some.join('');
        let right = true;
        try {
          JSON.parse(text);
        } catch {
          right = false;
        }
        expect(errorOf(text) === undefined).toBe(right);
      }),
      { numRuns: 20_000 },
    );
  });

  test('knows where everything stands', () => {
    const text = '{ "a/b" : [ 1, {"~": "x"} ] }';
    const nodes = all(parseJson(text).root);
    expect(
      nodes.map((node) => [
        pointerOf(node),
        text.slice(node.start, node.end),
        node.nameStart ?? null,
      ]),
    ).toEqual([
      ['', text, null],
      ['/a~1b', '[ 1, {"~": "x"} ]', 2],
      ['/a~1b/0', '1', 12],
      ['/a~1b/1', '{"~": "x"}', 15],
      ['/a~1b/1/~0', '"x"', 16],
    ]);
  });

  test('skips a byte order mark and counts it', () => {
    const { root } = parseJson('\ufeff{}');
    expect([root.kind, root.start]).toEqual(['object', 1]);
  });

  test('keeps the later of two equal keys and names it', () => {
    const { root, repeated } = parseJson('{"a": 1, "b": {"a": 1}, "a": 2, "\\u0061": 3}');
    expect(plain(root)).toEqual(
      new Map<string, unknown>([
        ['a', 3],
        ['b', new Map([['a', 1]])],
      ]),
    );
    expect(repeated.map((node) => [pointerOf(node), node.nameStart])).toEqual([
      ['/a', 24],
      ['/a', 32],
    ]);
  });

  test('takes keys that mean something to JavaScript', () => {
    const { root } = parseJson('{"__proto__": 1, "constructor": 2, "": 3}');
    expect(plain(root)).toEqual(
      new Map([
        ['__proto__', 1],
        ['constructor', 2],
        ['', 3],
      ]),
    );
  });

  test.each([
    ['', 0, 'A value is expected.'],
    ['{"a": 1,}', 8, 'A key in double quotes is expected.'],
    ['{"a" 1}', 5, 'A colon is expected.'],
    ['[1 2]', 3, 'A comma or "]" is expected.'],
    ['{"a": 1]', 7, 'A comma or "}" is expected.'],
    ['{} {}', 3, 'Text follows the end of the value.'],
    ['{"a": "x\ny"}', 8, 'A control character stands inside a string.'],
    ['{\n  // note\n}', 4, 'A key in double quotes is expected.'],
    ["{'a': 1}", 1, 'A key in double quotes is expected.'],
    ['[01]', 2, 'A comma or "]" is expected.'],
    ['["\\x"]', 2, 'A string holds an unknown escape.'],
    ['["\\x0041"]', 2, 'A string holds an unknown escape.'],
    ['["\\u004"]', 2, 'A string holds an unknown escape.'],
    ['["abc', 1, 'A string is not closed.'],
    ['{"a": [1', 8, 'A comma or "]" is expected.'],
  ])('says where %j goes wrong', (text, offset, message) => {
    expect(errorOf(text)).toEqual(['json-syntax', offset, message]);
  });

  test('knows every escape', () => {
    const text = String.raw`"\"\\\/\b\f\n\r\t\u00e9\uD83D\uDE00"`;
    expect(plain(parseJson(text).root)).toBe('"\\/\b\f\n\r\té😀');
  });

  test('stops at 100 lists and objects inside each other', () => {
    expect(errorOf('['.repeat(100) + ']'.repeat(100))).toBeUndefined();
    expect(errorOf('['.repeat(101) + ']'.repeat(101))).toEqual(tooDeep(100));
    expect(errorOf('{"a":'.repeat(1_000_000))).toEqual(tooDeep(500));
  });
});

describe('lineCounter', () => {
  test('counts a byte order mark as no column', () => {
    expect(lineCounter('\ufeffab')(1)).toEqual({ line: 1, column: 1 });
    expect(lineCounter('a\ufeff')(1)).toEqual({ line: 1, column: 2 });
  });

  test('counts lines after LF, CR LF and CR', () => {
    const at = lineCounter('ab\nc\r\n\rd😀e');
    expect([0, 2, 3, 6, 7, 10].map((offset) => at(offset))).toEqual([
      { line: 1, column: 1 },
      { line: 1, column: 3 },
      { line: 2, column: 1 },
      { line: 3, column: 1 },
      { line: 4, column: 1 },
      { line: 4, column: 4 },
    ]);
  });
});

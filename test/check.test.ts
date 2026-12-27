import { describe, expect, test } from 'vitest';
import { Problems } from '../src/core/problems.ts';
import { check, MAX_FINDINGS, MAX_LENGTH, RULES, RULES_PAGE } from '../src/index.ts';
import { build, type Change, CONNECTOR, WRONG } from './cases/build.ts';

const DEPOTS = '/paths/~1parcels/get/parameters/0/x-ms-dynamic-values';
const HALF = /\p{Cs}/u;
const SENTENCE = /^[^a-z\n].*\.$/u;
const first = (change: Change) => check(build(change))[0];

describe('a finding', () => {
  test('has everything a reader needs', () => {
    const text = CONNECTOR.replace('"ListDepots"', '"ListDepot"');
    const line = text.split('\n').findIndex((some) => some.includes('"ListDepot"')) + 1;
    const column = (text.split('\n')[line - 1]?.indexOf('"operationId"') ?? 0) + 1;
    expect(check(text)).toEqual([
      {
        rule: 'OperationIdNotFound',
        level: 'error',
        message: expect.stringContaining('"ListDepot"'),
        fix: expect.stringContaining('"ListDepots"'),
        pointer: `${DEPOTS}/operationId`,
        line,
        column,
        source: `${RULES_PAGE}#operations`,
      },
    ]);
  });

  test('of a value in a list points at the value', () => {
    const text =
      '{"swagger":"2.0","info":{"title":"a","version":"1"},\n"schemes":["https",\n "ftp"],"paths":{}}';
    expect(check(text)).toMatchObject([
      { rule: 'SchemeNotValid', pointer: '/schemes/1', line: 3, column: 2 },
    ]);
  });

  test('has the level and the section of its rule, and speaks in whole sentences', () => {
    for (const wrong of WRONG) {
      for (const { rule, level, message, fix, source } of check(build(wrong))) {
        const listed = RULES.find(({ name }) => name === rule);
        expect(listed).toMatchObject({ level });
        expect(source).toBe(`${RULES_PAGE}#${listed?.section}`);
        expect(message).toMatch(SENTENCE);
        expect(fix).toMatch(SENTENCE);
        expect(message.length + fix.length).toBeLessThan(500);
      }
    }
  });

  test.each<[string, Change, string[], string[]]>([
    [
      'the value path and the operation',
      { set: { [`${DEPOTS}/value-title`]: 'title' } },
      ['"title"', '"ListDepots"'],
      [],
    ],
    [
      'both types',
      { set: { '/paths/~1parcels/get/parameters/2/default': '10' } },
      ['string', 'integer'],
      ['10'],
    ],
    [
      'the allowed values',
      { set: { '/paths/~1depots/get/x-ms-visibility': 'Internal' } },
      ['"Internal"'],
      ['"internal"', '"important"', '"advanced"'],
    ],
    [
      'the missing parameter',
      { set: { '/paths/~1hooks~1{hook}/delete/parameters': [] } },
      ['"hook"', '"RemoveHook"'],
      ['"path"'],
    ],
    [
      'the nearest definition',
      { set: { '/definitions/NewParcel/properties/depot/$ref': '#/definitions/depot' } },
      ['#/definitions/depot'],
      ['#/definitions/Depot'],
    ],
    ['the missing key', { remove: ['/info/title'] }, ['"title"'], ['"title"']],
    [
      'the similar path',
      {
        set: {
          '/paths/~1parcels~1lost': {
            get: { operationId: 'Lost', responses: { 200: { description: 'a', schema: {} } } },
          },
        },
      },
      ['/parcels/lost', '/parcels/{id}'],
      [],
    ],
    [
      'the unknown scope',
      { set: { '/security/0/login': ['write'] } },
      ['"write"', '"login"'],
      ['"read"'],
    ],
  ])('names %s', (_, change, message, fix) => {
    const found = first(change);
    for (const part of message) expect(found?.message).toContain(part);
    for (const part of fix) expect(found?.fix).toContain(part);
  });

  test('shows foreign names short and without control or direction characters', () => {
    const name = `a\u001b[31m\u202e\u0007${'b'.repeat(500)}`;
    const found = first({ set: { [`${DEPOTS}/operationId`]: name } });
    expect(found?.message).toContain('a·[31m··b');
    expect(found?.message.length).toBeLessThan(250);
  });

  test('never cuts a character in two', () => {
    const found = first({ set: { [`${DEPOTS}/operationId`]: `${'a'.repeat(59)}😀b` } });
    expect(found?.message).not.toMatch(HALF);
  });
});

describe('a repair', () => {
  const fixOf = (set: Record<string, unknown>) => first({ set })?.fix;

  test('gives a long name whole', () => {
    const name = 'A'.repeat(58);
    const reference = { $ref: `#/definitions/${name}c` };
    expect(fixOf({ [`/definitions/${name}b`]: {}, '/definitions/Extra': reference })).toBe(
      `Write "#/definitions/${name}b", or add the missing entry.`,
    );
  });

  test.each([
    ['10', 'integer', 'Write 10 without the quotes.'],
    ['-1234', 'integer', 'Write -1234 without the quotes.'],
    ['1234', 'number', 'Write 1234 without the quotes.'],
    ['trueish', 'boolean', 'Write a default of type boolean, or remove it.'],
    ['untrue', 'boolean', 'Write a default of type boolean, or remove it.'],
    ['-0.50', 'number', 'Write -0.50 without the quotes.'],
    ['007', 'integer', 'Write a default of type integer, or remove it.'],
    ['01.5', 'number', 'Write a default of type number, or remove it.'],
    ['true', 'boolean', 'Write true without the quotes.'],
  ])('of the default %j for %s can be typed as it stands', (preset, type, fix) => {
    expect(fixOf({ '/definitions/Extra': { type, default: preset } })).toBe(fix);
  });

  test('offers a name only when most of it is the same', () => {
    const remove = 'Remove it, or write it as an extension, "x-anyOf".';
    expect(fixOf({ '/definitions/Extra': { anyOf: [] } })).toBe(remove);
    expect(fixOf({ '/definitions/Extra': { patern: 'a' } })).toContain('Write "pattern"');
  });

  test('a limit that is switched off is not called true', () => {
    const extra = { type: 'integer', exclusiveMaximum: false };
    expect(first({ set: { '/definitions/Extra': extra } })?.message).toBe(
      'There is an "exclusiveMaximum" here, but no "maximum".',
    );
  });
});

describe('Problems', () => {
  test('of one place stand in the order of their names', () => {
    const problems = new Problems(new Set(), 5);
    for (const rule of ['UrlNotValid', 'BasePathNotValid', 'TagRedefined']) {
      problems.add(problem(0, rule));
    }
    expect(problems.findings('a').map(({ rule }) => rule)).toEqual([
      'BasePathNotValid',
      'TagRedefined',
      'UrlNotValid',
    ]);
  });

  const problem = (offset: number, rule = 'BasePathNotValid') => ({
    rule,
    message: 'M.',
    fix: 'F.',
    offset,
  });

  test('keeps the first ones of the file, in whatever order they come', () => {
    for (const offsets of [
      [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      [5, 0, 9, 1, 8, 2, 7, 3, 6, 4],
    ]) {
      const problems = new Problems(new Set(), 3);
      for (const offset of offsets) problems.add(problem(offset));
      expect(problems.findings('0123456789').map(({ column }) => column)).toEqual([1, 2, 3]);
    }
  });

  test('counts neither ignored rules nor the same one twice', () => {
    const problems = new Problems(new Set(['TagRedefined']), 2);
    for (const offset of [0, 0, 0, 1]) problems.add(problem(offset));
    problems.add(problem(0, 'TagRedefined'));
    problems.add(problem(1, 'ArrayDuplicateValue'));
    expect(problems.findings('ab').map(({ rule, column }) => `${rule} ${column}`)).toEqual([
      'BasePathNotValid 1',
      'ArrayDuplicateValue 2',
    ]);
  });
});

describe('check', () => {
  test('answers in the order of the file', () => {
    const found = check(
      build({ set: { '/basePath': 'v1', '/tags/1': { name: 'Parcels' }, '/info/version': '' } }),
    );
    expect(found.map(({ pointer }) => pointer)).toEqual([
      '/info/version',
      '/basePath',
      '/tags/1/name',
    ]);
  });

  test('leaves out what it is told to ignore, and refuses names it does not know', () => {
    const text = build({ set: { '/basePath': 'v1', '/info/version': '' } });
    expect(check(text, { ignore: ['BasePathNotValid'] }).map(({ rule }) => rule)).toEqual([
      'RequiredValueEmpty',
    ]);
    expect(() => check(text, { ignore: ['BasePath'] })).toThrow(
      new RangeError('There is no rule "BasePath".'),
    );
  });

  test('takes the names of our own findings', () => {
    const own = ['json-syntax', 'too-deep', 'too-large', 'not-a-connector', 'duplicate-key'];
    expect(check('[]', { ignore: own })).toEqual([]);
    expect(check('[', { ignore: own })).toEqual([]);
  });

  test('finds a key that is there twice', () => {
    const text = CONNECTOR.replace('"title"', '"title": "Old",\n    "title"');
    expect(check(text)).toMatchObject([
      { rule: 'duplicate-key', level: 'warning', pointer: '/info/title', line: 5, column: 5 },
    ]);
    expect(check(text)[0]).not.toHaveProperty('source');
    expect(check(text, { ignore: ['duplicate-key'] })).toEqual([]);
  });

  test.each([
    ['{\n  "swagger": "2.0",\n}', { rule: 'json-syntax', line: 3, column: 1 }],
    ['', { rule: 'json-syntax', line: 1, column: 1 }],
    [`{"a":\n${'['.repeat(200)}`, { rule: 'too-deep', line: 2, column: 100 }],
    ['[]', { rule: 'not-a-connector', line: 1, column: 1 }],
    ['{"properties": {"iconBrandColor": "#007ee5"}}', { rule: 'not-a-connector' }],
    [
      '{"openapi": "3.0.1", "info": {}, "paths": {}, "components": {}}',
      { rule: 'SpecificationVersionIncorrect', pointer: '/openapi', line: 1, column: 2 },
    ],
  ])('says one thing about %j', (text, expected) => {
    expect(check(text)).toMatchObject([{ level: 'error', ...expected }]);
  });

  test.each([
    [
      '{"a": 1,}',
      'A key in double quotes is expected.',
      'Correct the text at this place; comments and trailing commas are not allowed.',
    ],
    [
      '['.repeat(101),
      'More than 100 lists and objects inside each other.',
      'Move repeated parts into "definitions" and point to them with "$ref".',
    ],
    [
      '{}',
      'This is not the definition of a connector.',
      'Choose the file "apiDefinition.swagger.json".',
    ],
    [
      '{"openapi": "3.0.1"}',
      'The file is OpenAPI 3, but connectors take only OpenAPI 2.0.',
      'Convert the definition to OpenAPI 2.0, with "swagger": "2.0".',
    ],
    [
      '{"swagger": "2.0", "info": {"title": "a", "title": "a", "version": "1"}, "paths": {}}',
      'A key stands twice in one object; only the last one counts.',
      'Remove one of the two.',
    ],
  ])('says about %j what to do', (text, message, fix) => {
    expect(check(text)).toMatchObject([{ message, fix }]);
  });

  test.each(['swagger', 'info', 'paths'])('takes a file with only %j for a connector', (key) => {
    const rules = check(JSON.stringify({ [key]: {} })).map(({ rule }) => rule);
    expect(rules).toContain('RequiredPropertyMissing');
  });

  test('judges a file that has both versions by its own', () => {
    const text = build({ set: { '/openapi': '3.0.1' } });
    expect(check(text).map(({ rule }) => rule)).toEqual(['ExtensionNameNotValid']);
  });

  test('reads a file with a byte order mark', () => {
    expect(check(`\ufeff${CONNECTOR}`)).toEqual([]);
  });

  test('returns at most a thousand findings', () => {
    const wrong = Object.fromEntries(
      Array.from({ length: MAX_FINDINGS + 500 }, (_, index) => [`A${index}`, { type: 'array' }]),
    );
    expect(check(build({ set: { '/definitions/Many': { properties: wrong } } }))).toHaveLength(
      MAX_FINDINGS,
    );
  });

  test('refuses a text that is too long', () => {
    expect(() => check(' '.repeat(MAX_LENGTH + 1))).toThrow('longer than 10000000 characters');
  });
});

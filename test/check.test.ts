import { describe, expect, test } from 'vitest';
import { check, MAX_FINDINGS, MAX_LENGTH, RULES, RULES_PAGE } from '../src/index.ts';
import { build, type Change, CONNECTOR, WRONG } from './cases/build.ts';

const DEPOTS = '/paths/~1parcels/get/parameters/0/x-ms-dynamic-values';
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

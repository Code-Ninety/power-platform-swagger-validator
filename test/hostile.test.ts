import { describe, expect, test, vi } from 'vitest';
import { check } from '../src/index.ts';
import { build } from './cases/build.ts';

// Much for a slow machine that measures coverage as well, little against what each of these files
// takes when the work multiplies: minutes, or all of the memory.
const LIMIT = 90_000;
vi.setConfig({ testTimeout: 150_000 });
const quick = (text: string) => {
  const start = performance.now();
  const found = check(text);
  expect(performance.now() - start).toBeLessThan(LIMIT);
  return found.map(({ rule }) => rule);
};
const list = (length: number, make: (index: number) => [string, unknown]) =>
  Object.fromEntries(Array.from({ length }, (_, index) => make(index)));
const definitions = (more: Record<string, unknown>, start = 'D0') =>
  build({
    set: {
      ...Object.fromEntries(
        Object.entries(more).map(([name, schema]) => [`/definitions/${name}`, schema]),
      ),
      '/paths/~1parcels/post/parameters/0/schema': { $ref: `#/definitions/${start}` },
      '/paths/~1parcels/post/responses/201/schema': { $ref: `#/definitions/${start}` },
    },
  });
const ref = (index: number) => ({ $ref: `#/definitions/D${index}` });

describe('references that multiply', () => {
  test('two ways at each of 60 steps', () => {
    const steps = list(60, (index) => [
      `D${index}`,
      { type: 'object', properties: { a: ref(index + 1), b: ref(index + 1) } },
    ]);
    expect(quick(definitions({ ...steps, D60: { type: 'string' } }))).toEqual([]);
  });

  test('two ways at each of 60 steps, down to a notification URL', () => {
    const steps = list(60, (index) => [
      `D${index}`,
      { type: 'object', required: ['a'], properties: { a: ref(index + 1), b: ref(index + 1) } },
    ]);
    const url = { type: 'string', 'x-ms-visibility': 'internal', 'x-ms-notification-url': true };
    const found = quick(definitions({ ...steps, D60: url }));
    expect(found).toContain('NotificationUrlNotRequired');
  });

  test('allOf twice at each of 60 steps, behind a value path', () => {
    const steps = list(60, (index) => [`D${index}`, { allOf: [ref(index + 1), ref(index + 1)] }]);
    const text = definitions({ ...steps, D60: { type: 'object', properties: { value: {} } } });
    const file = JSON.parse(text);
    file.paths['/depots'].get.responses['200'].schema = { $ref: '#/definitions/D0' };
    expect(quick(JSON.stringify(file))).toEqual([]);
  });

  test('a chain of 20,000 references, and one that ends in a circle', () => {
    const chain = list(20_000, (index) => [`D${index}`, ref(index + 1)]);
    expect(quick(definitions({ ...chain, D20000: { type: 'string' } }))).toEqual([]);
    expect(quick(definitions({ ...chain, D20000: ref(0) }))).toContain('SchemaRefLoopNotAllowed');
  });

  test('5,000 required steps in a chain and in a circle', () => {
    const steps = list(5000, (index) => [
      `D${index}`,
      { type: 'object', required: ['a'], properties: { a: ref(index + 1) } },
    ]);
    expect(quick(definitions({ ...steps, D5000: { type: 'string' } }))).toEqual([]);
    const circle = { type: 'object', required: ['a'], properties: { a: ref(0) } };
    expect(quick(definitions({ ...steps, D5000: circle }))).toContain(
      'RequiredLoopInSchemaNotAllowed',
    );
  });
});

describe('much of one thing', () => {
  const answer = { 200: { description: 'a', schema: { type: 'string' } } };

  test('50,000 operations', () => {
    const paths = list(50_000, (index) => [
      `/a/${index}`,
      { get: { operationId: `A${index}`, responses: answer } },
    ]);
    const file = { ...JSON.parse(build()), paths };
    // Without indentation: with it, the text is longer than `check` takes.
    expect(quick(JSON.stringify(file))).toContain('TotalOperationsCountExceedsMaxAllowed');
  });

  test('200 operations that share a body of 20,000 properties', () => {
    const body = { type: 'object', properties: list(20_000, (index) => [`p${index}`, {}]) };
    const paths = list(200, (index) => [
      `/a/${index}`,
      {
        post: {
          operationId: `A${index}`,
          parameters: [{ name: 'body', in: 'body', schema: { $ref: '#/definitions/Body' } }],
          responses: { 200: { description: 'a', schema: { $ref: '#/definitions/Body' } } },
        },
      },
    ]);
    const text = build({
      remove: ['/x-ms-capabilities'],
      set: { '/paths': paths, '/definitions/Body': body },
    });
    expect(quick(text)).toEqual([]);
  });

  test('one path of 300,000 brackets, one summary of a million letters', () => {
    const path = `/${'{'.repeat(300_000)}`;
    const found = quick(
      build({
        set: {
          [`/paths/${path.replaceAll('/', '~1')}`]: {
            get: { operationId: 'A', summary: 'a'.repeat(1_000_000), responses: answer },
          },
        },
      }),
    );
    expect(found).toEqual(['OperationPathTemplateNotValid', 'OperationSummaryTooLong']);
  });

  test('100,000 values in an enum, all the same', () => {
    const same = Array.from({ length: 100_000 }, () => 'a');
    const found = quick(build({ set: { '/definitions/E': { type: 'string', enum: same } } }));
    expect(found).toHaveLength(1000);
  });
});

describe('values that look like something else', () => {
  test('a slow pattern is compiled and never run', () => {
    const slow = { type: 'string', pattern: '^(a+)+$', default: `${'a'.repeat(50_000)}!` };
    expect(quick(build({ set: { '/definitions/P': slow } }))).toEqual([]);
  });

  test('a pattern of a million brackets', () => {
    quick(build({ set: { '/definitions/P': { type: 'string', pattern: '('.repeat(1_000_000) } } }));
  });

  test('texts that make careless expressions slow', () => {
    const blanks = ' '.repeat(100_000);
    const found = quick(
      build({
        set: {
          '/host': `${'a.'.repeat(100_000)}!`,
          '/info/contact/email': `a@${'a.'.repeat(100_000)}!`,
          '/info/contact/url': `https://${'a'.repeat(100_000)}${blanks}`,
          '/consumes': [`application/json${blanks};${blanks}\n`],
        },
      }),
    );
    expect(found).toEqual(expect.arrayContaining(['HostNameNotValid', 'ContactEmailNotValid']));
  });

  test('keys of built-in objects are only keys', () => {
    const odd = { constructor: {}, toString: {}, hasOwnProperty: {} };
    const text = build({ set: { '/definitions/O': { type: 'object', properties: odd } } });
    expect(quick(text.replace('"constructor"', '"__proto__"'))).toEqual([]);
    expect(({} as Record<string, unknown>)['constructor']).toBe(Object);
  });
});

describe('work that multiplies', () => {
  const file = (more: Record<string, unknown>) =>
    JSON.stringify({ swagger: '2.0', info: { title: 'a', version: '1' }, paths: {}, ...more });
  const answers = { 200: { description: 'a', schema: { type: 'string' } } };
  const wide = { $ref: '#/definitions/Wide' };
  const body = (schema: unknown) => ({ name: 'body', in: 'body', schema });
  const call = { operationId: 'A0', parameters: { a: { parameter: 'b' } } };
  const operations = (count: number, more: (index: number) => Record<string, unknown>) =>
    list(count, (index) => [
      `/a/${index}`,
      { post: { operationId: `A${index}`, responses: answers, ...more(index) } },
    ]);
  const properties = (count: number, schema = {}) => ({
    Wide: { type: 'object', properties: list(count, (index) => [`p${index}`, schema]) },
  });

  test('a million empty tags', () => {
    const tags = Array.from({ length: 1_000_000 }, () => ({}));
    expect(quick(file({ tags }))).toHaveLength(1000);
  });

  test('a webhook with 200,000 properties', () => {
    const paths = operations(1, () => ({ parameters: [body(wide)] }));
    expect(quick(file({ paths, definitions: properties(200_000) }))).toEqual([]);
  });

  test('256 long paths that differ in the last step', () => {
    const start = '/{a}'.repeat(9000);
    const paths = list(256, (index) => [
      `${start}/${index}`,
      { get: { operationId: `A${index}`, responses: answers } },
    ]);
    expect(quick(file({ paths }))).toContain('OperationMissingPathParameter');
  });

  test('100,000 unknown requirements, and as many definitions', () => {
    const security = Array.from({ length: 100_000 }, (_, index) => ({ [`x${index}`]: [] }));
    const definitions = list(100_000, (index) => [`s${index}`, { type: 'basic' }]);
    expect(quick(file({ security, securityDefinitions: definitions }))).toHaveLength(1000);
  });

  test('200,000 unknown scopes, and as many known ones', () => {
    const login = {
      type: 'oauth2',
      flow: 'implicit',
      authorizationUrl: 'https://example.com',
      scopes: list(200_000, (index) => [`s${index}`, '']),
    };
    const security = [{ login: Array.from({ length: 200_000 }, (_, index) => `x${index}`) }];
    expect(quick(file({ security, securityDefinitions: { login } }))).toHaveLength(1000);
  });

  test.each<[string, () => Record<string, unknown>]>([
    [
      '60,000 answers around one wide schema',
      () => ({
        paths: operations(1, () => ({
          responses: list(60_000, (index) => [
            `${index}`,
            { description: 'a', schema: { properties: { a: wide } } },
          ]),
        })),
        definitions: properties(100_000),
      }),
    ],
    [
      '256 operations with 50,000 calls each',
      () => ({
        paths: operations(256, () => ({ parameters: [body(wide)] })),
        definitions: properties(50_000, { type: 'string', 'x-ms-dynamic-values': call }),
      }),
    ],
    [
      '40,000 calls, each through 60,000 parameters',
      () => ({
        paths: operations(1, () => ({
          parameters: Array.from({ length: 100_000 }, (_, index) => ({
            name: `q${index}`,
            in: 'query',
            type: 'string',
            ...(index < 60_000 ? {} : { 'x-ms-dynamic-values': call }),
          })),
        })),
      }),
    ],
    [
      'an allOf of 20,000 steps, entered at each of them',
      () => ({
        paths: {
          ...operations(1, () => ({
            parameters: Array.from({ length: 20_000 }, (_, index) => ({
              name: `z${index}`,
              in: 'query',
              type: 'string',
              'x-ms-dynamic-values': { operationId: `T${index}`, 'value-collection': 'v' },
            })),
          })),
          ...list(20_000, (index) => [
            `/t/${index}`,
            {
              get: {
                operationId: `T${index}`,
                responses: { 200: { description: 'a', schema: ref(index) } },
              },
            },
          ]),
        },
        definitions: list(20_000, (index) => [`D${index}`, { allOf: [ref(index + 1)] }]),
      }),
    ],
  ])('%s: the check ends and says so', (_, make) => {
    expect(quick(file(make()))).toContain('too-large');
  });

  test('the answer stands at the top, beside what was found before', () => {
    const answers = list(4000, (index) => [
      `${index}`,
      { description: 'a', schema: { properties: { a: wide } } },
    ]);
    const paths = operations(1, () => ({ responses: answers }));
    const info = { title: '', version: '1' };
    const [first, second] = check(file({ info, paths, definitions: properties(1000) }));
    expect(first).toMatchObject({ rule: 'too-large', level: 'error', pointer: '', line: 1 });
    expect(first?.message).toContain('not every rule was checked');
    expect(second?.rule).toBe('RequiredValueEmpty');
  });
});

import * as fc from 'fast-check';
import { describe, expect, test, vi } from 'vitest';
import { check, RULES } from '../src/index.ts';
import { build, CONNECTOR, WRONG } from './cases/build.ts';

vi.setConfig({ testTimeout: 60_000 });

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Every place in a value, as a list of keys. */
function placesIn(value: Json, at: string[] = []): string[][] {
  if (value === null || typeof value !== 'object') return [at];
  return [at, ...Object.entries(value).flatMap(([key, inside]) => placesIn(inside, [...at, key]))];
}

function put(value: Json, [key, ...rest]: string[], change: Json): Json {
  if (key === undefined) return change;
  const copy = structuredClone(value) as { [key: string]: Json };
  copy[key] = put(copy[key] ?? null, rest, change);
  return copy;
}

const connector = JSON.parse(CONNECTOR) as Json;
const places = placesIn(connector);
const words = [
  'type',
  '$ref',
  'required',
  'properties',
  'items',
  'in',
  'name',
  'allOf',
  'schema',
  'operationId',
  'parameters',
  'x-ms-dynamic-values',
  'x-ms-dynamic-tree',
  'x-ms-notification-url',
  'responses',
  'x-ms-api-annotation',
  'enum',
  'default',
  '__proto__',
  'constructor',
];
const values = ['array', 'object', '#/definitions/Parcel', '#/definitions/%', 'body', 'path', ''];
const { change } = fc.letrec<{ change: Json }>((tie) => ({
  change: fc.oneof(
    { maxDepth: 3 },
    fc.constantFrom<Json[]>(null, true, 0, -1, 1.5, {}, [], ...values),
    fc.array(tie('change'), { maxLength: 3 }),
    fc.dictionary(fc.constantFrom(...words), tie('change'), { maxKeys: 4 }),
  ),
}));
const damaged = fc
  .array(fc.tuple(fc.constantFrom(...places), change), { minLength: 1, maxLength: 3 })
  .map((all) =>
    all.reduce<Json>((value, [at, into]) => {
      try {
        return put(value, at, into);
      } catch {
        return value; // An earlier change took the place away.
      }
    }, connector),
  );

const known = new Set(RULES.map(({ name }) => name));
const at = (value: Json, pointer: string): unknown => {
  let found: unknown = value;
  for (const step of pointer.split('/').slice(1)) {
    const key = step.replaceAll('~1', '/').replaceAll('~0', '~');
    if (typeof found !== 'object' || found === null || !Object.hasOwn(found, key)) {
      throw new Error(`Nothing at ${pointer}`);
    }
    found = (found as Record<string, unknown>)[key];
  }
  return found;
};

describe('whatever the file holds', () => {
  test('a damaged connector gets an answer, and every finding a real place', async () => {
    await fc.assert(
      fc.property(damaged, (value) => {
        const text = JSON.stringify(value);
        for (const { rule, pointer, line, column } of check(text)) {
          expect(known.has(rule) || rule === 'not-a-connector').toBe(true);
          expect(line).toBe(1);
          expect(column).toBeGreaterThan(0);
          // The text, because a gap in a list of JavaScript is a null in JSON.
          at(JSON.parse(text), pointer);
        }
      }),
      { numRuns: 1500 },
    );
  });

  test('any text gets an answer', async () => {
    await fc.assert(fc.property(fc.string({ unit: 'binary' }), (text) => check(text).length > 0));
    await fc.assert(fc.property(fc.json(), (text) => Array.isArray(check(text))));
  });

  test('half a file is one syntax error', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: CONNECTOR.trimEnd().length - 1 }), (length) => {
        expect(check(CONNECTOR.slice(0, length)).map(({ rule }) => rule)).toEqual(['json-syntax']);
      }),
    );
  });
});

describe('the answer does not depend on', () => {
  const short = (text: string) => check(text).map(({ rule, pointer }) => `${rule} ${pointer}`);

  test('blanks and line breaks', async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...WRONG), fc.constantFrom(0, 1, '\t'), (wrong, indent) => {
        const text = build(wrong);
        expect(short(JSON.stringify(JSON.parse(text), undefined, indent))).toEqual(short(text));
      }),
    );
  });

  test('extensions of others', async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...WRONG), change, (wrong, value) => {
        const text = build({ ...wrong, set: { ...wrong.set, '/x-other': value } });
        expect(short(text)).toEqual(short(build(wrong)));
      }),
    );
  });
});

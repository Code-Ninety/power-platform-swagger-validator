import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { check, MAX_LENGTH } from '../src/index.ts';

const BLANKS = /[ \t][ \t\r]*$/;
const at = (line: number, column: number) => ({ line, column, message: 'Blank at line end' });

describe('check', () => {
  test.each([
    ['', []],
    ['a b\n c', []],
    ['a ', [at(1, 2)]],
    ['a\t \n', [at(1, 2)]],
    ['  \nab \r\nc', [at(1, 1), at(2, 3)]],
    ['a b  \n', [at(1, 4)]],
    ['\u{1F600} \n', [at(1, 3)]],
  ])('%j', (text, expected) => {
    expect(check(text)).toEqual(expected);
  });

  test('agrees with a regular expression on any text', () => {
    const texts = fc.string({ unit: fc.constantFrom('a', ' ', '\t', '\n', '\r\n', '\u{1F600}') });
    fc.assert(
      fc.property(texts, (text) => {
        const expected = text.split('\n').flatMap((line, index) => {
          const match = BLANKS.exec(line);
          return match ? [at(index + 1, match.index + 1)] : [];
        });
        expect(check(text)).toEqual(expected);
      }),
      { numRuns: 1000 },
    );
  });

  test('never fails on any characters', () => {
    fc.assert(fc.property(fc.string({ unit: 'binary' }), (text) => Array.isArray(check(text))));
  });

  test('reads the longest text in time and refuses a longer one', () => {
    const start = performance.now();
    expect(check(' '.repeat(MAX_LENGTH))).toEqual([at(1, 1)]);
    expect(performance.now() - start).toBeLessThan(5000);
    expect(() => check(' '.repeat(MAX_LENGTH + 1))).toThrow('longer than 5000000 characters');
  });
});

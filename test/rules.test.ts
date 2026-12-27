import { describe, expect, test } from 'vitest';
import { check, RULES } from '../src/index.ts';
import { build, RIGHT, WRONG } from './cases/build.ts';
import { GROUP_NAMES, GROUP_RULES, groupOf } from './cases/groups.ts';

const places = (text: string) =>
  check(text)
    .map(({ rule, pointer }) => `${rule} ${pointer}`)
    .sort();

// 247 more operations beside the nine of connector.json.
const many = (count: number) => ({
  set: Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      `/paths/~1more${index}`,
      {
        get: {
          operationId: `More${index}`,
          responses: { 200: { description: 'Ok.', schema: { type: 'string' } } },
        },
      },
    ]),
  ),
});

for (const group of GROUP_NAMES) {
  describe(group, () => {
    const cases = WRONG.filter((wrong) => groupOf(wrong) === group);
    test.each(cases.map((wrong, index) => ({ index, ...wrong })))('$index $rule', (wrong) => {
      const expected = [...wrong.at.map((at) => [wrong.rule, at]), ...(wrong.also ?? [])];
      expect(places(build(wrong))).toEqual(expected.map((found) => found.join(' ')).sort());
    });

    if (group === 'operations') {
      test('TotalOperationsCountExceedsMaxAllowed', () => {
        expect(places(build(many(247)))).toEqual([]);
        expect(places(build(many(248)))).toEqual(['TotalOperationsCountExceedsMaxAllowed /paths']);
      });

      test('webhooks behind the 256th operation are not followed', () => {
        const { set } = many(300);
        const hook = {
          operationId: 'Late',
          parameters: [
            { name: 'a', in: 'body', schema: { type: 'string', 'x-ms-notification-url': true } },
          ],
          responses: { 200: { description: 'Ok.', schema: { type: 'string' } } },
        };
        const late = build({ set: { ...set, '/paths/~1late': { post: hook } } });
        expect(places(late)).toEqual(['TotalOperationsCountExceedsMaxAllowed /paths']);
      });
    }
  });
}

describe('right files', () => {
  test('the connector the cases start from', () => {
    expect(places(build())).toEqual([]);
  });

  test.each(RIGHT)('$why', (right) => {
    expect(places(build(right))).toEqual([]);
  });
});

test('every message and repair, as a reader sees them', async () => {
  const lines = WRONG.flatMap((wrong) =>
    check(build(wrong)).map(
      ({ rule, level, message, fix, line, column }) =>
        `${line}:${column} ${level} ${rule}\n  ${message}\n  ${fix}\n`,
    ),
  );
  await expect([...new Set(lines)].join('')).toMatchFileSnapshot('cases/messages.txt');
});

describe('the list of rules', () => {
  const checked = RULES.filter((rule) => 'level' in rule).map(({ name }) => name);

  test('holds the 174 names of the page, each once', () => {
    expect(new Set(RULES.map(({ name }) => name)).size).toBe(174);
    expect(RULES).toHaveLength(174);
    expect(checked).toHaveLength(138);
  });

  test('every checked rule belongs to one module and is broken by a case', () => {
    expect(Object.values(GROUP_RULES).flat().sort()).toEqual([...checked].sort());
    const broken = new Set(WRONG.map(({ rule }) => rule));
    expect(checked.filter((name) => !broken.has(name))).toEqual([
      'TotalOperationsCountExceedsMaxAllowed',
    ]);
  });
});

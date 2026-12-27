import { describe, expect, test } from 'vitest';
import { choice, quote, suggester, visible, whole } from '../src/core/words.ts';

describe('names in messages', () => {
  test('are cut at 60 characters, in a repair at 300', () => {
    expect(quote('a'.repeat(60))).toBe(`"${'a'.repeat(60)}"`);
    expect(quote('a'.repeat(61))).toBe(`"${'a'.repeat(60)}…"`);
    expect(whole('a'.repeat(300))).toBe(`"${'a'.repeat(300)}"`);
    expect(whole('a'.repeat(301))).toBe(`"${'a'.repeat(300)}…"`);
  });

  test('are not cut inside a character', () => {
    expect(quote(`${'a'.repeat(59)}😀b`)).toBe(`"${'a'.repeat(59)}…"`);
    expect(quote(`😀${'a'.repeat(59)}`)).toBe(`"😀${'a'.repeat(58)}…"`);
  });

  test('show what cannot be seen', () => {
    expect(visible('a\nb\u202ec\u2028d\u200be f')).toBe('a·b·c·d·e f');
  });

  test('stand in a list', () => {
    expect(choice(['a'])).toBe('"a"');
    expect(choice(['a', 'b', 'c'])).toBe('"a", "b" or "c"');
    expect(choice(['a', 'b'], 'and')).toBe('"a" and "b"');
  });
});

describe('the nearest name', () => {
  const nearest = (name: string, ...candidates: string[]) => suggester()(name, candidates);

  test.each<[string, string[], string | undefined]>([
    ['patern', ['pattern'], 'pattern'],
    ['paattern', ['pattern'], 'pattern'],
    ['pettern', ['format', 'pattern'], 'pattern'],
    ['depots', ['depths', 'depot'], 'depot'],
    ['depot', ['depth', 'Depot'], 'Depot'],
    ['DEPOTLIST', ['depotList'], 'depotList'],
    ['parcelid', ['parcels', 'parcel'], 'parcels'],
    ['parcelid', ['parcel'], 'parcel'],
    ['parcelid', ['parcel1234'], undefined],
    ['parcelxyz', ['parcelh'], undefined],
    ['parcel', ['parcel'], undefined],
    ['anyOf', ['allOf'], undefined],
    ['to', ['id'], undefined],
    ['to', ['TO'], 'TO'],
    ['abcdef', ['abcxyz'], undefined],
    ['', ['a'], undefined],
  ])('to %j among %j is %j', (name, candidates, expected) => {
    expect(nearest(name, ...candidates)).toBe(expected);
  });

  test('is not looked for among long names, late candidates or after a hundred times', () => {
    expect(nearest('a'.repeat(60), 'A'.repeat(60))).toBe('A'.repeat(60));
    expect(nearest('a'.repeat(61), 'A'.repeat(61))).toBeUndefined();
    const others = (count: number) => Array.from({ length: count }, () => 'something else');
    expect(nearest('depot', ...others(4999), 'Depot')).toBe('Depot');
    expect(nearest('depot', ...others(5000), 'Depot')).toBeUndefined();
    const find = suggester();
    for (let times = 0; times < 100; times += 1) expect(find('depot', ['Depot'])).toBe('Depot');
    expect(find('depot', ['Depot'])).toBeUndefined();
  });
});

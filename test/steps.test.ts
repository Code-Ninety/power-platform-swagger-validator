import { expect, test } from 'vitest';
import { MAX_STEPS, stepCounter, TooLargeError } from '../src/core/steps.ts';

test('counts up to the limit and stops behind it', () => {
  const count = stepCounter();
  count(MAX_STEPS - 1);
  count(1);
  expect(() => count(1)).toThrow(TooLargeError);
});

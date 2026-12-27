// A limit for the work, counted and not timed, so that the same file always gets the same answer.

/** The steps one check may take. The published connector with the most takes 34,201. */
export const MAX_STEPS = 3_000_000;

/** Thrown when a small file leads to more work than can be done: shared schemas multiply. */
export class TooLargeError extends Error {}

export type Count = (steps: number) => void;

export function stepCounter(limit = MAX_STEPS): Count {
  let left = limit;
  return (steps) => {
    left -= steps;
    if (left < 0) throw new TooLargeError();
  };
}

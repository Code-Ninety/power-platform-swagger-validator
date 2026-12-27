import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { inCircles } from '../src/core/graph.ts';

/** The slow and plain way: walk on from each node and see whether it comes back. */
function returning(edges: readonly number[][]): number[] {
  return edges.flatMap((_, start) => {
    const seen = new Set<number>();
    const open = [...(edges[start] ?? [])];
    for (let next = open.pop(); next !== undefined; next = open.pop()) {
      if (seen.has(next)) continue;
      seen.add(next);
      open.push(...(edges[next] ?? []));
    }
    return seen.has(start) ? [start] : [];
  });
}

test('finds the nodes that lead back to themselves', async () => {
  const size = 7;
  const next = fc.array(fc.nat(size - 1), { maxLength: 3 });
  const graphs = fc.array(next, { minLength: size, maxLength: size });
  await fc.assert(
    fc.property(graphs, (edges) => {
      const found = inCircles(edges.keys(), (node) => edges[node] ?? []);
      expect([...found].sort()).toEqual(returning(edges));
    }),
    { numRuns: 2000 },
  );
});

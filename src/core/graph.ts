// Circles in a graph, without recursion: a file can chain tens of thousands of schemas.

interface Frame<T> {
  node: T;
  next: T[];
  at: number;
}

/** The nodes that can reach themselves (Tarjan's strongly connected parts). */
export function inCircles<T>(starts: Iterable<T>, edges: (node: T) => T[]): Set<T> {
  const found = new Set<T>();
  const order = new Map<T, number>();
  const low = new Map<T, number>();
  const stack: T[] = [];
  const stacked = new Set<T>();
  const frames: Frame<T>[] = [];
  const lower = (node: T, to: number) => low.set(node, Math.min(low.get(node) ?? to, to));

  const enter = (node: T) => {
    order.set(node, order.size);
    low.set(node, order.size - 1);
    stack.push(node);
    stacked.add(node);
    frames.push({ node, next: edges(node), at: 0 });
  };

  const leave = ({ node, next }: Frame<T>) => {
    frames.pop();
    const own = low.get(node) ?? 0;
    const parent = frames.at(-1);
    if (parent !== undefined) lower(parent.node, own);
    if (own !== order.get(node)) return;
    const part = stack.splice(stack.lastIndexOf(node));
    for (const one of part) stacked.delete(one);
    if (part.length === 1 && !next.includes(node)) return;
    for (const one of part) found.add(one);
  };

  for (const start of starts) {
    if (!order.has(start)) enter(start);
    for (let frame = frames.at(-1); frame !== undefined; frame = frames.at(-1)) {
      const child = frame.next[frame.at++];
      if (child === undefined) leave(frame);
      else if (!order.has(child)) enter(child);
      else if (stacked.has(child)) lower(frame.node, order.get(child) ?? 0);
    }
  }
  return found;
}

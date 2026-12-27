import { readFileSync } from 'node:fs';

/** A change to connector.json: first `remove`, then `set`, both by JSON pointer. */
export interface Change {
  remove?: string[];
  set?: Record<string, unknown>;
}

/** One rule broken on purpose. Microsoft publishes no wrong files, so these are ours. */
export interface WrongCase extends Change {
  rule: string;
  /** Where the rule is reported. */
  at: string[];
  /** Other rules the same change breaks. */
  also?: [rule: string, pointer: string][];
}

export interface RightCase extends Change {
  why: string;
}

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
export const CONNECTOR = read('connector.json');
export const WRONG = JSON.parse(read('wrong.json')) as WrongCase[];
export const RIGHT = JSON.parse(read('right.json')) as RightCase[];

type Holder = Record<string, unknown>;

export function build({ remove = [], set = {} }: Change = {}): string {
  const root = JSON.parse(CONNECTOR) as Holder;
  for (const pointer of remove) {
    const [holder, name] = find(root, pointer);
    if (Array.isArray(holder)) holder.splice(Number(name), 1);
    else delete holder[name];
  }
  for (const [pointer, value] of Object.entries(set)) {
    const [holder, name] = find(root, pointer);
    holder[name] = value;
  }
  return JSON.stringify(root, undefined, 2);
}

function find(root: Holder, pointer: string): [holder: Holder, name: string] {
  const steps = pointer
    .split('/')
    .slice(1)
    .map((step) => step.replaceAll('~1', '/').replaceAll('~0', '~'));
  const name = steps.pop() ?? '';
  let holder = root;
  for (const step of steps) holder = holder[step] as Holder;
  return [holder, name];
}

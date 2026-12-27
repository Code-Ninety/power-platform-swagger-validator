// `$ref` inside the file. Nothing is ever fetched.
import type { Shelf } from './connector.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { asObject, textOf } from './nodes.ts';
import type { Count } from './steps.ts';

const INDEX = /^(?:0|[1-9]\d*)$/;

/** What a reference points at, one step only; undefined when it leads nowhere on that shelf. */
export function target(root: ObjectNode, reference: string, shelf: Shelf): JsonNode | undefined {
  if (!reference.startsWith(`#/${shelf}/`)) return undefined;
  let found: JsonNode | undefined = root;
  for (const step of reference.slice(2).split('/')) {
    if (found?.kind === 'object') found = memberAt(found, step);
    else if (found?.kind === 'array')
      found = INDEX.test(step) ? found.items[Number(step)] : undefined;
    else return undefined;
  }
  return found;
}

/** A reference is part of an address: a sign in it may be written as it is or as `%20`. */
function memberAt(node: ObjectNode, step: string): JsonNode | undefined {
  return node.members.get(unescaped(step)) ?? node.members.get(unescaped(decoded(step)));
}

const unescaped = (step: string) => step.replaceAll('~1', '/').replaceAll('~0', '~');

function decoded(step: string): string {
  try {
    return decodeURIComponent(step);
  } catch {
    return step;
  }
}

/** The function behind `Connector.follow`. Each reference is walked once, however many lead to it. */
export function follower(root: ObjectNode, count: Count) {
  const shelves = new Map<Shelf, Map<ObjectNode, ObjectNode | undefined>>();

  return (node: JsonNode | undefined, shelf: Shelf): ObjectNode | undefined => {
    const known = shelves.get(shelf) ?? new Map<ObjectNode, ObjectNode | undefined>();
    shelves.set(shelf, known);
    const passed = new Set<ObjectNode>();
    let step = asObject(node);
    count(1);
    while (step?.members.has('$ref') && !known.has(step) && !passed.has(step)) {
      passed.add(step);
      count(1);
      const reference = textOf(step.members.get('$ref'));
      step = reference === undefined ? undefined : asObject(target(root, reference, shelf));
    }
    let end = step;
    if (step !== undefined && known.has(step)) end = known.get(step);
    else if (step !== undefined && passed.has(step)) end = undefined;
    for (const one of passed) known.set(one, end);
    return end;
  };
}

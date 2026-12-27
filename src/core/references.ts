// `$ref` inside the file. Nothing is ever fetched.
import type { Shelf } from './connector.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { asObject, textOf } from './nodes.ts';

/** What a reference points at, one step only; undefined when it leads nowhere on that shelf. */
export function target(root: ObjectNode, reference: string, shelf: Shelf): JsonNode | undefined {
  if (!reference.startsWith(`#/${shelf}/`)) return undefined;
  let found: JsonNode | undefined = root;
  for (const step of reference.slice(2).split('/')) {
    const name = step.replaceAll('~1', '/').replaceAll('~0', '~');
    if (found?.kind === 'object') found = found.members.get(name);
    else if (found?.kind === 'array') found = found.items[Number(name)];
    else return undefined;
  }
  return found;
}

/** The function behind `Connector.follow`. Each reference is walked once, however many lead to it. */
export function follower(root: ObjectNode) {
  const shelves = new Map<Shelf, Map<ObjectNode, ObjectNode | undefined>>();

  return (node: JsonNode | undefined, shelf: Shelf): ObjectNode | undefined => {
    const known = shelves.get(shelf) ?? new Map<ObjectNode, ObjectNode | undefined>();
    shelves.set(shelf, known);
    const passed = new Set<ObjectNode>();
    let step = asObject(node);
    while (step?.members.has('$ref') && !known.has(step) && !passed.has(step)) {
      passed.add(step);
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

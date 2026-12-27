// The properties marked `x-ms-notification-url` in the body of a request.
import type { Connector } from './connector.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { isTrue, member, textOf } from './nodes.ts';
import { innerSchemas, requiredBy } from './schema-walk.ts';

export interface Marked {
  schema: ObjectNode;
  /** Every step from the body to here is required. */
  required: boolean;
  /** It, something above it or the parameter is internal. */
  internal: boolean;
}

export const isMarked = (node: ObjectNode) => isTrue(member(node, 'x-ms-notification-url'));
const isInternal = (node: ObjectNode) => textOf(member(node, 'x-ms-visibility')) === 'internal';

interface Step {
  node: JsonNode | undefined;
  /** Every step to here is required. */
  required: boolean;
  internal: boolean;
  /** For a part of an `allOf`: what the whole value requires. */
  names?: Set<string>;
}

export function markedReader(connector: Connector): (parameter: ObjectNode) => Marked[] {
  const memo = new Map<ObjectNode, Marked[]>();
  const none: Marked[] = [];
  return (parameter) => {
    const start = connector.follow(member(parameter, 'schema'), 'definitions');
    if (start === undefined) return none;
    const internal = isInternal(parameter);
    if (internal) return walkFrom(connector, start, true);
    const found = memo.get(start) ?? walkFrom(connector, start, false);
    memo.set(start, found);
    return found;
  };
}

function walkFrom(connector: Connector, start: ObjectNode, internal: boolean): Marked[] {
  const { follow } = connector;
  const found: Marked[] = [];
  const visited = new Visited();
  const namesOf = requiredReader(connector);
  const open: Step[] = [{ node: start, required: true, internal }];
  for (let step = open.pop(); step !== undefined; step = open.pop()) {
    const { required } = step;
    const schema = follow(step.node, 'definitions');
    if (schema === undefined) continue;
    const hidden = step.internal || isInternal(schema);
    const names = step.names ?? namesOf(schema);
    if (visited.again(schema, names, 2 * Number(required) + Number(hidden))) continue;
    if (isMarked(schema)) found.push({ schema, required, internal: hidden });
    for (const next of stepsFrom(schema, names, required, hidden)) open.push(next);
  }
  return found;
}

function requiredReader({ follow }: Connector): (schema: ObjectNode) => Set<string> {
  const known = new Map<ObjectNode, Set<string>>();
  return (schema) => {
    const names = known.get(schema) ?? requiredBy(follow, schema);
    known.set(schema, names);
    return names;
  };
}

/** A schema is judged once for each value it is a part of, and each answer to the two questions. */
class Visited {
  readonly #seen = new Map<ObjectNode, Map<Set<string>, number>>();

  again(schema: ObjectNode, names: Set<string>, answers: number): boolean {
    const known = this.#seen.get(schema) ?? new Map<Set<string>, number>();
    this.#seen.set(schema, known);
    const before = known.get(names) ?? 0;
    known.set(names, before | (1 << answers));
    return (before & (1 << answers)) !== 0;
  }
}

function stepsFrom(
  schema: ObjectNode,
  names: Set<string>,
  required: boolean,
  internal: boolean,
): Step[] {
  const properties = member(schema, 'properties');
  return innerSchemas(schema).map(({ node, whole }) => {
    if (whole) return { node, required, internal, names };
    const kept = node.parent !== properties || names.has(String(node.name));
    return { node, required: required && kept, internal };
  });
}

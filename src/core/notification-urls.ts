// The properties marked `x-ms-notification-url` in the body of a request.
import type { Connector } from './connector.ts';
import type { ObjectNode } from './json.ts';
import { asObject, isTrue, items, member, textOf } from './nodes.ts';
import { innerSchemas } from './schema-walk.ts';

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
  node: ReturnType<typeof member>;
  required: boolean;
  internal: boolean;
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
  const found: Marked[] = [];
  const visited = new Map<ObjectNode, number>();
  const open: Step[] = [{ node: start, required: true, internal }];
  for (let step = open.pop(); step !== undefined; step = open.pop()) {
    const schema = connector.follow(step.node, 'definitions');
    if (schema === undefined) continue;
    const hidden = step.internal || isInternal(schema);
    const bit = 1 << ((step.required ? 2 : 0) + (hidden ? 1 : 0));
    const before = visited.get(schema) ?? 0;
    if (before & bit) continue;
    visited.set(schema, before | bit);
    if (isMarked(schema)) found.push({ schema, required: step.required, internal: hidden });
    open.push(...stepsFrom(connector, schema, step.required, hidden).reverse());
  }
  return found;
}

function stepsFrom(
  connector: Connector,
  schema: ObjectNode,
  required: boolean,
  internal: boolean,
): Step[] {
  const needed = requiredNames(connector, schema);
  const properties = asObject(member(schema, 'properties'));
  return innerSchemas(schema).map(({ node, whole }) => {
    const property = node.parent === properties;
    const kept = whole || !property || needed.has(String(node.name));
    return { node, required: required && kept, internal };
  });
}

/** The names a schema requires, those of its `allOf` included. */
function requiredNames(connector: Connector, schema: ObjectNode): Set<string> {
  const parts = [
    schema,
    ...items(member(schema, 'allOf')).flatMap(
      (part) => connector.follow(part, 'definitions') ?? [],
    ),
  ];
  return new Set(
    parts.flatMap((part) => items(member(part, 'required')).map((name) => textOf(name) ?? '')),
  );
}

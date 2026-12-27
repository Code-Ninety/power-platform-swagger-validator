// Every object of the file at the place where it is written, with its kind. References are not
// followed here, and apart from the schema of a notification,
// nothing below `x-` keys or inside data is taken for an object of OpenAPI.
import type { JsonNode, ObjectNode } from './json.ts';
import { asArray, asObject, entries, member } from './nodes.ts';
import { type Kind, SHAPES, type Value } from './shapes.ts';

export type Visit = (kind: Kind, node: ObjectNode) => void;

/** True for a parameter, answer or schema that is only a reference to another. */
export function isReference(kind: Kind, node: ObjectNode): boolean {
  return (
    (kind === 'parameter' || kind === 'response' || kind === 'schema') && node.members.has('$ref')
  );
}

export function walk(node: ObjectNode, kind: Kind, visit: Visit): void {
  visit(kind, node);
  if (kind === 'requirement' || isReference(kind, node)) return;
  // The one `x-` key whose schema is a schema of OpenAPI as well.
  if (kind === 'pathItem' || kind === 'operation') {
    const content = asObject(member(node, 'x-ms-notification-content'));
    const schema = asObject(member(content, 'schema'));
    if (schema !== undefined) walk(schema, 'schema', visit);
  }
  for (const [name, value] of node.members) {
    const shape = SHAPES[kind].get(name);
    if (shape === undefined) continue;
    for (const [inner, child] of children(shape, value)) {
      const object = asObject(child);
      if (object !== undefined) walk(object, inner, visit);
    }
  }
}

/** The places where an object of a kind has to stand, and what stands there. */
export function children(shape: Value, value: JsonNode): [Kind, JsonNode][] {
  if (shape === 'booleanOrSchema') return value.kind === 'object' ? [['schema', value]] : [];
  if (typeof shape === 'string') return [];
  if ('one' in shape) return [[shape.one, value]];
  if ('list' in shape) return (asArray(value)?.items ?? []).map((item) => [shape.list, item]);
  return entries(value).map(([, item]) => [shape.map, item]);
}

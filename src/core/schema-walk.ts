// What a schema is made of: its `allOf`, its parts and the property at a path.
import type { Connector } from './connector.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { asObject, items, member, textOf } from './nodes.ts';
import type { Count } from './steps.ts';

type Follow = Connector['follow'];
type Reached = { schema: ObjectNode; top: boolean };

/** The schemas directly inside one: of `allOf` they are the value itself, the others are parts. */
export function innerSchemas(schema: ObjectNode): { node: JsonNode; whole: boolean }[] {
  const found = items(member(schema, 'allOf')).map((node) => ({ node, whole: true }));
  for (const node of asObject(member(schema, 'properties'))?.members.values() ?? []) {
    found.push({ node, whole: false });
  }
  for (const name of ['items', 'additionalProperties']) {
    const node = member(schema, name);
    if (node !== undefined) found.push({ node, whole: false });
  }
  return found;
}

/** The schema whose `allOf` this one is written in. */
export function holderOf(schema: ObjectNode): ObjectNode | undefined {
  const list = schema.parent;
  return list?.kind === 'array' && list.name === 'allOf' ? asObject(list.parent) : undefined;
}

export function outermost(schema: ObjectNode): ObjectNode {
  let found = schema;
  for (let next = holderOf(found); next !== undefined; next = holderOf(found)) found = next;
  return found;
}

/** The names a value needs by this schema and all of its `allOf`. */
export function requiredBy(follow: Follow, schema: ObjectNode): Set<string> {
  const names = new Set<string>();
  const seen = new Set<ObjectNode>();
  const open: (JsonNode | undefined)[] = [schema];
  while (open.length > 0) {
    const part = follow(open.pop(), 'definitions');
    if (part === undefined || seen.has(part)) continue;
    seen.add(part);
    for (const name of items(member(part, 'required'))) names.add(textOf(name) ?? '');
    for (const inner of items(member(part, 'allOf'))) open.push(inner);
  }
  return names;
}

/** Every schema reached from any of the starts; a schema is taken once as a whole and once as a part. */
export function reachedFrom(follow: Follow, starts: readonly (JsonNode | undefined)[]): Reached[] {
  const found: Reached[] = [];
  const whole = new Set<ObjectNode>();
  const part = new Set<ObjectNode>();
  // Backwards, so that they are taken in the order of the file.
  const open = starts.map((node) => ({ node, top: true })).reverse();
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    const { top } = next;
    const schema = follow(next.node, 'definitions');
    const seen = top ? whole : part;
    if (schema === undefined || seen.has(schema)) continue;
    seen.add(schema);
    found.push({ schema, top });
    for (const inner of innerSchemas(schema).reverse()) {
      open.push({ node: inner.node, top: top && inner.whole });
    }
  }
  return found;
}

/** What is known about the properties of a value: the schema and all of its `allOf`. */
interface Shape {
  properties: Map<string, JsonNode>;
  /** Some schema of it lists properties. */
  listed: boolean;
  /** There may be more properties than are listed. */
  open: boolean;
}

function addPart(shape: Shape, schema: ObjectNode): void {
  const { members } = schema;
  const extra = members.get('additionalProperties');
  if (extra !== undefined && !(extra.kind === 'scalar' && extra.value === false)) shape.open = true;
  if (members.has('x-ms-dynamic-schema') || members.has('x-ms-dynamic-properties')) {
    shape.open = true;
  }
  const properties = asObject(members.get('properties'));
  if (properties === undefined) return;
  shape.listed = true;
  for (const [name, node] of properties.members) {
    if (!shape.properties.has(name)) shape.properties.set(name, node);
  }
}

function shapeOf(follow: Follow, count: Count, start: ObjectNode): Shape {
  const shape: Shape = { properties: new Map(), listed: false, open: false };
  const seen = new Set<ObjectNode>();
  const open: JsonNode[] = [start];
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    const schema = follow(next, 'definitions');
    if (schema === undefined) shape.open = true;
    if (schema === undefined || seen.has(schema)) continue;
    seen.add(schema);
    addPart(shape, schema);
    count(asObject(member(schema, 'properties'))?.members.size ?? 0);
    for (const node of [...items(member(schema, 'allOf'))].reverse()) open.push(node);
  }
  return shape;
}

/** The function behind `Connector.schemaAt`. */
export function pathWalker(follow: Follow, count: Count): Connector['schemaAt'] {
  const shapes = new Map<ObjectNode, Shape>();
  const step = (schema: ObjectNode, name: string): ObjectNode | 'missing' | 'unknown' => {
    const shape = shapes.get(schema) ?? shapeOf(follow, count, schema);
    shapes.set(schema, shape);
    const next = shape.properties.get(name);
    if (next === undefined) return shape.listed && !shape.open ? 'missing' : 'unknown';
    return follow(next, 'definitions') ?? 'unknown';
  };

  return (schema, path) => {
    let found: ObjectNode | 'missing' | 'unknown' = follow(schema, 'definitions') ?? 'unknown';
    for (const name of path === '' ? [] : path.split('/')) {
      // A property that is not there has nothing below it either.
      if (typeof found === 'string') return found;
      found = step(found, name);
    }
    return found;
  };
}

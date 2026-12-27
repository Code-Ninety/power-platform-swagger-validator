// Small ways to read a node. Each gives undefined when the node is not what is asked for.
import type { ArrayNode, JsonNode, ObjectNode } from './json.ts';

export function asObject(node: JsonNode | undefined): ObjectNode | undefined {
  return node?.kind === 'object' ? node : undefined;
}

export function asArray(node: JsonNode | undefined): ArrayNode | undefined {
  return node?.kind === 'array' ? node : undefined;
}

export function textOf(node: JsonNode | undefined): string | undefined {
  return node?.kind === 'scalar' && typeof node.value === 'string' ? node.value : undefined;
}

export function numberOf(node: JsonNode | undefined): number | undefined {
  return node?.kind === 'scalar' && typeof node.value === 'number' ? node.value : undefined;
}

export function isTrue(node: JsonNode | undefined): boolean {
  return node?.kind === 'scalar' && node.value === true;
}

export function member(node: JsonNode | undefined, name: string): JsonNode | undefined {
  return asObject(node)?.members.get(name);
}

/** The members of an object, extensions (`x-`) left out. */
export function entries(node: JsonNode | undefined): [string, JsonNode][] {
  const object = asObject(node);
  return object === undefined ? [] : [...object.members].filter(([name]) => !name.startsWith('x-'));
}

export function items(node: JsonNode | undefined): readonly JsonNode[] {
  return asArray(node)?.items ?? [];
}

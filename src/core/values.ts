// Comparing and typing values.
import type { JsonNode } from './json.ts';
import type { Report } from './report.ts';

/** The same text for two values with the same JSON, whatever the order of keys. */
export function canonical(node: JsonNode): string {
  if (node.kind === 'scalar') return JSON.stringify(node.value);
  if (node.kind === 'array') return `[${node.items.map(canonical).join(',')}]`;
  const members = [...node.members].sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${members.map(([name, value]) => `${JSON.stringify(name)}:${canonical(value)}`).join(',')}}`;
}

export function repeated(values: readonly JsonNode[]): JsonNode[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = canonical(value);
    const again = seen.has(key);
    seen.add(key);
    return again;
  });
}

export function reportRepeated(values: readonly JsonNode[], report: Report): void {
  for (const value of repeated(values)) {
    report(
      'ArrayDuplicateValue',
      value,
      'A value stands twice in this list.',
      'Remove the second one.',
    );
  }
}

/** The JSON Schema types and `file`: what `type` may be. */
export const TYPES = [
  'string',
  'number',
  'integer',
  'boolean',
  'array',
  'object',
  'null',
  'file',
] as const;

/** The type of a value as JSON Schema names it; `5.0` is an integer. */
export function typeOf(node: JsonNode): (typeof TYPES)[number] {
  if (node.kind === 'object') return 'object';
  if (node.kind === 'array') return 'array';
  if (node.value === null) return 'null';
  if (typeof node.value === 'number') return Number.isInteger(node.value) ? 'integer' : 'number';
  return typeof node.value === 'string' ? 'string' : 'boolean';
}

export function fits(node: JsonNode, type: string): boolean {
  const found = typeOf(node);
  return found === type || (type === 'number' && found === 'integer');
}

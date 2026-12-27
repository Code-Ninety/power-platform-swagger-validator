// Definitions that lead back to themselves: by bare references, or through what is required.
import type { Connector } from './connector.ts';
import { inCircles } from './graph.ts';
import type { ObjectNode } from './json.ts';
import { asObject, items, member, textOf } from './nodes.ts';
import { target } from './references.ts';
import type { Report } from './report.ts';
import { quote } from './words.ts';

export function checkLoops(connector: Connector, report: Report): void {
  const definitions = asObject(member(connector.root, 'definitions'));
  const all = [...(definitions?.members.values() ?? [])].flatMap((node) => asObject(node) ?? []);
  checkBare(connector, all, report);
  checkRequiredLoops(connector, all, report);
}

/** The definition a definition that is only a reference points at. */
function bare(connector: Connector, schema: ObjectNode): ObjectNode[] {
  const reference = textOf(member(schema, '$ref'));
  if (reference === undefined) return [];
  const pointed = asObject(target(connector.root, reference, 'definitions'));
  return pointed === undefined ? [] : [pointed];
}

function checkBare(connector: Connector, all: ObjectNode[], report: Report): void {
  const circles = inCircles(all, (schema) => bare(connector, schema));
  for (const definition of all) {
    const reference = member(definition, '$ref');
    if (reference === undefined || !circles.has(definition)) continue;
    report(
      'SchemaRefLoopNotAllowed',
      reference,
      `The definition ${quote(definition.name)} is a reference that leads back to itself.`,
      'Write the schema at one place of this circle.',
    );
  }
}

/** The schemas a value of this one cannot do without. */
function needed(connector: Connector, schema: ObjectNode): ObjectNode[] {
  const properties = asObject(member(schema, 'properties'));
  const next = [
    ...items(member(schema, 'allOf')),
    ...items(member(schema, 'required')).map((name) => properties?.members.get(textOf(name) ?? '')),
  ];
  return next.flatMap((node) => connector.follow(node, 'definitions') ?? []);
}

function checkRequiredLoops(connector: Connector, all: ObjectNode[], report: Report): void {
  const own = all.filter((definition) => !definition.members.has('$ref'));
  const circles = inCircles(own, (schema) => needed(connector, schema));
  for (const definition of own) {
    if (!circles.has(definition)) continue;
    report(
      'RequiredLoopInSchemaNotAllowed',
      definition,
      `The definition ${quote(definition.name)} contains itself through required properties.`,
      'Make one property of this circle optional.',
    );
  }
}

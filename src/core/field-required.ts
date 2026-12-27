// What has to be there.
import type { ObjectNode } from './json.ts';
import { member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import type { Kind } from './shapes.ts';
import { quote } from './words.ts';

const REQUIRED: Partial<Record<Kind, readonly string[]>> = {
  root: ['info', 'paths'],
  info: ['title', 'version'],
  license: ['name'],
  tag: ['name'],
  externalDocs: ['url'],
  parameter: ['name', 'in'],
  header: ['type'],
  response: ['description'],
  securityScheme: ['type'],
};

export function checkVersion(root: ObjectNode, report: Report): void {
  const version = member(root, 'swagger');
  if (textOf(version) === '2.0') return;
  report(
    'SpecificationVersionIncorrect',
    version ?? root,
    version === undefined ? 'The file has no "swagger".' : 'The value of "swagger" is not "2.0".',
    'Write "swagger": "2.0" at the top of the file.',
  );
}

export function checkRequired(kind: Kind, node: ObjectNode, report: Report): void {
  for (const name of namesFor(kind, node)) {
    const value = member(node, name);
    if (value === undefined) {
      report(
        'RequiredPropertyMissing',
        node,
        `The required ${quote(name)} is missing here.`,
        `Add ${quote(name)} to this object.`,
      );
    } else if (textOf(value) === '') {
      report(
        'RequiredValueEmpty',
        value,
        `The required ${quote(name)} is empty.`,
        `Give ${quote(name)} a value.`,
      );
    }
  }
}

function namesFor(kind: Kind, node: ObjectNode): readonly string[] {
  const names = REQUIRED[kind] ?? [];
  if (kind !== 'parameter') return names;
  // A body without a schema has a rule of its own.
  const typed = !node.members.has('schema') && textOf(member(node, 'in')) !== 'body';
  return typed ? [...names, 'type'] : names;
}

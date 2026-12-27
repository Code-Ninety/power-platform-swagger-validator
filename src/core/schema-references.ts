// A parameter, answer or schema that is only a reference to another.
import type { Shelf } from './connector.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { asObject, member, textOf } from './nodes.ts';
import { target } from './references.ts';
import type { Report } from './report.ts';
import type { Kind } from './shapes.ts';
import { quote, type suggester, whole } from './words.ts';

const SHELVES = {
  parameter: { shelf: 'parameters', word: 'Parameter' },
  response: { shelf: 'responses', word: 'Response' },
  schema: { shelf: 'definitions', word: 'Schema' },
} as const;
const STRAY_TILDE = /~(?![01])/;

export interface Tools {
  root: ObjectNode;
  report: Report;
  nearest: ReturnType<typeof suggester>;
}

export function checkReference(kind: Kind, node: ObjectNode, tools: Tools): void {
  const value = member(node, '$ref');
  if (value === undefined || !Object.hasOwn(SHELVES, kind)) return;
  const { shelf, word } = SHELVES[kind as keyof typeof SHELVES];
  checkTarget(value, shelf, word, tools);
  checkAdjacent(node, tools.report);
  checkChain(node, value, shelf, word, tools.report);
}

function checkTarget(value: JsonNode, shelf: Shelf, word: string, tools: Tools): void {
  const reference = textOf(value);
  const start = `#/${shelf}/`;
  if (reference === undefined || !reference.startsWith(start) || STRAY_TILDE.test(reference)) {
    tools.report(
      `${word}ReferenceNotValid`,
      value,
      `The reference here is not one to the ${quote(shelf)} of this file.`,
      `Write a reference that starts with ${quote(start)}.`,
    );
    return;
  }
  if (asObject(target(tools.root, reference, shelf)) !== undefined) return;
  const names = asObject(member(tools.root, shelf))?.members.keys() ?? [];
  const meant = tools.nearest(reference.slice(start.length), names);
  tools.report(
    `${word}ReferenceNotFound`,
    value,
    `The reference ${quote(reference)} leads nowhere.`,
    meant === undefined
      ? `Add it to ${quote(shelf)}, or point to an entry that is there.`
      : `Write ${whole(`${start}${meant}`)}, or add the missing entry.`,
  );
}

function checkAdjacent(node: ObjectNode, report: Report): void {
  for (const [name, value] of node.members) {
    if (name === '$ref') continue;
    report(
      'AdditionalPropertyNotAllowedAdjacentToRef',
      value,
      `Nothing may stand beside "$ref", but ${quote(name)} does.`,
      `Remove ${quote(name)}, or write it where the reference points.`,
    );
  }
}

/** An entry of `parameters` or `responses` may not itself be a reference. */
function checkChain(
  node: ObjectNode,
  value: JsonNode,
  shelf: Shelf,
  word: string,
  report: Report,
): void {
  const holder = node.parent;
  if (shelf === 'definitions' || holder?.name !== shelf || holder.parent?.parent !== undefined) {
    return;
  }
  report(
    `${word}RefLoopNotAllowed`,
    value,
    `The entry ${quote(node.name)} of ${quote(shelf)} is itself a reference.`,
    'Write the entry out, or point to the other one directly.',
  );
}

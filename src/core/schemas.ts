// Schemas, parameters and answers where they are written, and their references.
import type { Connector } from './connector.ts';
import type { ObjectNode } from './json.ts';
import { member, textOf } from './nodes.ts';
import type { Report, RuleGroup } from './report.ts';
import { checkLoops } from './schema-loops.ts';
import { checkParameter, checkResponse, checkStatusCodes } from './schema-parameters.ts';
import { checkReference } from './schema-references.ts';
import { checkArray, checkSchema } from './schema-rules.ts';
import { checkFileSchemas, checkInput } from './schema-uses.ts';
import type { Kind } from './shapes.ts';
import { isReference, walk } from './walk.ts';
import { suggester } from './words.ts';

/** What the rules on the use of schemas need from the walk. */
interface Seen {
  bodies: ObjectNode[];
  answers: ObjectNode[];
  schemas: ObjectNode[];
}

export const checkSchemas: RuleGroup = (connector, report) => {
  const { root } = connector;
  const seen: Seen = { bodies: [], answers: [], schemas: [] };
  const tools = { root, report, nearest: suggester() };
  walk(root, 'root', (kind, node) => {
    checkReference(kind, node, tools);
    if (!isReference(kind, node)) checkWritten(connector, kind, node, report);
    keep(seen, kind, node);
  });
  checkLoops(connector, report);
  checkInput(connector, seen.bodies, report);
  checkFileSchemas(connector, seen.answers, seen.schemas, report);
};

function checkWritten(connector: Connector, kind: Kind, node: ObjectNode, report: Report): void {
  if (kind === 'parameter') checkParameter(node, report);
  else if (kind === 'response') checkResponse(node, report);
  else if (kind === 'operation') checkStatusCodes(node, report);
  else if (kind === 'schema') checkSchema(connector, node, report);
  if (kind === 'parameter' || kind === 'items' || kind === 'header' || kind === 'schema') {
    checkArray(node, report);
  }
}

function keep(seen: Seen, kind: Kind, node: ObjectNode): void {
  if (kind === 'parameter' && textOf(member(node, 'in')) === 'body') seen.bodies.push(node);
  else if (kind === 'response') seen.answers.push(node);
  else if (kind === 'schema') seen.schemas.push(node);
}

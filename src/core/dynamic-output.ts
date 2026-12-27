// Does the called operation answer with what the extension reads from it?
import type { Call, Context } from './dynamic-call.ts';
import type { ObjectNode } from './json.ts';
import { member, textOf } from './nodes.ts';
import { quote } from './words.ts';

const DYNAMIC = ['x-ms-dynamic-schema', 'x-ms-dynamic-properties'];
const SUCCESS = /^2\d\d$/;

export function checkOutput(call: Call, context: Context): void {
  const answer = answerOf(call, context);
  if (answer === undefined) return;
  const { kind, node } = call;
  if (kind === 'schema') checkPath(call, answer, 'value-path', context);
  else if (kind === 'properties') checkPath(call, answer, 'itemValuePath', context);
  else if (kind === 'values') {
    checkItems(call, answer, 'value-collection', ['value-path', 'value-title'], context);
  } else if (node.members.has('itemsPath')) {
    checkItems(call, answer, 'itemsPath', ['itemValuePath', 'itemTitlePath'], context);
  }
}

/** The schema of the lowest 2xx answer that has one, unless it is only known at run time. */
function answerOf({ target }: Call, { connector }: Context): ObjectNode | undefined {
  const statuses = [...target.responses.keys()].filter((status) => SUCCESS.test(status)).sort();
  for (const status of statuses) {
    const schema = member(target.responses.get(status), 'schema');
    if (schema === undefined) continue;
    const found = connector.follow(schema, 'definitions');
    return found && !DYNAMIC.some((name) => found.members.has(name)) ? found : undefined;
  }
  return undefined;
}

function checkPath(
  call: Call,
  from: ObjectNode,
  key: string,
  context: Context,
): ObjectNode | undefined {
  const value = member(call.node, key);
  const path = textOf(value);
  if (value === undefined || path === undefined) return undefined;
  const found = context.connector.schemaAt(from, path);
  if (found === 'missing') {
    context.report(
      'InvokedOperationShouldProduceProperty',
      value,
      `The answer of ${quote(call.target.id)} has no property ${quote(path)}.`,
      `Name a property that ${quote(call.target.id)} returns.`,
    );
  }
  return typeof found === 'string' ? undefined : found;
}

function checkItems(
  call: Call,
  answer: ObjectNode,
  collection: string,
  paths: readonly string[],
  context: Context,
): void {
  const written = member(call.node, collection);
  const list = written === undefined ? answer : checkPath(call, answer, collection, context);
  if (list === undefined) return;
  const type = textOf(member(list, 'type'));
  if (type !== undefined && type !== 'array') {
    context.report(
      'InvokedOperationShouldProduceArray',
      written ?? call.node,
      `${quote(call.target.id)} does not return a list here.`,
      `Set ${quote(collection)} to the path of the list in the answer.`,
    );
    return;
  }
  const item = context.connector.follow(member(list, 'items'), 'definitions');
  if (item === undefined) return;
  for (const key of paths) checkPath(call, item, key, context);
}

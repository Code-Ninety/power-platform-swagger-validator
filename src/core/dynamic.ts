// The dynamic extensions, judged for each operation that uses them.
import type { Connector, Operation } from './connector.ts';
import { type Call, type Context, checkArguments, isOld } from './dynamic-call.ts';
import { isBody } from './dynamic-names.ts';
import { checkOld } from './dynamic-old.ts';
import { checkOutput } from './dynamic-output.ts';
import type { ObjectNode } from './json.ts';
import { asObject, member, textOf } from './nodes.ts';
import { MOST_OPERATIONS } from './operations.ts';
import type { Report, RuleGroup } from './report.ts';
import { quote, suggester } from './words.ts';

const EXTENSIONS = [
  ['x-ms-dynamic-values', 'values'],
  ['x-ms-dynamic-schema', 'schema'],
  ['x-ms-dynamic-list', 'list'],
  ['x-ms-dynamic-properties', 'properties'],
] as const;

export const checkDynamic: RuleGroup = (connector, report) => {
  const context: Context = { connector, report, nearest: suggester() };
  const ids = [...connector.byId.keys()];
  const carriers = carrierReader(connector);
  for (const source of connector.operations.slice(0, MOST_OPERATIONS)) {
    for (const field of carriers(source)) checkField(source, field, context, ids);
  }
  checkOtherIds(context, ids);
};

function checkField(
  source: Operation,
  field: ObjectNode,
  context: Context,
  ids: readonly string[],
): void {
  const body = isParameter(source, field) && isBody(field);
  for (const [kind, node] of callsOn(field)) {
    // In a body parameter itself these two may not stand at all.
    if (body && (kind === 'schema' || kind === 'properties')) continue;
    checkCall(kind, node, source, field, context, ids);
  }
  if (!body) checkValuePath(field, context.report);
}

const isParameter = ({ parameters }: Operation, node: ObjectNode) => parameters.includes(node);

/** The parameters and schemas of an operation that carry an extension. */
function carrierReader(connector: Connector): (operation: Operation) => ObjectNode[] {
  const memo = new Map<object, ObjectNode[]>();
  const carries = (node: ObjectNode) =>
    node.members.has('x-ms-dynamic-tree') || EXTENSIONS.some(([name]) => node.members.has(name));
  return ({ parameters, responses }) => {
    const found = parameters.filter(carries);
    const holders = [...parameters.filter(isBody), ...responses.values()];
    for (const holder of holders) {
      const reached = connector.schemasFrom(member(holder, 'schema'));
      let inner = memo.get(reached);
      if (inner === undefined) {
        inner = reached.map(({ schema }) => schema).filter(carries);
        memo.set(reached, inner);
      }
      for (const schema of inner) found.push(schema);
    }
    return found;
  };
}

function callsOn(field: ObjectNode): [Call['kind'], ObjectNode][] {
  const tree = asObject(member(field, 'x-ms-dynamic-tree'));
  const found: [Call['kind'], unknown][] = [
    ...EXTENSIONS.map(([name, kind]): [Call['kind'], unknown] => [kind, member(field, name)]),
    ['open', member(tree, 'open')],
    ['browse', member(tree, 'browse')],
  ];
  return found.flatMap(([kind, value]) => {
    const node = asObject(value as Parameters<typeof asObject>[0]);
    return node === undefined || node.members.has('builtInOperation') ? [] : [[kind, node]];
  });
}

function checkCall(
  kind: Call['kind'],
  node: ObjectNode,
  source: Operation,
  field: ObjectNode,
  context: Context,
  ids: readonly string[],
): void {
  const target = checkId(node, context, ids);
  if (target === undefined) return;
  const call: Call = { kind, node, source, field, target };
  checkArguments(call, context);
  if (isOld(kind)) checkOld(call, context);
  checkOutput(call, context);
}

/** The operation named by `operationId`; a name that leads nowhere is reported. */
function checkId(
  node: ObjectNode | undefined,
  context: Context,
  ids: readonly string[],
): Operation | undefined {
  const value = member(node, 'operationId');
  const id = textOf(value);
  if (value === undefined || id === undefined) return undefined;
  const target = context.connector.byId.get(id);
  if (target !== undefined) return target;
  const meant = context.nearest(id, ids);
  context.report(
    'OperationIdNotFound',
    value,
    `There is no operation with the id ${quote(id)}.`,
    meant === undefined ? 'Name an operation of this file.' : `Write ${quote(meant)}.`,
  );
  return undefined;
}

/** The places outside the dynamic extensions that name an operation. */
function checkOtherIds(context: Context, ids: readonly string[]): void {
  const { root, operations } = context.connector;
  const capabilities = asObject(member(root, 'x-ms-capabilities'));
  const picker = asObject(member(capabilities, 'file-picker'));
  const named = [
    member(capabilities, 'testConnection'),
    member(picker, 'open'),
    member(picker, 'browse'),
    ...operations.flatMap(({ node }) => [
      member(node, 'x-ms-notification'),
      member(asObject(member(node, 'x-ms-operation-context')), 'simulate'),
    ]),
  ];
  for (const holder of named) checkId(asObject(holder), context, ids);
}

function checkValuePath(field: ObjectNode, report: Report): void {
  const schema = asObject(member(field, 'x-ms-dynamic-schema'));
  const value = member(schema, 'value-path');
  const path = textOf(value);
  if (value === undefined || path === undefined) return;
  const steps = path.split('/');
  const points = steps.at(-1) === 'properties';
  const properties = asObject(member(field, 'x-ms-dynamic-properties'));
  if (properties === undefined) {
    if (!points) return;
    report(
      'DynamicPropertiesExtensionRequiredForPropertiesValuePath',
      value,
      'The "value-path" points to properties, but "x-ms-dynamic-properties" is missing.',
      'Add "x-ms-dynamic-properties" that points to the whole schema.',
    );
    return;
  }
  const expected = (points ? steps.slice(0, -1) : steps).join('/');
  if ((textOf(member(properties, 'itemValuePath')) ?? '') === expected) return;
  report(
    'DynamicPropertiesItemValuePathMismatch',
    properties,
    'The "itemValuePath" does not agree with the "value-path" beside it.',
    expected === '' ? 'Remove "itemValuePath".' : `Write ${quote(expected)} as "itemValuePath".`,
  );
}

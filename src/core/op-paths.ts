// The paths: how they are written and which of them collide.
import type { Connector, Operation } from './connector.ts';
import type { ObjectNode } from './json.ts';
import { asObject, entries, member, textOf } from './nodes.ts';
import { checkList, type Listed, listed } from './op-lists.ts';
import type { Report } from './report.ts';
import { quote, whole } from './words.ts';

const VARIABLE = /\{([^{}/]+)\}/g;
const ONLY_VARIABLE = /^\{[^{}/]+\}$/;
const BRACE = /[{}]/;

export function checkPaths(
  connector: Connector,
  operations: readonly Operation[],
  report: Report,
): void {
  const variables = checkTemplates(connector, report);
  for (const operation of connector.operations) {
    checkUsed(connector, operation, variables.get(operation.item), report);
  }
  checkCollisions(operations, report);
}

/** The variables of each path whose template can be read. */
function checkTemplates(connector: Connector, report: Report): Map<ObjectNode, Set<string>> {
  const found = new Map<ObjectNode, Set<string>>();
  const seen = new Set<string>();
  const used = new Set(connector.operations.map((operation) => operation.item));
  for (const [path, value] of entries(member(connector.root, 'paths'))) {
    const lower = path.toLowerCase();
    if (seen.has(lower)) {
      report(
        'PathRedefined',
        value,
        `The path ${quote(path)} differs from an earlier one only in capitals.`,
        'Keep one of the two paths.',
      );
    }
    seen.add(lower);
    const names = checkTemplate(path, value, report);
    const item = asObject(value);
    if (item === undefined) continue;
    checkItem(item, report);
    const shared = listed(connector, item);
    checkList(shared, 'Path', report);
    if (names === undefined) continue;
    found.set(item, names);
    if (used.has(item)) checkDefined(shared, names, report);
  }
  return found;
}

function checkItem(item: ObjectNode, report: Report): void {
  const reference = member(item, '$ref');
  if (reference === undefined) return;
  report(
    'PathItemRefNotSuppored',
    reference,
    'A path cannot be a "$ref".',
    'Write the operations of this path here.',
  );
}

type Node = Parameters<Report>[1];

function checkTemplate(path: string, at: Node, report: Report): Set<string> | undefined {
  checkCharacters(path, at, report);
  if (BRACE.test(path.replaceAll(VARIABLE, ''))) {
    report(
      'OperationPathTemplateNotValid',
      at,
      `The path ${quote(path)} has a "{" or "}" that does not enclose a variable.`,
      'Close each variable within its segment, or encode the sign.',
    );
    return undefined;
  }
  const names = new Set(Array.from(path.matchAll(VARIABLE), (match) => match[1] ?? ''));
  if ([...names].some((name) => name.includes('='))) {
    report(
      'OperationPathVariablesContainDefaults',
      at,
      `The path ${quote(path)} sets a default with "=".`,
      'Write the name alone in the braces.',
    );
    return undefined;
  }
  return names;
}

function checkCharacters(path: string, at: Node, report: Report): void {
  if (!path.startsWith('/')) {
    report(
      'OperationPathMustStartWithSlash',
      at,
      `The path ${quote(path)} does not start with a slash.`,
      `Write ${whole(`/${path}`)}.`,
    );
  }
  if (path.includes('?') || path.includes('#')) {
    report(
      'OperationPathMayNotContainQueryOrFragment',
      at,
      `The path ${quote(path)} holds a query or a fragment.`,
      'Describe query values as parameters, or encode the sign.',
    );
  }
  if (path.includes('*')) {
    report(
      'OperationPathContainsUnsupportedCharacters',
      at,
      `The path ${quote(path)} holds the wildcard "*".`,
      'Name the segment, or use a variable.',
    );
  }
}

function checkDefined(list: readonly Listed[], names: Set<string>, report: Report): void {
  for (const { entry, place, name } of list) {
    if (place !== 'path' || names.has(name)) continue;
    report(
      'PathParameterNotDefinedInTemplate',
      entry,
      `The path parameter ${quote(name)} is not in the path.`,
      `Add ${whole(`{${name}}`)} to the path, or change "in".`,
    );
  }
}

function checkUsed(
  connector: Connector,
  operation: Operation,
  names: Set<string> | undefined,
  report: Report,
): void {
  if (names === undefined) return;
  checkDefined(listed(connector, operation.node), names, report);
  if (names.size === 0 || !operation.complete) return;
  const described = new Set(
    operation.parameters
      .filter((parameter) => textOf(member(parameter, 'in')) === 'path')
      .map((parameter) => textOf(member(parameter, 'name'))),
  );
  const missing = [...names].find((name) => !described.has(name));
  if (missing === undefined) return;
  report(
    'OperationMissingPathParameter',
    operation.node,
    `The path names ${quote(missing)}, but ${called(operation)} has no such path parameter.`,
    `Add a parameter ${whole(missing)} with "in": "path".`,
  );
}

const called = ({ id }: Operation) => (id === undefined ? 'the operation' : quote(id));

interface Shape {
  operation: Operation;
  /** The text of each segment, or null for one that is only a variable. */
  segments: (string | null)[];
}

function checkCollisions(operations: readonly Operation[], report: Report): void {
  const earlier = new Map<string, Shape[]>();
  for (const operation of operations) {
    const segments = operation.path
      .split('/')
      .map((text) => (ONLY_VARIABLE.test(text) ? null : text));
    const key = `${operation.method} ${segments.length}`;
    const others = earlier.get(key) ?? [];
    const found = others.map((other) => likeness(other.segments, segments));
    if (found.includes('same')) duplicate(operation, report);
    const similar = others[found.indexOf('similar')];
    if (similar !== undefined) partial(operation, similar.operation.path, report);
    others.push({ operation, segments });
    earlier.set(key, others);
  }
}

/** `similar`: a value of a variable can make one path the other. */
function likeness(first: Shape['segments'], second: Shape['segments']) {
  let found: 'same' | 'similar' = 'same';
  for (const [index, segment] of first.entries()) {
    const other = second[index];
    if (segment === other) continue;
    if (segment !== null && other !== null) return 'different';
    found = 'similar';
  }
  return found;
}

function duplicate({ node, path }: Operation, report: Report): void {
  report(
    'DuplicateOperationPath',
    node,
    `The path ${quote(path)} is the same as an earlier one with this method.`,
    'Remove one of the two, or make the paths differ in a fixed segment.',
  );
}

function partial({ node, path }: Operation, earlier: string, report: Report): void {
  report(
    'PartialDuplicateOperationPath',
    node,
    `The path ${quote(path)} can match the same request as ${quote(earlier)}.`,
    'Make the paths differ in a fixed segment.',
  );
}

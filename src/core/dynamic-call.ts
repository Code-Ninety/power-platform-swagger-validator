// One dynamic call: the operation it names and the values it hands over.
import type { Connector, Operation } from './connector.ts';
import {
  type Found,
  isBodyProperty,
  isInternal,
  lookUp,
  type Named,
  nameOf,
} from './dynamic-names.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { asObject, isTrue, member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import { fits, typeOf } from './values.ts';
import { quote, type suggester, whole } from './words.ts';

export interface Context {
  connector: Connector;
  report: Report;
  nearest: ReturnType<typeof suggester>;
}

export interface Call {
  kind: 'values' | 'schema' | 'list' | 'properties' | 'open' | 'browse';
  /** The object with `operationId` and `parameters`. */
  node: ObjectNode;
  source: Operation;
  /** The parameter or schema that carries the extension. */
  field: ObjectNode;
  target: Operation;
}

/** The extensions of before 2019: a value is static, or `{ "parameter": ... }`. */
export const isOld = (kind: Call['kind']) => kind === 'values' || kind === 'schema';

export function checkArguments(call: Call, context: Context): void {
  const given = asObject(member(call.node, 'parameters'));
  for (const [name, value] of given?.members ?? []) {
    const wanted = lookUp(context.connector, call.target, name, isOld(call.kind));
    if (wanted === 'absent') nameNotFound(call, value, name, call.target, context);
    else checkArgument(call, value, wanted, context);
  }
  checkMissing(call, [...(given?.members.keys() ?? [])], context);
}

function nameNotFound(
  call: Call,
  at: JsonNode,
  name: string,
  operation: Operation,
  context: Context,
): void {
  context.connector.count(operation.parameters.length);
  const known = operation.parameters.map(nameOf);
  const meant = context.nearest(name, known);
  context.report(
    'OperationParameterNameNotFound',
    at,
    `${quote(operation.id ?? call.source.path)} has no parameter ${quote(name)}.`,
    meant === undefined ? 'Name a parameter that it has.' : `Write ${whole(meant)}.`,
  );
}

/** The reference to a value of the source, or the static value. */
function argument(call: Call, value: JsonNode): { reference?: JsonNode; fixed?: JsonNode } {
  const object = asObject(value);
  if (isOld(call.kind)) {
    const reference = member(object, 'parameter');
    return reference === undefined ? { fixed: value } : { reference };
  }
  const reference = member(object, 'parameterReference') ?? member(object, 'parameter');
  if (reference !== undefined) return { reference };
  const fixed = member(object, 'value');
  return fixed === undefined ? {} : { fixed };
}

function checkArgument(
  call: Call,
  value: JsonNode,
  wanted: Named | 'unknown',
  context: Context,
): void {
  checkSelected(call, value, context);
  const { reference, fixed } = argument(call, value);
  if (reference !== undefined) checkSource(call, value, reference, wanted, context);
  else if (fixed !== undefined && wanted !== 'unknown') checkStatic(value, fixed, wanted, context);
}

function checkSelected(call: Call, value: JsonNode, context: Context): void {
  const selected = member(asObject(value), 'selectedItemValuePath');
  if (selected === undefined || call.kind === 'browse') return;
  context.report(
    'SelectedItemValuePathNotAllowedInThisPosition',
    selected,
    '"selectedItemValuePath" may only stand in "browse" of "x-ms-dynamic-tree".',
    'Use "value" or "parameterReference" here.',
  );
}

function checkStatic(at: JsonNode, fixed: JsonNode, wanted: Named, context: Context): void {
  const { type } = wanted;
  if (type === undefined || type === 'file' || fits(fixed, type)) return;
  context.report(
    'OperationParameterStaticTypeMismatch',
    at,
    `The fixed value is of type ${typeOf(fixed)}, but the parameter is of type ${quote(type)}.`,
    `Write a value of type ${quote(type)}.`,
  );
}

function checkSource(
  call: Call,
  at: JsonNode,
  reference: JsonNode,
  wanted: Named | 'unknown',
  context: Context,
): void {
  const name = textOf(reference);
  if (name === undefined) return;
  const found: Found = lookUp(context.connector, call.source, name, true);
  if (found === 'unknown') return;
  if (found === 'absent') {
    // A dot may be meant as a slash.
    if (!name.includes('.')) nameNotFound(call, at, name, call.source, context);
    return;
  }
  if (!isOld(call.kind)) checkHidden(call, reference, found, context);
  if (wanted !== 'unknown') compare(at, found, wanted, context);
}

function checkHidden(call: Call, at: JsonNode, found: Named, context: Context): void {
  if (!found.internal || isInternal(call.field) || isInternal(call.source.node)) return;
  context.report(
    'SourcePropertyInternal',
    at,
    `${quote(textOf(at))} is internal, so its value is not known where it is used.`,
    'Make it visible, or hand over a fixed "value".',
  );
}

function compare(at: JsonNode, found: Named, wanted: Named, context: Context): void {
  const [from, to] = [found.type, wanted.type];
  const widened = from === 'integer' && to === 'number';
  if (from !== undefined && to !== undefined && from !== to && !widened) {
    context.report(
      'OperationParameterTypeMismatch',
      at,
      `A value of type ${quote(from)} is handed to a parameter of type ${quote(to)}.`,
      'Make the two types the same.',
    );
  }
  // With a default of its own the request can be made without a value from here.
  if (wanted.required && !wanted.preset && !found.given) {
    context.report(
      'OperationParameterRequiredMismatch',
      at,
      'The parameter is required there, but its source here is optional and has no default.',
      'Make the source required, or give it a default.',
    );
  }
}

function checkMissing(call: Call, names: readonly string[], context: Context): void {
  const { connector } = context;
  const reaches = (name: string) =>
    names.some((given) => given === name || given.startsWith(`${name}/`));
  const missing = call.target.parameters.find((parameter) => {
    connector.count(names.length + 1);
    if (!isTrue(member(parameter, 'required')) || parameter.members.has('default')) return false;
    if (reaches(nameOf(parameter))) return false;
    if (textOf(member(parameter, 'in')) !== 'body' || !isOld(call.kind)) return true;
    return !names.some((name) => isBodyProperty(connector, call.target, name));
  });
  if (missing === undefined) return;
  context.report(
    'OperationMissingRequiredProperty',
    call.node,
    `${quote(call.target.id)} requires ${quote(nameOf(missing))}, which is not handed over.`,
    `Add ${whole(nameOf(missing))} to "parameters".`,
  );
}

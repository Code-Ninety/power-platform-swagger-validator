// The keys of each object, and the type of what stands behind them.
import type { JsonNode, ObjectNode } from './json.ts';
import { items, member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import { BODY_KEYS, type Kind, SHAPES, type Value } from './shapes.ts';
import { typeOf } from './values.ts';
import { children } from './walk.ts';
import { quote, type suggester, whole } from './words.ts';

export interface Tools {
  report: Report;
  nearest: ReturnType<typeof suggester>;
}

const NAMES = {
  string: 'a string',
  boolean: 'true or false',
  number: 'a number',
  integer: 'a whole number',
  array: 'a list',
  object: 'an object',
};

export function checkTypes(kind: Kind, node: ObjectNode, tools: Tools): void {
  if (kind === 'requirement') {
    checkScopeLists(node, tools.report);
    return;
  }
  const body = kind === 'parameter' && textOf(member(node, 'in')) === 'body';
  for (const [name, value] of node.members) {
    if (name.startsWith('x-')) continue;
    const shape = SHAPES[kind].get(name);
    if (shape === undefined) unknownKey(kind, value, tools);
    else if (body && !BODY_KEYS.has(name)) notForBody(value, tools.report);
    else checkValue(shape, value, tools.report);
  }
}

/** What is no list at all has a rule of its own. */
function checkScopeLists(node: ObjectNode, report: Report): void {
  for (const value of node.members.values()) {
    if (value.kind === 'array') checkStrings(value, report);
  }
}

function unknownKey(kind: Exclude<Kind, 'requirement'>, value: JsonNode, tools: Tools): void {
  // Security definitions have a rule of their own.
  if (kind === 'securityScheme') return;
  const name = String(value.name);
  const meant = tools.nearest(name, SHAPES[kind].keys());
  const fix =
    meant === undefined
      ? `Remove it, or write it as an extension, ${whole(`x-${name}`)}.`
      : `Write ${whole(meant)}, or remove the key.`;
  tools.report('ExtensionNameNotValid', value, `OpenAPI 2.0 has no key ${quote(name)} here.`, fix);
}

function notForBody(value: JsonNode, report: Report): void {
  report(
    'BodyParameterPropertyNotValid',
    value,
    `A body parameter cannot have ${quote(value.name)}.`,
    'Move it into the "schema" of the parameter, or remove it.',
  );
}

function wrongType(value: JsonNode, wanted: string, report: Report): void {
  const found = typeOf(value);
  const holder = typeof value.name === 'number' ? 'This value' : quote(value.name);
  report(
    'JsonTypeIncorrect',
    value,
    `${holder} has to be ${wanted}, not ${found === 'null' ? 'null' : `of type ${found}`}.`,
    `Write ${wanted} here.`,
  );
}

function checkValue(shape: Value, value: JsonNode, report: Report): void {
  if (shape === 'any') return;
  if (shape === 'strings') checkStrings(value, report);
  else if (shape === 'texts') checkTextMap(value, report);
  else if (shape === 'booleanOrSchema') {
    if (value.kind !== 'object' && typeOf(value) !== 'boolean') {
      wrongType(value, 'an object, true or false', report);
    }
  } else if (typeof shape === 'string') checkPlain(shape, value, report);
  else checkHolder(shape, value, report);
}

function checkPlain(shape: keyof typeof NAMES, value: JsonNode, report: Report): void {
  const found = typeOf(value);
  if (found !== shape && !(shape === 'number' && found === 'integer')) {
    wrongType(value, NAMES[shape], report);
  }
}

function checkStrings(value: JsonNode, report: Report): void {
  if (value.kind !== 'array') wrongType(value, 'a list', report);
  for (const item of items(value)) checkPlain('string', item, report);
}

function checkTextMap(value: JsonNode, report: Report): void {
  if (value.kind !== 'object') {
    wrongType(value, 'an object', report);
    return;
  }
  for (const text of value.members.values()) checkPlain('string', text, report);
}

function checkHolder(shape: Exclude<Value, string>, value: JsonNode, report: Report): void {
  if ('list' in shape && value.kind !== 'array') wrongType(value, 'a list', report);
  if ('map' in shape && value.kind !== 'object') wrongType(value, 'an object', report);
  for (const [, child] of children(shape, value)) {
    if (child.kind !== 'object') wrongType(child, 'an object', report);
  }
}

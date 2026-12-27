// Values out of a fixed list, lists that repeat, enums and defaults.
import type { Tools } from './field-types.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { asArray, asObject, items, member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import type { Kind } from './shapes.ts';
import { canonical, fits, reportRepeated, TYPES, typeOf } from './values.ts';
import { choice, quote } from './words.ts';

const LOCATIONS = ['query', 'header', 'path', 'formData', 'body'];
const FORMATS = ['csv', 'ssv', 'tsv', 'pipes', 'multi'];
const SIMPLE_KINDS = new Set<Kind>(['parameter', 'items', 'header', 'schema']);

const ENUMS: Partial<Record<Kind, Record<string, readonly string[]>>> = {
  parameter: { in: LOCATIONS, type: TYPES, collectionFormat: FORMATS },
  items: { type: TYPES, collectionFormat: FORMATS },
  header: { type: TYPES, collectionFormat: FORMATS },
  schema: { type: TYPES },
  securityScheme: {
    type: ['basic', 'apiKey', 'oauth2'],
    flow: ['implicit', 'password', 'application', 'accessCode'],
  },
};
const EXTENSIONS: [string, readonly string[]][] = Object.entries({
  'x-ms-visibility': ['internal', 'important', 'advanced', 'none'],
  'x-ms-trigger': ['single', 'batch'],
  'x-ms-url-encoding': ['single', 'double'],
});

export function checkValues(kind: Kind, node: ObjectNode, tools: Tools): void {
  checkListed(kind, node, tools);
  checkLists(kind, node, tools.report);
  if (SIMPLE_KINDS.has(kind)) checkEnum(node, tools);
}

const PLAIN: Record<string, RegExp> = {
  integer: /^-?(0|[1-9]\d{0,20})$/,
  number: /^-?(0|[1-9]\d{0,20})(\.\d{1,20})?$/,
  boolean: /^(true|false)$/,
};

function checkListed(kind: Kind, node: ObjectNode, tools: Tools): void {
  if (kind === 'requirement') return;
  for (const [name, allowed] of Object.entries(ENUMS[kind] ?? {})) {
    for (const one of texts(member(node, name))) oneOf(name, one, allowed, tools);
  }
  if (kind === 'securityScheme') checkKeyPlace(node, tools);
  for (const [name, allowed] of EXTENSIONS) {
    const value = member(node, name);
    if (value !== undefined) oneOf(name, value, allowed, tools);
  }
  const status = member(member(node, 'x-ms-api-annotation'), 'status');
  if (status !== undefined) oneOf('status', status, ['Production', 'Preview'], tools);
}

/** The strings at a key: the value itself, or those of a list. Other types are a fault of their own. */
function texts(value: JsonNode | undefined): JsonNode[] {
  const all = asArray(value)?.items ?? (value === undefined ? [] : [value]);
  return all.filter((one) => textOf(one) !== undefined);
}

function checkKeyPlace(node: ObjectNode, tools: Tools): void {
  const place = member(node, 'in');
  if (textOf(member(node, 'type')) !== 'apiKey' || place === undefined) return;
  if (textOf(place) !== undefined) oneOf('in', place, ['header', 'query'], tools);
}

function oneOf(name: string, value: JsonNode, allowed: readonly string[], tools: Tools): void {
  const text = textOf(value);
  if (text !== undefined && allowed.includes(text)) return;
  const found = value.kind === 'scalar' ? quote(value.value) : `a ${typeOf(value)}`;
  const meant = text === undefined ? undefined : tools.nearest(text, allowed);
  tools.report(
    'JsonValueNotInEnum',
    value,
    `The value ${found} is not allowed for ${quote(name)}.`,
    meant === undefined
      ? `Write one of ${choice(allowed)}.`
      : `Write ${quote(meant)}; allowed are ${choice(allowed, 'and')}.`,
  );
}

function checkLists(kind: Kind, node: ObjectNode, report: Report): void {
  const names =
    kind === 'root' || kind === 'operation'
      ? ['schemes', 'consumes', 'produces', 'security']
      : ['enum', 'required'];
  if (kind === 'operation') names.push('tags');
  for (const name of names) reportRepeated(items(member(node, name)), report);
}

function checkEnum(node: ObjectNode, tools: Tools): void {
  const { report } = tools;
  const list = asArray(member(node, 'enum'));
  if (list !== undefined && list.items.length === 0) {
    report(
      'EnumMustContainAtLeastOneElement',
      list,
      'The "enum" is empty.',
      'List the allowed values, or remove "enum".',
    );
  }
  const type = textOf(member(node, 'type'));
  if (type !== undefined && type !== 'file' && (TYPES as readonly string[]).includes(type)) {
    checkTyped(node, type, report);
  }
  checkDisplayNames(node, list?.items, report);
}

function checkTyped(node: ObjectNode, type: string, report: Report): void {
  const preset = member(node, 'default');
  if (preset !== undefined && !fits(preset, type)) {
    report(
      'DefaultValueMustMatchType',
      preset,
      `The default is of type ${typeOf(preset)}, but the type here is ${type}.`,
      defaultFix(preset, type),
    );
  }
  for (const value of items(member(node, 'enum'))) {
    if (fits(value, type)) continue;
    report(
      'InvalidEnumValue',
      value,
      `This value of the "enum" is of type ${typeOf(value)}, but the type here is ${type}.`,
      `Write a value of type ${type}.`,
    );
  }
}

/** A number or a boolean in quotes is meant without them. */
function defaultFix(preset: JsonNode, type: string): string {
  const text = textOf(preset);
  if (text === undefined || !(PLAIN[type]?.test(text) ?? false)) {
    return `Write a default of type ${type}, or remove it.`;
  }
  return `Write ${text} without the quotes.`;
}

function checkDisplayNames(
  node: ObjectNode,
  listed: readonly JsonNode[] | undefined,
  report: Report,
): void {
  const allowed = listed === undefined ? undefined : new Set(listed.map(canonical));
  const seen = new Set<string>();
  for (const entry of items(member(node, 'x-ms-enum-values'))) {
    const object = asObject(entry);
    if (object === undefined) continue;
    if ((textOf(member(object, 'displayName')) ?? '') === '') {
      report(
        'MissingEnumValuesDisplayName',
        object,
        'An entry of "x-ms-enum-values" has no "displayName".',
        'Add a "displayName" that a reader understands.',
      );
    }
    const value = member(object, 'value');
    if (value === undefined) continue;
    checkEnumEntry(value, allowed, seen, report);
  }
}

function checkEnumEntry(
  value: JsonNode,
  allowed: ReadonlySet<string> | undefined,
  seen: Set<string>,
  report: Report,
): void {
  const key = canonical(value);
  const found = value.kind === 'scalar' ? quote(value.value) : 'This value';
  if (seen.has(key)) {
    report(
      'DuplicateEnumValuesInExtension',
      value,
      `The value ${found} stands twice in "x-ms-enum-values".`,
      'Keep one entry for each value.',
    );
  }
  seen.add(key);
  if (allowed !== undefined && !allowed.has(key)) {
    report(
      'InvalidEnumValuesExtensionValue',
      value,
      `The value ${found} of "x-ms-enum-values" is not in the "enum".`,
      'Use a value of the "enum", or add this one to it.',
    );
  }
}

// Rules on one schema where it is written.
import type { Connector } from './connector.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { asArray, asObject, items, member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import { isInternalWithDefault, reportOptionalInternal } from './schema-parameters.ts';
import { holderOf, outermost, requiredBy } from './schema-walk.ts';
import { quote } from './words.ts';

export function checkArray(node: ObjectNode, report: Report): void {
  if (textOf(member(node, 'type')) !== 'array' || node.members.has('items')) return;
  report(
    'ArrayHasNoItems',
    node,
    'This is of type array, but has no "items".',
    'Add "items" that describe one element.',
  );
}

export function checkSchema(connector: Connector, node: ObjectNode, report: Report): void {
  checkRequiredList(node, report);
  checkDiscriminator(connector, node, report);
  checkEditor(node, report);
  checkInternalProperties(connector, node, report);
}

/** The parts of an `allOf` describe one value together: what this one lacks may stand in another. */
const isPartial = (node: ObjectNode) => node.members.has('allOf') || holderOf(node) !== undefined;

function checkRequiredList(node: ObjectNode, report: Report): void {
  const list = asArray(member(node, 'required'));
  if (list === undefined) return;
  if (list.items.length === 0) {
    report(
      'RequiredPropertyArrayEmpty',
      list,
      'The list "required" is empty.',
      'Remove "required", or name a property.',
    );
    return;
  }
  const type = textOf(member(node, 'type'));
  if (type !== undefined && type !== 'object') {
    report(
      'RequiredPropertyNotOnObject',
      list,
      `Only an object can have "required", and this is of type ${quote(type)}.`,
      'Remove "required".',
    );
  } else if (!isPartial(node)) checkDefined(node, list.items, report);
}

function checkDefined(node: ObjectNode, names: readonly JsonNode[], report: Report): void {
  const properties = asObject(member(node, 'properties'));
  for (const item of names) {
    const name = textOf(item);
    if (name === undefined || properties?.members.has(name)) continue;
    report(
      'RequiredPropertyDefinitionMissing',
      item,
      `The required property ${quote(name)} is not described.`,
      `Add ${quote(name)} to "properties", or remove it from "required".`,
    );
  }
}

function checkDiscriminator(connector: Connector, node: ObjectNode, report: Report): void {
  const discriminator = member(node, 'discriminator');
  const name = textOf(discriminator);
  if (discriminator === undefined || name === undefined || isPartial(node)) return;
  const property = member(member(node, 'properties'), name);
  const type = textOf(member(connector.follow(property, 'definitions'), 'type'));
  const required = items(member(node, 'required')).some((item) => textOf(item) === name);
  if (required && type === 'string') return;
  report(
    'DiscriminatorMustBeARequiredStringProperty',
    discriminator,
    `The discriminator ${quote(name)} is not a required property of type string.`,
    `Describe ${quote(name)} as a string and list it in "required".`,
  );
}

function checkEditor(node: ObjectNode, report: Report): void {
  const editor = member(node, 'x-ms-editor');
  if (editor === undefined || textOf(editor) !== 'dictionary') return;
  const type = member(node, 'type');
  const extra = member(node, 'additionalProperties');
  const closed = extra?.kind === 'scalar' && extra.value === false;
  if ((type === undefined || textOf(type) === 'object') && !closed) return;
  report(
    'InvalidCustomEditorExtensionDictionaryValue',
    editor,
    'The dictionary editor needs an object that takes further properties.',
    'Use "type": "object" with "additionalProperties", or remove "x-ms-editor".',
  );
}

function checkInternalProperties(connector: Connector, node: ObjectNode, report: Report): void {
  const properties = asObject(member(node, 'properties'));
  const risky = [...(properties?.members.values() ?? [])].filter(isInternalWithDefault);
  if (risky.length === 0) return;
  const required = requiredBy(connector.follow, outermost(node));
  for (const property of risky) {
    if (!required.has(String(property.name))) reportOptionalInternal(property, report);
  }
}

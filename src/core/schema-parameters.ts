// Rules on parameters and answers where they are written.
import type { JsonNode, ObjectNode } from './json.ts';
import { asObject, entries, isTrue, member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import { quote } from './words.ts';

const NOT_ASCII = /[^ -~]/;
const DYNAMIC = [
  'x-ms-dynamic-values',
  'x-ms-dynamic-list',
  'x-ms-dynamic-schema',
  'x-ms-dynamic-properties',
  'x-ms-dynamic-tree',
];
const STATUS = /^[1-5]\d\d$/;

export function checkParameter(node: ObjectNode, report: Report): void {
  const place = textOf(member(node, 'in'));
  if (place === undefined) return;
  checkFile(node, place, report);
  if (isInternalWithDefault(node) && !isTrue(member(node, 'required'))) {
    reportOptionalInternal(node, report);
  }
  if (place === 'body') checkBody(node, report);
  else checkPlain(node, report);
  if (place === 'path') checkPath(node, report);
  else if (place === 'query') checkQuery(node, report);
  else if (place === 'formData') checkFormName(node, report);
}

export function isInternalWithDefault(node: JsonNode): boolean {
  return (
    textOf(member(node, 'x-ms-visibility')) === 'internal' && member(node, 'default') !== undefined
  );
}

export function reportOptionalInternal(node: JsonNode, report: Report): void {
  report(
    'InternalPropertyWithDefaultOptional',
    node,
    'This is internal and has a default, but it is not required, so the default is not sent.',
    'Make it required.',
  );
}

function checkFile(node: ObjectNode, place: string, report: Report): void {
  const type = member(node, 'type');
  if (textOf(type) !== 'file' || type === undefined || place === 'formData') return;
  report(
    'FileParameterMustBeInFormData',
    type,
    'A parameter of type file has to be in "formData".',
    'Write "in": "formData".',
  );
}

function checkBody(node: ObjectNode, report: Report): void {
  if (!node.members.has('schema')) {
    report(
      'BodyParameterSchemaRequired',
      node,
      'The body parameter has no "schema".',
      'Add a "schema" that describes the body.',
    );
  }
  for (const name of DYNAMIC) {
    const value = member(node, name);
    if (value === undefined) continue;
    report(
      'DynamicExtensionDefinitionNotAllowedInParameter',
      value,
      `${quote(name)} may not stand in the parameter itself.`,
      'Move it into the "schema" of the parameter.',
    );
  }
}

function checkPlain(node: ObjectNode, report: Report): void {
  const schema = member(node, 'schema');
  if (schema === undefined) return;
  report(
    'NonBodyParameterSchemaNotValid',
    schema,
    'Only a body parameter may have a "schema".',
    'Write "type" in the parameter instead.',
  );
}

function checkPath(node: ObjectNode, report: Report): void {
  const required = member(node, 'required');
  if (!isTrue(required)) {
    report(
      'PathParameterMustBeRequired',
      required ?? node,
      'A path parameter has to be required.',
      'Write "required": true.',
    );
  }
  if (node.members.has('x-ms-url-encoding')) return;
  report(
    'PathParameterMissingEncoding',
    node,
    'The path parameter does not say how its value is encoded.',
    'Add "x-ms-url-encoding": "single".',
  );
}

function checkQuery(node: ObjectNode, report: Report): void {
  const encoding = member(node, 'x-ms-url-encoding');
  if (encoding === undefined || textOf(encoding) === 'single') return;
  report(
    'QueryParameterEncodingNotSupported',
    encoding,
    'A query parameter supports only single encoding.',
    'Write "single", or remove "x-ms-url-encoding".',
  );
}

function checkFormName(node: ObjectNode, report: Report): void {
  const name = member(node, 'name');
  const text = textOf(name);
  if (name === undefined || text === undefined || !NOT_ASCII.test(text)) return;
  report(
    'InvalidFormDataParameterName',
    name,
    `The formData name ${quote(text)} holds characters that are not plain ASCII.`,
    'Use only ASCII letters, digits and signs.',
  );
}

export function checkResponse(node: ObjectNode, report: Report): void {
  const seen = new Set<string>();
  for (const [name, header] of asObject(member(node, 'headers'))?.members ?? []) {
    const lower = name.toLowerCase();
    if (seen.has(lower)) {
      report(
        'ResponseHeadersAreNotUnique',
        header,
        `The header ${quote(name)} stands twice; capitals do not count in header names.`,
        'Remove one of the two.',
      );
    }
    seen.add(lower);
  }
}

export function checkStatusCodes(operation: ObjectNode, report: Report): void {
  for (const [status, answer] of entries(member(operation, 'responses'))) {
    if (status === 'default' || STATUS.test(status)) continue;
    report(
      'ResponseMustBeDefaultOrHttpStatusCode',
      answer,
      `The response ${quote(status)} is neither "default" nor an HTTP status code.`,
      'Write a code such as "200", or "default".',
    );
  }
}

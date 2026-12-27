// Rules that depend on where a schema is used: in input, or as an answer.
import type { Connector } from './connector.ts';
import type { ObjectNode } from './json.ts';
import { asObject, isTrue, items, member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import { reachedFrom } from './schema-walk.ts';
import { quote } from './words.ts';

export function checkInput(connector: Connector, bodies: ObjectNode[], report: Report): void {
  const starts = bodies.map((parameter) => member(parameter, 'schema'));
  for (const { schema, top } of reachedFrom(connector.follow, starts)) {
    if (!top) checkBinary(schema, report);
    checkReadOnly(connector, schema, report);
  }
}

function checkBinary(schema: ObjectNode, report: Report): void {
  if (textOf(member(schema, 'type')) !== 'string') return;
  if (textOf(member(schema, 'format')) !== 'binary') return;
  report(
    'InvalidStringBinaryProperty',
    schema,
    'A property of a request body cannot be a binary string.',
    'Use "format": "byte", or send the file as the whole body or in "formData".',
  );
}

function checkReadOnly(connector: Connector, schema: ObjectNode, report: Report): void {
  const properties = asObject(member(schema, 'properties'));
  for (const item of items(member(schema, 'required'))) {
    const name = textOf(item);
    const property = name === undefined ? undefined : properties?.members.get(name);
    if (property === undefined) continue;
    if (!isTrue(member(connector.follow(property, 'definitions'), 'readOnly'))) continue;
    report(
      'RequiredReadOnlyPropertyNotAllowedAsInput',
      property,
      `The property ${quote(name)} is read only and required, but it is part of a request.`,
      'Remove it from "required", or remove "readOnly".',
    );
  }
}

/** A schema of type file may only be the whole answer. */
export function checkFileSchemas(
  connector: Connector,
  answers: ObjectNode[],
  schemas: ObjectNode[],
  report: Report,
): void {
  const whole = new Set(
    answers.map((answer) => connector.follow(member(answer, 'schema'), 'definitions')),
  );
  for (const schema of schemas) {
    const type = member(schema, 'type');
    if (type === undefined || textOf(type) !== 'file' || whole.has(schema)) continue;
    report(
      'SchemaTypeFileNotValid',
      type,
      'Only the whole schema of an answer may be of type file.',
      'Use "type": "string" with a "format" here.',
    );
  }
}

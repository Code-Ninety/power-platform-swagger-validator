// The parameter lists of operations and paths, as they are written.
import type { Connector, Operation } from './connector.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { items, member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import { quote } from './words.ts';

export interface Listed {
  /** Where it stands in the list. */
  entry: JsonNode;
  parameter: ObjectNode;
  place: string;
  name: string;
}

export function listed(connector: Connector, holder: ObjectNode): Listed[] {
  return items(member(holder, 'parameters')).flatMap((entry) => {
    const parameter = connector.follow(entry, 'parameters');
    if (parameter === undefined) return [];
    const place = textOf(member(parameter, 'in')) ?? '';
    const name = textOf(member(parameter, 'name')) ?? '';
    return { entry, parameter, place, name };
  });
}

/** Twice the same parameter, or two bodies, in one list. */
export function checkList(
  list: readonly Listed[],
  holder: 'Operation' | 'Path',
  report: Report,
): void {
  const seen = new Set<string>();
  let bodies = 0;
  for (const { entry, place, name } of list) {
    if (place === 'body') {
      bodies += 1;
      if (bodies > 1) {
        report(
          `${holder}ParametersContainMultipleBodyParameters`,
          entry,
          'There is a second body parameter here.',
          'Keep one body parameter and put both contents into its "schema".',
        );
      }
      continue;
    }
    const key = JSON.stringify([place, name]);
    if (seen.has(key)) {
      report(
        `${holder}ParametersContainDuplicateParameter`,
        entry,
        `The parameter ${quote(name)} in ${quote(place)} stands twice in this list.`,
        'Remove one of the two.',
      );
    }
    seen.add(key);
  }
}

/** What all parameters of an operation must not be together. */
export function checkTogether(connector: Connector, operation: Operation, report: Report): void {
  const { parameters, node } = operation;
  const places = parameters.map((parameter) => textOf(member(parameter, 'in')));
  const first = places.findIndex((place) => place === 'body' || place === 'formData');
  const inFetch = parameters[first];
  if (operation.method === 'get' && inFetch !== undefined) {
    report(
      'BodyOrFormDataParameterInFetchOperationNotAllowed',
      inFetch,
      'A GET operation cannot have a body or form data.',
      'Move the values into the query, or use POST.',
    );
  }
  if (places.includes('body') && places.includes('formData')) {
    report(
      'ParameterListContainsFormDataAndBody',
      node,
      'This operation has both a body parameter and formData.',
      'Keep one of the two kinds.',
    );
  }
  checkFormUrlEncoded(connector, operation, report);
}

function checkFormUrlEncoded(connector: Connector, operation: Operation, report: Report): void {
  const consumes = member(operation.node, 'consumes') ?? member(connector.root, 'consumes');
  const encoded = items(consumes).some((type) =>
    textOf(type)?.startsWith('application/x-www-form-urlencoded'),
  );
  if (!encoded) return;
  for (const parameter of operation.parameters) {
    if (textOf(member(parameter, 'in')) !== 'formData') continue;
    if (textOf(member(parameter, 'format')) !== 'binary') continue;
    report(
      'StringBinaryNotSupportedForFormUrlEncoded',
      parameter,
      'A binary string cannot be sent as "application/x-www-form-urlencoded".',
      'Use "multipart/form-data", or "format": "byte".',
    );
  }
}

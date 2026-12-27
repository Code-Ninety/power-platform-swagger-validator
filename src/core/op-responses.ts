// The answers of one operation.
import type { Connector, Operation } from './connector.ts';
import type { ObjectNode } from './json.ts';
import { asObject, entries, items, member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import { quote } from './words.ts';

const SUCCESS = /^2/;

export function checkAnswers(connector: Connector, operation: Operation, report: Report): void {
  const { node } = operation;
  const written = entries(member(node, 'responses'));
  if (written.length === 0) {
    report(
      'OperationMustHaveResponse',
      node,
      'The operation has no response.',
      'Add "responses" with at least a "200" answer.',
    );
    return;
  }
  if (!written.some(([status]) => SUCCESS.test(status))) {
    report(
      'OperationShouldHaveSuccessfulResponse',
      node,
      'The operation has no answer for success.',
      'Add a "200" or another 2xx answer.',
    );
  }
  checkAnswerSchemas(operation, report);
  checkExamples(connector, operation, report);
}

function checkAnswerSchemas(operation: Operation, report: Report): void {
  const { node, item, responses } = operation;
  const fallback = member(member(node, 'responses'), 'default');
  if (fallback !== undefined && responses.get('default')?.members.has('schema')) {
    report(
      'DefaultResponseHasSchema',
      fallback,
      'The "default" answer has a schema.',
      'Move the schema to the answer with the status code it belongs to.',
    );
  }
  const described = [...responses.values()].filter((answer) => answer.members.has('schema'));
  if (described.length > 1) {
    report(
      'OperationHasManyResponsesWithSchema',
      node,
      'More than one answer has a schema, and the designer uses only one.',
      'Keep the schema of the answer for success.',
    );
  }
  // An answer that leads nowhere is reported as such; it may have been meant to have a schema.
  const written = member(node, 'responses');
  const success = ['200', '201'].some((status) => {
    const answer = responses.get(status);
    return answer === undefined
      ? member(member(written, status), '$ref') !== undefined
      : answer.members.has('schema');
  });
  const content = [item, node].some((holder) =>
    member(member(holder, 'x-ms-notification-content'), 'schema'),
  );
  if (success || content) return;
  report(
    'SchemaDefinitionSetIncorrectly',
    node,
    'No "200" or "201" answer has a schema, so the designer shows no output.',
    'Add a "schema" to the answer for success.',
  );
}

function checkExamples(connector: Connector, operation: Operation, report: Report): void {
  const produces = member(operation.node, 'produces') ?? member(connector.root, 'produces');
  if (produces === undefined) return;
  const types = new Set(items(produces).map((type) => mime(textOf(type) ?? '')));
  for (const answer of operation.responses.values()) checkAnswer(answer, types, report);
}

const mime = (type: string) => (type.split(';')[0] ?? '').trim().toLowerCase();

function checkAnswer(answer: ObjectNode, types: Set<string>, report: Report): void {
  for (const [type, example] of asObject(member(answer, 'examples'))?.members ?? []) {
    if (types.has(mime(type))) continue;
    report(
      'ResponseExampleMustBeProducedByOperation',
      example,
      `The operation does not produce the type ${quote(type)} of this example.`,
      `Add ${quote(type)} to "produces", or remove the example.`,
    );
  }
}

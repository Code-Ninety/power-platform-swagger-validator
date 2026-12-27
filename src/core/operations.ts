// Operations: ids, paths, parameter lists, answers, families and security.
import type { Connector, Operation } from './connector.ts';
import { member, textOf } from './nodes.ts';
import { checkAnnotations } from './op-annotations.ts';
import { checkList, checkTogether, listed } from './op-lists.ts';
import { checkPaths } from './op-paths.ts';
import { checkAnswers } from './op-responses.ts';
import { checkSecurity } from './op-security.ts';
import type { Report, RuleGroup } from './report.ts';
import { quote } from './words.ts';

/** More than this many operations is a fault; the comparisons between them stop there. */
export const MOST_OPERATIONS = 256;
const LONGEST_SUMMARY = 120;

export const checkOperations: RuleGroup = (connector, report) => {
  const first = connector.operations.slice(0, MOST_OPERATIONS);
  checkCount(connector, report);
  checkIds(connector.operations, report);
  for (const operation of connector.operations) checkOne(connector, operation, report);
  checkPaths(connector, first, report);
  checkAnnotations(connector, connector.operations, report);
  checkSecurity(connector, report);
};

function checkCount(connector: Connector, report: Report): void {
  const paths = member(connector.root, 'paths');
  if (paths === undefined || connector.operations.length <= MOST_OPERATIONS) return;
  report(
    'TotalOperationsCountExceedsMaxAllowed',
    paths,
    `The file has ${connector.operations.length} operations; ${MOST_OPERATIONS} are allowed.`,
    'Split the connector, or remove operations.',
  );
}

function checkIds(operations: readonly Operation[], report: Report): void {
  const seen = new Set<string>();
  for (const { node, id } of operations) {
    if (id === undefined) {
      report(
        'OperationIdRequired',
        node,
        'The operation has no "operationId".',
        'Add an "operationId" that no other operation has.',
      );
      continue;
    }
    const value = member(node, 'operationId');
    if (seen.has(id) && value !== undefined) {
      report(
        'OperationIdNotUnique',
        value,
        `The operation id ${quote(id)} is used before.`,
        'Give this operation an id of its own.',
      );
    }
    seen.add(id);
  }
}

function checkOne(connector: Connector, operation: Operation, report: Report): void {
  const { node } = operation;
  checkList(listed(connector, node), 'Operation', report);
  checkTogether(connector, operation, report);
  checkAnswers(connector, operation, report);
  const summary = member(node, 'summary');
  if (summary !== undefined && (textOf(summary)?.length ?? 0) >= LONGEST_SUMMARY) {
    report(
      'OperationSummaryTooLong',
      summary,
      `The summary has ${textOf(summary)?.length} characters.`,
      `Keep it below ${LONGEST_SUMMARY}, and put the rest into "description".`,
    );
  }
  const next = member(member(node, 'x-ms-pageable'), 'nextLinkName');
  if (next !== undefined && !['nextLink', '@odata.nextLink'].includes(textOf(next) ?? '')) {
    report(
      'InvalidNextLinkNameValue',
      next,
      'The value of "nextLinkName" is not supported.',
      'Write "nextLink" or "@odata.nextLink".',
    );
  }
}

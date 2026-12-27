// `x-ms-api-annotation`: replacements, status and operation families.
import type { Connector, Operation } from './connector.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { asObject, isTrue, member, numberOf, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import { quote } from './words.ts';

const annotationOf = (holder: ObjectNode | JsonNode | undefined) =>
  asObject(member(holder as ObjectNode | undefined, 'x-ms-api-annotation'));

export function checkAnnotations(
  connector: Connector,
  operations: readonly Operation[],
  report: Report,
): void {
  const connectorStatus = textOf(member(annotationOf(member(connector.root, 'info')), 'status'));
  const families = new Map<string, Family>();
  for (const { node } of operations) {
    const annotation = annotationOf(node);
    if (annotation === undefined) continue;
    const deprecated = isTrue(member(node, 'deprecated'));
    checkReplacement(annotation, deprecated, report);
    checkStatus(annotation, connectorStatus, report);
    const name = textOf(member(annotation, 'family'));
    if (name === undefined) continue;
    const family = families.get(name) ?? { active: 0, production: 0, empty: 0, seen: new Set() };
    families.set(name, family);
    checkRevision(annotation, name, family, report);
    if (!deprecated) checkActive(annotation, name, family, report);
  }
}

function checkReplacement(annotation: ObjectNode, deprecated: boolean, report: Report): void {
  const replacement = member(annotation, 'replacement');
  if (replacement === undefined) return;
  if (!deprecated) {
    report(
      'ApiAnnotationExtensionReplacementInfoForNonDeprecatedOperations',
      replacement,
      'A replacement is named, but the operation is not deprecated.',
      'Write "deprecated": true in the operation, or remove "replacement".',
    );
  }
  for (const [key, word] of [
    ['api', 'Api'],
    ['operationId', 'OperationId'],
  ] as const) {
    if (member(replacement, key) !== undefined) continue;
    report(
      `ApiAnnotationExtensionReplacementInfoMissing${word}Property`,
      replacement,
      `The replacement has no ${quote(key)}.`,
      `Add ${quote(key)} to "replacement".`,
    );
  }
}

function checkStatus(annotation: ObjectNode, connector: string | undefined, report: Report): void {
  const status = member(annotation, 'status');
  if (status === undefined || textOf(status) !== 'Production' || connector !== 'Preview') return;
  report(
    'OperationStatusAheadOfConnector',
    status,
    'The operation is in "Production" while the connector is in "Preview".',
    'Write "Preview" here, or raise the status of the connector.',
  );
}

interface Family {
  active: number;
  production: number;
  empty: number;
  seen: Set<number>;
}

function checkRevision(annotation: ObjectNode, name: string, family: Family, report: Report): void {
  const revision = member(annotation, 'revision');
  const number = numberOf(revision);
  if (revision === undefined) {
    report(
      'OperationRevisionEmpty',
      annotation,
      `This operation of the family ${quote(name)} has no "revision".`,
      'Add "revision" with a whole number.',
    );
    family.empty += 1;
    if (family.empty === 2) {
      report(
        'OperationFamilyHasManyEmptyRevisions',
        annotation,
        `The family ${quote(name)} has more than one operation without a revision.`,
        'Give each further operation its own "revision".',
      );
    }
  } else if (number !== undefined) {
    if (family.seen.has(number)) {
      report(
        'OperationFamilyHasDuplicateRevisions',
        revision,
        `The family ${quote(name)} has the revision ${number} twice.`,
        'Give each operation of the family its own number.',
      );
    }
    family.seen.add(number);
  }
}

function checkActive(annotation: ObjectNode, name: string, family: Family, report: Report): void {
  family.active += 1;
  if (family.active === 3) {
    report(
      'OperationFamilyHasManyActiveOperations',
      annotation,
      `The family ${quote(name)} has more than two operations that are not deprecated.`,
      'Deprecate the older ones.',
    );
  }
  if (textOf(member(annotation, 'status')) !== 'Production') return;
  family.production += 1;
  if (family.production === 2) {
    report(
      'OperationFamilyHasManyActiveProductionOperations',
      annotation,
      `The family ${quote(name)} has two operations in "Production" that are not deprecated.`,
      'Deprecate the earlier revision.',
    );
  }
}

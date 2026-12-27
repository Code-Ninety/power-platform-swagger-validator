import { readConnector } from './connector.ts';
import { checkDynamic } from './dynamic.ts';
import { checkFields } from './fields.ts';
import type { Finding } from './finding.ts';
import { JsonError, type JsonFile, type ObjectNode, parseJson } from './json.ts';
import { checkOperations } from './operations.ts';
import { isRuleName, type Problem, Problems } from './problems.ts';
import type { Report, RuleGroup } from './report.ts';
import { checkSchemas } from './schemas.ts';
import { TooLargeError } from './steps.ts';
import { checkWebhooks } from './webhooks.ts';

export interface CheckOptions {
  /** Names of rules to leave out. */
  ignore?: readonly string[];
}

/** The longest text that is read, in UTF-16 units. The longest published connector has 2.3 million. */
export const MAX_LENGTH = 10_000_000;
/** The first thousand findings are returned. The published connector with the most has 463. */
export const MAX_FINDINGS = 1000;

/** The groups that are written, in the order of MODULES.md. */
export const GROUPS: readonly RuleGroup[] = [
  checkFields,
  checkSchemas,
  checkOperations,
  checkWebhooks,
  checkDynamic,
];

/** Checks the text of an `apiDefinition.swagger.json`. An empty list means that no checked rule is broken. */
export function check(text: string, options: CheckOptions = {}): Finding[] {
  if (text.length > MAX_LENGTH) {
    throw new RangeError(`The text is longer than ${MAX_LENGTH} characters.`);
  }
  const ignored = new Set(options.ignore);
  for (const name of ignored) {
    if (!isRuleName(name)) throw new RangeError(`There is no rule "${name}".`);
  }
  const problems = new Problems(ignored, MAX_FINDINGS);
  inspect(text, problems);
  return problems.findings(text);
}

const KNOWN_KEYS = ['swagger', 'openapi', 'info', 'paths'];

function inspect(text: string, problems: Problems): void {
  let file: JsonFile;
  try {
    file = parseJson(text);
  } catch (error) {
    if (!(error instanceof JsonError)) throw error;
    problems.add(unread(error));
    return;
  }
  const { root, repeated } = file;
  const { report } = problems;
  if (root.kind !== 'object' || !KNOWN_KEYS.some((key) => root.members.has(key))) {
    report(
      'not-a-connector',
      root,
      'This is not the definition of a connector.',
      'Choose the file "apiDefinition.swagger.json".',
    );
    return;
  }
  const openapi = root.members.get('openapi');
  if (openapi !== undefined && !root.members.has('swagger')) {
    report(
      'SpecificationVersionIncorrect',
      openapi,
      'The file is OpenAPI 3, but connectors take only OpenAPI 2.0.',
      'Convert the definition to OpenAPI 2.0, with "swagger": "2.0".',
    );
    return;
  }
  for (const node of repeated) {
    report(
      'duplicate-key',
      node,
      'A key stands twice in one object; only the last one counts.',
      'Remove one of the two.',
    );
  }
  checkGroups(root, report);
}

function checkGroups(root: ObjectNode, report: Report): void {
  try {
    const connector = readConnector(root);
    for (const group of GROUPS) group(connector, report);
  } catch (error) {
    if (!(error instanceof TooLargeError)) throw error;
    report(
      'too-large',
      root,
      'The references in this file lead to too many schemas, so not every rule was checked.',
      'Split the connector, or let fewer operations share large schemas.',
    );
  }
}

function unread({ rule, message, offset }: JsonError): Problem {
  const fix =
    rule === 'too-deep'
      ? 'Move repeated parts into "definitions" and point to them with "$ref".'
      : 'Correct the text at this place; comments and trailing commas are not allowed.';
  return { rule, message, fix, offset };
}

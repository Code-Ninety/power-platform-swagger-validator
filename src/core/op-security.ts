// The security requirements against the security definitions.
import type { Connector } from './connector.ts';
import type { JsonNode, ObjectNode } from './json.ts';
import { asArray, asObject, entries, items, member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import { choice, quote } from './words.ts';

export function checkSecurity(connector: Connector, report: Report): void {
  const definitions = asObject(member(connector.root, 'securityDefinitions'));
  const known = entries(definitions).map(([name]) => name);
  const holders = [connector.root, ...connector.operations.map((operation) => operation.node)];
  for (const holder of holders) {
    for (const requirement of items(member(holder, 'security'))) {
      for (const [name, value] of asObject(requirement)?.members ?? []) {
        checkRequirement({ definitions, known }, name, value, report);
      }
    }
  }
}

interface Defined {
  definitions: ObjectNode | undefined;
  known: readonly string[];
}

function checkRequirement(
  { definitions, known }: Defined,
  name: string,
  value: JsonNode,
  report: Report,
): void {
  const definition = asObject(definitions?.members.get(name));
  if (definition === undefined) {
    report(
      'SecurityRequirementMustBeDefined',
      value,
      `The security ${quote(name)} is not defined.`,
      known.length === 0
        ? 'Add it to "securityDefinitions".'
        : `Use ${choice(known.slice(0, 5))}, or add it to "securityDefinitions".`,
    );
    return;
  }
  const list = asArray(value);
  if (list === undefined) {
    report(
      'SecurityRequirementMustHaveValue',
      value,
      `The security ${quote(name)} has no list of scopes.`,
      'Write a list, empty if no scopes are needed.',
    );
  } else if (textOf(member(definition, 'type')) === 'oauth2') {
    checkScopes(definition, name, list.items, report);
  } else if (list.items.length > 0) {
    report(
      'SecurityRequirementMustHaveEmptyValue',
      value,
      `The security ${quote(name)} cannot name scopes.`,
      'Write an empty list, [].',
    );
  }
}

function checkScopes(
  definition: ObjectNode,
  name: string,
  wanted: readonly JsonNode[],
  report: Report,
): void {
  const scopes = asObject(member(definition, 'scopes'))?.members;
  const fix = scopeFix([...(scopes?.keys() ?? [])]);
  for (const item of wanted) {
    const scope = textOf(item);
    if (scope === undefined || scopes?.has(scope)) continue;
    report(
      'OAuthSecurityRequirementValueMustBeScopeName',
      item,
      `${quote(scope)} is not a scope of ${quote(name)}.`,
      fix,
    );
  }
}

function scopeFix(known: readonly string[]): string {
  const add = 'add it to "scopes" of the definition';
  return known.length === 0
    ? `Remove it here, or ${add}.`
    : `Use ${choice(known.slice(0, 5))}, or ${add}.`;
}

// What each type of security definition has and may have.
import type { ObjectNode } from './json.ts';
import { member, textOf } from './nodes.ts';
import type { Report } from './report.ts';
import { quote } from './words.ts';

const OWN: Record<string, readonly string[]> = {
  basic: [],
  apiKey: ['name', 'in'],
  oauth2: ['flow', 'authorizationUrl', 'tokenUrl', 'scopes'],
};
const FLOW_ADDRESSES: Record<string, readonly string[]> = {
  implicit: ['authorizationUrl'],
  password: ['tokenUrl'],
  application: ['tokenUrl'],
  accessCode: ['authorizationUrl', 'tokenUrl'],
};

export function checkSecurityScheme(node: ObjectNode, report: Report): void {
  const type = textOf(member(node, 'type'));
  if (type === undefined || !Object.hasOwn(OWN, type)) return;
  const allowed = new Set(['type', 'description', ...(OWN[type] ?? [])]);
  for (const [name, value] of node.members) {
    if (allowed.has(name) || name.startsWith('x-')) continue;
    report(
      'SecuritySchemePropertyNotValid',
      value,
      `A security definition of type ${quote(type)} cannot have ${quote(name)}.`,
      `Remove ${quote(name)}.`,
    );
  }
  for (const name of requiredFor(type, node)) {
    if (node.members.has(name)) continue;
    report(
      'SecuritySchemePropertyRequired',
      node,
      `This security definition of type ${quote(type)} has no ${quote(name)}.`,
      `Add ${quote(name)}.`,
    );
  }
}

function requiredFor(type: string, node: ObjectNode): readonly string[] {
  if (type === 'apiKey') return ['name', 'in'];
  if (type !== 'oauth2') return [];
  const flow = textOf(member(node, 'flow')) ?? '';
  const addresses = Object.hasOwn(FLOW_ADDRESSES, flow) ? FLOW_ADDRESSES[flow] : [];
  return ['flow', ...(addresses ?? [])];
}

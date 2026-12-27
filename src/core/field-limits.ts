// Limits that contradict each other or cannot be.
import type { JsonNode, ObjectNode } from './json.ts';
import { member, numberOf } from './nodes.ts';
import type { Report } from './report.ts';
import { quote } from './words.ts';

const COUNTS = ['maxItems', 'maxLength', 'maxProperties', 'minItems', 'minLength', 'minProperties'];
const ORDERED = [
  ['minimum', 'maximum', 'MinimumShouldBeLessThanOrEqualToMaximum'],
  ['minItems', 'maxItems', 'MinItemsShouldBeLessThanOrEqualToMaxItems'],
  ['minLength', 'maxLength', 'MinLengthShouldBeLessThanOrEqualToMaxLength'],
] as const;

export function checkLimits(node: ObjectNode, report: Report): void {
  // Most objects hold no limit at all.
  for (const [name, value] of node.members) {
    if (name === 'multipleOf') checkMultiple(value, report);
    else if (COUNTS.includes(name)) checkCount(name, value, report);
    else if (name === 'exclusiveMaximum') checkExclusive(node, value, 'Maximum', report);
    else if (name === 'exclusiveMinimum') checkExclusive(node, value, 'Minimum', report);
  }
  for (const [low, high, rule] of ORDERED) {
    const from = member(node, low);
    const [least, most] = [numberOf(from), numberOf(member(node, high))];
    if (from === undefined || least === undefined || most === undefined || least <= most) continue;
    report(
      rule,
      from,
      `The ${quote(low)} of ${least} is greater than the ${quote(high)} of ${most}.`,
      `Lower ${quote(low)} or raise ${quote(high)}.`,
    );
  }
}

function checkMultiple(value: JsonNode, report: Report): void {
  const number = numberOf(value);
  if (number === undefined || number > 0) return;
  report(
    'MultipleOfMustBeGreaterThanZero',
    value,
    'The "multipleOf" is not greater than zero.',
    'Write a number above zero.',
  );
}

function checkCount(name: string, value: JsonNode, report: Report): void {
  const number = numberOf(value);
  if (number === undefined || number >= 0) return;
  report(
    `${name.charAt(0).toUpperCase()}${name.slice(1)}MustBeGreaterThanOrEqualToZero`,
    value,
    `The ${quote(name)} is below zero.`,
    'Write zero or more.',
  );
}

function checkExclusive(
  node: ObjectNode,
  value: JsonNode,
  bound: 'Maximum' | 'Minimum',
  report: Report,
): void {
  const limit = bound.toLowerCase();
  // The page speaks of the keyword being there, whatever its value.
  if (node.members.has(limit)) return;
  report(
    `Exclusive${bound}Requires${bound}`,
    value,
    `The "exclusive${bound}" is true, but there is no ${quote(limit)}.`,
    `Add ${quote(limit)}, or remove "exclusive${bound}".`,
  );
}

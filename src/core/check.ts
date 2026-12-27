import type { Finding } from './finding.ts';
import type { RuleGroup } from './report.ts';

export interface CheckOptions {
  /** Names of rules to leave out. */
  ignore?: readonly string[];
}

/** The longest text that is read, in UTF-16 units. The longest published connector has 2.3 million. */
export const MAX_LENGTH = 10_000_000;
/** The first thousand findings are returned. The published connector with the most has 463. */
export const MAX_FINDINGS = 1000;

/** The groups that are written, in the order of MODULES.md. */
export const GROUPS: readonly RuleGroup[] = [];

/** Checks the text of an `apiDefinition.swagger.json`. An empty list means that no checked rule is broken. */
export function check(_text: string, _options: CheckOptions = {}): Finding[] {
  throw new Error('Not written yet.');
}

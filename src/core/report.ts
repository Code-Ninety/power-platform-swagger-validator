import type { Connector } from './connector.ts';
import type { JsonNode } from './json.ts';

/** Adds one finding. The same rule at the same place is kept once. */
export type Report = (rule: string, at: JsonNode, message: string, fix: string) => void;

/** A group of rules. It reads the connector and reports; it never throws and never changes anything. */
export type RuleGroup = (connector: Connector, report: Report) => void;

// The finding before its place is worked out, and the order of the answer.
import type { Finding } from './finding.ts';
import { type JsonNode, lineCounter, pointerOf } from './json.ts';
import type { Report } from './report.ts';
import { type Level, RULES, RULES_PAGE } from './rules.ts';

/** The findings that are not rules of Microsoft. */
const OWN: ReadonlyMap<string, Level> = new Map([
  ['json-syntax', 'error'],
  ['too-deep', 'error'],
  ['not-a-connector', 'error'],
  ['duplicate-key', 'warning'],
]);
const LISTED = new Map(RULES.map((rule) => [rule.name, rule]));

export function isRuleName(name: string): boolean {
  return OWN.has(name) || LISTED.has(name);
}

export interface Problem {
  rule: string;
  message: string;
  fix: string;
  /** Where its key or, in a list, its value starts. */
  offset: number;
  node?: JsonNode;
}

export function collector(): { problems: Map<string, Problem>; report: Report } {
  const problems = new Map<string, Problem>();
  const report: Report = (rule, node, message, fix) => {
    const offset = node.nameStart ?? node.start;
    const key = `${rule} ${offset} ${node.start}`;
    if (!problems.has(key)) problems.set(key, { rule, message, fix, offset, node });
  };
  return { problems, report };
}

export function finish(text: string, problems: Problem[], limit: number): Finding[] {
  const at = lineCounter(text);
  problems.sort((a, b) => a.offset - b.offset || (a.rule < b.rule ? -1 : Number(a.rule > b.rule)));
  return problems.slice(0, limit).map((problem) => toFinding(problem, at));
}

function toFinding(problem: Problem, at: ReturnType<typeof lineCounter>): Finding {
  const { rule, message, fix, offset, node } = problem;
  const listed = LISTED.get(rule);
  const level =
    OWN.get(rule) ?? (listed !== undefined && 'level' in listed ? listed.level : 'error');
  const pointer = node === undefined ? '' : pointerOf(node);
  const finding: Finding = { rule, level, message, fix, pointer, ...at(offset) };
  if (listed !== undefined) finding.source = `${RULES_PAGE}#${listed.section}`;
  return finding;
}

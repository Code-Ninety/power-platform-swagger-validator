// The finding before its place is worked out, and the order of the answer.
import type { Finding } from './finding.ts';
import { type JsonNode, lineCounter, pointerOf } from './json.ts';
import type { Report } from './report.ts';
import { type Level, RULES, RULES_PAGE } from './rules.ts';

/** The findings that are not rules of Microsoft. */
const OWN = new Set(['json-syntax', 'too-deep', 'too-large', 'not-a-connector', 'duplicate-key']);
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

const inOrder = (a: Problem, b: Problem) => a.offset - b.offset || (a.rule < b.rule ? -1 : 1);

/** Keeps the first `limit` problems in the order of the file, however many are reported. */
export class Problems {
  readonly #kept = new Map<string, Problem>();
  readonly #ignored: ReadonlySet<string>;
  readonly #limit: number;
  /** Nothing behind this offset can be one of the first any more. */
  #last = Number.POSITIVE_INFINITY;

  constructor(ignored: ReadonlySet<string>, limit: number) {
    this.#ignored = ignored;
    this.#limit = limit;
  }

  add(problem: Problem): void {
    const { rule, offset, node } = problem;
    if (offset > this.#last || this.#ignored.has(rule)) return;
    const key = `${rule} ${offset} ${node?.start}`;
    if (this.#kept.has(key)) return;
    this.#kept.set(key, problem);
    if (this.#kept.size >= 2 * this.#limit) this.#drop();
  }

  readonly report: Report = (rule, node, message, fix) => {
    this.add({ rule, message, fix, offset: node.nameStart ?? node.start, node });
  };

  #drop(): void {
    const all = [...this.#kept].sort(([, a], [, b]) => inOrder(a, b));
    for (const [key] of all.slice(this.#limit)) this.#kept.delete(key);
    this.#last = all[this.#limit - 1]?.[1].offset ?? 0;
  }

  findings(text: string): Finding[] {
    const at = lineCounter(text);
    const first = [...this.#kept.values()].sort(inOrder).slice(0, this.#limit);
    return first.map((problem) => toFinding(problem, at));
  }
}

function levelOf(rule: string): Level {
  const listed = LISTED.get(rule);
  if (listed !== undefined && 'level' in listed) return listed.level;
  return rule === 'duplicate-key' ? 'warning' : 'error';
}

function toFinding(problem: Problem, at: ReturnType<typeof lineCounter>): Finding {
  const { rule, message, fix, offset, node } = problem;
  const listed = LISTED.get(rule);
  const level = levelOf(rule);
  const pointer = node === undefined ? '' : pointerOf(node);
  const finding: Finding = { rule, level, message, fix, pointer, ...at(offset) };
  if (listed !== undefined) finding.source = `${RULES_PAGE}#${listed.section}`;
  return finding;
}

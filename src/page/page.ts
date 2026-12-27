/** The page: SPEC.md, "Page". What it has to do is written down in scripts/check-page.ts. */
import { check, MAX_LENGTH } from '../core/check.ts';
import type { Finding } from '../core/finding.ts';
import { RULES } from '../core/rules.ts';

/** Typing is let finish before the file is checked again. */
const PAUSE = 250;

const field = byId('text') as HTMLTextAreaElement;
const picker = byId('file') as HTMLInputElement;
const summary = byId('summary');
const list = byId('findings');
let waiting: ReturnType<typeof setTimeout> | undefined;

field.addEventListener('input', () => {
  clearTimeout(waiting);
  waiting = setTimeout(show, PAUSE);
});
picker.addEventListener('change', () => void open());
showOpenRules();

function byId(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`The page has no #${id}.`);
  return found;
}

function make<Name extends keyof HTMLElementTagNameMap>(
  name: Name,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[Name] {
  const element = document.createElement(name);
  // Text goes in as text, never as markup.
  element.append(...children);
  return element;
}

async function open(): Promise<void> {
  const [file] = picker.files ?? [];
  if (file === undefined) return;
  clearTimeout(waiting);
  try {
    // A character takes at most three bytes.
    if (file.size > 3 * MAX_LENGTH) throw new RangeError('The file is too large.');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    field.value = decoder.decode(await file.arrayBuffer());
  } catch (error) {
    fail(error instanceof RangeError ? error.message : 'The file is not UTF-8 text.');
    return;
  }
  show();
}

function fail(message: string): void {
  summary.textContent = message;
  list.replaceChildren();
}

function show(): void {
  if (field.value === '') {
    fail('');
    return;
  }
  let findings: Finding[];
  try {
    findings = check(field.value);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
    return;
  }
  const errors = findings.filter(({ level }) => level === 'error').length;
  const warnings = findings.length - errors;
  summary.textContent =
    findings.length === 0
      ? 'No errors, no warnings'
      : `${count(errors, 'error')}, ${count(warnings, 'warning')}`;
  list.replaceChildren(...findings.map(entry));
}

const count = (much: number, what: string) => `${much} ${what}${much === 1 ? '' : 's'}`;

function entry({ rule, level, message, fix, line, source }: Finding): HTMLLIElement {
  const place = make('button', `Line ${line}`);
  place.type = 'button';
  place.addEventListener('click', () => mark(line));
  const kind = make('span', `${level} `);
  kind.className = 'level';
  let name: HTMLElement | string = rule;
  if (source !== undefined) {
    const link = make('a', rule);
    link.href = source;
    link.rel = 'noreferrer';
    name = link;
  }
  const item = make('li', place, kind, name, make('p', message), make('p', fix));
  item.className = level;
  return item;
}

/** Selects a whole line in the text field and scrolls it into view. */
function mark(line: number): void {
  const lines = field.value.split('\n');
  const start = lines.slice(0, line - 1).reduce((sum, text) => sum + text.length + 1, 0);
  field.focus();
  field.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
  const height = field.scrollHeight / lines.length;
  field.scrollTop = Math.max(0, (line - 4) * height);
  field.scrollLeft = 0;
}

function showOpenRules(): void {
  const open = RULES.flatMap((rule) =>
    'notChecked' in rule ? [[rule.name, rule.notChecked] as const] : [],
  );
  byId('open-count').textContent = `${open.length} rules are not checked`;
  byId('open-rules').replaceChildren(
    ...open.flatMap(([name, reason]) => [make('dt', name), make('dd', reason)]),
  );
}

import { check, MAX_LENGTH } from '../core/check.ts';

const text = element('text', HTMLTextAreaElement);
const file = element('file', HTMLInputElement);
const summary = element('summary', HTMLElement);
const list = element('findings', HTMLOListElement);

text.addEventListener('input', show);
file.addEventListener('change', open);

function show(): void {
  if (text.value.length > MAX_LENGTH) {
    list.replaceChildren();
    summary.textContent = `The text is longer than ${MAX_LENGTH} characters.`;
    return;
  }
  const findings = check(text.value);
  summary.textContent = findings.length === 0 ? 'Nothing found.' : `${findings.length} found.`;
  // textContent, never innerHTML: what is shown can come from a stranger's file.
  list.replaceChildren(
    ...findings.map(({ line, column, message }) => {
      const item = document.createElement('li');
      item.textContent = `Line ${line}, column ${column}: ${message}`;
      return item;
    }),
  );
}

async function open(): Promise<void> {
  const [chosen] = file.files ?? [];
  if (chosen === undefined) return;
  text.value = await chosen.text();
  show();
}

function element<T extends HTMLElement>(id: string, kind: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof kind)) throw new Error(`The page has no ${kind.name} "${id}".`);
  return found;
}

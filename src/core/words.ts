// How messages name things from the file, and which name was probably meant.

const LONGEST_NAME = 60;
/** A repair has to be typed as it stands, so names in it are cut much later. */
const LONGEST_REPAIR = 300;
/** Control, direction and other characters that change how a line reads. */
const UNSEEN = /[\p{Cc}\p{Cf}\u2028\u2029]/gu;
/** The first unit of a character that takes two, left behind by a cut. */
const HALF = /[\ud800-\udbff]$/;
/** Suggestions are a help, not a rule: a file with thousands of faults gets them for the first ones. */
const MOST_SUGGESTIONS = 100;
const MOST_CANDIDATES = 5000;

/** A name from the file, short and in double quotes. */
export function quote(name: unknown): string {
  return `"${shown(name, LONGEST_NAME)}"`;
}

/** The same for what a repair tells the reader to write. */
export function whole(name: string): string {
  return `"${shown(name, LONGEST_REPAIR)}"`;
}

function shown(name: unknown, longest: number): string {
  const text = String(name);
  const cut = text.length > longest ? `${text.slice(0, longest).replace(HALF, '')}…` : text;
  return visible(cut);
}

export const visible = (text: string) => text.replaceAll(UNSEEN, '·');

/** `"a", "b" or "c"` */
export function choice(values: readonly string[], word = 'or'): string {
  const quoted = values.map(quote);
  const last = quoted.pop() ?? '';
  return quoted.length === 0 ? last : `${quoted.join(', ')} ${word} ${last}`;
}

/** Finds the name closest to a wrong one: other capitals, or two letters and a third of it at most. */
export function suggester() {
  let left = MOST_SUGGESTIONS;
  return (name: string, candidates: Iterable<string>): string | undefined => {
    if (left === 0 || name.length > LONGEST_NAME) return undefined;
    left -= 1;
    return closest(name, candidates);
  };
}

function closest(name: string, candidates: Iterable<string>): string | undefined {
  const lower = name.toLowerCase();
  let best: string | undefined;
  let changes = Math.min(2, Math.floor(name.length / 3)) + 1;
  let seen = 0;
  for (const candidate of candidates) {
    if (seen++ === MOST_CANDIDATES) break;
    if (candidate === name || Math.abs(candidate.length - name.length) > 2) continue;
    const count = candidate.toLowerCase() === lower ? 0 : distance(name, candidate);
    if (count < changes) [best, changes] = [candidate, count];
  }
  return best;
}

/** How many letters have to be added, left out or changed. */
function distance(from: string, to: string): number {
  let row = Array.from({ length: to.length + 1 }, (_, index) => index);
  for (let i = 1; i <= from.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= to.length; j += 1) {
      const changed = (row[j - 1] ?? 0) + (from[i - 1] === to[j - 1] ? 0 : 1);
      next.push(Math.min(changed, (row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1));
    }
    row = next;
  }
  return row[to.length] ?? 0;
}

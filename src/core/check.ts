/** One thing found in the text. Lines and columns start at 1; columns count UTF-16 units. */
export interface Finding {
  line: number;
  column: number;
  message: string;
}

/** The longest text that is read, in UTF-16 units. */
export const MAX_LENGTH = 5_000_000;

/** Finds blanks at the end of lines. */
export function check(text: string): Finding[] {
  if (text.length > MAX_LENGTH) {
    throw new RangeError(`The text is longer than ${MAX_LENGTH} characters.`);
  }
  const findings: Finding[] = [];
  let line = 1;
  let column = 1;
  let blanksFrom = 0;
  for (const unit of `${text}\n`) {
    if (unit === '\n') {
      if (blanksFrom > 0) findings.push({ line, column: blanksFrom, message: 'Blank at line end' });
      line += 1;
      column = 1;
      blanksFrom = 0;
      continue;
    }
    if (unit === ' ' || unit === '\t') {
      if (blanksFrom === 0) blanksFrom = column;
    } else if (unit !== '\r') {
      blanksFrom = 0;
    }
    column += unit.length;
  }
  return findings;
}

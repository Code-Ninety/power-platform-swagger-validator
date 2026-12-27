import type { Level } from './rules.ts';

/** One thing found in a connector file. */
export interface Finding {
  /** A name from Microsoft's page, or `json-syntax`, `duplicate-key`, `too-deep`, `too-large`, `not-a-connector`. */
  rule: string;
  level: Level;
  /** What is wrong, with the names from the file. */
  message: string;
  /** What to do about it. */
  fix: string;
  /** Where, as a JSON pointer: the wrong value, or the object that lacks something. */
  pointer: string;
  /** Start of the key or, in a list, of the value. Both count from 1; columns count UTF-16 units. */
  line: number;
  column: number;
  /** Microsoft's page, at the section of the rule. Absent for the five findings of our own. */
  source?: string;
}

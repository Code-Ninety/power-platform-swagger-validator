/** A value in the file. `name` and `nameStart` are absent at the top. */
interface Place {
  /** Offsets in the text, in UTF-16 units; `end` is behind the last character. */
  readonly start: number;
  readonly end: number;
  readonly parent?: ObjectNode | ArrayNode;
  /** The key in an object, the index in a list. */
  readonly name?: string | number;
  /** Where the key starts, at its quote; in a list the same as `start`. */
  readonly nameStart?: number;
}

export interface ObjectNode extends Place {
  readonly kind: 'object';
  /** The last one wins when a key is there twice, as in `JSON.parse`. */
  readonly members: ReadonlyMap<string, JsonNode>;
}

export interface ArrayNode extends Place {
  readonly kind: 'array';
  readonly items: readonly JsonNode[];
}

export interface ScalarNode extends Place {
  readonly kind: 'scalar';
  readonly value: string | number | boolean | null;
}

export type JsonNode = ObjectNode | ArrayNode | ScalarNode;

export interface JsonFile {
  readonly root: JsonNode;
  /** Keys that an object holds again: the later node of each pair. */
  readonly repeated: readonly JsonNode[];
}

/** Lists and objects inside each other. The deepest published connector has 38. */
export const MAX_DEPTH = 100;

export class JsonError extends Error {
  readonly offset: number;
  readonly rule: 'json-syntax' | 'too-deep';

  constructor(rule: 'json-syntax' | 'too-deep', message: string, offset: number) {
    super(message);
    this.name = 'JsonError';
    this.rule = rule;
    this.offset = offset;
  }
}

/** Reads strict JSON, the same texts as `JSON.parse`, and keeps the place of everything. */
export function parseJson(text: string): JsonFile {
  const reader: Reader = { text, at: text.startsWith('\ufeff') ? 1 : 0, repeated: [] };
  skipBlanks(reader);
  const root = readValue(reader, {}, 0);
  skipBlanks(reader);
  if (reader.at < text.length) fail(reader.at, 'Text follows the end of the value.');
  return { root, repeated: reader.repeated };
}

interface Reader {
  readonly text: string;
  at: number;
  readonly repeated: JsonNode[];
}

/** Where a value stands in the one that holds it. */
interface Held {
  parent?: ObjectNode | ArrayNode;
  name?: string | number;
  nameStart?: number;
}

const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const HEX = /^[0-9a-fA-F]{4}$/;
const WORDS: readonly (readonly [string, boolean | null])[] = [
  ['true', true],
  ['false', false],
  ['null', null],
];
const ESCAPES = new Map([
  ['"', '"'],
  ['\\', '\\'],
  ['/', '/'],
  ['b', '\b'],
  ['f', '\f'],
  ['n', '\n'],
  ['r', '\r'],
  ['t', '\t'],
]);

function fail(offset: number, message: string): never {
  throw new JsonError('json-syntax', message, offset);
}

function skipBlanks(reader: Reader): void {
  const { text } = reader;
  let { at } = reader;
  while (text[at] === ' ' || text[at] === '\n' || text[at] === '\r' || text[at] === '\t') at += 1;
  reader.at = at;
}

/** Steps over `mark` and the blanks behind it, when it comes next. */
function take(reader: Reader, mark: string): boolean {
  if (reader.text[reader.at] !== mark) return false;
  reader.at += 1;
  skipBlanks(reader);
  return true;
}

function readValue(reader: Reader, held: Held, depth: number): JsonNode {
  const first = reader.text[reader.at];
  if (first !== '{' && first !== '[') return readScalar(reader, held);
  if (depth === MAX_DEPTH) {
    const message = `More than ${MAX_DEPTH} lists and objects inside each other.`;
    throw new JsonError('too-deep', message, reader.at);
  }
  return first === '{' ? readObject(reader, held, depth + 1) : readArray(reader, held, depth + 1);
}

function readObject(reader: Reader, held: Held, depth: number): ObjectNode {
  const members = new Map<string, JsonNode>();
  const node = { ...held, kind: 'object' as const, start: reader.at, end: reader.at, members };
  take(reader, '{');
  if (reader.text[reader.at] !== '}') {
    do readMember(reader, node, members, depth);
    while (take(reader, ','));
  }
  if (reader.text[reader.at] !== '}') fail(reader.at, 'A comma or "}" is expected.');
  reader.at += 1;
  node.end = reader.at;
  return node;
}

function readMember(
  reader: Reader,
  parent: ObjectNode,
  members: Map<string, JsonNode>,
  depth: number,
): void {
  const nameStart = reader.at;
  if (reader.text[nameStart] !== '"') fail(nameStart, 'A key in double quotes is expected.');
  const name = readString(reader);
  skipBlanks(reader);
  if (!take(reader, ':')) fail(reader.at, 'A colon is expected.');
  const value = readValue(reader, { parent, name, nameStart }, depth);
  if (members.has(name)) reader.repeated.push(value);
  members.set(name, value);
  skipBlanks(reader);
}

function readArray(reader: Reader, held: Held, depth: number): ArrayNode {
  const items: JsonNode[] = [];
  const node = { ...held, kind: 'array' as const, start: reader.at, end: reader.at, items };
  take(reader, '[');
  if (reader.text[reader.at] !== ']') {
    do {
      const place = { parent: node, name: items.length, nameStart: reader.at };
      items.push(readValue(reader, place, depth));
      skipBlanks(reader);
    } while (take(reader, ','));
  }
  if (reader.text[reader.at] !== ']') fail(reader.at, 'A comma or "]" is expected.');
  reader.at += 1;
  node.end = reader.at;
  return node;
}

function readScalar(reader: Reader, held: Held): ScalarNode {
  const start = reader.at;
  const value = reader.text[start] === '"' ? readString(reader) : readWord(reader);
  return { ...held, kind: 'scalar', start, end: reader.at, value };
}

function readWord(reader: Reader): number | boolean | null {
  const { text, at } = reader;
  for (const [word, value] of WORDS) {
    if (text.startsWith(word, at)) {
      reader.at += word.length;
      return value;
    }
  }
  NUMBER.lastIndex = at;
  const number = NUMBER.exec(text)?.[0];
  if (number === undefined) fail(at, 'A value is expected.');
  reader.at += number.length;
  return Number(number);
}

/** Reads the string that starts at the quote here. */
function readString(reader: Reader): string {
  const { text } = reader;
  const start = reader.at;
  let value = '';
  let from = start + 1;
  let at = from;
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (code === 0x22) {
      reader.at = at + 1;
      return value + text.slice(from, at);
    }
    if (code < 0x20) fail(at, 'A control character stands inside a string.');
    if (code === 0x5c) {
      const [character, length] = readEscape(text, at);
      value += text.slice(from, at) + character;
      at += length;
      from = at;
    } else at += 1;
  }
  return fail(start, 'A string is not closed.');
}

/** The character an escape stands for, and how long the escape is. */
function readEscape(text: string, at: number): [string, number] {
  const mark = text[at + 1] ?? '';
  const simple = ESCAPES.get(mark);
  if (simple !== undefined) return [simple, 2];
  const hex = text.slice(at + 2, at + 6);
  if (mark !== 'u' || !HEX.test(hex)) fail(at, 'A string holds an unknown escape.');
  return [String.fromCharCode(Number.parseInt(hex, 16)), 6];
}

/** The JSON pointer of a node: `/paths/~1items/get`, or an empty string for the top. */
export function pointerOf(node: JsonNode): string {
  const steps: string[] = [];
  for (let step: JsonNode = node; step.parent !== undefined; step = step.parent) {
    steps.push(`/${String(step.name).replaceAll('~', '~0').replaceAll('/', '~1')}`);
  }
  return steps.reverse().join('');
}

const LINE_END = /\r\n?|\n/g;

/** Turns offsets into line and column, both from 1. Lines end at LF, CR LF or CR. */
export function lineCounter(text: string): (offset: number) => { line: number; column: number } {
  // A byte order mark is no column: editors do not show it.
  const starts = [text.startsWith('\ufeff') ? 1 : 0];
  for (const end of text.matchAll(LINE_END)) starts.push(end.index + end[0].length);
  return (offset) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if ((starts[middle] ?? 0) <= offset) low = middle;
      else high = middle - 1;
    }
    return { line: low + 1, column: Math.max(offset - (starts[low] ?? 0), 0) + 1 };
  };
}

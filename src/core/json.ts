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
export function parseJson(_text: string): JsonFile {
  throw new Error('Not written yet.');
}

/** The JSON pointer of a node: `/paths/~1items/get`, or an empty string for the top. */
export function pointerOf(_node: JsonNode): string {
  throw new Error('Not written yet.');
}

/** Turns offsets into line and column, both from 1. Lines end at LF, CR LF or CR. */
export function lineCounter(_text: string): (offset: number) => { line: number; column: number } {
  throw new Error('Not written yet.');
}

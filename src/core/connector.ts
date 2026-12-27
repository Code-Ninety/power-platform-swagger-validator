import type { JsonNode, ObjectNode } from './json.ts';

export const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch'] as const;
export type Method = (typeof METHODS)[number];

/** The parts of a file a `$ref` may point into. */
export type Shelf = 'definitions' | 'parameters' | 'responses';

export interface Operation {
  readonly node: ObjectNode;
  /** The path item that holds it. */
  readonly item: ObjectNode;
  readonly path: string;
  readonly method: Method;
  /** Absent when it is missing, empty or not a string. */
  readonly id?: string;
  /** Its own parameters, then those of its path that it does not replace (same name and place). References are followed. */
  readonly parameters: readonly ObjectNode[];
  /** Answers by status code, extensions left out. References are followed; one that leads nowhere is left out. */
  readonly responses: ReadonlyMap<string, ObjectNode>;
}

export interface Connector {
  readonly root: ObjectNode;
  /** In the order of the file. */
  readonly operations: readonly Operation[];
  /** The first operation with each id. */
  readonly byId: ReadonlyMap<string, Operation>;
  /** The object a node stands for: itself, or what its `$ref` leads to on that shelf. Undefined for circles and dead ends. */
  follow(node: JsonNode | undefined, shelf: Shelf): ObjectNode | undefined;
  /**
   * The schema at a path string such as `value/id`, through references and `allOf`.
   * `missing`: the schema lists its properties and this is not one of them.
   * `unknown`: the schema does not say, for example because it is dynamic or lists nothing.
   */
  schemaAt(schema: JsonNode | undefined, path: string): ObjectNode | 'missing' | 'unknown';
  /**
   * Every schema reached from here, through references: at most once as the whole value (`top`)
   * and once as a part of it. Members of `allOf` are the whole value too.
   */
  schemasFrom(schema: JsonNode | undefined): readonly { schema: ObjectNode; top: boolean }[];
}

export function readConnector(_root: ObjectNode): Connector {
  throw new Error('Not written yet.');
}

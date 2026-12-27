import type { JsonNode, ObjectNode } from './json.ts';
import { asObject, entries, items, member, textOf } from './nodes.ts';
import { follower } from './references.ts';
import { pathWalker, reachedFrom } from './schema-walk.ts';
import { type Count, stepCounter } from './steps.ts';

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
  /** False when a reference among the parameters leads nowhere: what is missing cannot be told then. */
  readonly complete: boolean;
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
  /** Counts work that does not go through `follow`. Throws `TooLargeError` when it is too much. */
  readonly count: Count;
}

export function readConnector(root: ObjectNode): Connector {
  const count = stepCounter();
  const follow = follower(root, count);
  const operations = readOperations(follow, member(root, 'paths'));
  const byId = new Map<string, Operation>();
  for (const operation of operations) {
    const { id } = operation;
    if (id !== undefined && !byId.has(id)) byId.set(id, operation);
  }
  const reached = new Map<ObjectNode | undefined, ReturnType<Connector['schemasFrom']>>();
  const schemasFrom: Connector['schemasFrom'] = (schema) => {
    const start = follow(schema, 'definitions');
    const found = reached.get(start) ?? reachedFrom(follow, [start]);
    reached.set(start, found);
    return found;
  };
  return {
    root,
    operations,
    byId,
    follow,
    schemaAt: pathWalker(follow, count),
    schemasFrom,
    count,
  };
}

type Follow = Connector['follow'];

function readOperations(follow: Follow, paths: JsonNode | undefined): Operation[] {
  const found: Operation[] = [];
  for (const [path, value] of entries(paths)) {
    const item = asObject(value);
    if (item === undefined) continue;
    const shared = parametersOf(follow, item);
    for (const [name, inner] of item.members) {
      const method = METHODS.find((known) => known === name);
      const node = asObject(inner);
      if (method === undefined || node === undefined) continue;
      found.push(readOperation(follow, { node, item, path, method }, shared));
    }
  }
  return found;
}

function readOperation(
  follow: Follow,
  place: Pick<Operation, 'node' | 'item' | 'path' | 'method'>,
  shared: readonly ObjectNode[],
): Operation {
  const own = parametersOf(follow, place.node);
  const replaced = new Set(own.map(keyOf));
  const kept = shared.filter((parameter) => {
    const key = keyOf(parameter);
    return key === undefined || !replaced.has(key);
  });
  const responses = new Map<string, ObjectNode>();
  for (const [status, value] of entries(member(place.node, 'responses'))) {
    const answer = follow(value, 'responses');
    if (answer !== undefined) responses.set(status, answer);
  }
  const id = textOf(member(place.node, 'operationId'));
  const written = [place.node, place.item].flatMap((holder) => items(member(holder, 'parameters')));
  const complete = written.length === own.length + shared.length;
  const operation = { ...place, parameters: [...own, ...kept], complete, responses };
  return id === undefined || id === '' ? operation : { ...operation, id };
}

function parametersOf(follow: Follow, holder: ObjectNode): ObjectNode[] {
  return items(member(holder, 'parameters')).flatMap((value) => follow(value, 'parameters') ?? []);
}

/** Name and place of a parameter; undefined when one of them is missing. */
function keyOf(parameter: ObjectNode): string | undefined {
  const name = textOf(member(parameter, 'name'));
  const place = textOf(member(parameter, 'in'));
  return name === undefined || place === undefined ? undefined : JSON.stringify([place, name]);
}

// What a name in a dynamic call stands for: a parameter, or a property of the body.
import type { Connector, Operation } from './connector.ts';
import type { ObjectNode } from './json.ts';
import { isTrue, items, member, textOf } from './nodes.ts';

export interface Named {
  type?: string;
  /** Required, or with a default: a value is always there. */
  given: boolean;
  required: boolean;
  /** Has a default of its own. */
  preset: boolean;
  internal: boolean;
}

/** `absent`: the operation has nothing of this name. `unknown`: the file does not say. */
export type Found = Named | 'absent' | 'unknown';

export const isBody = (parameter: ObjectNode) => textOf(member(parameter, 'in')) === 'body';
export const nameOf = (parameter: ObjectNode) => textOf(member(parameter, 'name')) ?? '';
export const isInternal = (node: ObjectNode | undefined) =>
  textOf(member(node, 'x-ms-visibility')) === 'internal';

function described(node: ObjectNode, required: boolean, internal: boolean): Named {
  const type = textOf(member(node, 'type'));
  const found = {
    given: required || node.members.has('default'),
    required,
    preset: node.members.has('default'),
    internal: internal || isInternal(node),
  };
  return type === undefined ? found : { ...found, type };
}

/**
 * A parameter by its name, `parameter/path` into a body and, where `properties` is set, a property of
 * the body without the name of its parameter.
 */
export function lookUp(
  connector: Connector,
  operation: Operation,
  name: string,
  properties: boolean,
): Found {
  connector.count(operation.parameters.length);
  const parameter = operation.parameters.find((one) => nameOf(one) === name);
  if (parameter !== undefined) {
    return described(parameter, isTrue(member(parameter, 'required')), false);
  }
  const [first = '', ...rest] = name.split('/');
  const bodies = operation.parameters.filter(isBody);
  const prefixed = rest.length > 0 ? bodies.find((body) => nameOf(body) === first) : undefined;
  if (prefixed !== undefined) return inBody(connector, prefixed, rest);
  if (!operation.complete) return 'unknown';
  const [body] = bodies;
  if (body === undefined) return 'absent';
  if (properties) return inBody(connector, body, name.split('/'));
  return connector.schemaAt(member(body, 'schema'), name) === 'unknown' ? 'unknown' : 'absent';
}

function inBody(connector: Connector, body: ObjectNode, path: string[]): Found {
  let parent = connector.follow(member(body, 'schema'), 'definitions');
  let internal = isInternal(body);
  for (const [index, step] of path.entries()) {
    if (parent === undefined) return 'unknown';
    const next = connector.schemaAt(parent, step);
    if (next === 'missing') return 'absent';
    if (next === 'unknown') return 'unknown';
    if (index === path.length - 1) {
      const required = items(member(parent, 'required')).some((one) => textOf(one) === step);
      // Whether a property of a body is filled in cannot be told well enough to warn about it.
      return { ...described(next, required, internal), given: true };
    }
    internal ||= isInternal(next);
    parent = next;
  }
  return 'unknown';
}

/** A property at the top of the body. */
export function isBodyProperty(connector: Connector, operation: Operation, name: string): boolean {
  connector.count(operation.parameters.length);
  return operation.parameters.filter(isBody).some((body) => {
    const found = connector.schemaAt(member(body, 'schema'), name);
    return typeof found !== 'string';
  });
}

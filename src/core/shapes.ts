// Which keys each object of OpenAPI 2.0 has, and what may stand there.

export type Kind =
  | 'root'
  | 'info'
  | 'contact'
  | 'license'
  | 'externalDocs'
  | 'tag'
  | 'pathItem'
  | 'operation'
  | 'parameter'
  | 'response'
  | 'header'
  | 'items'
  | 'schema'
  | 'securityScheme'
  | 'requirement';

export type Value =
  | 'string'
  | 'boolean'
  | 'number'
  | 'integer'
  | 'array'
  | 'object'
  | 'strings'
  /** An object with a text for each name. */
  | 'texts'
  /** Not judged here. */
  | 'any'
  | 'booleanOrSchema'
  | { readonly one: Kind }
  | { readonly list: Kind }
  | { readonly map: Kind };

export type Shape = ReadonlyMap<string, Value>;

const shape = (...keys: Record<string, Value>[]): Shape =>
  new Map(Object.entries(Object.assign({}, ...keys) as Record<string, Value>));
const named = (value: Value, ...names: string[]) =>
  Object.fromEntries(names.map((name) => [name, value]));

const limits: Record<string, Value> = {
  type: 'any',
  default: 'any',
  enum: 'array',
  ...named('string', 'format', 'pattern'),
  ...named('number', 'maximum', 'minimum', 'multipleOf'),
  ...named('boolean', 'exclusiveMaximum', 'exclusiveMinimum', 'uniqueItems'),
  ...named('integer', 'maxLength', 'minLength', 'maxItems', 'minItems'),
};
const simple = { ...limits, items: { one: 'items' }, collectionFormat: 'string' } as const;
const docs = { externalDocs: { one: 'externalDocs' } } as const;
const described = named('string', 'name', 'description');
const parameters = { parameters: { list: 'parameter' } } as const;
const lists = named('strings', 'consumes', 'produces', 'schemes');
const security = { security: { list: 'requirement' } } as const;

/** The keys of a body parameter; every parameter has them. */
export const BODY_KEYS = shape(described, {
  in: 'string',
  required: 'boolean',
  schema: { one: 'schema' },
});

export const SHAPES: Record<Exclude<Kind, 'requirement'>, Shape> = {
  root: shape(lists, security, docs, {
    swagger: 'any',
    info: { one: 'info' },
    host: 'string',
    basePath: 'string',
    paths: { map: 'pathItem' },
    definitions: { map: 'schema' },
    parameters: { map: 'parameter' },
    responses: { map: 'response' },
    securityDefinitions: { map: 'securityScheme' },
    tags: { list: 'tag' },
  }),
  info: shape(named('string', 'title', 'description', 'termsOfService', 'version'), {
    contact: { one: 'contact' },
    license: { one: 'license' },
  }),
  contact: shape(named('string', 'name', 'url', 'email')),
  license: shape(named('string', 'name', 'url')),
  externalDocs: shape(named('string', 'description', 'url')),
  tag: shape(described, docs),
  pathItem: shape(parameters, {
    $ref: 'any',
    ...named({ one: 'operation' }, 'get', 'put', 'post', 'delete', 'options', 'head', 'patch'),
  }),
  operation: shape(lists, security, docs, parameters, {
    tags: 'strings',
    summary: 'string',
    description: 'string',
    operationId: 'string',
    responses: { map: 'response' },
    deprecated: 'boolean',
  }),
  parameter: shape(simple, Object.fromEntries(BODY_KEYS), { allowEmptyValue: 'boolean' }),
  response: shape({
    description: 'string',
    schema: { one: 'schema' },
    headers: { map: 'header' },
    examples: 'object',
  }),
  header: shape(simple, { description: 'string' }),
  items: shape(simple),
  schema: shape(limits, docs, named('integer', 'maxProperties', 'minProperties'), {
    $ref: 'any',
    title: 'string',
    description: 'string',
    required: 'strings',
    items: { one: 'schema' },
    allOf: { list: 'schema' },
    properties: { map: 'schema' },
    additionalProperties: 'booleanOrSchema',
    discriminator: 'string',
    readOnly: 'boolean',
    xml: 'object',
    example: 'any',
  }),
  securityScheme: shape(
    named('string', 'type', 'description', 'name', 'in', 'flow', 'authorizationUrl', 'tokenUrl'),
    { scopes: 'texts' },
  ),
};

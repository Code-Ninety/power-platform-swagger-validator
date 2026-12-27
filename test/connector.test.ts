import { describe, expect, test } from 'vitest';
import { type Connector, readConnector } from '../src/core/connector.ts';
import { type JsonNode, type ObjectNode, parseJson, pointerOf } from '../src/core/json.ts';
import { build, type Change } from './cases/build.ts';

const open = (change?: Change): Connector => {
  const { root } = parseJson(build(change));
  if (root.kind !== 'object') throw new Error('The connector is an object.');
  return readConnector(root);
};
const get = (node: JsonNode, ...names: string[]): JsonNode => {
  let found: JsonNode | undefined = node;
  for (const name of names) {
    found = found?.kind === 'object' ? found.members.get(name) : undefined;
  }
  if (found === undefined) throw new Error(`Nothing at ${names.join('/')}`);
  return found;
};
const definition = (connector: Connector, name: string) => get(connector.root, 'definitions', name);
const where = (found: ObjectNode | string | undefined) =>
  typeof found === 'object' ? pointerOf(found) : found;

describe('operations', () => {
  test('stand in the order of the file', () => {
    expect(open().operations.map(({ method, path, id }) => `${method} ${path} ${id}`)).toEqual([
      'get /parcels ListParcels',
      'post /parcels CreateParcel',
      'get /parcels/{id} GetParcel',
      'patch /parcels/{id} UpdateParcel',
      'get /depots ListDepots',
      'get /fields/{kind} GetFields',
      'post /labels UploadLabel',
      'post /hooks OnParcelMoved',
      'delete /hooks/{hook} RemoveHook',
    ]);
  });

  test('take over the parameters of their path, references followed', () => {
    const own = { name: 'id', in: 'path', required: true, type: 'integer' };
    const connector = open({ set: { '/paths/~1parcels~1{id}/get/parameters': [own] } });
    const parameters = (id: string) => connector.byId.get(id)?.parameters.map(pointerOf);
    expect(parameters('GetParcel')).toEqual(['/paths/~1parcels~1{id}/get/parameters/0']);
    expect(parameters('UpdateParcel')).toEqual([
      '/paths/~1parcels~1{id}/patch/parameters/0',
      '/paths/~1parcels~1{id}/patch/parameters/1',
      '/parameters/ParcelId',
    ]);
  });

  test('know their answers, references followed', () => {
    const set = {
      '/paths/~1parcels~1{id}/get/responses/x-a': {},
      '/paths/~1parcels~1{id}/get/responses/500': { $ref: '#/responses/Nothing' },
    };
    const responses = open({ set }).byId.get('GetParcel')?.responses ?? new Map();
    expect([...responses].map(([status, node]) => [status, pointerOf(node)])).toEqual([
      ['200', '/paths/~1parcels~1{id}/get/responses/200'],
      ['404', '/responses/NotFound'],
    ]);
  });

  test('the first one keeps an id that is there twice', () => {
    const connector = open({ set: { '/paths/~1labels/post/operationId': 'ListParcels' } });
    expect(connector.byId.get('ListParcels')?.path).toBe('/parcels');
  });

  test('are none when the paths are something else', () => {
    expect(open({ set: { '/paths': [] } }).operations).toEqual([]);
    expect(open({ set: { '/paths': { '/a': null, '/b': { get: 1 } } } }).operations).toEqual([]);
  });
});

describe('follow', () => {
  const more = {
    '/definitions/Many': { type: 'object', allOf: Array.from({ length: 11 }, () => ({})) },
    '/definitions/a~1b~0c%': {},
  };
  const target = (reference: unknown, set = {}) => {
    const connector = open({ set: { ...more, '/definitions/Test': { $ref: reference }, ...set } });
    return where(connector.follow(definition(connector, 'Test'), 'definitions'));
  };

  test.each([
    ['#/definitions/Depot', '/definitions/Depot'],
    ['#/definitions/Parcel/properties/id', '/definitions/Parcel/properties/id'],
    ['#/definitions/Many/allOf/1', '/definitions/Many/allOf/1'],
    ['#/definitions/Many/allOf/10', '/definitions/Many/allOf/10'],
    ['#/definitions/Many/allOf/01', undefined],
    ['#/definitions/Many/allOf/1x', undefined],
    ['#/definitions/Many/allOf/', undefined],
    ['#/definitions/Many/allOf/11', undefined],
    ['#/definitions/Many/type/a', undefined],
    ['#/definitions/Missing/properties/id', undefined],
    ['#/definitions/a~1b%7E0c%25', '/definitions/a~1b~0c%'],
    ['#/definitions/a~1b~0c%', '/definitions/a~1b~0c%'],
    ['#/definitions/%', undefined],
    ['#/definitions/Missing', undefined],
    ['#/definitions/toString', undefined],
    ['#/parameters/ParcelId', undefined],
    ['#/definitions/Test', undefined],
    ['Depot', undefined],
    [7, undefined],
  ])('%j leads to %j', (reference, expected) => {
    expect(target(reference)).toBe(expected);
  });

  test('goes on over several references and out of circles', () => {
    const chain = { '/definitions/A': { $ref: '#/definitions/B' } };
    expect(
      target('#/definitions/A', { ...chain, '/definitions/B': { $ref: '#/definitions/Depot' } }),
    ).toBe('/definitions/Depot');
    expect(
      target('#/definitions/A', { ...chain, '/definitions/B': { $ref: '#/definitions/A' } }),
    ).toBeUndefined();
  });
});

describe('schemaAt', () => {
  const set = {
    '/definitions/Big': {
      allOf: [{ $ref: '#/definitions/Depot' }, { properties: { place: { type: 'object' } } }],
      properties: { near: { $ref: '#/definitions/Depot' } },
    },
    '/definitions/Loop': { allOf: [{ $ref: '#/definitions/Loop' }] },
    '/definitions/Open': { properties: { a: {} }, additionalProperties: true },
    '/definitions/Dynamic': { properties: { a: {} }, 'x-ms-dynamic-schema': {} },
  };

  test.each([
    ['Parcel', 'id', '/definitions/Parcel/properties/id'],
    ['Parcel', '', '/definitions/Parcel'],
    ['Parcel', 'name', 'missing'],
    ['Parcel', 'id/name', 'unknown'],
    ['ParcelList', 'value', '/definitions/ParcelList/properties/value'],
    ['Big', 'name', '/definitions/Depot/properties/name'],
    ['Big', 'near/id', '/definitions/Depot/properties/id'],
    ['Big', 'far', 'missing'],
    ['Big', 'place/x', 'unknown'],
    ['Loop', 'a', 'unknown'],
    ['Open', 'b', 'unknown'],
    ['Dynamic', 'b', 'unknown'],
  ])('%s at %j', (name, path, expected) => {
    const connector = open({ set });
    expect(where(connector.schemaAt(definition(connector, name), path))).toBe(expected);
  });
});

describe('schemasFrom', () => {
  test('visits each schema once, also in circles', () => {
    const connector = open();
    const found = connector.schemasFrom(definition(connector, 'ParcelList'));
    expect(found.map(({ schema, top }) => `${pointerOf(schema)} ${top}`).sort()).toEqual([
      '/definitions/Parcel false',
      '/definitions/Parcel/properties/id false',
      '/definitions/Parcel/properties/parts false',
      '/definitions/Parcel/properties/weight false',
      '/definitions/ParcelList true',
      '/definitions/ParcelList/properties/value false',
    ]);
  });

  test('the parts of allOf are the value itself', () => {
    const connector = open({
      set: { '/definitions/Big': { allOf: [{ $ref: '#/definitions/Depot' }] } },
    });
    const found = connector.schemasFrom(definition(connector, 'Big'));
    expect(found.filter(({ top }) => top).map(({ schema }) => pointerOf(schema))).toEqual([
      '/definitions/Big',
      '/definitions/Depot',
    ]);
  });
});

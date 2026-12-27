import { Readable } from 'node:stream';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { answerLines } from '../src/mcp/lines.ts';
import { createServer, type Tool } from '../src/mcp/server.ts';
import { tools } from '../src/mcp/tools.ts';

const CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities';
const broken: Tool = {
  name: 'broken',
  title: 'Broken',
  description: 'Fails.',
  inputSchema: { type: 'object' },
  call: () => {
    throw new Error('a secret path');
  },
};
const server = () => createServer({ name: 'test', version: '1.2.3', tools: [...tools, broken] });
const modern = (version: unknown = '2026-07-28') => ({
  'io.modelcontextprotocol/protocolVersion': version,
  [CAPABILITIES]: {},
});
const ask = (method: string, params: object = {}, _meta: object = modern()) =>
  server()({ jsonrpc: '2.0', id: 1, method, params: { ...params, _meta } });
const call = (name: unknown, args: unknown) => ask('tools/call', { name, arguments: args });

describe('revision 2026-07-28', () => {
  test('discovers', () => {
    expect(ask('server/discover')).toEqual({
      jsonrpc: '2.0',
      id: 1,
      result: {
        resultType: 'complete',
        supportedVersions: ['2026-07-28'],
        capabilities: { tools: {} },
        ttlMs: 3_600_000,
        cacheScope: 'public',
        _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'test', version: '1.2.3' } },
      },
    });
  });

  test('calls a tool', () => {
    const structuredContent = {
      findings: [{ line: 1, column: 2, message: 'Blank at line end' }],
    };
    expect(call('check_text', { text: 'a ' })).toMatchObject({
      result: { resultType: 'complete', isError: false, structuredContent },
    });
  });

  test.each([
    [{}, '"text" must be a string'],
    [{ text: 'a', more: 1 }, 'Unknown argument: more'],
    [{ text: ' '.repeat(5_000_001) }, 'must not be longer'],
  ])('tells the model what is wrong with its arguments', (args, expected) => {
    expect(call('check_text', args)).toMatchObject({
      result: { isError: true, content: [{ text: expect.stringContaining(expected) }] },
    });
  });

  test.each([
    ['unknown version', ask('tools/list', {}, modern('1900-01-01')), -32022],
    ['no capabilities', ask('tools/list', {}, { ...modern(), [CAPABILITIES]: 1 }), -32602],
    ['no version', ask('tools/list', {}, {}), -32602],
    ['unknown method', ask('ping'), -32601],
    ['unknown tool', call('nothing', {}), -32602],
    ['tool name that is no text', call({ toString: 1 }, {}), -32602],
    ['arguments that are no object', call('check_text', []), -32602],
    ['params that are no object', server()({ id: 1, method: 'x', params: [] }), -32602],
    ['no method', server()({ id: 1 }), -32600],
    ['wrong id', server()({ id: null, method: 'ping' }), -32600],
    ['an array', server()([]), -32600],
  ])('refuses: %s', (_, answer, code) => {
    expect(answer).toMatchObject({ error: { code } });
  });

  test('keeps the text of an unexpected error to itself', () => {
    expect(call('broken', {})).toEqual({
      jsonrpc: '2.0',
      id: 1,
      error: { code: -32603, message: 'Internal error' },
    });
  });

  test('does not answer notifications', () => {
    expect(server()({ jsonrpc: '2.0', method: 'notifications/cancelled' })).toBeUndefined();
  });
});

describe('older revisions', () => {
  test.each([
    ['2025-06-18', '2025-06-18'],
    ['2025-03-26', '2025-11-25'],
  ])('asked for %s, answers %s', (protocolVersion, expected) => {
    const answer = server();
    const open = answer({ id: 1, method: 'initialize', params: { protocolVersion } });
    expect(open).toMatchObject({ result: { protocolVersion: expected } });
    expect(answer({ id: 2, method: 'ping' })).toMatchObject({ result: {} });
    expect(answer({ id: 3, method: 'other' })).toMatchObject({ error: { code: -32601 } });
  });
});

describe('lines', () => {
  const talk = async (chunks: (string | Uint8Array)[], maxMessage?: number) => {
    const answers = [];
    const input = Readable.from(chunks.map((chunk) => Buffer.from(chunk)));
    for await (const line of answerLines(input, server(), maxMessage)) {
      expect(line.indexOf('\n')).toBe(line.length - 1);
      answers.push(JSON.parse(line));
    }
    return answers;
  };
  const ping = (id: string) => JSON.stringify({ id, method: 'ping' });

  test('reads messages however they are cut', async () => {
    const bytes = Buffer.from(`${ping('é')}\r\n\n${ping('b')}`);
    await fc.assert(
      fc.asyncProperty(fc.nat(bytes.length), async (cut) => {
        const answers = await talk([bytes.subarray(0, cut), bytes.subarray(cut)]);
        expect(answers.map(({ id }) => id)).toEqual(['é', 'b']);
      }),
    );
  });

  test('goes on after a line that is too long or not JSON', async () => {
    const answers = await talk(['x'.repeat(60), `x\n{\n${ping('a')}\n`], 50);
    expect(answers).toMatchObject([
      { error: { message: 'The message is too long.' } },
      { error: { message: 'The message is not valid JSON.' } },
      { id: 'a', result: {} },
    ]);
  });

  test('answers any JSON with an answer or silence, never with a failure', async () => {
    await fc.assert(
      fc.asyncProperty(fc.json(), async (json) => {
        expect((await talk([`${json}\n`])).length).toBeLessThanOrEqual(1);
      }),
    );
  });
});

describe('the official client', () => {
  test.each([
    ['auto', '2026-07-28'],
    ['legacy', '2025-11-25'],
  ] as const)('in %s mode speaks %s', async (mode, revision) => {
    const client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode } });
    const command = { command: process.execPath, args: ['src/bin.ts', 'mcp'] };
    await client.connect(new StdioClientTransport(command));
    try {
      expect(client.getNegotiatedProtocolVersion()).toBe(revision);
      expect((await client.listTools()).tools.map(({ name }) => name)).toEqual(['check_text']);
      const result = await client.callTool({ name: 'check_text', arguments: { text: 'a ' } });
      expect(result.structuredContent).toMatchObject({ findings: [{ line: 1, column: 2 }] });
    } finally {
      await client.close();
    }
  });
});
